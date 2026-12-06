const { AuthService } = require('../services/auth/authService');
const mercadoPagoOauth = require('../services/auth/mercadopagoOauthService');
const ResponseHelper = require('../helpers/response.helper');
const { AppError } = require('../errors/AppError');
const { sanitizeText, isValidEmail, normalizeEmail } = require('../helpers/sanitize.helper');

const STATE_COOKIE = 'ms_mp_state';
const VERIFIER_COOKIE = 'ms_mp_verifier';
const OAUTH_COOKIE_MAX_AGE = 10 * 60 * 1000;

function cookieOptions(maxAge) {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge
    };
}

class AuthController {
    static async login(req, res, next) {
        try {
            const { email, password } = req.body || {};
            const result = await AuthService.login(
                { email, password },
                { userAgent: req.get('user-agent'), ip: req.ip }
            );
            res.cookie(AuthService.REFRESH_COOKIE_NAME, result.refreshToken, AuthService.getCookieOptions());
            return ResponseHelper.success(res, {
                accessToken: result.accessToken,
                expiresIn: result.expiresIn,
                user: result.user,
                subscription: result.subscription
            }, 'Login realizado com sucesso.');
        } catch (error) {
            return next(error);
        }
    }

    static async refresh(req, res, next) {
        try {
            const cookieToken = req.cookies?.[AuthService.REFRESH_COOKIE_NAME];
            const bodyToken = req.body?.refreshToken;
            const refreshToken = cookieToken || bodyToken;

            const result = await AuthService.refresh(
                { refreshToken },
                { userAgent: req.get('user-agent'), ip: req.ip }
            );
            res.cookie(AuthService.REFRESH_COOKIE_NAME, result.refreshToken, AuthService.getCookieOptions());
            return ResponseHelper.success(res, {
                accessToken: result.accessToken,
                expiresIn: result.expiresIn,
                user: result.user,
                subscription: result.subscription
            }, 'Sessão renovada.');
        } catch (error) {
            res.clearCookie(AuthService.REFRESH_COOKIE_NAME, { path: '/' });
            return next(error);
        }
    }

    static async logout(req, res, next) {
        try {
            const cookieToken = req.cookies?.[AuthService.REFRESH_COOKIE_NAME];
            await AuthService.logout({ refreshToken: cookieToken || req.body?.refreshToken });
            res.clearCookie(AuthService.REFRESH_COOKIE_NAME, { path: '/' });
            return ResponseHelper.success(res, { loggedOut: true }, 'Você saiu da sua conta.');
        } catch (error) {
            return next(error);
        }
    }

    static async me(req, res, next) {
        try {
            return ResponseHelper.success(res, { user: req.user });
        } catch (error) {
            return next(error);
        }
    }

    static async changePassword(req, res, next) {
        try {
            const { currentPassword, newPassword } = req.body || {};
            await AuthService.changePassword({
                usuarioId: Number(req.user.id),
                currentPassword,
                newPassword
            });
            res.clearCookie(AuthService.REFRESH_COOKIE_NAME, { path: '/' });
            return ResponseHelper.success(res, { updated: true }, 'Senha alterada. Entre novamente.');
        } catch (error) {
            return next(error);
        }
    }

    static async forgotPassword(req, res, next) {
        try {
            const email = normalizeEmail(req.body?.email);
            if (!isValidEmail(email)) {
                throw AppError.unprocessable('Informe um e-mail válido.', { code: 'INVALID_EMAIL' });
            }

            const user = await require('../models/UserModel').findByEmail(email);
            let resetUrl = null;

            // Resposta sempre igual, para não revelar se o e-mail existe.
            if (user) {
                const token = AuthService.generatePasswordResetToken(user.id);
                const base = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
                resetUrl = `${base}/login.html?reset=${encodeURIComponent(token)}`;
                // Em desenvolvimento devolvemos o link para facilitar o teste manual.
                if (process.env.NODE_ENV !== 'production') {
                    return ResponseHelper.success(
                        res,
                        { sent: true, devResetUrl: resetUrl },
                        'Se o e-mail existir, enviaremos as instruções de redefinição.'
                    );
                }
            }

            return ResponseHelper.success(
                res,
                { sent: true },
                'Se o e-mail existir, enviaremos as instruções de redefinição.'
            );
        } catch (error) {
            return next(error);
        }
    }

    static async resetPassword(req, res, next) {
        try {
            const { token, password } = req.body || {};
            // Valida assinatura, validade de 1 hora E se o link já foi usado.
            const decoded = await AuthService.validarTokenDeReset(token);
            if (!decoded) {
                throw AppError.badRequest(
                    'Link de redefinição inválido, expirado ou já utilizado.',
                    { code: 'RESET_INVALID' }
                );
            }
            await AuthService.setPassword(Number(decoded.sub), password);
            return ResponseHelper.success(res, { updated: true }, 'Senha redefinida. Faça login novamente.');
        } catch (error) {
            return next(error);
        }
    }

