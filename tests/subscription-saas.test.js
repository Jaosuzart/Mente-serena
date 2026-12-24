const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../src/config/database');
const app = require('../src/app');
const OrderModel = require('../src/models/OrderModel');
const UserModel = require('../src/models/UserModel');
const { SubscriptionService, computeEntitlements } = require('../src/services/subscription/subscriptionService');
const JwtHelper = require('../src/helpers/jwt.helper');

function createInMemorySubDb() {
    const state = {
        assinaturas: [],
        adiantamentos_aulas: [],
        async query(sql, params = []) {
            const clean = sql.replace(/\s+/g, ' ').trim();
            if (clean.startsWith('CREATE TABLE IF NOT EXISTS')) {
                return [{ affectedRows: 0 }];
            }
            if (clean.startsWith('INSERT INTO assinaturas')) {
                const [
                    subscription_code, order_id, mp_preapproval_id, mp_payment_id,
                    nome, email, plano, status, valor_mensal, cupom_aplicado,
                    desconto_percentual, inicio_em, proximo_vencimento_em,
                    adiantamento_habilitado, aulas_iniciais_liberadas,
                    modulos_bonus_adiantados, assinatura_digital_hash
                ] = params;
                const existing = state.assinaturas.find(r => r.order_id === order_id);
                if (existing) {
                    existing.mp_preapproval_id = mp_preapproval_id || existing.mp_preapproval_id;
                    existing.mp_payment_id = mp_payment_id || existing.mp_payment_id;
                    existing.status = status;
                    existing.modulos_bonus_adiantados = modulos_bonus_adiantados;
                    return [{ affectedRows: 1 }];
                }
                const id = state.assinaturas.length + 1;
                state.assinaturas.push({
                    id, subscription_code, order_id, mp_preapproval_id, mp_payment_id,
                    nome, email, plano, status, valor_mensal, cupom_aplicado,
                    desconto_percentual, inicio_em, proximo_vencimento_em,
                    adiantamento_habilitado, aulas_iniciais_liberadas,
                    modulos_bonus_adiantados, assinatura_digital_hash,
                    assinado_em: new Date(), created_at: new Date()
                });
                return [{ insertId: id }];
            }
            if (clean.startsWith('SELECT * FROM assinaturas WHERE order_id = ?')) {
                const row = state.assinaturas.find(r => r.order_id === params[0]);
                return [row ? [row] : []];
            }
            if (clean.startsWith('SELECT * FROM assinaturas WHERE id = ?')) {
                const row = state.assinaturas.find(r => r.id === Number(params[0]));
                return [row ? [row] : []];
            }
            if (clean.startsWith('SELECT * FROM assinaturas WHERE mp_preapproval_id = ?')) {
                const row = state.assinaturas.find(r => r.mp_preapproval_id === params[0]);
                return [row ? [row] : []];
            }
            if (clean.startsWith('SELECT * FROM assinaturas WHERE LOWER(TRIM(email)) = ?')) {
                const rows = state.assinaturas.filter(r => r.email.toLowerCase() === params[0].toLowerCase());
                return [rows.slice(-1)];
            }
            if (clean.startsWith('UPDATE assinaturas SET modulos_bonus_adiantados = ?')) {
                const [bonusJson, enableAdv, orderId] = params;
                const row = state.assinaturas.find(r => r.order_id === orderId);
                if (!row) return [{ affectedRows: 0 }];
                row.modulos_bonus_adiantados = bonusJson;
                row.adiantamento_habilitado = Math.max(Number(row.adiantamento_habilitado || 0), Number(enableAdv || 0));
                return [{ affectedRows: 1 }];
            }
            if (clean.startsWith('UPDATE assinaturas SET status = ?')) {
                const [status, mpPre, mpPay, inicioEm, proxVenc, bonusJson, advHab, orderId] = params;
                const row = state.assinaturas.find(r => r.order_id === orderId);
                if (!row) return [{ affectedRows: 0 }];
                row.status = status;
                if (mpPre !== null) row.mp_preapproval_id = mpPre;
                if (mpPay !== null) row.mp_payment_id = mpPay;
                if (row.inicio_em === null && inicioEm !== null) row.inicio_em = inicioEm;
                if (proxVenc !== null) row.proximo_vencimento_em = proxVenc;
                if (bonusJson !== null) row.modulos_bonus_adiantados = bonusJson;
                if (advHab !== null) row.adiantamento_habilitado = advHab;
                return [{ affectedRows: 1 }];
            }
            if (clean.startsWith('INSERT INTO adiantamentos_aulas')) {
                const [subscription_id, order_id, email, modulo_id, tipo, valor_pago, mp_preference_id, status, liberado_em] = params;
                const id = state.adiantamentos_aulas.length + 1;
                state.adiantamentos_aulas.push({
                    id, subscription_id, order_id, email, modulo_id, tipo, valor_pago,
                    mp_preference_id, mp_payment_id: null, status, liberado_em, created_at: new Date()
                });
                return [{ insertId: id }];
            }
            if (clean.startsWith('SELECT * FROM adiantamentos_aulas WHERE order_id = ?')) {
                return [state.adiantamentos_aulas.filter(a => a.order_id === params[0])];
            }
            if (clean.startsWith('SELECT * FROM adiantamentos_aulas WHERE subscription_id = ?')) {
                return [state.adiantamentos_aulas.filter(a => a.subscription_id === Number(params[0]))];
            }
            if (clean.startsWith('UPDATE adiantamentos_aulas SET status = \'liberado\'')) {
                const [mpPay, now, orderId] = params;
                const items = state.adiantamentos_aulas.filter(a => a.order_id === orderId);
                for (const item of items) {
                    item.status = 'liberado';
                    item.mp_payment_id = mpPay || item.mp_payment_id;
                    item.liberado_em = item.liberado_em || now;
                }
                return [{ affectedRows: items.length }];
            }
            return [[]];
        }
    };
    return state;
}

