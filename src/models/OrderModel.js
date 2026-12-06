const db = require('../config/database');

function normalizeEmail(email) {
    return typeof email === 'string' ? email.trim().toLowerCase() : email;
}

function sanitizePaymentId(paymentId) {
    if (paymentId === null || paymentId === undefined) return null;
    const normalized = String(paymentId).trim();
    if (normalized === '' || normalized.toLowerCase() === 'null' || normalized.toLowerCase() === 'undefined') {
        return null;
    }
    return normalized;
}

class OrderModel {
    /**
     * Colunas de rastreio do cupom no pedido.
     *
     * Existem para o webhook revalidar o cupom depois do pagamento aprovado,
     * sem depender de `filtros_usuarios` (que é sobrescrita a cada checkout).
     * `cupom_revalidado` guarda o resultado (ok / motivo) para auditoria.
     */
    static async ensureCouponColumns(pool = db) {
        const colunas = [
            ['cupom_codigo', 'VARCHAR(50) NULL'],
            ['cupom_desconto', 'INT NOT NULL DEFAULT 0'],
            ['cupom_revalidado', 'VARCHAR(100) NULL']
        ];

        for (const [nome, definicao] of colunas) {
            const [rows] = await pool.query(
                `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pedidos' AND COLUMN_NAME = ?`,
                [nome]
            );
            if (rows.length === 0) {
                await pool.query(`ALTER TABLE pedidos ADD COLUMN ${nome} ${definicao}`);
            }
        }
    }

    static async createOrder(orderData) {

        const {
            preference_id = null,
            order_id,
            nome,
            email,
            plano,
            status,
            cupom_codigo = null,
            cupom_desconto = 0
        } = orderData;

        const [result] =
            await db.query(
                `
                INSERT INTO pedidos
                (
                    preference_id,
                    order_id,
                    nome,
                    email,
                    plano,
                    status,
                    cupom_codigo,
                    cupom_desconto
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                `,
                [
                    preference_id,
                    order_id,
                    typeof nome === 'string' ? nome.trim() : nome,
                    normalizeEmail(email),
                    plano,
                    status || 'pendente',
                    cupom_codigo || null,
                    Number(cupom_desconto) || 0
                ]
            );

        return result.insertId;
    }

    static async updatePreferenceId(orderId, preferenceId) {

        const [result] =
            await db.query(
                `
                UPDATE pedidos
                SET preference_id = ?
                WHERE order_id = ?
                `,
                [preferenceId, orderId]
            );

        return result.affectedRows > 0;
    }

    static async findPendingOrder(email, plano) {

        const [rows] =
            await db.query(
                `
                SELECT *
                FROM pedidos
                WHERE LOWER(TRIM(email)) = ?
                AND plano = ?
                AND status = 'pendente'
                AND preference_id IS NOT NULL
                AND preference_id != ''
                AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
                ORDER BY created_at DESC
                LIMIT 1
                `,
                [normalizeEmail(email), plano]
            );

        return rows[0] || null;
    }

    static async updateOrderStatusByPayment(
        paymentId,
        status,
        orderId
    ) {        const cleanPaymentId = sanitizePaymentId(paymentId);

        let guardClause = '';
        if (status === 'pendente' || status === 'erro_mp' || status === 'recusado') {
            guardClause = "AND (status IS NULL OR status NOT IN ('aprovado', 'cancelado', 'reembolsado'))";
        } else if (status === 'aprovado' || status === 'pausado') {
            guardClause = "AND (status IS NULL OR status NOT IN ('cancelado', 'reembolsado'))";
        } else if (status === 'cancelado') {
            guardClause = "AND (status IS NULL OR status != 'reembolsado')";
        }

        const [result] =
            await db.query(
                `
                UPDATE pedidos
                SET
                    status = ?,
                    payment_id = COALESCE(?, payment_id)
                WHERE order_id = ?
                ${guardClause}
                `,
                [
                    status,
                    cleanPaymentId,
                    orderId
                ]
            );

        return result.affectedRows > 0;
    }

    static async registrarRevalidacaoCupom(orderId, resultado) {
        const [result] = await db.query(
            'UPDATE pedidos SET cupom_revalidado = ? WHERE order_id = ?',
            [resultado ? String(resultado).slice(0, 100) : null, orderId]
        );

        return result.affectedRows > 0;
    }

    static async getOrderByPreferenceId(
        preferenceId
    ) {

        const [rows] =
            await db.query(
                `
                SELECT *
                FROM pedidos
                WHERE preference_id = ?
                LIMIT 1
                `,
                [preferenceId]
            );

        return rows[0] || null;
    }

    static async getOrderByOrderId(
        orderId
    ) {

        const [rows] =
            await db.query(
                `
                SELECT *
                FROM pedidos
                WHERE order_id = ?
                LIMIT 1
                `,
                [orderId]
            );

        return rows[0] || null;
    }

    static async getOrderByPaymentId(
        paymentId
    ) {
        const cleanPaymentId = sanitizePaymentId(paymentId);
        if (!cleanPaymentId) return null;

        const [rows] =
            await db.query(
                `
                SELECT *
                FROM pedidos
                WHERE payment_id = ?
                LIMIT 1
                `,
                [cleanPaymentId]
            );

        return rows[0] || null;
    }

    static async findByAnyIdentifier(identifier) {
        const clean = sanitizePaymentId(identifier);
        if (!clean) return null;

        const [rows] = await db.query(
            `
            SELECT *
            FROM pedidos
            WHERE order_id = ?
               OR preference_id = ?
               OR (payment_id = ? AND payment_id != 'null')
            ORDER BY created_at DESC
            LIMIT 1
            `,
            [clean, clean, clean]
        );

        return rows[0] || null;
    }

    static async findApprovedByEmail(email) {
        const [rows] = await db.query(
            `
            SELECT *
            FROM pedidos
            WHERE LOWER(TRIM(email)) = ?
              AND status = 'aprovado'
            ORDER BY created_at DESC
            LIMIT 1
            `,
            [normalizeEmail(email)]
        );

        return rows[0] || null;
    }

    static async listByEmail(email, limit = 20) {
        const [rows] = await db.query(
            `
            SELECT order_id, nome, email, plano, status, created_at
            FROM pedidos
            WHERE LOWER(TRIM(email)) = ?
            ORDER BY created_at DESC
            LIMIT ?
            `,
            [normalizeEmail(email), Number(limit) || 20]
        );

        return rows;
    }

    static async countTrials() {

        const [rows] =
            await db.query(
                `
                SELECT COUNT(*) AS count
                FROM pedidos
                WHERE plano = 'trial'
                AND status IN (
                    'pendente',
                    'aprovado'
                )
                `
            );

        return Number(
            rows[0].count
        );
    }
}

module.exports =
    OrderModel;