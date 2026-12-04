const crypto = require('crypto');
const defaultDb = require('../config/database');

const INITIALIZED_POOLS = new WeakSet();

function hashToken(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Sessões de usuário (refresh tokens rotativos).
 * Guardamos apenas o hash do refresh token — nunca o token em claro.
 */
class SessionModel {
    static async ensureTables(db = defaultDb) {
        if (INITIALIZED_POOLS.has(db)) return;
        await db.query(`CREATE TABLE IF NOT EXISTS sessoes (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            usuario_id INT NOT NULL,
            refresh_token_hash CHAR(64) NOT NULL,
            user_agent VARCHAR(255),
            ip VARCHAR(45),
            expira_em DATETIME NOT NULL,
            revogada_em DATETIME NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uk_sessoes_refresh (refresh_token_hash),
            INDEX idx_sessoes_usuario (usuario_id),
            INDEX idx_sessoes_expira (expira_em)
        )`);
        INITIALIZED_POOLS.add(db);
    }

    /**
     * @param {{ usuarioId: number, refreshToken: string, expiresAt: Date, userAgent?: string, ip?: string }} data
     * @param {*} [db]
     */
    static async create({ usuarioId, refreshToken, expiresAt, userAgent = null, ip = null }, db = defaultDb) {
        await this.ensureTables(db);
        const [result] = await db.query(
            `INSERT INTO sessoes (usuario_id, refresh_token_hash, user_agent, ip, expira_em)
             VALUES (?, ?, ?, ?, ?)`,
            [usuarioId, hashToken(refreshToken), (userAgent || '').slice(0, 255) || null, ip, expiresAt]
        );
        return result.insertId;
    }

    /**
     * @param {string} refreshToken
     * @param {*} [db]
     */
    static async findActiveByToken(refreshToken, db = defaultDb) {
        await this.ensureTables(db);
        const [rows] = await db.query(
            `SELECT * FROM sessoes
             WHERE refresh_token_hash = ?
               AND revogada_em IS NULL
               AND expira_em > UTC_TIMESTAMP()
             LIMIT 1`,
            [hashToken(refreshToken)]
        );
        return rows[0] || null;
    }

    static async revokeByToken(refreshToken, db = defaultDb) {
        await this.ensureTables(db);
        const [result] = await db.query(
            `UPDATE sessoes SET revogada_em = UTC_TIMESTAMP()
             WHERE refresh_token_hash = ? AND revogada_em IS NULL`,
            [hashToken(refreshToken)]
        );
        return result.affectedRows > 0;
    }

    static async revokeAllForUser(usuarioId, db = defaultDb) {
        await this.ensureTables(db);
        const [result] = await db.query(
            `UPDATE sessoes SET revogada_em = UTC_TIMESTAMP()
             WHERE usuario_id = ? AND revogada_em IS NULL`,
            [usuarioId]
        );
        return result.affectedRows;
    }

    static async deleteExpired(db = defaultDb) {
        await this.ensureTables(db);
        const [result] = await db.query('DELETE FROM sessoes WHERE expira_em < UTC_TIMESTAMP()');
        return result.affectedRows;
    }
}

SessionModel.hashToken = hashToken;

module.exports = SessionModel;
