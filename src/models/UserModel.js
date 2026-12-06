const defaultDb = require('../config/database');

const INITIALIZED_POOLS = new WeakSet();

function normalizeEmail(email) {
    return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/**
 * Usuários da plataforma (aluno, instrutor, admin).
 * Estende a tabela `usuarios` original com campos de autenticação e vínculo Mercado Pago.
 */
class UserModel {
    /**
     * Garante as colunas novas em bancos já existentes (idempotente).
     * @param {*} [db]
     */
    static async ensureSchema(db = defaultDb) {
        if (INITIALIZED_POOLS.has(db)) return;

        await db.query(`CREATE TABLE IF NOT EXISTS usuarios (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nome VARCHAR(120) NOT NULL,
            email VARCHAR(254) UNIQUE NOT NULL,
            senha_hash VARCHAR(255) NULL,
            role ENUM('admin', 'instrutor', 'aluno') NOT NULL DEFAULT 'aluno',
            ativo BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_user_email (email),
            INDEX idx_user_role (role)
        )`);

        const [columns] = await db.query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios'`
        );
        const existing = new Set(columns.map(row => row.COLUMN_NAME || row.column_name));

        const additions = [
            ['email_verificado_em', 'TIMESTAMP NULL DEFAULT NULL'],
            ['mp_user_id', 'VARCHAR(64) NULL'],
            ['mp_access_token', 'TEXT NULL'],
            ['mp_refresh_token', 'TEXT NULL'],
            ['mp_token_expira_em', 'TIMESTAMP NULL DEFAULT NULL'],
            ['mp_conectado_em', 'TIMESTAMP NULL DEFAULT NULL'],
            ['ultimo_login_em', 'TIMESTAMP NULL DEFAULT NULL'],
            ['bio', 'TEXT NULL'],
            ['avatar_url', 'VARCHAR(255) NULL'],
            ['especialidades', 'VARCHAR(255) NULL'],
            ['senha_atualizada_em', 'TIMESTAMP NULL DEFAULT NULL']
        ];

        for (const [name, definition] of additions) {
            if (existing.has(name)) continue;
            await db.query(`ALTER TABLE usuarios ADD COLUMN ${name} ${definition}`);
        }

        const [indexes] = await db.query(
            `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios'`
        );
        const indexNames = new Set(indexes.map(row => row.INDEX_NAME || row.index_name));
        if (!indexNames.has('idx_user_mp_id')) {
            await db.query('CREATE INDEX idx_user_mp_id ON usuarios (mp_user_id)');
        }

        INITIALIZED_POOLS.add(db);
    }

    static async create({ nome, email, senha_hash = null, role = 'aluno', ativo = true }, db = defaultDb) {
        await this.ensureSchema(db);
        const [result] = await db.query(
            `INSERT INTO usuarios (nome, email, senha_hash, role, ativo) VALUES (?, ?, ?, ?, ?)`,
            [String(nome).trim(), normalizeEmail(email), senha_hash, role, ativo ? 1 : 0]
        );
        return result.insertId;
    }

    static async findByEmail(email, db = defaultDb) {
        await this.ensureSchema(db);
        const [rows] = await db.query(
            `SELECT id, nome, email, senha_hash, role, ativo, created_at, ultimo_login_em,
                    mp_user_id, avatar_url, bio, especialidades
             FROM usuarios WHERE email = ? LIMIT 1`,
            [normalizeEmail(email)]
        );
        return rows[0] || null;
    }

    static async findById(id, db = defaultDb) {
        await this.ensureSchema(db);
        const [rows] = await db.query(
            `SELECT id, nome, email, role, ativo, created_at, ultimo_login_em,
                    mp_user_id, avatar_url, bio, especialidades
             FROM usuarios WHERE id = ? LIMIT 1`,
            [id]
        );
        return rows[0] || null;
    }

    static async findByMercadoPagoId(mpUserId, db = defaultDb) {
        await this.ensureSchema(db);
        if (!mpUserId) return null;
        const [rows] = await db.query(
            `SELECT id, nome, email, senha_hash, role, ativo, mp_user_id
             FROM usuarios WHERE mp_user_id = ? LIMIT 1`,
            [String(mpUserId)]
        );
        return rows[0] || null;
    }

    static async findWithMercadoPago(email, db = defaultDb) {
        await this.ensureSchema(db);
        const [rows] = await db.query(
            `SELECT id, nome, email, role, ativo, mp_user_id, mp_refresh_token, mp_token_expira_em
             FROM usuarios WHERE email = ? LIMIT 1`,
            [normalizeEmail(email)]
        );
        return rows[0] || null;
    }

    static async updatePassword(usuarioId, senha_hash, db = defaultDb) {
        await this.ensureSchema(db);
        const [result] = await db.query(
            'UPDATE usuarios SET senha_hash = ?, senha_atualizada_em = UTC_TIMESTAMP() WHERE id = ?',
            [senha_hash, usuarioId]
        );
        return result.affectedRows > 0;
    }

    /**
     * Momento da última troca de senha, usado para invalidar links de
     * redefinição já utilizados.
     */
    static async getSenhaAtualizadaEm(usuarioId, db = defaultDb) {
        await this.ensureSchema(db);
        const [rows] = await db.query(
            'SELECT senha_atualizada_em FROM usuarios WHERE id = ? LIMIT 1',
            [usuarioId]
        );
        return rows[0]?.senha_atualizada_em || null;
    }

    static async touchLogin(usuarioId, db = defaultDb) {
        await this.ensureSchema(db);
        await db.query('UPDATE usuarios SET ultimo_login_em = UTC_TIMESTAMP() WHERE id = ?', [usuarioId]);
    }

    /**
     * Vincula (ou atualiza) a conta do Mercado Pago ao usuário.
     */
    static async linkMercadoPago(usuarioId, {
        mpUserId = null,
        mpAccessToken = null,
        mpRefreshToken = null,
        mpTokenExpiresAt = null
    } = {}, db = defaultDb) {
        await this.ensureSchema(db);
        await db.query(
            `UPDATE usuarios
             SET mp_user_id = COALESCE(?, mp_user_id),
                 mp_access_token = COALESCE(?, mp_access_token),
                 mp_refresh_token = COALESCE(?, mp_refresh_token),
                 mp_token_expira_em = COALESCE(?, mp_token_expira_em),
                 mp_conectado_em = UTC_TIMESTAMP()
             WHERE id = ?`,
            [mpUserId, mpAccessToken, mpRefreshToken, mpTokenExpiresAt, usuarioId]
        );
        return this.findById(usuarioId, db);
    }

    static async updateProfile(usuarioId, { nome, bio, avatarUrl, especialidades } = {}, db = defaultDb) {
        await this.ensureSchema(db);
        await db.query(
            `UPDATE usuarios SET
                nome = COALESCE(?, nome),
                bio = COALESCE(?, bio),
                avatar_url = COALESCE(?, avatar_url),
                especialidades = COALESCE(?, especialidades)
             WHERE id = ?`,
            [nome || null, bio || null, avatarUrl || null, especialidades || null, usuarioId]
        );
        return this.findById(usuarioId, db);
    }

    static async updateRole(usuarioId, role, db = defaultDb) {
        await this.ensureSchema(db);
        const allowed = ['admin', 'instrutor', 'aluno'];
        if (!allowed.includes(role)) throw new Error('Papel inválido.');
        const [result] = await db.query('UPDATE usuarios SET role = ? WHERE id = ?', [role, usuarioId]);
        return result.affectedRows > 0;
    }

    static async listInstructors(db = defaultDb) {
        await this.ensureSchema(db);
        const [rows] = await db.query(
            `SELECT id, nome, email, role, created_at, avatar_url, bio, especialidades
             FROM usuarios
             WHERE role IN ('instrutor', 'admin') AND ativo = TRUE
             ORDER BY nome ASC`
        );
        return rows;
    }

    static async listAll(db = defaultDb) {
        await this.ensureSchema(db);
        const [rows] = await db.query(
            `SELECT id, nome, email, role, ativo, created_at, ultimo_login_em
             FROM usuarios ORDER BY created_at DESC LIMIT 500`
        );
        return rows;
    }

    static async countByRole(role, db = defaultDb) {
        await this.ensureSchema(db);
        const [rows] = await db.query(
            'SELECT COUNT(*) AS total FROM usuarios WHERE role = ? AND ativo = TRUE',
            [role]
        );
        return Number(rows[0]?.total || 0);
    }
}

UserModel.normalizeEmail = normalizeEmail;

module.exports = UserModel;
