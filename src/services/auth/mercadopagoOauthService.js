const crypto = require('crypto');
const mercadopago = require('mercadopago');
const { AppError } = require('../../errors/AppError');
const logger = require('../../config/logger');

/**
 * Integração com o OAuth do Mercado Pago ("Entrar com Mercado Pago").
 *
 * Fluxo:
 * 1. Frontend pede GET /api/v1/auth/mercadopago/start → recebe { url, state }.
 * 2. Usuário autoriza no Mercado Pago e volta para /auth/mercadopago/callback?code=...&state=...
 * 3. Backend troca o `code` por access_token usando MP_CLIENT_SECRET (nunca exposto ao navegador).
 *
 * Variáveis necessárias:
 * - MP_OAUTH_CLIENT_ID
 * - MP_OAUTH_CLIENT_SECRET
 * - MP_OAUTH_REDIRECT_URI (ex.: https://menteserena.life/auth/mercadopago/callback)
 */

const MP_AUTH_BASE = 'https://auth.mercadopago.com.br/authorization';

/**
 * Lê uma variável aceitando o nome novo (MP_OAUTH_*) e o legado (MP_*).
 * Assim a configuração existente continua válida sem renomear o .env.
 */
function envFirst(...names) {
    for (const name of names) {
        const value = process.env[name];
        if (value && value.trim()) return value.trim();
    }
    return '';
}

const getClientId = () => envFirst('MP_OAUTH_CLIENT_ID', 'MP_CLIENT_ID');
const getClientSecret = () => envFirst('MP_OAUTH_CLIENT_SECRET', 'MP_CLIENT_SECRET');
const getRedirectUri = () => envFirst('MP_OAUTH_REDIRECT_URI') ||
    `${envFirst('BACKEND_URL', 'APP_URL').replace(/\/$/, '')}/api/v1/auth/mercadopago/callback`;

function isConfigured() {
    return Boolean(getClientId() && getClientSecret() && getRedirectUri());
}

function assertConfigured() {
    if (!isConfigured()) {
        throw AppError.serviceUnavailable(
            'O login com Mercado Pago ainda não está configurado neste servidor.',
            { code: 'MP_OAUTH_NOT_CONFIGURED' }
        );
    }
}

/**
 * Gera o par `state` e o `code_verifier` (PKCE) e devolve a URL de autorização.
 * @param {{ redirectUri?: string, prompt?: string }} [options]
 */
function buildAuthorizationUrl({ redirectUri = null, prompt = 'select_account' } = {}) {
    assertConfigured();

    const state = crypto.randomBytes(24).toString('base64url');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
        .createHash('sha256')
        .update(codeVerifier)
        .digest('base64url');

    const url = new URL(MP_AUTH_BASE);
    url.searchParams.set('client_id', getClientId());
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('platform_id', 'mp');
    url.searchParams.set('redirect_uri', redirectUri || getRedirectUri());
    url.searchParams.set('state', state);
    url.searchParams.set('prompt', prompt);
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');

    return { url: url.toString(), state, codeVerifier };
}

/**
 * Troca o `code` devolvido pelo Mercado Pago por um access token.
 * @param {{ code: string }} params
 * @returns {Promise<{ accessToken: string, refreshToken: string|null, userId: string|number|null, expiresIn: number|null, publicKey: string|null }>}
 */
async function exchangeCodeForToken({ code }) {
    assertConfigured();

    if (!code || typeof code !== 'string') {
        throw AppError.badRequest('Código de autorização ausente.', { code: 'MP_CODE_MISSING' });
    }

    const client = new mercadopago.MercadoPagoConfig({
        accessToken: process.env.MP_ACCESS_TOKEN || 'unused-for-oauth'
    });

    try {
        const oauth = new mercadopago.OAuth(client);
        const result = await oauth.create({
            body: {
                client_id: getClientId(),
                client_secret: getClientSecret(),
                code,
                redirect_uri: getRedirectUri()
            }
        });

        return {
            accessToken: result.access_token || result.accessToken || null,
            refreshToken: result.refresh_token || null,
            userId: result.user_id || null,
            expiresIn: result.expires_in || null,
            publicKey: result.public_key || null
        };
    } catch (error) {
        const status = error?.status || error?.statusCode || 502;
        logger.error({ err: error?.message, status }, '[MP OAuth] Falha ao trocar código por token');
        throw new AppError(
            'Não foi possível concluir o login com Mercado Pago. Tente novamente.',
            status >= 400 && status < 500 ? 401 : 502,
            { code: 'MP_OAUTH_EXCHANGE_FAILED', cause: error }
        );
    }
}

/**
 * Consulta os dados públicos do usuário autenticado no Mercado Pago.
 * @param {string} accessToken
 */
async function fetchMercadoPagoUser(accessToken) {
    if (!accessToken) return null;
    try {
        const response = await fetch('https://api.mercadopago.com/users/me', {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(15000)
        });
        if (!response.ok) return null;
        return await response.json();
    } catch (error) {
        logger.warn({ err: error?.message }, '[MP OAuth] Não foi possível consultar /users/me');
        return null;
    }
}

module.exports = {
    buildAuthorizationUrl,
    exchangeCodeForToken,
    fetchMercadoPagoUser,
    isConfigured,
    getRedirectUri
};
