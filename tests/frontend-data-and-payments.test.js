const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const pool = require('../src/config/database.js');
const instructorsModule = require('../src/frontend/js/data/instructors.js');
const curriculumModule = require('../src/frontend/js/data/curriculum.js');
const { verifyMercadoPagoWebhook } = require('../src/middlewares/verifyWebhook.js');
const OrderModel = require('../src/models/OrderModel.js');
const SubscriptionModel = require('../src/models/SubscriptionModel');
const userService = require('../src/services/checkout/userService.js');
const couponService = require('../src/services/checkout/couponService.js');
const { processWebhook } = require('../src/controllers/webhook.controller.js');
const { SubscriptionService } = require('../src/services/subscription/subscriptionService.js');

after(async () => {
    await pool.end();
});

test('Instructors registry: equipe tem exatamente João Marcelo, com metadados completos', () => {
    const { INSTRUCTORS, getInstructorInitials, getInstructorById } = instructorsModule;
    assert.ok(Array.isArray(INSTRUCTORS));

    // Regra do projeto: apenas 1 instrutor.
    assert.equal(INSTRUCTORS.length, 1);
    assert.deepEqual(INSTRUCTORS.map(i => i.id), ['joao-marcelo']);

    for (const instructor of INSTRUCTORS) {
        assert.ok(instructor.id && instructor.name && instructor.role && instructor.bio);
        assert.ok(instructor.avatarUrl && instructor.avatarAlt);
        assert.ok(Array.isArray(instructor.specialties) && instructor.specialties.length > 0);
        assert.equal(/alan\s+suzart/i.test(`${instructor.name} ${instructor.bio} ${instructor.avatarUrl}`), false);
    }

    // O curso não é sobre programação: a bio não deve vender formação técnica.
    const joao = getInstructorById('joao-marcelo');
    assert.ok(joao);
    assert.equal(joao.name, 'João Marcelo');

    // Instrutores removidos não podem voltar por engano.
    for (const removido of ['victor', 'marcia-mariz', 'tia-marcia', 'luan-castro', 'nilton-lima-filho', 'eliseu']) {
        assert.equal(getInstructorById(removido), undefined, `${removido} deveria ter sido removido`);
    }

    assert.equal(getInstructorInitials('João Marcelo'), 'JM');
    assert.equal(getInstructorInitials(''), 'MS');
    assert.equal(getInstructorById('joao-marcelo')?.name, 'João Marcelo');
});

test('Curriculum registry: 5 módulos iniciais (21 aulas imediatas) + 5 módulos bônus (20 aulas bônus)', () => {
    const { CURRICULUM_MODULES } = curriculumModule;
    const { getInstructorById } = instructorsModule;

    assert.equal(CURRICULUM_MODULES.length, 10);

    const initialModules = CURRICULUM_MODULES.slice(0, 5);
    const lastFiveBonusModules = CURRICULUM_MODULES.slice(-5);

    for (const mod of initialModules) {
        assert.equal(mod.isBonus, false);
        assert.equal(mod.releaseStatus, 'imediato');
    }
    const initialLessonsCount = initialModules.reduce((acc, mod) => acc + mod.lessons.length, 0);
    assert.equal(initialLessonsCount, 21);

    for (const mod of lastFiveBonusModules) {
        assert.equal(mod.isBonus, true);
        assert.equal(mod.instructorId, 'joao-marcelo');
        assert.equal(mod.releaseStatus, 'agendado');
        assert.equal(mod.lessons.length, 4);
    }
    const bonusLessonsCount = lastFiveBonusModules.reduce((acc, mod) => acc + mod.lessons.length, 0);
    assert.equal(bonusLessonsCount, 20);

    const totalLessons = CURRICULUM_MODULES.reduce((acc, mod) => acc + mod.lessons.length, 0);
    assert.equal(totalLessons, 41);

    // O espelho do frontend e a fonte de verdade (domain) precisam ter
    // exatamente as mesmas aulas. Foi essa divergência que fez o site
    // anunciar "20 aulas iniciais" quando a API entregava 21 (a aula m4a4
    // existia só no backend, e o módulo 4 aparecia com 3 aulas no site).
    const domainModules = require('../src/domain/curriculumModules.js').CURRICULUM_MODULES;
    assert.deepEqual(
        CURRICULUM_MODULES.map(mod => mod.lessons.map(l => l.id)),
        domainModules.map(mod => mod.lessons.map(l => l.id)),
        'frontend/data/curriculum.js divergiu de domain/curriculumModules.js'
    );

    for (const mod of CURRICULUM_MODULES) {
        assert.ok(getInstructorById(mod.instructorId), `Instrutor inválido no módulo ${mod.id}: ${mod.instructorId}`);
        for (const lesson of mod.lessons) {
            assert.ok(lesson.id && lesson.title && lesson.duration && lesson.desc);
            assert.ok(lesson.releaseStatus === 'imediato' || lesson.releaseStatus === 'agendado');
        }
    }
});

