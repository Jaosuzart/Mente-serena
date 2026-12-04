const jwt = require('jsonwebtoken');

const ACCESS_TOKEN_TTL = '30m';
const REFRESH_TOKEN_TTL = '30d';

function getSecret(kind) {
    const secret = kind === 'refresh'
        ? (process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET)
        : process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET não está configurado no ambiente.');
    }
    return secret;
}

/**
 * Helper para emissão e validação de tokens JWT.
 * Nunca inclua dados sensíveis (senha, token do Mercado Pago) no payload.
 */
class JwtHelper {
    /**
     * @param {Object} payload
     * @param {string} expiresIn
     * @returns {string}
     */
    static generateToken(payload, expiresIn = ACCESS_TOKEN_TTL) {
        return jwt.sign(payload, getSecret('access'), { expiresIn });
    }

    /**
     * @param {Object} payload
     * @param {string} expiresIn
     * @returns {string}
     */
    static generateRefreshToken(payload, expiresIn = REFRESH_TOKEN_TTL) {
        return jwt.sign({ ...payload, kind: 'refresh' }, getSecret('refresh'), { expiresIn });
    }

    /**
     * @param {string} token
     * @returns {Object|null}
     */
    static verifyToken(token) {
        try {
            return jwt.verify(token, getSecret('access'));
        } catch (error) {
            console.warn('[JWT] Token inválido ou expirado:', error.message);
            return null;
        }
    }

    /**
     * @param {string} token
     * @returns {Object|null}
     */
    static verifyRefreshToken(token) {
        try {
            const decoded = jwt.verify(token, getSecret('refresh'));
            return decoded?.kind === 'refresh' ? decoded : null;
        } catch (error) {
            console.warn('[JWT] Refresh token inválido ou expirado:', error.message);
            return null;
        }
    }
}

JwtHelper.ACCESS_TOKEN_TTL = ACCESS_TOKEN_TTL;
JwtHelper.REFRESH_TOKEN_TTL = REFRESH_TOKEN_TTL;

module.exports = JwtHelper;
