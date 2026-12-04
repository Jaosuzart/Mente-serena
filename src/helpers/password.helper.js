const crypto = require('crypto');

const SCRYPT_KEYLEN = 64;

class PasswordHelper {
    /**
     * Gera hash `salt:hash` usando scrypt com salt aleatório.
     * @param {string} password
     * @returns {Promise<string>}
     */
    static async hashPassword(password) {
        if (!password || typeof password !== 'string') {
            throw new Error('Senha inválida para hashing.');
        }
        const salt = crypto.randomBytes(16).toString('hex');
        const derivedKey = await new Promise((resolve, reject) => {
            crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, key) => {
                if (err) reject(err);
                else resolve(key);
            });
        });
        return `${salt}:${derivedKey.toString('hex')}`;
    }

    /**
     * Versão síncrona (mantida para compatibilidade).
     * @param {string} password
     * @returns {string}
     */
    static hashPasswordSync(password) {
        if (!password || typeof password !== 'string') {
            throw new Error('Senha inválida para hashing.');
        }
        const salt = crypto.randomBytes(16).toString('hex');
        const derivedKey = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
        return `${salt}:${derivedKey.toString('hex')}`;
    }

    /**
     * Compara a senha com o hash salvo em tempo constante.
     * @param {string} password
     * @param {string} storedHash
     * @returns {boolean}
     */
    static verifyPassword(password, storedHash) {
        if (!password || !storedHash || typeof storedHash !== 'string') {
            return false;
        }
        const [salt, key] = storedHash.split(':');
        if (!salt || !key) return false;

        const keyBuffer = Buffer.from(key, 'hex');
        const derivedKey = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);

        if (keyBuffer.length !== derivedKey.length) return false;
        return crypto.timingSafeEqual(keyBuffer, derivedKey);
    }

    /**
     * Requisitos mínimos de senha.
     * @param {string} password
     * @returns {{ ok: boolean, message?: string }}
     */
    static validateStrength(password) {
        if (typeof password !== 'string' || password.length < 8) {
            return { ok: false, message: 'A senha precisa ter pelo menos 8 caracteres.' };
        }
        if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
            return { ok: false, message: 'A senha precisa conter letras e números.' };
        }
        return { ok: true };
    }

    /**
     * Gera senha temporária legível (para ativação de conta).
     * @returns {string}
     */
    static generateTemporaryPassword() {
        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
        let password = '';
        const bytes = crypto.randomBytes(12);
        for (let i = 0; i < 12; i += 1) {
            password += alphabet[bytes[i] % alphabet.length];
        }
        return `${password}9`;
    }
}

module.exports = PasswordHelper;
