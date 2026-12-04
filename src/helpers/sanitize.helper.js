/**
 * Sanitização e validação de entrada.
 * Diferença em relação à versão antiga: NÃO destrói caracteres válidos
 * (acentos de outros idiomas, emoji) — apenas remove marcação HTML e caracteres de controle.
 */

const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;

// Caracteres de controle (C0 e C1), exceto tabulação e quebra de linha.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
// Marcação HTML simples (<script>, <img>, tags de fechamento).
const HTML_TAGS = /<\/?[a-z][^>]*>/gi;

/**
 * Remove marcação HTML e caracteres de controle, preservando acentuação e emoji.
 * @param {unknown} value
 * @returns {string}
 */
function sanitizeText(value) {
    if (typeof value !== 'string') return '';
    return value
        .replace(CONTROL_CHARS, '')
        .replace(HTML_TAGS, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Mantém quebras de linha (útil para mensagens longas).
 * @param {unknown} value
 * @returns {string}
 */
function sanitizeMultiline(value) {
    if (typeof value !== 'string') return '';
    return value
        .replace(CONTROL_CHARS, '')
        .replace(HTML_TAGS, '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function normalizeEmail(value) {
    if (typeof value !== 'string') return '';
    return value.trim().toLowerCase();
}

function isValidEmail(value) {
    const email = normalizeEmail(value);
    return email.length > 0 && email.length <= 254 && EMAIL_REGEX.test(email);
}

function isValidName(value) {
    const name = sanitizeText(value);
    return name.length >= 3 && name.length <= 100;
}

/**
 * Compara dois segredos em tempo constante.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function safeCompare(a, b) {
    const crypto = require('crypto');
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = {
    sanitize,
    sanitizeText,
    sanitizeMultiline,
    normalizeEmail,
    isValidEmail,
    isValidName,
    safeCompare,
    EMAIL_REGEX
};

/** Compatibilidade com o nome antigo. */
function sanitize(value) {
    return sanitizeText(value);
}
