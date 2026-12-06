const crypto = require('crypto');
const UserModel = require('../../models/UserModel');
const SessionModel = require('../../models/SessionModel');
const OrderModel = require('../../models/OrderModel');
const JwtHelper = require('../../helpers/jwt.helper');
const PasswordHelper = require('../../helpers/password.helper');
const { normalizeEmail } = require('../../helpers/sanitize.helper');
const { AppError } = require('../../errors/AppError');
const logger = require('../../config/logger');

const REFRESH_COOKIE_NAME = 'ms_refresh';
const REFRESH_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function buildSessionPayload(user, subscription = null) {
    return {
        sub: String(user.id),
        id: user.id,
        userId: user.id,
        email: user.email,
        nome: user.nome,
        role: user.role || 'aluno',
        subscriptionActive: subscription ? Boolean(subscription.active) : true,
        orderId: subscription?.orderId || null,
        plan: subscription?.plan || null
    };
}

class AuthService {
    /**
     * Busca a assinatura ativa mais recente do usuário (por e-mail).
     */
    static async resolveSubscription(email, db) {
        if (!email) return null;
        try {
            // Import tardio: evita ciclo de dependência entre auth e assinaturas.
            const SubscriptionModel = require('../../models/SubscriptionModel');
            const sub = await SubscriptionModel.findLatestByEmail(email, db);
            if (!sub) return null;
            const activeStatuses = new Set(['ativa', 'ativa_trial', 'authorized', 'aprovada']);
            return {
                active: activeStatuses.has(String(sub.status || '').toLowerCase()),
                orderId: sub.order_id || null,
                plan: sub.plano || null,
                status: sub.status || null
            };
        } catch (error) {
            logger.warn({ err: error?.message }, '[AUTH] Não foi possível carregar assinatura');
            return null;
        }
    }

    static async issueTokens(user, { userAgent = null, ip = null } = {}, db) {
        const subscription = await this.resolveSubscription(user.email, db);
        const payload = buildSessionPayload(user, subscription);

        const accessToken = JwtHelper.generateToken(payload);
        const refreshToken = JwtHelper.generateRefreshToken({ sub: payload.sub, kind: 'refresh' });

        await SessionModel.create({
            usuarioId: user.id,
            refreshToken: refreshToken,
            expiresAt: new Date(Date.now() + REFRESH_MAX_AGE_MS),
            userAgent,
            ip
        }, db);

        return {
            accessToken,
            refreshToken,
            expiresIn: 30 * 60,
            user: {
                id: user.id,
                nome: user.nome,
                email: user.email,
                role: user.role || 'aluno',
                avatarUrl: user.avatar_url || null
            },
            subscription
        };
    }

    /**
     * Login por e-mail e senha.
     */
    static async login({ email, password }, context = {}, db) {
        const normalizedEmail = normalizeEmail(email);
        if (!normalizedEmail || !password) {
            throw AppError.unprocessable('Informe e-mail e senha.', { code: 'CREDENTIALS_MISSING' });
        }

        const user = await UserModel.findByEmail(normalizedEmail, db);
        if (!user || !user.senha_hash) {
            throw AppError.unauthorized('E-mail ou senha incorretos.', { code: 'INVALID_CREDENTIALS' });
        }
        if (!user.ativo) {
            throw AppError.forbidden('Esta conta está desativada. Fale com o suporte.', { code: 'ACCOUNT_DISABLED' });
        }
        if (!PasswordHelper.verifyPassword(password, user.senha_hash)) {
            throw AppError.unauthorized('E-mail ou senha incorretos.', { code: 'INVALID_CREDENTIALS' });
        }

        await UserModel.touchLogin(user.id, db);
        return this.issueTokens(user, context, db);
    }

