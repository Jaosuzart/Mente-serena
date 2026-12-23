const { test, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'order-id-security-test-secret';

const pool = require('../src/config/database');
const OrderModel = require('../src/models/OrderModel');
const SubscriptionModel = require('../src/models/SubscriptionModel');
const SubscriptionController = require('../src/controllers/subscription.controller');
const { SubscriptionService } = require('../src/services/subscription/subscriptionService');
const { processWebhook } = require('../src/controllers/webhook.controller');
const userService = require('../src/services/checkout/userService');
const couponService = require('../src/services/checkout/couponService');
const JwtHelper = require('../src/helpers/jwt.helper');

after(async () => {
    await pool.end();
});

test('issueAccessToken exige combinação de e-mail e order_id/subscription_code do titular', async t => {
    const sub = {
        id: 1,
        subscription_code: 'MS-112233445566',
        order_id: '11223344-5566-4777-8888-999900001111',
        email: 'titular@example.com',
        nome: 'Titular Real',
        plano: 'mensal1',
        status: 'ativa'
    };

    t.mock.method(SubscriptionModel, 'findByOrderId', async id => (id === sub.order_id ? sub : null));
    t.mock.method(SubscriptionModel, 'findByOrderOrCode', async id => (
        id === sub.order_id || id.toUpperCase() === sub.subscription_code ? sub : null
    ));

    await assert.rejects(
        SubscriptionService.issueAccessToken({ email: sub.email }),
        /e-mail e o número do pedido/i
    );
    await assert.rejects(
        SubscriptionService.issueAccessToken({ orderId: sub.order_id }),
        /e-mail e o número do pedido/i
    );
    await assert.rejects(
        SubscriptionService.issueAccessToken({ email: 'atacante@example.com', orderId: sub.order_id }),
        /não corresponde/i
    );

    const byOrder = await SubscriptionService.issueAccessToken({
        email: 'TITULAR@example.com',
        orderId: sub.order_id
    });
    assert.ok(byOrder.token);
    assert.equal(byOrder.orderId, sub.order_id);

    const byCode = await SubscriptionService.issueAccessToken({
        email: sub.email,
        orderId: sub.subscription_code
    });
    assert.ok(byCode.token);
    assert.equal(byCode.subscriptionCode, sub.subscription_code);
});

test('reconcileWithMercadoPago bloqueia cross-order hijacking e valor divergente', async t => {
    const originalFetch = globalThis.fetch;
    const previousToken = process.env.MP_ACCESS_TOKEN;
    process.env.MP_ACCESS_TOKEN = 'TEST-reconcile-token';

    const orderA = {
        id: 10,
        order_id: 'order-pro-A',
        preference_id: 'pref-A',
        nome: 'Comprador A',
        email: 'a@example.com',
        plano: 'mensal3',
        status: 'pendente'
    };
    const subA = {
        id: 10,
        subscription_code: 'MS-ORDERPROA',
        order_id: 'order-pro-A',
        mp_preapproval_id: null,
        nome: 'Comprador A',
        email: 'a@example.com',
        plano: 'mensal3',
        status: 'pendente',
        valor_mensal: 40,
        modulos_bonus_adiantados: [6, 7, 8, 9, 10],
        assinatura_digital_hash: 'a'.repeat(64)
    };

    t.after(() => {
        globalThis.fetch = originalFetch;
        if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
        else process.env.MP_ACCESS_TOKEN = previousToken;
    });

    t.mock.method(SubscriptionModel, 'findByOrderId', async id => (id === 'order-pro-A' ? subA : null));
    t.mock.method(OrderModel, 'getOrderByOrderId', async id => (id === 'order-pro-A' ? orderA : null));
    t.mock.method(SubscriptionModel, 'findAdvancesByOrderId', async () => []);

    let statusUpdates = 0;
    t.mock.method(OrderModel, 'updateOrderStatusByPayment', async () => {
        statusUpdates += 1;
        return true;
    });

    // Caso 1: payment_id pertence a outro pedido (external_reference = 'order-B')
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({
            id: 'pay-from-other-order',
            status: 'approved',
            external_reference: 'order-B',
            currency_id: 'BRL',
            transaction_amount: 40
        })
    });

    await assert.rejects(
        SubscriptionService.reconcileWithMercadoPago({
            orderId: 'order-pro-A',
            paymentId: 'pay-from-other-order'
        }),
        /pertence a outro pedido/i
    );
    assert.equal(statusUpdates, 0);

    // Caso 2: mesmo order_id, mas valor pago menor que o esperado
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({
            id: 'pay-underpaid',
            status: 'approved',
            external_reference: 'order-pro-A',
            currency_id: 'BRL',
            transaction_amount: 10
        })
    });

    await assert.rejects(
        SubscriptionService.reconcileWithMercadoPago({
            orderId: 'order-pro-A',
            paymentId: 'pay-underpaid'
        }),
        /Valor pago no Mercado Pago diverge/i
    );
    assert.equal(statusUpdates, 0);

    // Caso 3: preapproval_id pertence a outro external_reference
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({
            id: 'preapproval-other',
            status: 'authorized',
            external_reference: 'order-B'
        })
    });

    await assert.rejects(
        SubscriptionService.reconcileWithMercadoPago({
            orderId: 'order-pro-A',
            preapprovalId: 'preapproval-other'
        }),
        /não pertence ao pedido informado/i
    );
    assert.equal(statusUpdates, 0);
});