let server;
after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
});

test('computeEntitlements: libera 20 aulas iniciais no Básico e todos os 6 bônus de relacionamentos no Pro', () => {
    const basicEnt = computeEntitlements({
        plano: 'mensal1',
        status: 'ativa',
        inicio_em: new Date(),
        modulos_bonus_adiantados: []
    }, []);
    assert.equal(basicEnt.isActive, true);
    assert.equal(basicEnt.unlockedLessonsCount, 21);
    assert.deepEqual(basicEnt.unlockedModuleIds, [1, 2, 3, 4, 5]);
    assert.deepEqual(basicEnt.lockedBonusModuleIds, [6, 7, 8, 9, 10, 11]);

    const proEnt = computeEntitlements({
        plano: 'mensal3',
        status: 'ativa',
        inicio_em: new Date(),
        modulos_bonus_adiantados: [6, 7, 8, 9, 10, 11]
    }, []);
    assert.equal(proEnt.unlockedLessonsCount, 45);
    assert.deepEqual(proEnt.unlockedModuleIds, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.deepEqual(proEnt.lockedBonusModuleIds, []);
    assert.equal(proEnt.canAdvanceAnyBonus, false);
});

test('SubscriptionService: ciclo completo de assinatura digital, ativação por webhook e adiantamento de módulos bônus', async t => {
    const db = createInMemorySubDb();
    const orders = new Map();

    t.mock.method(OrderModel, 'getOrderByOrderId', async id => orders.get(id) || null);
    t.mock.method(OrderModel, 'createOrder', async data => {
        orders.set(data.order_id, { ...data });
        return orders.size;
    });
    t.mock.method(OrderModel, 'updatePreferenceId', async (orderId, prefId) => {
        const o = orders.get(orderId);
        if (o) o.preference_id = prefId;
        return Boolean(o);
    });
    t.mock.method(OrderModel, 'updateOrderStatusByPayment', async (payId, status, orderId) => {
        const o = orders.get(orderId);
        if (o) {
            o.status = status;
            o.payment_id = payId;
        }
        return Boolean(o);
    });

    const subOrderId = 'order-sub-digital-001';
    orders.set(subOrderId, {
        order_id: subOrderId,
        preference_id: 'preapproval-123',
        nome: 'Ana Paula',
        email: 'ana@exemplo.com',
        plano: 'mensal1',
        status: 'pendente'
    });

    const pending = await SubscriptionService.registerPendingSubscription({
        orderId: subOrderId,
        mpPreapprovalId: 'preapproval-123',
        nome: 'Ana Paula',
        email: 'ana@exemplo.com',
        plano: 'mensal1',
        valorMensal: 20
    }, db);

    assert.equal(pending.status, 'pendente');
    assert.match(pending.assinatura_digital_hash, /^[a-f0-9]{64}$/);

    await SubscriptionService.syncFromWebhook({
        orderId: subOrderId,
        paymentId: 'preapproval-123',
        mappedStatus: 'aprovado',
        type: 'subscription_preapproval'
    }, db);

    const activeStatus = await SubscriptionService.getSubscriptionStatus({ orderId: subOrderId }, db);
    assert.equal(activeStatus.found, true);
    assert.equal(activeStatus.subscription.status, 'ativa');
    assert.equal(activeStatus.entitlements.unlockedLessonsCount, 21);
    assert.equal(activeStatus.entitlements.canAdvanceAnyBonus, true);

    const advanceCheckout = await SubscriptionService.requestLessonAdvance(
        { email: 'ana@exemplo.com', orderId: subOrderId, advanceAll: true },
        db,
        () => ({
            create: async ({ body }) => {
                assert.equal(body.items[0].unit_price, 20);
                return { id: 'pref-adv-1', init_point: 'https://www.mercadopago.com.br/checkout/adv-1' };
            }
        })
    );

    assert.equal(advanceCheckout.unlockedImmediately, false);
    assert.equal(advanceCheckout.amount, 20);
    assert.equal(advanceCheckout.init_point, 'https://www.mercadopago.com.br/checkout/adv-1');
    await SubscriptionService.syncFromWebhook({
        orderId: advanceCheckout.advanceOrderId,
        paymentId: 'pay-adv-999',
        mappedStatus: 'aprovado',
        type: 'payment'
    }, db);

    const afterAdvance = await SubscriptionService.getSubscriptionStatus({ orderId: subOrderId }, db);
    assert.equal(afterAdvance.entitlements.unlockedLessonsCount, 45);
    assert.deepEqual(afterAdvance.entitlements.unlockedModuleIds, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test('HTTP /api/v1/subscriptions/plans expõe planos, 20 aulas iniciais e 5 bônus de relacionamentos', async () => {
    server = await new Promise(resolve => {
        const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const res = await fetch(`${base}/api/v1/subscriptions/plans`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.catalog.initialLessonsCount, 21);
    assert.equal(body.data.catalog.bonusModulesCount, 6);
    assert.equal(body.data.catalog.bonusInstructor.name, 'João Marcelo');
    // 4 planos mensais (trial + 3 níveis) + 3 planos de período (cobrança única).
    assert.equal(body.data.plans.length, 7);

    const ids = body.data.plans.map(p => p.id);
    for (const id of ['trial', 'mensal1', 'mensal2', 'mensal3', 'bimestral1', 'trimestral1', 'anual1']) {
        assert.ok(ids.includes(id), `Plano ausente na API: ${id}`);
    }

    const anual = body.data.plans.find(p => p.id === 'anual1');
    assert.equal(anual.months, 12);
    assert.equal(anual.price, 300);
});

test('rotas privadas de assinatura rejeitam requisições sem JWT válido', async () => {
    const base = `http://127.0.0.1:${server.address().port}`;
    const requests = [
        ['GET', '/api/v1/subscriptions/status'],
        ['POST', '/api/v1/subscriptions/advance'],
        ['POST', '/api/v1/subscriptions/cancel']
    ];

    for (const [method, path] of requests) {
        const response = await fetch(`${base}${path}`, {
            method,
            headers: method === 'POST' ? { 'Content-Type': 'application/json' } : {},
            body: method === 'POST' ? '{}' : undefined
        });
        assert.equal(response.status, 401, `${method} ${path} deve exigir autenticação`);
    }
});

test('status, avanço e cancelamento usam a identidade do JWT, não os dados enviados pelo cliente', async t => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-subscription-secret';
    t.after(() => {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    });

    const identity = {
        id: 1,
        email: 'titular@example.com',
        orderId: 'order-owned-by-token',
        role: 'aluno'
    };
    const token = JwtHelper.generateToken(identity, '1h');
    const base = `http://127.0.0.1:${server.address().port}`;
    const calls = {};

    // O middleware agora consulta o banco para confirmar que a conta existe e está ativa.
    t.mock.method(UserModel, 'findById', async id => ({
        id: Number(id),
        nome: 'Titular',
        email: 'titular@example.com',
        role: 'aluno',
        ativo: true
    }));

    t.mock.method(SubscriptionService, 'getSubscriptionStatus', async args => {
        calls.status = args;
        return { found: false };
    });
    t.mock.method(SubscriptionService, 'requestLessonAdvance', async args => {
        calls.advance = args;
        return { unlockedImmediately: true };
    });
    t.mock.method(SubscriptionService, 'cancelSubscription', async args => {
        calls.cancel = args;
        return { cancelled: true };
    });

    const authorization = { Authorization: `Bearer ${token}` };
    const statusResponse = await fetch(
        `${base}/api/v1/subscriptions/status?email=other@example.com&order_id=other-order`,
        { headers: authorization }
    );
    assert.equal(statusResponse.status, 200);

    const advanceResponse = await fetch(`${base}/api/v1/subscriptions/advance`, {
        method: 'POST',
        headers: { ...authorization, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email: 'other@example.com',
            order_id: 'other-order',
            modulo_id: 6
        })
    });
    assert.equal(advanceResponse.status, 200);

    const cancelResponse = await fetch(`${base}/api/v1/subscriptions/cancel`, {
        method: 'POST',
        headers: { ...authorization, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'other@example.com', order_id: 'other-order' })
    });
    assert.equal(cancelResponse.status, 200);

    assert.deepEqual(calls.status, {
        orderId: identity.orderId,
        email: identity.email
    });
    assert.deepEqual(calls.advance, {
        email: identity.email,
        orderId: identity.orderId,
        moduloId: 6,
        advanceAll: false
    });
    assert.deepEqual(calls.cancel, {
        email: identity.email,
        orderId: identity.orderId
    });
});

test('a conversão de trial em assinatura paga ativa o plano e mantém a data de cobrança determinística', async t => {
    const db = createInMemorySubDb();
    const orderId = 'order-trial-renewal-001';
    const orders = new Map([[orderId, {
        order_id: orderId,
        preference_id: 'preapproval-trial-001',
        nome: 'Ana Paula',
        email: 'ana@example.com',
        plano: 'trial',
        status: 'pendente'
    }]]);

    t.mock.method(OrderModel, 'getOrderByOrderId', async id => orders.get(id) || null);

    await SubscriptionService.registerPendingSubscription({
        orderId,
        mpPreapprovalId: 'preapproval-trial-001',
        nome: 'Ana Paula',
        email: 'ana@example.com',
        plano: 'trial',
        valorMensal: 20
    }, db);

    await SubscriptionService.syncFromWebhook({
        orderId,
        paymentId: 'preapproval-trial-001',
        mappedStatus: 'aprovado',
        type: 'subscription_preapproval',
        effectiveAt: '2026-01-01T12:00:00.000Z'
    }, db);

    await SubscriptionService.syncFromWebhook({
        orderId,
        paymentId: 'renewal-payment-001',
        mappedStatus: 'aprovado',
        type: 'subscription_authorized_payment',
        effectiveAt: '2026-01-16T12:00:00.000Z'
    }, db);

    const result = await SubscriptionService.getSubscriptionStatus({ orderId }, db);
    assert.equal(result.subscription.status, 'ativa');
    assert.equal(
        new Date(result.subscription.proximoVencimentoEm).toISOString(),
        '2026-02-16T12:00:00.000Z'
    );

    const monthEndOrderId = 'order-month-end-renewal-001';
    orders.set(monthEndOrderId, {
        order_id: monthEndOrderId,
        preference_id: 'preapproval-month-end-001',
        nome: 'Joana Silva',
        email: 'joana@example.com',
        plano: 'mensal1',
        status: 'pendente'
    });
    await SubscriptionService.registerPendingSubscription({
        orderId: monthEndOrderId,
        mpPreapprovalId: 'preapproval-month-end-001',
        nome: 'Joana Silva',
        email: 'joana@example.com',
        plano: 'mensal1',
        valorMensal: 20
    }, db);
    await SubscriptionService.syncFromWebhook({
        orderId: monthEndOrderId,
        paymentId: 'preapproval-month-end-001',
        mappedStatus: 'aprovado',
        type: 'subscription_preapproval',
        effectiveAt: '2026-01-01T12:00:00.000Z'
    }, db);
    await SubscriptionService.syncFromWebhook({
        orderId: monthEndOrderId,
        paymentId: 'renewal-payment-month-end-001',
        mappedStatus: 'aprovado',
        type: 'subscription_authorized_payment',
        effectiveAt: '2026-01-31T12:00:00.000Z'
    }, db);

    const monthEnd = await SubscriptionService.getSubscriptionStatus({ orderId: monthEndOrderId }, db);
    assert.equal(
        new Date(monthEnd.subscription.proximoVencimentoEm).toISOString(),
        '2026-02-28T12:00:00.000Z'
    );
});
