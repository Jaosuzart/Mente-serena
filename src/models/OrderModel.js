/**
 * Pedidos (compras de plano) no Postgres/Supabase.
 *
 * ESQUEMA REAL DA TABELA `pedidos` (não confundir com o antigo):
 *   id, usuario_id, mp_payment_id, mp_status, valor,
 *   cupom_id, cupom_codigo, cupom_percentual, cupom_valor,
 *   criado_em, atualizado_em, cupom_desconto, cupom_revalidado
 *
 * Colunas que NÃO existem: order_id, preference_id, payment_id, nome, email,
 * plano, status, created_at. Toda a API pública deste model foi mantida com os
 * mesmos nomes de função e de parâmetro (orderId, preferenceId, email, plano)
 * para não quebrar os controllers, mas internamente os nomes reais são usados.
 */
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

/**
 * O código chama estas funções com dois tipos de referência de pedido:
 *  - o id interno (chave primária BIGINT), ex.: 42;
 *  - o identificador externo do Mercado Pago, ex.: `MS-123456-987654`.
 *
 * `pedidos.id` é BIGINT no Postgres. Enviar um texto não numérico para uma
 * comparação com BIGINT derruba a consulta com
 * `22P02 invalid input syntax for type bigint: "MS-..."` — era o que fazia o
 * checkout devolver HTTP 500 depois de o Mercado Pago já ter criado o
 * pagamento. Aqui separamos os dois casos para cada consulta usar a coluna
 * correta.
 */
function isNumericId(reference) {
    const clean = sanitizePaymentId(reference);
    return typeof clean === 'string' && /^\d+$/.test(clean);
}

/**
 * Monta a cláusula WHERE que localiza o pedido pela referência recebida.
 * Sempre retorna um par de valores no formato esperado por `db.query`.
 */
function whereOrderReference(reference) {
    const clean = sanitizePaymentId(reference);
    if (!clean) return null;

    if (isNumericId(clean)) {
        return { clause: 'id = ?', params: [Number(clean)] };
    }

    return { clause: 'mp_payment_id = ?', params: [clean] };
}

class OrderModel {
    /**
     * Garante as colunas de rastreio do cupom na tabela `pedidos`.
     * O esquema real já tem `cupom_codigo`, `cupom_percentual` e `cupom_valor`;
     * `cupom_desconto` e `cupom_revalidado` também já existem na maioria dos
     * bancos. Nada aqui é destrutivo — só adiciona o que faltar.
     */
    static async ensureCouponColumns(pool = db) {
        const colunas = [
            ['cupom_codigo', 'VARCHAR(50) NULL'],
            ['cupom_desconto', 'INT NOT NULL DEFAULT 0'],
            ['cupom_revalidado', 'VARCHAR(100) NULL']
        ];

        if (pool.clientType === 'pg') {
            const { rows } = await pool.query(
                `SELECT column_name FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'pedidos'`
            );
            const existentes = new Set(rows.map(r => r.column_name));

            for (const [nome, definicao] of colunas) {
                if (existentes.has(nome)) continue;
                await pool.query(`ALTER TABLE pedidos ADD COLUMN ${nome} ${definicao}`);
            }
            return;
        }

        for (const [nome, definicao] of colunas) {
            const [linhas] = await pool.query(
                `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pedidos' AND COLUMN_NAME = ?`,
                [nome]
            );
            if (linhas.length === 0) {
                await pool.query(`ALTER TABLE pedidos ADD COLUMN ${nome} ${definicao}`);
            }
        }
    }

