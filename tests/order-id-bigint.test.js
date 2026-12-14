/**
 * Referência de pedido pode ser o id interno (BIGINT) ou o identificador
 * externo do Mercado Pago (`mp_payment_id`, ex.: "MS-123-456" / UUID).
 *
 * Regressão: o checkout passou a usar um order_id no formato UUID e o método
 * `updatePreferenceId` fazia `WHERE id = ?`. No Postgres isso devolve
 * `22P02 invalid input syntax for type bigint`, o checkout estourava HTTP 500
 * e a venda era perdida DEPOIS de o Mercado Pago já ter criado o pagamento.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-12345678901234567890';

/** Falso pool no formato mysql2 usada pelos models. */
function criarPoolEspiao() {
    const chamadas = [];
    const db = {
        clientType: 'pg',
        chamadas,
        async query(sql, params = []) {
            chamadas.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
            return [[], []];
        }
    };
    return db;
}

function carregarOrderModelCom(db) {
    const caminho = require.resolve('../src/config/database');
    const anterior = require.cache[caminho];
    require.cache[caminho] = { id: caminho, exports: db, loaded: true };
    delete require.cache[require.resolve('../src/models/OrderModel')];
    const OrderModel = require('../src/models/OrderModel');
    return () => {
        if (anterior) require.cache[caminho] = anterior;
        else delete require.cache[caminho];
        delete require.cache[require.resolve('../src/models/OrderModel')];
    };
}

test('referência não numérica nunca é comparada com a coluna BIGINT id', async () => {
    const db = criarPoolEspiao();
    const restaurar = carregarOrderModelCom(db);

    try {
        const OrderModel = require('../src/models/OrderModel');
        const referencia = 'MS-1759341234-554433';

        await OrderModel.updatePreferenceId(referencia, 'pref-1');
        await OrderModel.updateOrderStatusByPayment(null, 'pendente', referencia);
        await OrderModel.registrarRevalidacaoCupom(referencia, 'ok');
        await OrderModel.getOrderByOrderId(referencia);

        assert.equal(db.chamadas.length, 4);

        for (const chamada of db.chamadas) {
            assert.doesNotMatch(
                chamada.sql,
                /WHERE\s+id\s*=\s*\?/i,
                `Consulta usou "id = ?" com referência de texto: ${chamada.sql}`
            );
            assert.match(chamada.sql, /mp_payment_id\s*=\s*\?/i);
            assert.ok(
                chamada.params.includes(referencia),
                'A referência precisa ir como parâmetro da consulta'
            );
        }
    } finally {
        restaurar();
    }
});

test('referência numérica continua usando a chave primária id', async () => {
    const db = criarPoolEspiao();
    const restaurar = carregarOrderModelCom(db);

    try {
        const OrderModel = require('../src/models/OrderModel');

        await OrderModel.getOrderByOrderId('42');
        await OrderModel.updateOrderStatusByPayment('pay-1', 'aprovado', 42);

        assert.match(db.chamadas[0].sql, /WHERE id = \? LIMIT 1/i);
        assert.deepEqual(db.chamadas[0].params, [42]);
        assert.match(db.chamadas[1].sql, /WHERE id = \?/i);
        assert.deepEqual(db.chamadas[1].params, ['aprovado', 'pay-1', 42]);
    } finally {
        restaurar();
    }
});

test('referência vazia ou inválida não gera consulta', async () => {
    const db = criarPoolEspiao();
    const restaurar = carregarOrderModelCom(db);

    try {
        const OrderModel = require('../src/models/OrderModel');

        assert.equal(await OrderModel.getOrderByOrderId(''), null);
        assert.equal(await OrderModel.getOrderByOrderId('null'), null);
        assert.equal(await OrderModel.updateOrderStatusByPayment(null, 'pendente', ''), false);
        assert.equal(await OrderModel.updatePreferenceId('', 'pref-x'), false);
        assert.equal(db.chamadas.length, 0, 'Nenhuma consulta deveria ter sido feita');
    } finally {
        restaurar();
    }
});
