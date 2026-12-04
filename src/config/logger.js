/**
 * Logger único da aplicação (pino).
 * Em desenvolvimento imprime texto legível; em produção, JSON para agregadores.
 * Nunca registre tokens, senhas ou dados de cartão.
 */
const pino = require('pino');

const level = process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug');

const logger = pino({
    level,
    base: { service: 'mente-serena' },
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-admin-token"]',
            'password',
            'senha',
            'senha_hash',
            'token',
            'accessToken',
            'MP_ACCESS_TOKEN',
            'JWT_SECRET'
        ],
        censor: '[REDACTED]'
    },
    transport: process.env.NODE_ENV === 'production'
        ? undefined
        : { target: 'pino/file', options: { destination: 1 } }
});

module.exports = logger;
