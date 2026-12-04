const defaultDb = require('../config/database');

const INITIALIZED_POOLS = new WeakSet();

function normalizeEmail(email) {
    return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function parseBonusList(raw) {
    if (Array.isArray(raw)) return raw.map(Number).filter(Number.isInteger);
    if (typeof raw !== 'string' || !raw.trim()) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isInteger) : [];
    } catch {
        return [];
    }
}

class SubscriptionModel {
    static async ensureTables(db = defaultDb) {
        if (INITIALIZED_POOLS.has(db)) return;

        await db.query(`CREATE TABLE IF NOT EXISTS assinaturas (
            id INT AUTO_INCREMENT PRIMARY KEY,
            subscription_code VARCHAR(64) NOT NULL,
            order_id VARCHAR(100) NOT NULL,
            mp_preapproval_id VARCHAR(100),
            mp_payment_id VARCHAR(100),
            nome VARCHAR(120) NOT NULL,
            email VARCHAR(254) NOT NULL,
            plano VARCHAR(50) NOT NULL,
            status VARCHAR(30) NOT NULL DEFAULT 'pendente',
            valor_mensal DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
            cupom_aplicado VARCHAR(50),
            desconto_percentual INT DEFAULT 0,
            inicio_em TIMESTAMP NULL DEFAULT NULL,
            proximo_vencimento_em TIMESTAMP NULL DEFAULT NULL,
            adiantamento_habilitado BOOLEAN NOT NULL DEFAULT FALSE,
            aulas_iniciais_liberadas INT NOT NULL DEFAULT 20,
            modulos_bonus_adiantados TEXT,
            assinatura_digital_hash VARCHAR(64) NOT NULL,
            assinado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uk_assinaturas_order_id (order_id),
            UNIQUE KEY uk_assinaturas_code (subscription_code),
            INDEX idx_assinaturas_email (email),
            INDEX idx_assinaturas_preapproval (mp_preapproval_id),
            INDEX idx_assinaturas_status (status)
        )`);

        await db.query(`CREATE TABLE IF NOT EXISTS adiantamentos_aulas (
            id INT AUTO_INCREMENT PRIMARY KEY,
            subscription_id INT NOT NULL,
            order_id VARCHAR(100) NOT NULL,
            email VARCHAR(254) NOT NULL,
            modulo_id INT NOT NULL,
            tipo VARCHAR(40) NOT NULL DEFAULT 'pagamento_avulso',
            valor_pago DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
            mp_preference_id VARCHAR(100),
            mp_payment_id VARCHAR(100),
            status VARCHAR(30) NOT NULL DEFAULT 'pendente',
            liberado_em TIMESTAMP NULL DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uk_adiantamento_order_modulo (order_id, modulo_id),
            INDEX idx_adiantamento_sub (subscription_id),
            INDEX idx_adiantamento_email (email),
            INDEX idx_adiantamento_order (order_id)
        )`);

        await db.query(`CREATE TABLE IF NOT EXISTS assinatura_cobrancas (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            subscription_id INT NOT NULL,
            order_id VARCHAR(100) NOT NULL,
            mp_authorized_payment_id VARCHAR(100) NOT NULL,
            mp_payment_id VARCHAR(100),
            status VARCHAR(40) NOT NULL,
            status_detail VARCHAR(100),
            valor DECIMAL(10, 2),
            moeda CHAR(3),
            debit_date DATETIME NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uk_assinatura_cobrancas_authorized_id (mp_authorized_payment_id),
            INDEX idx_assinatura_cobrancas_subscription (subscription_id),
            INDEX idx_assinatura_cobrancas_order (order_id),
            INDEX idx_assinatura_cobrancas_status (status)
        )`);

        INITIALIZED_POOLS.add(db);
    }

    static hydrateRow(row) {
        if (!row) return null;
        return {
            ...row,
            adiantamento_habilitado: Boolean(row.adiantamento_habilitado),
            aulas_iniciais_liberadas: Number(row.aulas_iniciais_liberadas || 20),
            modulos_bonus_adiantados: parseBonusList(row.modulos_bonus_adiantados)
        };
    }

