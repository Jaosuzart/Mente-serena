/**
 * Cupons de desconto persistidos no banco.
 *
 * Antes os cupons ficavam fixos no código (CUPONS_DISPONIVEIS), então criar ou
 * desativar um cupom exigia alteração de código e novo deploy. Agora ficam na
 * tabela `cupons`, com validade, limite de usos e contagem de uso atômica.
 *
 * Regras aplicadas em SQL de propósito: sempre com `?` (prepared statements) e
 * a contagem de uso acontece em um único UPDATE condicional, para duas compras
 * simultâneas não passarem do limite.
 */
const db = require('../config/database');

const CUPOM_PADRAO_VALIDADE_DIAS = 365;

function normalizarCodigo(codigo) {
    return typeof codigo === 'string' ? codigo.trim().toUpperCase() : '';
}

function paraInteiroOuNulo(valor) {
    if (valor === null || valor === undefined || valor === '') return null;
    const numero = Number(valor);
    return Number.isSafeInteger(numero) ? numero : null;
}

class CupomModel {
    /**
     * Cria a tabela e cadastra os cupons que antes viviam no código.
     * Idempotente: pode rodar em todo boot.
     */
    static async ensureSchema(pool = db) {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS cupons (
                id INT AUTO_INCREMENT PRIMARY KEY,
                codigo VARCHAR(50) NOT NULL,
                desconto INT NOT NULL,
                tipo VARCHAR(20) NOT NULL DEFAULT 'geral',
                descricao VARCHAR(255) NOT NULL DEFAULT '',
                ativo TINYINT(1) NOT NULL DEFAULT 1,
                validade DATE NULL,
                limite_usos INT NULL,
                usos_realizados INT NOT NULL DEFAULT 0,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uk_cupons_codigo (codigo),
                INDEX idx_cupons_ativo (ativo)
            )
        `);

        // Semente dos cupons que já existiam no código. INSERT IGNORE respeita
        // qualquer ajuste de desconto, validade ou limite feito no banco.
        const sementes = [
            ['BEMVINDO10', 10, 'novo_usuario', 'Desconto de boas-vindas para novos alunos', 1],
            ['MENTE10', 10, 'geral', 'Cupom de indicação Mente Serena', 1]
        ];

        const validade = new Date();
        validade.setDate(validade.getDate() + CUPOM_PADRAO_VALIDADE_DIAS);

        for (const [codigo, desconto, tipo, descricao, ativo] of sementes) {
            await pool.query(
                `INSERT IGNORE INTO cupons (codigo, desconto, tipo, descricao, ativo, validade)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [codigo, desconto, tipo, descricao, ativo, validade.toISOString().slice(0, 10)]
            );
        }
    }

    static async buscarPorCodigo(codigo) {
        const codigoNormalizado = normalizarCodigo(codigo);
        if (!codigoNormalizado) return null;

        const [rows] = await db.query(
            'SELECT * FROM cupons WHERE codigo = ? LIMIT 1',
            [codigoNormalizado]
        );

        return rows[0] || null;
    }

    static async listarAtivos() {
        const [rows] = await db.query(
            `SELECT * FROM cupons
             WHERE ativo = 1
               AND (validade IS NULL OR validade >= CURDATE())
               AND (limite_usos IS NULL OR usos_realizados < limite_usos)
             ORDER BY id DESC`
        );

        return rows;
    }

    /**
     * Reserva um uso do cupom de forma atômica.
     * Retorna true apenas quando conseguiu reservar (ativo, dentro da validade
     * e com saldo de usos). O UPDATE condicional garante que duas requisições
     * simultâneas não ultrapassem `limite_usos`.
     */
    static async reservarUso(codigo, client = db) {
        const codigoNormalizado = normalizarCodigo(codigo);
        if (!codigoNormalizado) return false;

        const [result] = await client.query(
            `UPDATE cupons
             SET usos_realizados = usos_realizados + 1
             WHERE codigo = ?
               AND ativo = 1
               AND (validade IS NULL OR validade >= CURDATE())
               AND (limite_usos IS NULL OR usos_realizados < limite_usos)`,
            [codigoNormalizado]
        );

        return result.affectedRows > 0;
    }

    /** Devolve a reserva quando a cobrança não chegou a ser criada. */
    static async liberarUso(codigo, client = db) {
        const codigoNormalizado = normalizarCodigo(codigo);
        if (!codigoNormalizado) return false;

        const [result] = await client.query(
            `UPDATE cupons
             SET usos_realizados = GREATEST(usos_realizados - 1, 0)
             WHERE codigo = ?`,
            [codigoNormalizado]
        );

        return result.affectedRows > 0;
    }

    /** Confere se o cupom pode receber um novo uso agora, sem reservar. */
    static podeSerUsado(cupom, agora = new Date()) {
        if (!cupom) return { ok: false, motivo: 'Cupom inválido ou expirado.' };
        if (!Number(cupom.ativo)) return { ok: false, motivo: 'Cupom inválido ou expirado.' };

        if (cupom.validade) {
            const validade = new Date(`${String(cupom.validade).slice(0, 10)}T23:59:59`);
            if (Number.isFinite(validade.getTime()) && validade < agora) {
                return { ok: false, motivo: 'Este cupom expirou.' };
            }
        }

        const limite = paraInteiroOuNulo(cupom.limite_usos);
        const usos = paraInteiroOuNulo(cupom.usos_realizados) || 0;
        if (limite !== null && usos >= limite) {
            return { ok: false, motivo: 'Este cupom atingiu o limite de usos.' };
        }

        return { ok: true, motivo: null };
    }

    static async criar({
        codigo,
        desconto,
        tipo = 'geral',
        descricao = '',
        ativo = 1,
        validade = null,
        limiteUsos = null
    }) {
        const codigoNormalizado = normalizarCodigo(codigo);
        if (!codigoNormalizado) throw new Error('Código do cupom é obrigatório.');

        const percentual = Number(desconto);
        if (!Number.isFinite(percentual) || percentual <= 0 || percentual >= 100) {
            throw new Error('Desconto deve ser um percentual entre 1 e 99.');
        }

        if (!['geral', 'novo_usuario'].includes(tipo)) {
            throw new Error("Tipo do cupom deve ser 'geral' ou 'novo_usuario'.");
        }

        const limite = paraInteiroOuNulo(limiteUsos);
        if (limite !== null && limite < 1) {
            throw new Error('Limite de usos deve ser maior que zero.');
        }

        const [result] = await db.query(
            `INSERT INTO cupons (codigo, desconto, tipo, descricao, ativo, validade, limite_usos)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                codigoNormalizado,
                Math.round(percentual),
                tipo,
                String(descricao || '').slice(0, 255),
                ativo ? 1 : 0,
                validade || null,
                limite
            ]
        );

        return result.insertId;
    }

    static async desativar(codigo) {
        const [result] = await db.query(
            'UPDATE cupons SET ativo = 0 WHERE codigo = ?',
            [normalizarCodigo(codigo)]
        );

        return result.affectedRows > 0;
    }
}

module.exports = CupomModel;
module.exports.normalizarCodigo = normalizarCodigo;