    static async register(req, res, next) {
        try {
            const nome = sanitizeText(req.body?.nome);
            const email = normalizeEmail(req.body?.email);
            const password = req.body?.password;

            if (!nome || nome.length < 3) {
                throw AppError.unprocessable('Informe seu nome completo.', { code: 'INVALID_NAME' });
            }
            if (!isValidEmail(email)) {
                throw AppError.unprocessable('Informe um e-mail válido.', { code: 'INVALID_EMAIL' });
            }

            const UserModel = require('../models/UserModel');
            const PasswordHelper = require('../helpers/password.helper');

            const strength = PasswordHelper.validateStrength(password);
            if (!strength.ok) {
                throw AppError.unprocessable(strength.message, { code: 'WEAK_PASSWORD' });
            }

            const existing = await UserModel.findByEmail(email);
            if (existing) {
                throw AppError.conflict('Já existe uma conta com este e-mail.', { code: 'EMAIL_IN_USE' });
            }

            const senhaHash = await PasswordHelper.hashPassword(password);
            const id = await UserModel.create({ nome, email, senha_hash: senhaHash, role: 'aluno' });
            const user = await UserModel.findById(id);

            const result = await AuthService.issueTokens(
                user,
                { userAgent: req.get('user-agent'), ip: req.ip }
            );
            res.cookie(AuthService.REFRESH_COOKIE_NAME, result.refreshToken, AuthService.getCookieOptions());
            return ResponseHelper.success(res, {
                accessToken: result.accessToken,
                expiresIn: result.expiresIn,
                user: result.user
            }, 'Conta criada com sucesso.', 201);
        } catch (error) {
            return next(error);
        }
    }

    /**
     * Passo 1 do login com Mercado Pago: devolve a URL de autorização.
     */
    static async startMercadoPagoLogin(req, res, next) {
        try {
            const { url, state, codeVerifier } = mercadoPagoOauth.buildAuthorizationUrl();
            res.cookie(STATE_COOKIE, state, cookieOptions(OAUTH_COOKIE_MAX_AGE));
            res.cookie(VERIFIER_COOKIE, codeVerifier, cookieOptions(OAUTH_COOKIE_MAX_AGE));
            return ResponseHelper.success(res, { url, configured: true }, 'Redirecione o usuário para a URL.');
        } catch (error) {
            return next(error);
        }
    }

    /**
     * Passo 2 do login com Mercado Pago: recebe o `code`, troca por token e cria a sessão.
     */
    static async handleMercadoPagoCallback(req, res) {
        const frontend = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
        const redirectWith = (params) => {
            const query = new URLSearchParams(params).toString();
            return res.redirect(`${frontend}/login.html?${query}`);
        };

        try {
            const { code, state, error: mpError } = req.query || {};

            if (mpError) {
                logger.warn({ mpError }, '[MP OAuth] Usuário cancelou ou negou o acesso');
                return redirectWith({ erro: 'acesso_negado' });
            }

            const expectedState = req.cookies?.[STATE_COOKIE];
            if (!state || !expectedState || state !== expectedState) {
                logger.warn('[MP OAuth] State inválido no callback');
                return redirectWith({ erro: 'state_invalido' });
            }

            res.clearCookie(STATE_COOKIE, { path: '/' });
            res.clearCookie(VERIFIER_COOKIE, { path: '/' });

            const tokenData = await mercadoPagoOauth.exchangeCodeForToken({ code });
            if (!tokenData?.accessToken) {
                return redirectWith({ erro: 'token_invalido' });
            }

            const mpUser = await mercadoPagoOauth.fetchMercadoPagoUser(tokenData.accessToken);
            const result = await AuthService.loginWithMercadoPago(
                { mpUser, tokenData },
                { userAgent: req.get('user-agent'), ip: req.ip }
            );

            res.cookie(AuthService.REFRESH_COOKIE_NAME, result.refreshToken, AuthService.getCookieOptions());
            return redirectWith({ login: 'ok' });
        } catch (error) {
            logger.error({ err: error?.message }, '[MP OAuth] Falha no callback');
            return redirectWith({ erro: 'falha_login' });
        }
    }

    static async mercadoPagoStatus(req, res, next) {
        try {
            const UserModel = require('../models/UserModel');
            const user = await UserModel.findWithMercadoPago(req.user.email);
            return ResponseHelper.success(res, {
                configured: mercadoPagoOauth.isConfigured(),
                linked: Boolean(user?.mp_user_id),
                mpUserId: user?.mp_user_id || null,
                tokenExpiresAt: user?.mp_token_expira_em || null
            });
        } catch (error) {
            return next(error);
        }
    }
}

module.exports = AuthController;