    static async upsertFromOrder(data, db = defaultDb) {
        await this.ensureTables(db);
        const {
            subscription_code,
            order_id,
            mp_preapproval_id = null,
            mp_payment_id = null,
            nome,
            email,
            plano,
            status = 'pendente',
            valor_mensal = 0,
            cupom_aplicado = null,
            desconto_percentual = 0,
            inicio_em = null,
            proximo_vencimento_em = null,
            adiantamento_habilitado = false,
            aulas_iniciais_liberadas = 20,
            modulos_bonus_adiantados = [],
            assinatura_digital_hash
        } = data;

        const bonusJson = JSON.stringify(parseBonusList(modulos_bonus_adiantados));
        await db.query(
            `INSERT INTO assinaturas (
                subscription_code, order_id, mp_preapproval_id, mp_payment_id,
                nome, email, plano, status, valor_mensal, cupom_aplicado,
                desconto_percentual, inicio_em, proximo_vencimento_em,
                adiantamento_habilitado, aulas_iniciais_liberadas,
                modulos_bonus_adiantados, assinatura_digital_hash
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                mp_preapproval_id = COALESCE(VALUES(mp_preapproval_id), mp_preapproval_id),
                mp_payment_id = COALESCE(VALUES(mp_payment_id), mp_payment_id),
                status = VALUES(status),
                inicio_em = COALESCE(inicio_em, VALUES(inicio_em)),
                proximo_vencimento_em = COALESCE(VALUES(proximo_vencimento_em), proximo_vencimento_em),
                adiantamento_habilitado = GREATEST(adiantamento_habilitado, VALUES(adiantamento_habilitado)),
                modulos_bonus_adiantados = VALUES(modulos_bonus_adiantados)`,
            [
                subscription_code,
                order_id,
                mp_preapproval_id,
                mp_payment_id,
                typeof nome === 'string' ? nome.trim() : 'Assinante',
                normalizeEmail(email),
                plano,
                status,
                Number(valor_mensal || 0),
                cupom_aplicado,
                Number(desconto_percentual || 0),
                inicio_em,
                proximo_vencimento_em,
                adiantamento_habilitado ? 1 : 0,
                Number(aulas_iniciais_liberadas || 20),
                bonusJson,
                assinatura_digital_hash
            ]
        );

        return this.findByOrderId(order_id, db);
    }

    static async findByOrderId(orderId, db = defaultDb) {
        await this.ensureTables(db);
        const [rows] = await db.query(
            `SELECT * FROM assinaturas WHERE order_id = ? LIMIT 1`,
            [orderId]
        );
        return this.hydrateRow(rows[0] || null);
    }

    static async findByPreapprovalId(preapprovalId, db = defaultDb) {
        await this.ensureTables(db);
        const [rows] = await db.query(
            `SELECT * FROM assinaturas WHERE mp_preapproval_id = ? LIMIT 1`,
            [preapprovalId]
        );
        return this.hydrateRow(rows[0] || null);
    }

    static async findByOrderOrCode(identifier, db = defaultDb) {
        await this.ensureTables(db);
        if (identifier === null || identifier === undefined) return null;
        const clean = String(identifier).trim();
        if (!clean || clean.toLowerCase() === 'null' || clean.toLowerCase() === 'undefined') {
            return null;
        }
        const [rows] = await db.query(
            `SELECT * FROM assinaturas
             WHERE order_id = ?
                OR subscription_code = ?
             LIMIT 1`,
            [clean, clean.toUpperCase()]
        );
        return this.hydrateRow(rows[0] || null);
    }

    static async upsertAuthorizedPayment({
        subscriptionId,
        orderId,
        authorizedPaymentId,
        paymentId = null,
        status,
        statusDetail = null,
        amount = null,
        currency = null,
        debitDate = null
    }, db = defaultDb) {
        await this.ensureTables(db);
        const parsedDebitDate = debitDate ? new Date(debitDate) : null;
        if (parsedDebitDate && Number.isNaN(parsedDebitDate.getTime())) {
            throw new Error('Data de cobrança inválida.');
        }

        const [result] = await db.query(
            `INSERT INTO assinatura_cobrancas (
                subscription_id, order_id, mp_authorized_payment_id, mp_payment_id,
                status, status_detail, valor, moeda, debit_date
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                mp_payment_id = COALESCE(VALUES(mp_payment_id), mp_payment_id),
                status = VALUES(status),
                status_detail = VALUES(status_detail),
                valor = VALUES(valor),
                moeda = VALUES(moeda),
                debit_date = COALESCE(VALUES(debit_date), debit_date)`,
            [
                subscriptionId,
                orderId,
                String(authorizedPaymentId),
                paymentId ? String(paymentId) : null,
                status,
                statusDetail,
                amount === null ? null : Number(amount),
                currency,
                parsedDebitDate
            ]
        );

        return result.affectedRows > 0;
    }

    static async findByAnyIdentifier(identifier, db = defaultDb) {
        await this.ensureTables(db);
        if (identifier === null || identifier === undefined) return null;
        const clean = String(identifier).trim();
        if (!clean || clean.toLowerCase() === 'null' || clean.toLowerCase() === 'undefined') {
            return null;
        }
        const [rows] = await db.query(
            `SELECT * FROM assinaturas
             WHERE order_id = ?
                OR subscription_code = ?
                OR mp_preapproval_id = ?
                OR mp_payment_id = ?
             ORDER BY created_at DESC
             LIMIT 1`,
            [clean, clean.toUpperCase(), clean, clean]
        );
        return this.hydrateRow(rows[0] || null);
    }

    static async findLatestByEmail(email, db = defaultDb) {
        await this.ensureTables(db);
        const [rows] = await db.query(
            `SELECT * FROM assinaturas
             WHERE LOWER(TRIM(email)) = ?
             ORDER BY
                CASE status
                    WHEN 'ativa' THEN 1
                    WHEN 'trial' THEN 2
                    WHEN 'pendente' THEN 3
                    ELSE 4
                END ASC,
                created_at DESC
             LIMIT 1`,
            [normalizeEmail(email)]
        );
        return this.hydrateRow(rows[0] || null);
    }