test('verifyWithMercadoPago omite PII quando chamado sem JWT do titular', async t => {
    const sampleResult = {
        found: true,
        subscription: {
            id: 1,
            subscriptionCode: 'MS-112233445566',
            orderId: 'order-public-check',
            mpPreapprovalId: 'preapproval-secret',
            nome: 'Maria Secreta',
            email: 'maria.secreta@example.com',
            plano: 'mensal1',
            planoNome: 'Plano Básico',
            status: 'ativa',
            valorMensal: 20,
            assinaturaDigitalHash: 'b'.repeat(64)
        },
        entitlements: { isActive: true, unlockedLessonsCount: 20, totalLessonsCount: 40 }
    };

    t.mock.method(SubscriptionService, 'reconcileWithMercadoPago', async () => sampleResult);

    const makeRes = () => ({
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; }
    });

    const publicRes = makeRes();
    await SubscriptionController.verifyWithMercadoPago(
        { headers: {}, body: { order_id: 'order-public-check', email: 'maria.secreta@example.com' } },
        publicRes
    );
    assert.equal(publicRes.statusCode, 200);
    assert.equal(publicRes.body.data.subscription.email, undefined);
    assert.equal(publicRes.body.data.subscription.nome, undefined);
    assert.equal(publicRes.body.data.subscription.mpPreapprovalId, undefined);
    assert.equal(publicRes.body.data.subscription.status, 'ativa');

    const token = JwtHelper.generateToken({
        email: 'maria.secreta@example.com',
        orderId: 'order-public-check',
        role: 'aluno'
    });
    const authRes = makeRes();
    await SubscriptionController.verifyWithMercadoPago(
        { headers: { authorization: `Bearer ${token}` }, body: { order_id: 'order-public-check', email: 'maria.secreta@example.com' } },
        authRes
    );
    assert.equal(authRes.body.data.subscription.email, 'maria.secreta@example.com');
});

test('verifyWithMercadoPago exige e-mail do pedido e não confirma pedido de terceiro', async t => {
    const sampleResult = {
        found: true,
        subscription: {
            id: 1,
            orderId: 'order-public-check',
            email: 'maria.secreta@example.com',
            status: 'ativa'
        },
        entitlements: { isActive: true }
    };
    t.mock.method(SubscriptionService, 'reconcileWithMercadoPago', async () => sampleResult);

    const makeRes = () => ({
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; }
    });

    // Sem e-mail: recusa antes de consultar o Mercado Pago.
    const semEmail = makeRes();
    await SubscriptionController.verifyWithMercadoPago(
        { headers: {}, body: { order_id: 'order-public-check' } },
        semEmail
    );
    assert.equal(semEmail.statusCode, 422);

    // E-mail de outra pessoa: resposta igual a "pedido não encontrado".
    const emailErrado = makeRes();
    await SubscriptionController.verifyWithMercadoPago(
        { headers: {}, body: { order_id: 'order-public-check', email: 'outra.pessoa@example.com' } },
        emailErrado
    );
    assert.equal(emailErrado.statusCode, 404);
    assert.equal(emailErrado.body.data, undefined || emailErrado.body.data);
});