    /**
     * Renova o access token a partir do refresh token (rotação).
     */
    static async refresh({ refreshToken }, context = {}, db) {
        if (!refreshToken) {
            throw AppError.unauthorized('Sessão não encontrada.', { code: 'REFRESH_MISSING' });
        }

        const decoded = JwtHelper.verifyRefreshToken(refreshToken);
        if (!decoded) {
            throw AppError.unauthorized('Sessão expirada. Entre novamente.', { code: 'REFRESH_INVALID' });
        }

        const session = await SessionModel.findActiveByToken(refreshToken, db);
        if (!session) {
            throw AppError.unauthorized('Sessão expirada. Entre novamente.', { code: 'REFRESH_REVOKED' });
        }

        const user = await UserModel.findById(session.usuario_id, db);
        if (!user || !user.ativo) {
            throw AppError.forbidden('Conta indisponível.', { code: 'ACCOUNT_DISABLED' });
        }

        await SessionModel.revokeByToken(refreshToken, db);
        return this.issueTokens(user, context, db);
    }

    static async logout({ refreshToken }, db) {
        if (refreshToken) {
            await SessionModel.revokeByToken(refreshToken, db);
        }
        return { loggedOut: true };
    }

    /**
     * Cria (ou atualiza) o usuário quando o pagamento é aprovado.
     * Idempotente: pode ser chamado pelo checkout e pelo webhook.
     */
    static async ensureUserForOrder({ nome, email, role = 'aluno' }, db) {
        const normalizedEmail = normalizeEmail(email);
        if (!normalizedEmail) throw AppError.badRequest('E-mail obrigatório.', { code: 'EMAIL_REQUIRED' });

        const existing = await UserModel.findByEmail(normalizedEmail, db);
        if (existing) return existing;

        const temporaryPassword = PasswordHelper.generateTemporaryPassword();
        const senhaHash = await PasswordHelper.hashPassword(temporaryPassword);
        const id = await UserModel.create({
            nome: nome || normalizedEmail.split('@')[0],
            email: normalizedEmail,
            senha_hash: senhaHash,
            role
        }, db);

        logger.info({ usuarioId: id }, '[AUTH] Conta criada a partir de compra');
        const created = await UserModel.findById(id, db);

        // A senha temporária é devolvida apenas no momento da criação para envio por e-mail.
        return { ...created, temporaryPassword };
    }

    /**
     * Define a senha (primeiro acesso ou redefinição).
     */
    static async setPassword(usuarioId, newPassword, db) {
        const strength = PasswordHelper.validateStrength(newPassword);
        if (!strength.ok) {
            throw AppError.unprocessable(strength.message, { code: 'WEAK_PASSWORD' });
        }
        const hash = await PasswordHelper.hashPassword(newPassword);
        await UserModel.updatePassword(usuarioId, hash, db);
        await SessionModel.revokeAllForUser(usuarioId, db);
        return { updated: true };
    }

    static async changePassword({ usuarioId, currentPassword, newPassword }, db) {
        const user = await UserModel.findByEmail((await UserModel.findById(usuarioId, db))?.email, db);
        if (!user || !user.senha_hash) {
            throw AppError.badRequest('Conta sem senha cadastrada.', { code: 'NO_PASSWORD' });
        }
        if (!PasswordHelper.verifyPassword(currentPassword, user.senha_hash)) {
            throw AppError.unauthorized('Senha atual incorreta.', { code: 'WRONG_PASSWORD' });
        }
        return this.setPassword(usuarioId, newPassword, db);
    }

    /**
     * Gera um token de redefinição de senha (uso único, validade de 1 hora).
     * O envio por e-mail é responsabilidade de um serviço externo.
     */
    static generatePasswordResetToken(usuarioId) {
        const secret = process.env.JWT_SECRET;
        if (!secret) throw AppError.internal('Configuração de segurança incompleta.');
        const nonce = crypto.randomBytes(8).toString('hex');
        return require('jsonwebtoken').sign(
            { sub: String(usuarioId), kind: 'reset', nonce },
            secret,
            { expiresIn: '1h' }
        );
    }