test('verifyMercadoPagoWebhook: normaliza data.id em lowercase e rejeita assinaturas inválidas', () => {
    const prevSecret = process.env.MP_WEBHOOK_SECRET;
    process.env.MP_WEBHOOK_SECRET = 'test-webhook-secret-key';

    try {
        const ts = String(Math.floor(Date.now() / 1000));
        const requestId = 'req-123';
        const dataId = 'ABC123XYZ';
        const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
        const v1 = crypto.createHmac('sha256', process.env.MP_WEBHOOK_SECRET).update(manifest).digest('hex');

        let nextCalled = false;
        const req = {
            ip: '127.0.0.1',
            headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': requestId },
            query: { 'data.id': dataId },
            body: {}
        };
        const res = {
            statusCode: 200,
            status(code) { this.statusCode = code; return this; },
            json(payload) { this.payload = payload; return this; }
        };

        verifyMercadoPagoWebhook(req, res, () => { nextCalled = true; });
        assert.equal(nextCalled, true);

        let rejectedStatus = null;
        const badReq = {
            ip: '127.0.0.1',
            headers: { 'x-signature': `ts=${ts},v1=invalido`, 'x-request-id': requestId },
            query: { 'data.id': dataId },
            body: {}
        };
        verifyMercadoPagoWebhook(
            badReq,
            { status(code) { rejectedStatus = code; return this; }, json() { return this; } },
            () => { assert.fail('Não deve chamar next() com hash inválido'); }
        );
        assert.equal(rejectedStatus, 401);
    } finally {
        if (prevSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
        else process.env.MP_WEBHOOK_SECRET = prevSecret;
    }
});

test('processWebhook: garante idempotência e evita regressão em subscription_preapproval', async t => {
    const originalFetch = globalThis.fetch;
    const originalGetOrder = OrderModel.getOrderByOrderId;
    const originalUpdateStatus = OrderModel.updateOrderStatusByPayment;

    let currentStatus = 'pendente';
    let updateCalls = 0;

    globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
            external_reference: 'order-sub-1',
            status: 'authorized'
        })
    });

    OrderModel.getOrderByOrderId = async () => ({
        order_id: 'order-sub-1',
        email: 'aluna@example.com',
        status: currentStatus
    });

    OrderModel.updateOrderStatusByPayment = async (_paymentId, status) => {
        updateCalls += 1;
        currentStatus = status;
        return true;
    };

    t.mock.method(userService, 'buscarFiltroUsuario', async () => null);
    t.mock.method(couponService, 'registrarUsoCupom', async () => true);
    t.mock.method(SubscriptionService, 'syncFromWebhook', async () => null);

    try {
        const makeRes = () => ({
            statusCode: null,
            body: null,
            status(code) { this.statusCode = code; return this; },
            send(msg) { this.body = msg; return this; }
        });
        const res1 = makeRes();
        await processWebhook({ query: {}, body: { type: 'subscription_preapproval', data: { id: 'sub-999' } } }, res1);
        assert.equal(res1.statusCode, 200);
        assert.equal(res1.body, 'OK');
        assert.equal(updateCalls, 1);
        assert.equal(currentStatus, 'aprovado');

        const res2 = makeRes();
        await processWebhook({ query: {}, body: { type: 'subscription_preapproval', data: { id: 'sub-999' } } }, res2);
        assert.equal(res2.statusCode, 200);
        assert.equal(res2.body, 'Duplicata');
        assert.equal(updateCalls, 1);

        globalThis.fetch = async () => ({
            ok: true,
            status: 200,
            json: async () => ({ external_reference: 'order-sub-1', status: 'pending' })
        });
        const res3 = makeRes();
        await processWebhook({ query: {}, body: { type: 'subscription_preapproval', data: { id: 'sub-999' } } }, res3);
        assert.equal(res3.statusCode, 200);
        assert.equal(res3.body, 'Duplicata');
        assert.equal(updateCalls, 1);
        assert.equal(currentStatus, 'aprovado');
    } finally {
        globalThis.fetch = originalFetch;
        OrderModel.getOrderByOrderId = originalGetOrder;
        OrderModel.updateOrderStatusByPayment = originalUpdateStatus;
    }
});