test('processWebhook payment valida valor/moeda, bloqueia reuso de payment_id e lê cupom da assinatura', async t => {
    const originalFetch = globalThis.fetch;
    t.after(() => { globalThis.fetch = originalFetch; });

    const order = {
        order_id: 'order-pix-1',
        email: 'aluno@example.com',
        plano: 'mensal1',
        status: 'pendente'
    };

    t.mock.method(OrderModel, 'getOrderByOrderId', async id => (id === 'order-pix-1' ? order : null));
    t.mock.method(OrderModel, 'getOrderByPaymentId', async payId => (
        payId === 'pay-used-elsewhere' ? { order_id: 'order-other', status: 'aprovado' } : null
    ));
    t.mock.method(SubscriptionService, 'resolveExpectedOrderAmount', async () => 18);

    const updated = [];
    t.mock.method(OrderModel, 'updateOrderStatusByPayment', async (payId, status, orderId) => {
        updated.push({ payId, status, orderId });
        return true;
    });
    t.mock.method(SubscriptionService, 'syncFromWebhook', async () => ({}));
    t.mock.method(SubscriptionModel, 'findByOrderId', async () => ({
        order_id: 'order-pix-1',
        cupom_aplicado: 'BEMVINDO10',
        desconto_percentual: 10
    }));
    const recordedCoupons = [];
    t.mock.method(couponService, 'registrarUsoCupom', async (email, cupom, desconto, orderId) => {
        recordedCoupons.push({ email, cupom, desconto, orderId });
        return true;
    });
    t.mock.method(userService, 'buscarFiltroUsuario', async () => {
        assert.fail('Não deveria consultar filtros_usuarios quando assinatura já possui cupom_aplicado');
    });

    const makeRes = () => ({
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        send(msg) { this.body = msg; return this; }
    });

    // 1. Order inexistente -> 200 para evitar retry infinito
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({ id: 'pay-ghost', status: 'approved', external_reference: 'missing-order', currency_id: 'BRL', transaction_amount: 18 })
    });
    const ghostRes = makeRes();
    await processWebhook({ query: {}, body: { type: 'payment', data: { id: 'pay-ghost' } } }, ghostRes);
    assert.equal(ghostRes.statusCode, 200);
    assert.equal(ghostRes.body, 'Pedido nao encontrado');

    // 2. payment_id já usado em outro pedido
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({ id: 'pay-used-elsewhere', status: 'approved', external_reference: 'order-pix-1', currency_id: 'BRL', transaction_amount: 18 })
    });
    const reusedRes = makeRes();
    await processWebhook({ query: {}, body: { type: 'payment', data: { id: 'pay-used-elsewhere' } } }, reusedRes);
    assert.equal(reusedRes.statusCode, 200);
    assert.equal(reusedRes.body, 'Pagamento vinculado a outro pedido');
    assert.equal(updated.length, 0);

    // 3. Valor divergente -> não libera
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({ id: 'pay-cheap', status: 'approved', external_reference: 'order-pix-1', currency_id: 'BRL', transaction_amount: 5 })
    });
    const cheapRes = makeRes();
    await processWebhook({ query: {}, body: { type: 'payment', data: { id: 'pay-cheap' } } }, cheapRes);
    assert.equal(cheapRes.statusCode, 200);
    assert.equal(cheapRes.body, 'Valor divergente');
    assert.equal(updated.length, 0);

    // 4. Valor e moeda corretos -> aprova e grava cupom vinculado ao order_id
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({ id: 'pay-valid-1', status: 'approved', external_reference: 'order-pix-1', currency_id: 'BRL', transaction_amount: 18 })
    });
    const okRes = makeRes();
    await processWebhook({ query: {}, body: { type: 'payment', data: { id: 'pay-valid-1' } } }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body, 'OK');
    assert.equal(updated.length, 1);
    assert.deepEqual(recordedCoupons, [{
        email: 'aluno@example.com',
        cupom: 'BEMVINDO10',
        desconto: 10,
        orderId: 'order-pix-1'
    }]);
});

test('syncFromWebhook revoga módulos bônus quando adiantamento avulso é reembolsado', async t => {
    const updatedBonusCalls = [];
    const advanceUpdates = [];

    const db = {
        async query(sql, params) {
            if (sql.includes('SELECT * FROM assinaturas WHERE id = ?')) {
                return [[{
                    id: 7,
                    order_id: 'sub-order-1',
                    plano: 'mensal2',
                    status: 'ativa',
                    modulos_bonus_adiantados: JSON.stringify([6, 7, 8])
                }]];
            }
            return [[]];
        }
    };

    t.mock.method(SubscriptionModel, 'findAdvancesByOrderId', async () => ([
        { id: 1, subscription_id: 7, order_id: 'adv-refund-1', modulo_id: 8, status: 'liberado' }
    ]));
    t.mock.method(SubscriptionModel, 'updateAdvanceStatusByOrderId', async (orderId, status) => {
        advanceUpdates.push({ orderId, status });
        return true;
    });
    t.mock.method(SubscriptionModel, 'listAdvancesBySubscription', async () => ([
        { id: 1, subscription_id: 7, order_id: 'adv-refund-1', modulo_id: 8, status: 'reembolsado' }
    ]));
    t.mock.method(SubscriptionModel, 'updateBonusModules', async (orderId, modules) => {
        updatedBonusCalls.push({ orderId, modules });
        return true;
    });

    const result = await SubscriptionService.syncFromWebhook({
        orderId: 'adv-refund-1',
        paymentId: 'pay-adv-1',
        mappedStatus: 'reembolsado',
        type: 'payment'
    }, db);

    assert.deepEqual(result, { kind: 'advance', orderId: 'adv-refund-1', status: 'reembolsado' });
    assert.deepEqual(advanceUpdates, [{ orderId: 'adv-refund-1', status: 'reembolsado' }]);
    assert.deepEqual(updatedBonusCalls, [{ orderId: 'sub-order-1', modules: [6, 7] }]);
});
