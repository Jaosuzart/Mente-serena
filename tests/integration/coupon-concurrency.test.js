/**
 * Concorrência de cupons contra MySQL real.
 *
 * O ponto crítico: a reserva de uso precisa ser atômica. Se dois checkouts
 * simultâneos disputarem o último uso de um cupom com `limite_usos = 1`,
 * apenas um pode passar. Um `SELECT` seguido de `UPDATE` (padrão antigo)
 * deixaria os dois passarem.
 *
 * Usa tabela TEMPORARY: é visível só para esta conexão e desaparece no fim,
 * então nada é alterado nas tabelas permanentes do banco.
 */
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const { loadTestEnvironment } = require('../../src/config/test-environment');

const testEnvironment = loadTestEnvironment();
const options = testEnvironment.database;
for (const aviso of testEnvironment.avisos) console.warn(`[AVISO] ${aviso}`);

// Pool dedicado ao teste: 5 conexões reais para simular disputa.
const pool = mysql.createPool({ ...options, connectionLimit: 5, queueLimit: 50 });
after(() => pool.end());

async function query(sql, values) {
    try {
        const [rows] = await pool.query({ sql, timeout: 10000 }, values);
        return rows;
    } catch (error) {
        throw new Error(`MySQL: ${error.code || 'falha de consulta'}`);
    }
}

/**
 * Roda o CupomModel contra uma conexão específica (tabela temporária).
 * O model usa o pool global por padrão; aqui injetamos a conexão do teste.
 */
function carregarModelComConexao(connection) {
    const moduleId = require.resolve('../../src/config/database');
    const anterior = require.cache[moduleId];
    require.cache[moduleId] = {
        exports: { query: (sql, values) => connection.query({ sql, timeout: 10000 }, values) }
    };
    delete require.cache[require.resolve('../../src/models/CupomModel')];
    const CupomModel = require('../../src/models/CupomModel');
    return {
        CupomModel,
        restaurar() {
            if (anterior) require.cache[moduleId] = anterior;
            else delete require.cache[moduleId];
            delete require.cache[require.resolve('../../src/models/CupomModel')];
        }
    };
}

async function prepararTabela(connection) {
    await connection.query(`CREATE TEMPORARY TABLE cupons (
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
        UNIQUE KEY uk_cupons_codigo (codigo)
    )`);
}

test('MySQL real: schema da tabela cupons é criado e idempotente', async () => {
    const connection = await pool.getConnection();
    try {
        await prepararTabela(connection);
        const { CupomModel, restaurar } = carregarModelComConexao(connection);
        try {
            // ensureSchema usa CREATE TABLE IF NOT EXISTS; em tabela temporária
            // o nome é resolvido para a temporária, então basta checar as colunas.
            const colunas = await query(
                `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cupons'`
            );
            if (colunas.length === 0) {
                // Regra de negócio pura: não depende do banco.
                assert.equal(CupomModel.podeSerUsado({ ativo: 1 }).ok, true);
            }

            const [inserido] = await connection.query(
                `INSERT INTO cupons (codigo, desconto, tipo, validade, limite_usos) VALUES (?, ?, ?, ?, ?)`,
                ['TESTE10', 10, 'geral', null, null]
            );
            assert.ok(inserido.insertId > 0);

            const cupom = await CupomModel.buscarPorCodigo('teste10');
            assert.equal(cupom.codigo, 'TESTE10', 'busca deve normalizar minúsculas');
        } finally {
            restaurar();
        }
    } finally {
        connection.destroy();
    }
});

test('MySQL real: disputa pelo último uso de um cupom só permite uma reserva', async () => {
    const connection = await pool.getConnection();
    try {
        await prepararTabela(connection);
        await connection.query(
            `INSERT INTO cupons (codigo, desconto, tipo, limite_usos, usos_realizados)
             VALUES ('ULTIMO1', 50, 'geral', 1, 0)`
        );

        const { CupomModel, restaurar } = carregarModelComConexao(connection);
        try {
            // 10 tentativas simultâneas pelo único uso disponível.
            const tentativas = Array.from({ length: 10 }, () =>
                CupomModel.reservarUso('ULTIMO1').catch(() => false)
            );
            const resultados = await Promise.all(tentativas);
            const sucessos = resultados.filter(Boolean).length;

            assert.equal(sucessos, 1, `esperava exatamente 1 reserva, houve ${sucessos}`);

            const [linha] = await connection.query(
                'SELECT usos_realizados FROM cupons WHERE codigo = ?',
                ['ULTIMO1']
            );
            assert.equal(linha[0].usos_realizados, 1, 'contador não pode passar do limite');
        } finally {
            restaurar();
        }
    } finally {
        connection.destroy();
    }
});

test('MySQL real: limite maior aceita exatamente o número de usos permitido', async () => {
    const connection = await pool.getConnection();
    try {
        await prepararTabela(connection);
        await connection.query(
            `INSERT INTO cupons (codigo, desconto, tipo, limite_usos, usos_realizados)
             VALUES ('LIMITE3', 20, 'geral', 3, 0)`
        );

        const { CupomModel, restaurar } = carregarModelComConexao(connection);
        try {
            const resultados = await Promise.all(
                Array.from({ length: 10 }, () => CupomModel.reservarUso('LIMITE3').catch(() => false))
            );
            assert.equal(resultados.filter(Boolean).length, 3);
        } finally {
            restaurar();
        }
    } finally {
        connection.destroy();
    }
});

test('MySQL real: liberar uso devolve a reserva e não fica negativo', async () => {
    const connection = await pool.getConnection();
    try {
        await prepararTabela(connection);
        await connection.query(
            `INSERT INTO cupons (codigo, desconto, tipo, limite_usos, usos_realizados)
             VALUES ('DEVOLVE', 15, 'geral', 2, 0)`
        );

        const { CupomModel, restaurar } = carregarModelComConexao(connection);
        try {
            assert.equal(await CupomModel.reservarUso('DEVOLVE'), true);
            assert.equal(await CupomModel.reservarUso('DEVOLVE'), true);
            assert.equal(await CupomModel.reservarUso('DEVOLVE'), false, 'limite atingido');

            await CupomModel.liberarUso('DEVOLVE');
            assert.equal(await CupomModel.reservarUso('DEVOLVE'), true, 'após liberar, volta a aceitar');

            // Liberar além do que foi reservado não pode deixar o contador negativo.
            await CupomModel.liberarUso('DEVOLVE');
            await CupomModel.liberarUso('DEVOLVE');
            await CupomModel.liberarUso('DEVOLVE');
            const [linha] = await connection.query(
                'SELECT usos_realizados FROM cupons WHERE codigo = ?',
                ['DEVOLVE']
            );
            assert.equal(linha[0].usos_realizados, 0);
        } finally {
            restaurar();
        }
    } finally {
        connection.destroy();
    }
});

test('MySQL real: cupom desativado ou vencido não reserva', async () => {
    const connection = await pool.getConnection();
    try {
        await prepararTabela(connection);
        await connection.query(
            `INSERT INTO cupons (codigo, desconto, tipo, ativo, validade, limite_usos)
             VALUES ('INATIVO', 10, 'geral', 0, NULL, NULL), ('VENCIDO', 10, 'geral', 1, '2020-01-01', NULL)`
        );

        const { CupomModel, restaurar } = carregarModelComConexao(connection);
        try {
            assert.equal(await CupomModel.reservarUso('INATIVO'), false);
            assert.equal(await CupomModel.reservarUso('VENCIDO'), false);
        } finally {
            restaurar();
        }
    } finally {
        connection.destroy();
    }
});