    static verifyPasswordResetToken(token) {
        try {
            const decoded = require('jsonwebtoken').verify(token, process.env.JWT_SECRET);
            return decoded?.kind === 'reset' ? decoded : null;
        } catch {
            return null;
        }
    }

    /**
     * Confere se um token de redefinição ainda pode ser usado.
     *
     * O link tem validade de 1 hora, mas antes continuava funcionando depois de
     * já ter sido usado — quem tivesse acesso ao e-mail (ou ao histórico do
     * navegador) podia trocar a senha de novo. Agora cada link serve uma única
     * vez: `iat` anterior à última troca de senha é recusado.
     */
    static async validarTokenDeReset(token, db) {
        const decoded = this.verifyPasswordResetToken(token);
        if (!decoded) return null;

        const atualizadoEm = await UserModel.getSenhaAtualizadaEm(Number(decoded.sub), db);
        if (atualizadoEm) {
            const emitidoEm = Number(decoded.iat) * 1000;
            const trocaEm = new Date(atualizadoEm).getTime();
            // O JWT tem precisão de segundos: qualquer token emitido antes
            // (ou no mesmo segundo) da última troca já foi consumido.
            if (Number.isFinite(trocaEm) && emitidoEm <= trocaEm) {
                return null;
            }
        }

        return decoded;
    }

    /**
     * Vincula a conta Mercado Pago ao usuário e faz login.
     */
    static async loginWithMercadoPago({ mpUser, tokenData, fallbackEmail = null }, context = {}, db) {
        const email = normalizeEmail(mpUser?.email || fallbackEmail);
        const mpUserId = tokenData?.userId || mpUser?.id || null;

        let user = await UserModel.findByMercadoPagoId(mpUserId, db);

        if (!user && email) {
            user = await UserModel.findByEmail(email, db);
        }

        if (!user) {
            if (!email) {
                throw AppError.unprocessable(
                    'Sua conta Mercado Pago não tem e-mail público. Cadastre-se com e-mail e senha.',
                    { code: 'MP_EMAIL_UNAVAILABLE' }
                );
            }
            const nome = [mpUser?.first_name, mpUser?.last_name].filter(Boolean).join(' ') || email.split('@')[0];
            const id = await UserModel.create({ nome, email, senha_hash: null, role: 'aluno' }, db);
            user = await UserModel.findById(id, db);
            logger.info({ usuarioId: id }, '[AUTH] Conta criada via Mercado Pago');
        }

        const expiresAt = tokenData?.expiresIn
            ? new Date(Date.now() + Number(tokenData.expiresIn) * 1000)
            : null;

        await UserModel.linkMercadoPago(user.id, {
            mpUserId: mpUserId ? String(mpUserId) : null,
            mpAccessToken: tokenData?.accessToken || null,
            mpRefreshToken: tokenData?.refreshToken || null,
            mpTokenExpiresAt: expiresAt
        }, db);

        await UserModel.touchLogin(user.id, db);
        const tokens = await this.issueTokens(user, context, db);
        return { ...tokens, linked: { mercadoPago: true } };
    }

    /**
     * Verifica se um e-mail já possui pedido aprovado (para ativar a conta sem senha).
     */
    static async hasApprovedOrder(email, db) {
        try {
            const order = await OrderModel.findApprovedByEmail(normalizeEmail(email));
            return Boolean(order);
        } catch (error) {
            logger.warn({ err: error?.message }, '[AUTH] Falha ao consultar pedidos aprovados');
            return false;
        }
    }

    static getCookieOptions() {
        return {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: REFRESH_MAX_AGE_MS
        };
    }
}

AuthService.REFRESH_COOKIE_NAME = REFRESH_COOKIE_NAME;
AuthService.REFRESH_MAX_AGE_MS = REFRESH_MAX_AGE_MS;

module.exports = { AuthService };