test('processWebhook: processa fatura recorrente autorizada e não libera acesso com valor divergente', async t => {
    const originalFetch = globalThis.fetch;
    const previousToken = process.env.MP_ACCESS_TOKEN;
    process.env.MP_ACCESS_TOKEN = 'TEST-webhook-token';

    const invoice = {
        id: 'authorized-invoice-1',
        external_reference: 'subscription-order-1',
        preapproval_id: 'preapproval-1',
        transaction_amount: '20.00',
        currency_id: 'BRL',
        debit_date: '2026-11-30T12:00:00.000Z',
        payment: {
            id: 'mp-payment-1',
            status: 'approved',
            status_detail: 'accredited',
            date_approved: '2026-11-30T12:00:00.000Z'
        }
    };
    const recorded = [];
    const synced = [];
    const updatedOrders = [];

    globalThis.fetch = async url => {
        assert.equal(
            url,
            'https://api.mercadopago.com/authorized_payments/authorized-invoice-1'
        );
        return { ok: true, json: async () => ({ ...invoice }) };
    };

    t.after(() => {
        globalThis.fetch = originalFetch;
        if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
        else process.env.MP_ACCESS_TOKEN = previousToken;
    });

    t.mock.method(OrderModel, 'getOrderByOrderId', async orderId => ({
        order_id: orderId,
        preference_id: 'preapproval-1',
        email: 'buyer@example.com',
        status: 'aprovado'
    }));
    t.mock.method(OrderModel, 'updateOrderStatusByPayment', async (paymentId, status, orderId) => {
        updatedOrders.push({ paymentId, status, orderId });
        return true;
    });
    t.mock.method(SubscriptionService, 'ensureSyncedSubscription', async () => ({
        id: 7,
        order_id: 'subscription-order-1',
        valor_mensal: 20
    }));
    t.mock.method(SubscriptionModel, 'upsertAuthorizedPayment', async data => {
        recorded.push(data);
        return true;
    });
    t.mock.method(SubscriptionService, 'syncFromWebhook', async data => {
        synced.push(data);
        return null;
    });

    const makeRes = () => ({
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        send(message) { this.body = message; return this; }
    });

    const approvedRes = makeRes();
    await processWebhook({
        query: {},
        body: { type: 'subscription_authorized_payment', data: { id: 'authorized-invoice-1' } }
    }, approvedRes);
    assert.equal(approvedRes.statusCode, 200);
    assert.equal(approvedRes.body, 'OK');
    assert.equal(recorded[0].status, 'approved');
    assert.equal(synced[0].mappedStatus, 'aprovado');
    assert.equal(synced[0].type, 'subscription_authorized_payment');
    assert.equal(updatedOrders[0].paymentId, 'mp-payment-1');

    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({ ...invoice, id: 'authorized-invoice-2', transaction_amount: '19.99' })
    });
    const mismatchRes = makeRes();
    await processWebhook({
        query: {},
        body: { type: 'subscription_authorized_payment', data: { id: 'authorized-invoice-1' } }
    }, mismatchRes);
    assert.equal(mismatchRes.statusCode, 200);
    assert.equal(mismatchRes.body, 'Fatura registrada');
    assert.equal(recorded[1].status, 'amount_mismatch');
    assert.equal(synced.length, 1);
});