    static async updateBonusModules(orderId, moduleIds, enableAdvance = true, db = defaultDb) {
        await this.ensureTables(db);
        const normalized = Array.from(new Set(parseBonusList(moduleIds))).sort((a, b) => a - b);
        const [result] = await db.query(
            `UPDATE assinaturas
             SET modulos_bonus_adiantados = ?,
                 adiantamento_habilitado = GREATEST(adiantamento_habilitado, ?)
             WHERE order_id = ?`,
            [JSON.stringify(normalized), enableAdvance ? 1 : 0, orderId]
        );
        return result.affectedRows > 0;
    }

    static async updateStatusByOrderId(orderId, { status, mpPreapprovalId = null, mpPaymentId = null, inicioEm = null, proximoVencimentoEm = null, modulosBonusAdiantados = null, adiantamentoHabilitado = null }, db = defaultDb) {
        await this.ensureTables(db);
        const bonusJson = modulosBonusAdiantados !== null
            ? JSON.stringify(Array.from(new Set(parseBonusList(modulosBonusAdiantados))).sort((a, b) => a - b))
            : null;
        const [result] = await db.query(
            `UPDATE assinaturas
             SET status = ?,
                 mp_preapproval_id = COALESCE(?, mp_preapproval_id),
                 mp_payment_id = COALESCE(?, mp_payment_id),
                 inicio_em = COALESCE(inicio_em, ?),
                 proximo_vencimento_em = COALESCE(?, proximo_vencimento_em),
                 modulos_bonus_adiantados = COALESCE(?, modulos_bonus_adiantados),
                 adiantamento_habilitado = COALESCE(?, adiantamento_habilitado)
             WHERE order_id = ?`,
            [
                status,
                mpPreapprovalId,
                mpPaymentId,
                inicioEm,
                proximoVencimentoEm,
                bonusJson,
                adiantamentoHabilitado === null ? null : (adiantamentoHabilitado ? 1 : 0),
                orderId
            ]
        );
        return result.affectedRows > 0;
    }

    static async createAdvanceItems({ subscriptionId, orderId, email, moduleIds, tipo, valorPago, mpPreferenceId = null, status = 'pendente' }, db = defaultDb) {
        await this.ensureTables(db);
        const normalizedEmail = normalizeEmail(email);
        const ids = parseBonusList(moduleIds);
        const perModuleValue = ids.length > 0 ? Number((Number(valorPago || 0) / ids.length).toFixed(2)) : 0;
        const liberadoEm = status === 'liberado' ? new Date() : null;

        for (const moduloId of ids) {
            await db.query(
                `INSERT INTO adiantamentos_aulas (
                    subscription_id, order_id, email, modulo_id, tipo,
                    valor_pago, mp_preference_id, status, liberado_em
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    mp_preference_id = COALESCE(VALUES(mp_preference_id), mp_preference_id),
                    status = VALUES(status),
                    liberado_em = COALESCE(VALUES(liberado_em), liberado_em)`,
                [subscriptionId, orderId, normalizedEmail, moduloId, tipo, perModuleValue, mpPreferenceId, status, liberadoEm]
            );
        }

        return this.findAdvancesByOrderId(orderId, db);
    }

    static async findAdvancesByOrderId(orderId, db = defaultDb) {
        await this.ensureTables(db);
        const [rows] = await db.query(
            `SELECT * FROM adiantamentos_aulas WHERE order_id = ? ORDER BY modulo_id ASC`,
            [orderId]
        );
        return rows;
    }

    static async listAdvancesBySubscription(subscriptionId, db = defaultDb) {
        await this.ensureTables(db);
        const [rows] = await db.query(
            `SELECT * FROM adiantamentos_aulas WHERE subscription_id = ? ORDER BY modulo_id ASC, created_at DESC`,
            [subscriptionId]
        );
        return rows;
    }

    static async approveAdvanceByOrderId(orderId, mpPaymentId = null, db = defaultDb) {
        await this.ensureTables(db);
        const now = new Date();
        const [result] = await db.query(
            `UPDATE adiantamentos_aulas
             SET status = 'liberado',
                 mp_payment_id = COALESCE(?, mp_payment_id),
                 liberado_em = COALESCE(liberado_em, ?)
             WHERE order_id = ?`,
            [mpPaymentId, now, orderId]
        );
        return result.affectedRows > 0;
    }

    static async updateAdvanceStatusByOrderId(orderId, status, mpPaymentId = null, db = defaultDb) {
        await this.ensureTables(db);
        const [result] = await db.query(
            `UPDATE adiantamentos_aulas
             SET status = ?,
                 mp_payment_id = COALESCE(?, mp_payment_id)
             WHERE order_id = ?`,
            [status, mpPaymentId, orderId]
        );
        return result.affectedRows > 0;
    }
}

module.exports = SubscriptionModel;