    /**
     * Cria um pedido.
     * `order_id` é o identificador externo (Mercado Pago); aqui ele é guardado
     * no campo real `mp_payment_id` quando ainda não há pagamento associado.
     */
    static async createOrder(orderData = {}) {
        const {
            preference_id = null,
            order_id = null,
            payment_id = null,
            nome = null,
            email = null,
            plano = null,
            status = 'pendente',
            usuario_id = null,
            valor = 0,
            cupom_codigo = null,
            cupom_desconto = 0
        } = orderData;

        const [result] = await db.query(
            `INSERT INTO pedidos
             (usuario_id, mp_payment_id, mp_status, valor,
              cupom_codigo, cupom_desconto)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                usuario_id,
                sanitizePaymentId(payment_id) || sanitizePaymentId(order_id),
                status || 'pendente',
                Number(valor) || 0,
                cupom_codigo || null,
                Number(cupom_desconto) || 0
            ]
        );

        return result.insertId;
    }

    /**
     * Guarda o id da preferência do Mercado Pago.
     * No esquema real não há coluna `preference_id`: o identificador externo
     * fica em `mp_payment_id` até o pagamento existir.
     */
    static async updatePreferenceId(orderId, preferenceId) {
        const clean = sanitizePaymentId(preferenceId);
        if (!clean) return false;

        const alvo = whereOrderReference(orderId);
        if (!alvo) return false;

        const [result] = await db.query(
            `UPDATE pedidos
             SET mp_payment_id = ?, atualizado_em = NOW()
             WHERE ${alvo.clause}`,
            [clean, ...alvo.params]
        );

        return result.affectedRows > 0;
    }

    /**
     * Procura um pedido pendente recente do usuário para reaproveitar o
     * checkout em vez de criar outro.
     * Observação: a tabela real não guarda e-mail/plano, então o filtro usa o
     * status e a janela de 24 horas. Se o usuário estiver logado, filtra por
     * `usuario_id`.
     */
    static async findPendingOrder(email, plano, usuarioId = null) {
        const [rows] = await db.query(
            `SELECT *
             FROM pedidos
             WHERE mp_status = 'pendente'
               AND mp_payment_id IS NOT NULL
               AND mp_payment_id <> ''
               AND criado_em >= NOW() - INTERVAL '24 hours'
               ${usuarioId ? 'AND usuario_id = ?' : ''}
             ORDER BY criado_em DESC
             LIMIT 1`,
            usuarioId ? [usuarioId] : []
        );

        return rows[0] || null;
    }

    /**
     * Atualiza o status do pedido a partir do pagamento.
     * Mantém a regra de "não regredir" status final (aprovado/cancelado/reembolsado).
     */
    static async updateOrderStatusByPayment(paymentId, status, orderId) {
        const cleanPaymentId = sanitizePaymentId(paymentId);
        const alvo = whereOrderReference(orderId);
        if (!alvo) return false;

        let guardClause = '';
        if (status === 'pendente' || status === 'erro_mp' || status === 'recusado') {
            guardClause = "AND (mp_status IS NULL OR mp_status NOT IN ('aprovado', 'cancelado', 'reembolsado'))";
        } else if (status === 'aprovado' || status === 'pausado') {
            guardClause = "AND (mp_status IS NULL OR mp_status NOT IN ('cancelado', 'reembolsado'))";
        } else if (status === 'cancelado') {
            guardClause = "AND (mp_status IS NULL OR mp_status <> 'reembolsado')";
        }

        const [result] = await db.query(
            `UPDATE pedidos
             SET mp_status = ?,
                 mp_payment_id = COALESCE(?, mp_payment_id),
                 atualizado_em = NOW()
             WHERE ${alvo.clause}
             ${guardClause}`,
            [status, cleanPaymentId, ...alvo.params]
        );

        return result.affectedRows > 0;
    }

    static async registrarRevalidacaoCupom(orderId, resultado) {
        const alvo = whereOrderReference(orderId);
        if (!alvo) return false;

        const [result] = await db.query(
            `UPDATE pedidos SET cupom_revalidado = ? WHERE ${alvo.clause}`,
            [resultado ? String(resultado).slice(0, 100) : null, ...alvo.params]
        );

        return result.affectedRows > 0;
    }

    /** Busca por id externo do Mercado Pago (o antigo `preference_id`). */
    static async getOrderByPreferenceId(preferenceId) {
        const clean = sanitizePaymentId(preferenceId);
        if (!clean) return null;

        const [rows] = await db.query(
            'SELECT * FROM pedidos WHERE mp_payment_id = ? LIMIT 1',
            [clean]
        );

        return rows[0] || null;
    }

    /**
     * Busca por referência do pedido: id interno (numérico) ou identificador
     * externo do Mercado Pago (`mp_payment_id`), como `MS-...`.
     */
    static async getOrderByOrderId(orderId) {
        const alvo = whereOrderReference(orderId);
        if (!alvo) return null;

        const [rows] = await db.query(
            `SELECT * FROM pedidos WHERE ${alvo.clause} LIMIT 1`,
            alvo.params
        );

        return rows[0] || null;
    }

    static async getOrderByPaymentId(paymentId) {
        const cleanPaymentId = sanitizePaymentId(paymentId);
        if (!cleanPaymentId) return null;

        const [rows] = await db.query(
            'SELECT * FROM pedidos WHERE mp_payment_id = ? LIMIT 1',
            [cleanPaymentId]
        );

        return rows[0] || null;
    }

    /**
     * Tenta achar o pedido por qualquer identificador conhecido.
     * Ordem: id numérico (chave primária) e depois mp_payment_id.
     */
    static async findByAnyIdentifier(identifier) {
        const clean = sanitizePaymentId(identifier);
        if (!clean) return null;

        // Se for um número, pode ser o id interno do pedido.
        if (/^\d+$/.test(clean)) {
            const porId = await this.getOrderByOrderId(Number(clean));
            if (porId) return porId;
        }

        const [rows] = await db.query(
            `SELECT *
             FROM pedidos
             WHERE mp_payment_id = ?
             ORDER BY criado_em DESC
             LIMIT 1`,
            [clean]
        );

        return rows[0] || null;
    }

    /**
     * Pedido aprovado do usuário informado.
     * A tabela real não tem e-mail: o vínculo é por `usuario_id`. Quando o
     * chamador só tiver o e-mail, use `findApprovedByUsuarioId` após resolver
     * o usuário em `UserModel.findByEmail`.
     */
    static async findApprovedByUsuarioId(usuarioId) {
        const [rows] = await db.query(
            `SELECT *
             FROM pedidos
             WHERE usuario_id = ?
               AND mp_status = 'aprovado'
             ORDER BY criado_em DESC
             LIMIT 1`,
            [usuarioId]
        );

        return rows[0] || null;
    }

    /**
     * Compatibilidade: aceita e-mail, mas só consegue filtrar por usuário.
     * Sem `usuario_id` devolve null (o esquema real não guarda e-mail).
     */
    static async findApprovedByEmail(email, usuarioId = null) {
        if (!usuarioId) return null;
        return this.findApprovedByUsuarioId(usuarioId);
    }

    static async listByEmail(email, limit = 20, usuarioId = null) {
        if (!usuarioId) return [];

        const [rows] = await db.query(
            `SELECT id, usuario_id, mp_status, valor, cupom_codigo, criado_em
             FROM pedidos
             WHERE usuario_id = ?
             ORDER BY criado_em DESC
             LIMIT ?`,
            [usuarioId, Number(limit) || 20]
        );

        return rows;
    }

    static async countTrials() {
        const [rows] = await db.query(
            `SELECT COUNT(*) AS count
             FROM pedidos
             WHERE mp_status IN ('pendente', 'aprovado')
               AND valor = 0`
        );

        return Number(rows[0]?.count || 0);
    }
}

module.exports = OrderModel;
