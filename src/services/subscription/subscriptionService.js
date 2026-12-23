const crypto = require('node:crypto');
const { MercadoPagoConfig, Preference, PreApproval } = require('mercadopago');
const { getPlan, listPlans, ADVANCE_PRICING } = require('../../config/plans');
const { CURRICULUM_MODULES, UPCOMING_COURSES = [], getInstructorById } = require('../../domain/curriculum');
const OrderModel = require('../../models/OrderModel');
const SubscriptionModel = require('../../models/SubscriptionModel');
const JwtHelper = require('../../helpers/jwt.helper');
const defaultDb = require('../../config/database');

const MP_FETCH_TIMEOUT_MS = 15000;
const ACTIVE_STATUSES = new Set(['ativa', 'trial']);

function normalizeEmail(email) {
    return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function getSafeFrontendUrl() {
    const configured = (process.env.FRONTEND_URL || '').trim();
    if (configured && !configured.includes('localhost') && /^https:\/\//i.test(configured)) {
        return configured.replace(/\/$/, '');
    }
    return 'https://menteserena.life';
}

function getBonusModulesCatalog() {
    return CURRICULUM_MODULES.filter(m => m.isBonus);
}

function getInitialModulesCatalog() {
    return CURRICULUM_MODULES.filter(m => !m.isBonus);
}

function getCatalogSummary() {
    const initialModules = getInitialModulesCatalog();
    const bonusModules = getBonusModulesCatalog();
    return {
        totalModules: CURRICULUM_MODULES.length,
        initialModulesCount: initialModules.length,
        initialLessonsCount: initialModules.reduce((acc, mod) => acc + mod.lessons.length, 0),
        bonusModulesCount: bonusModules.length,
        bonusLessonsCount: bonusModules.reduce((acc, mod) => acc + mod.lessons.length, 0),
        totalLessonsCount: CURRICULUM_MODULES.reduce((acc, mod) => acc + mod.lessons.length, 0),
        // Instrutor dos módulos bônus: João Marcelo (equipe atual tem 1 instrutor).
        bonusInstructor: getInstructorById('joao-marcelo') || null,
        upcomingCourses: UPCOMING_COURSES.map(course => ({
            ...course,
            instructorName: getInstructorById(course.instructorId)?.name || 'Equipe Presença Magnética'
        }))
    };
}

function generateDigitalSignatureHash({ orderId, email, plano, timestamp }) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET não configurado: impossível gerar o selo digital da assinatura.');
    }
    const payload = `${orderId}|${normalizeEmail(email)}|${plano}|${timestamp}`;
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function addDays(date, days) {
    const d = new Date(date);
    d.setUTCDate(d.getUTCDate() + days);
    return d;
}

function addMonths(date, months) {
    const d = new Date(date);
    const dayOfMonth = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + months);
    const lastDayOfMonth = new Date(Date.UTC(
        d.getUTCFullYear(),
        d.getUTCMonth() + 1,
        0
    )).getUTCDate();
    d.setUTCDate(Math.min(dayOfMonth, lastDayOfMonth));
    return d;
}

function mapOrderStatusToSubscriptionStatus(orderStatus, planId) {
    if (orderStatus === 'aprovado') {
        return planId === 'trial' ? 'trial' : 'ativa';
    }
    if (orderStatus === 'cancelado' || orderStatus === 'reembolsado') return 'cancelada';
    if (orderStatus === 'pausado') return 'pausada';
    if (orderStatus === 'recusado' || orderStatus === 'erro_mp') return 'inadimplente';
    return 'pendente';
}

function computeEntitlements(subscription, advances = [], now = new Date()) {
    const plan = subscription ? getPlan(subscription.plano) : null;
    const isActive = Boolean(subscription && ACTIVE_STATUSES.has(subscription.status));

    const startDate = subscription?.inicio_em ? new Date(subscription.inicio_em) : null;
    const daysSinceStart = startDate && !Number.isNaN(startDate.getTime())
        ? Math.max(0, Math.floor((now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)))
        : 0;

    const approvedAdvanceIds = new Set(
        (advances || [])
            .filter(item => item.status === 'liberado')
            .map(item => Number(item.modulo_id))
    );
    const persistedBonusIds = new Set(subscription?.modulos_bonus_adiantados || []);
    const planBonusIds = new Set(plan?.bonusModulesIncluded || []);

    const modules = CURRICULUM_MODULES.map(mod => {
        const instructor = getInstructorById(mod.instructorId);
        let unlocked = false;
        let unlockReason = 'Assinatura pendente ou não localizada';

        if (isActive) {
            if (!mod.isBonus) {
                unlocked = true;
                unlockReason = 'Módulo inicial liberado (20 aulas iniciais)';
            } else if (plan?.adiantamentoIncluso) {
                unlocked = true;
                unlockReason = 'Adiantamento completo incluso no Plano Avançado (Pro)';
            } else if (approvedAdvanceIds.has(mod.id) || persistedBonusIds.has(mod.id)) {
                unlocked = true;
                unlockReason = 'Módulo bônus liberado via adiantamento';
            } else if (planBonusIds.has(mod.id)) {
                unlocked = true;
                unlockReason = `Incluso no ${plan.name}`;
            } else if (subscription.status === 'ativa' && typeof mod.scheduledDay === 'number' && daysSinceStart >= mod.scheduledDay) {
                unlocked = true;
                unlockReason = `Liberado automaticamente no dia ${mod.scheduledDay} do ciclo`;
            } else {
                const daysRemaining = typeof mod.scheduledDay === 'number'
                    ? Math.max(1, mod.scheduledDay - daysSinceStart)
                    : null;
                unlockReason = daysRemaining
                    ? `Liberação programada em ${daysRemaining} dia(s) ou por adiantamento imediato`
                    : 'Disponível por adiantamento imediato ou upgrade para o Plano Avançado';
            }
        }

        return {
            id: mod.id,
            order: mod.order,
            title: mod.title,
            isBonus: mod.isBonus,
            instructorId: mod.instructorId,
            instructorName: instructor ? instructor.name : 'Equipe Presença Magnética',
            instructorRole: instructor ? instructor.role : '',
            lessonsCount: mod.lessons.length,
            scheduledDay: mod.scheduledDay || 0,
            advancePrice: typeof mod.advancePrice === 'number' ? mod.advancePrice : ADVANCE_PRICING.SINGLE_MODULE_PRICE,
            unlocked,
            unlockReason,
            canAdvance: isActive && mod.isBonus && !unlocked
        };
    });

    const lockedBonusModules = modules.filter(m => m.isBonus && !m.unlocked);
    const unlockedLessonsCount = modules
        .filter(m => m.unlocked)
        .reduce((sum, m) => sum + m.lessonsCount, 0);

    return {
        isActive,
        daysSinceStart,
        unlockedLessonsCount,
        totalLessonsCount: CURRICULUM_MODULES.reduce((sum, m) => sum + m.lessons.length, 0),
        unlockedModuleIds: modules.filter(m => m.unlocked).map(m => m.id),
        lockedBonusModuleIds: lockedBonusModules.map(m => m.id),
        canAdvanceAnyBonus: isActive && lockedBonusModules.length > 0,
        advanceAllPrice: plan ? plan.advanceAllBonusPrice : ADVANCE_PRICING.ALL_BONUS_BASIC_PRICE,
        advanceSinglePrice: plan ? plan.advanceSingleModulePrice : ADVANCE_PRICING.SINGLE_MODULE_PRICE,
        modules
    };
}

function assertPaymentMatchesOrder(orderId, mpPayment, expectedAmount) {
    const mpRef = mpPayment?.external_reference ? String(mpPayment.external_reference) : null;
    if (!mpRef) {
        throw new Error('Pagamento do Mercado Pago sem referência externa (order_id).');
    }
    if (orderId && mpRef !== String(orderId)) {
        throw new Error('O pagamento informado no Mercado Pago pertence a outro pedido.');
    }
    if (mpPayment?.status === 'approved') {
        if (mpPayment.currency_id !== 'BRL') {
            throw new Error('Moeda do pagamento diverge do esperado (BRL).');
        }
        if (expectedAmount !== null) {
            const paidAmount = Number(mpPayment.transaction_amount);
            if (!Number.isFinite(paidAmount) || Math.abs(paidAmount - expectedAmount) > 0.01) {
                throw new Error('Valor pago no Mercado Pago diverge do valor do pedido.');
            }
        }
    }
}

class SubscriptionService {
    static async resolveExpectedOrderAmount(orderId, sub = null, db = defaultDb) {
        if (!orderId) return null;
        const advanceItems = await SubscriptionModel.findAdvancesByOrderId(orderId, db);
        if (advanceItems.length > 0) {
            return Number(
                advanceItems.reduce((sum, item) => sum + Number(item.valor_pago || 0), 0).toFixed(2)
            );
        }

        const resolvedSub = sub || await SubscriptionModel.findByOrderId(orderId, db);
        if (resolvedSub && Number.isFinite(Number(resolvedSub.valor_mensal))) {
            return Number(Number(resolvedSub.valor_mensal).toFixed(2));
        }

        const order = await OrderModel.getOrderByOrderId(orderId);
        const plan = order ? getPlan(order.plano) : null;
        return plan ? Number(plan.price.toFixed(2)) : null;
    }

    static async registerPendingSubscription({
        orderId,
        mpPreapprovalId = null,
        nome,
        email,
        plano,
        valorMensal,
        cupom = null,
        desconto = 0
    }, db = defaultDb) {
        const selectedPlan = getPlan(plano);
        if (!selectedPlan) {
            throw new Error('Plano inválido para assinatura digital.');
        }

        const nowIso = new Date().toISOString();
        const codePrefix = String(orderId).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toUpperCase()
            || crypto.randomBytes(6).toString('hex').toUpperCase();
        const subscriptionCode = `MS-${codePrefix}`;
        const signatureHash = generateDigitalSignatureHash({
            orderId,
            email,
            plano,
            timestamp: nowIso
        });

        const bonusIncluded = Array.from(selectedPlan.bonusModulesIncluded || []);

        return SubscriptionModel.upsertFromOrder({
            subscription_code: subscriptionCode,
            order_id: orderId,
            mp_preapproval_id: mpPreapprovalId,
            nome,
            email,
            plano,
            status: 'pendente',
            valor_mensal: valorMensal ?? selectedPlan.price,
            cupom_aplicado: cupom,
            desconto_percentual: desconto,
            adiantamento_habilitado: Boolean(selectedPlan.adiantamentoIncluso),
            aulas_iniciais_liberadas: selectedPlan.initialLessonsCount || 20,
            modulos_bonus_adiantados: bonusIncluded,
            assinatura_digital_hash: signatureHash
        }, db);
    }

    static async syncFromWebhook({ orderId, paymentId = null, mappedStatus, type = 'payment', effectiveAt = null }, db = defaultDb) {
        if (!orderId) return null;

        // 1. Verifica se o webhook refere-se a um adiantamento avulso de módulos bônus
        const advanceItems = await SubscriptionModel.findAdvancesByOrderId(orderId, db);
        if (advanceItems.length > 0) {
            if (mappedStatus === 'aprovado') {
                await SubscriptionModel.approveAdvanceByOrderId(orderId, paymentId, db);
                const subId = advanceItems[0].subscription_id;
                const [subRows] = await db.query(`SELECT * FROM assinaturas WHERE id = ? LIMIT 1`, [subId]);
                const sub = SubscriptionModel.hydrateRow(subRows[0] || null);
                if (sub) {
                    const merged = [
                        ...(sub.modulos_bonus_adiantados || []),
                        ...advanceItems.map(a => Number(a.modulo_id))
                    ];
                    await SubscriptionModel.updateBonusModules(sub.order_id, merged, true, db);
                }
                return { kind: 'advance', orderId, status: 'liberado' };
            }

            if (['reembolsado', 'cancelado', 'recusado'].includes(mappedStatus)) {
                await SubscriptionModel.updateAdvanceStatusByOrderId(orderId, mappedStatus, paymentId, db);
                if (mappedStatus === 'reembolsado' || mappedStatus === 'cancelado') {
                    const subId = advanceItems[0].subscription_id;
                    const [subRows] = await db.query(`SELECT * FROM assinaturas WHERE id = ? LIMIT 1`, [subId]);
                    const sub = SubscriptionModel.hydrateRow(subRows[0] || null);
                    if (sub) {
                        const plan = getPlan(sub.plano);
                        const allAdvances = await SubscriptionModel.listAdvancesBySubscription(sub.id, db);
                        const stillLiberated = allAdvances
                            .filter(a => a.status === 'liberado')
                            .map(a => Number(a.modulo_id));
                        const revokedSet = new Set(advanceItems.map(a => Number(a.modulo_id)));
                        const preserved = (sub.modulos_bonus_adiantados || [])
                            .map(Number)
                            .filter(id => !revokedSet.has(id));
                        const rebuilt = Array.from(new Set([
                            ...preserved,
                            ...(plan?.bonusModulesIncluded || []),
                            ...stillLiberated
                        ]));
                        const hasAdvanceEnabled = Boolean(plan?.adiantamentoIncluso || stillLiberated.length > 0 || preserved.length > 0);
                        await SubscriptionModel.updateBonusModules(sub.order_id, rebuilt, hasAdvanceEnabled, db);
                    }
                }
            }
            return { kind: 'advance', orderId, status: mappedStatus };
        }
        let existingSub = await SubscriptionModel.findByOrderId(orderId, db);
        const order = await OrderModel.getOrderByOrderId(orderId);

        if (!existingSub && order) {
            const plan = getPlan(order.plano);
            if (plan) {
                existingSub = await this.registerPendingSubscription({
                    orderId: order.order_id,
                    mpPreapprovalId: type === 'subscription_preapproval' ? (order.preference_id || paymentId) : null,
                    nome: order.nome || 'Assinante',
                    email: order.email,
                    plano: order.plano,
                    valorMensal: plan.price
                }, db);
            }
        }

        if (!existingSub) return null;

        const plan = getPlan(existingSub.plano);
        const now = effectiveAt ? new Date(effectiveAt) : new Date();
        if (Number.isNaN(now.getTime())) {
            throw new Error('Data de cobrança inválida recebida para sincronizar a assinatura.');
        }
        const isTrialConversion = existingSub.plano === 'trial'
            && type === 'subscription_authorized_payment'
            && mappedStatus === 'aprovado';
        const nextStatus = isTrialConversion
            ? 'ativa'
            : mapOrderStatusToSubscriptionStatus(mappedStatus, existingSub.plano);
        if (existingSub.status === 'cancelada' && nextStatus !== 'cancelada') {
            return existingSub;
        }
        const isActivated = ACTIVE_STATUSES.has(nextStatus);
        const isSuccessfulRecurringPayment = type === 'subscription_authorized_payment'
            && mappedStatus === 'aprovado';
        const shouldRefreshBillingDate = isActivated && (
            isSuccessfulRecurringPayment ||
            existingSub.status !== nextStatus
        );
        const proximoVencimento = shouldRefreshBillingDate
            ? (existingSub.plano === 'trial' && !isTrialConversion
                ? addDays(now, plan?.trialDays || 15)
                : addMonths(now, 1))
            : null;

        const mergedBonus = isActivated && plan
            ? Array.from(new Set([...(existingSub.modulos_bonus_adiantados || []), ...(plan.bonusModulesIncluded || [])]))
            : null;

        await SubscriptionModel.updateStatusByOrderId(orderId, {
            status: nextStatus,
            mpPreapprovalId: type === 'subscription_preapproval' ? (order?.preference_id || paymentId) : null,
            mpPaymentId: ['payment', 'subscription_authorized_payment'].includes(type) ? paymentId : null,
            inicioEm: isActivated ? now : null,
            proximoVencimentoEm: proximoVencimento,
            modulosBonusAdiantados: mergedBonus,
            adiantamentoHabilitado: isActivated && plan?.adiantamentoIncluso ? true : null
        }, db);

        return SubscriptionModel.findByOrderId(orderId, db);
    }

    static async ensureSyncedSubscription({ orderId = null, email = null }, db = defaultDb) {
        let sub = null;
        if (orderId) {
            const cleanOrderId = String(orderId).trim();
            sub = cleanOrderId.toUpperCase().startsWith('MS-')
                ? await SubscriptionModel.findByOrderOrCode(cleanOrderId, db)
                : await SubscriptionModel.findByOrderId(cleanOrderId, db);
        }
        if (!sub && email) {
            sub = await SubscriptionModel.findLatestByEmail(email, db);
        }

        // Fallback de reconciliação: se existir pedido aprovado/pendente em `pedidos` sem linha em `assinaturas`
        if (!sub && orderId) {
            const order = await OrderModel.getOrderByOrderId(String(orderId).trim());
            if (order && getPlan(order.plano)) {
                sub = await this.registerPendingSubscription({
                    orderId: order.order_id,
                    mpPreapprovalId: order.preference_id || null,
                    nome: order.nome || 'Assinante',
                    email: order.email,
                    plano: order.plano,
                    valorMensal: getPlan(order.plano).price
                }, db);

                if (order.status === 'aprovado') {
                    sub = await this.syncFromWebhook({
                        orderId: order.order_id,
                        paymentId: order.payment_id || order.preference_id,
                        mappedStatus: 'aprovado',
                        type: order.plano === 'trial' || order.plano.includes('mensal') ? 'subscription_preapproval' : 'payment'
                    }, db);
                }
            }
        }

        return sub;
    }

    static async getSubscriptionStatus({ orderId = null, email = null }, db = defaultDb) {
        const sub = await this.ensureSyncedSubscription({ orderId, email }, db);
        const catalogSummary = getCatalogSummary();

        if (!sub) {
            return {
                found: false,
                catalog: catalogSummary,
                plans: listPlans(),
                entitlements: computeEntitlements(null, [])
            };
        }

        const advances = await SubscriptionModel.listAdvancesBySubscription(sub.id, db);
        const entitlements = computeEntitlements(sub, advances);
        const plan = getPlan(sub.plano);

        return {
            found: true,
            subscription: {
                id: sub.id,
                subscriptionCode: sub.subscription_code,
                orderId: sub.order_id,
                mpPreapprovalId: sub.mp_preapproval_id,
                nome: sub.nome,
                email: sub.email,
                plano: sub.plano,
                planoNome: plan ? plan.name : sub.plano,
                status: sub.status,
                valorMensal: Number(sub.valor_mensal),
                cupomAplicado: sub.cupom_aplicado,
                descontoPercentual: sub.desconto_percentual,
                inicioEm: sub.inicio_em,
                proximoVencimentoEm: sub.proximo_vencimento_em,
                assinaturaDigitalHash: sub.assinatura_digital_hash,
                assinadoEm: sub.assinado_em
            },
            catalog: catalogSummary,
            entitlements,
            advances
        };
    }

    static async reconcileWithMercadoPago({ orderId = null, preapprovalId = null, paymentId = null }, db = defaultDb) {
        const token = process.env.MP_ACCESS_TOKEN;
        let resolvedOrderId = orderId ? String(orderId).trim() : null;
        let sub = resolvedOrderId ? await this.ensureSyncedSubscription({ orderId: resolvedOrderId }, db) : null;
        let orderRecord = resolvedOrderId ? await OrderModel.getOrderByOrderId(resolvedOrderId) : null;

        if (!sub && !resolvedOrderId && preapprovalId) {
            sub = await SubscriptionModel.findByPreapprovalId(preapprovalId, db);
            if (!sub) {
                orderRecord = await OrderModel.getOrderByPreferenceId(preapprovalId);
                if (orderRecord) {
                    resolvedOrderId = orderRecord.order_id;
                    sub = await this.ensureSyncedSubscription({ orderId: resolvedOrderId }, db);
                }
            }
        }
        if (!sub && !resolvedOrderId && paymentId) {
            orderRecord = await OrderModel.getOrderByPaymentId(paymentId);
            if (orderRecord) {
                resolvedOrderId = orderRecord.order_id;
                sub = await this.ensureSyncedSubscription({ orderId: resolvedOrderId }, db);
            }
        }
        if (sub) {
            resolvedOrderId = sub.order_id;
        }

        const targetPreapprovalId = preapprovalId || sub?.mp_preapproval_id;
        if (!token) {
            return this.getSubscriptionStatus({ orderId: resolvedOrderId }, db);
        }

        let reconciled = false;
        if (targetPreapprovalId) {
            const resp = await fetch(
                `https://api.mercadopago.com/preapproval/${encodeURIComponent(targetPreapprovalId)}`,
                {
                    headers: { Authorization: `Bearer ${token}` },
                    signal: AbortSignal.timeout(MP_FETCH_TIMEOUT_MS)
                }
            );
            if (resp.ok) {
                const mpData = await resp.json();
                const mpRef = mpData.external_reference ? String(mpData.external_reference) : null;

                if (resolvedOrderId) {
                    if (mpRef && mpRef !== String(resolvedOrderId)) {
                        throw new Error('A assinatura consultada no Mercado Pago não pertence ao pedido informado.');
                    }
                    if (!mpRef) {
                        const knownPreapprovalId = sub?.mp_preapproval_id || orderRecord?.preference_id;
                        if (!knownPreapprovalId || String(knownPreapprovalId) !== String(targetPreapprovalId)) {
                            throw new Error('A assinatura consultada não corresponde ao pedido informado.');
                        }
                    }
                } else {
                    if (!mpRef) {
                        throw new Error('Assinatura no Mercado Pago sem referência externa (order_id).');
                    }
                    resolvedOrderId = mpRef;
                }

                let mappedStatus = 'pendente';
                if (mpData.status === 'authorized') mappedStatus = 'aprovado';
                else if (mpData.status === 'cancelled') mappedStatus = 'cancelado';
                else if (mpData.status === 'paused') mappedStatus = 'pausado';

                if (resolvedOrderId && mappedStatus !== 'pendente') {
                    await OrderModel.updateOrderStatusByPayment(null, mappedStatus, resolvedOrderId);
                    await this.syncFromWebhook({
                        orderId: resolvedOrderId,
                        paymentId: targetPreapprovalId,
                        mappedStatus,
                        type: 'subscription_preapproval'
                    }, db);
                    reconciled = true;
                }
            }
        }

        if (!reconciled && paymentId) {
            const resp = await fetch(
                `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
                {
                    headers: { Authorization: `Bearer ${token}` },
                    signal: AbortSignal.timeout(MP_FETCH_TIMEOUT_MS)
                }
            );
            if (resp.ok) {
                const mpData = await resp.json();
                const mpRef = mpData.external_reference ? String(mpData.external_reference) : null;
                if (!mpRef) {
                    throw new Error('Pagamento do Mercado Pago sem referência externa (order_id).');
                }
                if (resolvedOrderId && mpRef !== String(resolvedOrderId)) {
                    throw new Error('O pagamento informado no Mercado Pago pertence a outro pedido.');
                }
                resolvedOrderId = resolvedOrderId || mpRef;

                let mappedStatus = 'pendente';
                if (mpData.status === 'approved') mappedStatus = 'aprovado';
                else if (mpData.status === 'rejected') mappedStatus = 'recusado';
                else if (['refunded', 'charged_back', 'cancelled'].includes(mpData.status)) mappedStatus = 'reembolsado';

                const expectedAmount = await this.resolveExpectedOrderAmount(resolvedOrderId, sub, db);
                assertPaymentMatchesOrder(resolvedOrderId, mpData, expectedAmount);

                if (resolvedOrderId && mappedStatus !== 'pendente') {
                    await OrderModel.updateOrderStatusByPayment(paymentId, mappedStatus, resolvedOrderId);
                    await this.syncFromWebhook({
                        orderId: resolvedOrderId,
                        paymentId,
                        mappedStatus,
                        type: 'payment'
                    }, db);
                    reconciled = true;
                }
            }
        }

        if (!reconciled && resolvedOrderId) {
            try {
                const searchResp = await fetch(
                    `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(resolvedOrderId)}&sort=date_created&criteria=desc&limit=5`,
                    {
                        headers: { Authorization: `Bearer ${token}` },
                        signal: AbortSignal.timeout(MP_FETCH_TIMEOUT_MS)
                    }
                );
                if (searchResp.ok) {
                    const searchData = await searchResp.json();
                    const expectedAmount = await this.resolveExpectedOrderAmount(resolvedOrderId, sub, db);
                    const approvedPayment = (searchData.results || []).find(p => {
                        if (p.status !== 'approved') return false;
                        if (String(p.external_reference || '') !== String(resolvedOrderId)) return false;
                        if (p.currency_id !== 'BRL') return false;
                        if (expectedAmount !== null) {
                            const paid = Number(p.transaction_amount);
                            if (!Number.isFinite(paid) || Math.abs(paid - expectedAmount) > 0.01) return false;
                        }
                        return true;
                    });
                    if (approvedPayment) {
                        const foundPaymentId = String(approvedPayment.id);
                        await OrderModel.updateOrderStatusByPayment(foundPaymentId, 'aprovado', resolvedOrderId);
                        await this.syncFromWebhook({
                            orderId: resolvedOrderId,
                            paymentId: foundPaymentId,
                            mappedStatus: 'aprovado',
                            type: 'payment'
                        }, db);
                    }
                }
            } catch (_) { }
        }

        return this.getSubscriptionStatus({ orderId: resolvedOrderId }, db);
    }

    static async requestLessonAdvance({ email, orderId = null, moduloId = null, advanceAll = false }, db = defaultDb, mpPreferenceFactory = null) {
        const sub = await this.ensureSyncedSubscription({ orderId, email }, db);
        if (!sub) {
            throw new Error('Assinatura não encontrada para o e-mail/pedido informado.');
        }
        if (email && normalizeEmail(email) !== normalizeEmail(sub.email)) {
            throw new Error('O e-mail informado não corresponde ao titular da assinatura.');
        }
        if (!ACTIVE_STATUSES.has(sub.status)) {
            throw new Error('A assinatura precisa estar ativa ou em período de teste para solicitar adiantamento de aulas.');
        }

        const advances = await SubscriptionModel.listAdvancesBySubscription(sub.id, db);
        const entitlements = computeEntitlements(sub, advances);

        const targetModuleIds = advanceAll
            ? entitlements.lockedBonusModuleIds
            : [Number(moduloId)];

        if (targetModuleIds.length === 0 || targetModuleIds.some(id => !Number.isInteger(id))) {
            throw new Error('Nenhum módulo bônus elegível para adiantamento foi informado.');
        }

        const invalidTarget = targetModuleIds.find(id => {
            const mod = CURRICULUM_MODULES.find(m => m.id === id);
            return !mod || !mod.isBonus;
        });
        if (invalidTarget) {
            throw new Error('Somente os 5 módulos bônus podem ser adiantados.');
        }

        const alreadyUnlocked = targetModuleIds.every(id => entitlements.unlockedModuleIds.includes(id));
        if (alreadyUnlocked) {
            return {
                unlockedImmediately: true,
                alreadyUnlocked: true,
                unlockedModuleIds: entitlements.unlockedModuleIds,
                entitlements
            };
        }

        const plan = getPlan(sub.plano);
        const pendingIds = targetModuleIds.filter(id => !entitlements.unlockedModuleIds.includes(id));
        if (plan?.adiantamentoIncluso) {
            const advanceOrderId = `adv-${crypto.randomUUID()}`;
            await SubscriptionModel.createAdvanceItems({
                subscriptionId: sub.id,
                orderId: advanceOrderId,
                email: sub.email,
                moduleIds: pendingIds,
                tipo: 'plano_pro',
                valorPago: 0,
                status: 'liberado'
            }, db);

            const mergedBonus = Array.from(new Set([...(sub.modulos_bonus_adiantados || []), ...pendingIds]));
            await SubscriptionModel.updateBonusModules(sub.order_id, mergedBonus, true, db);

            const refreshed = await this.getSubscriptionStatus({ orderId: sub.order_id }, db);
            return {
                unlockedImmediately: true,
                unlockedModuleIds: refreshed.entitlements.unlockedModuleIds,
                subscription: refreshed.subscription,
                entitlements: refreshed.entitlements
            };
        }

        // Cobrança avulsa de adiantamento via Mercado Pago
        const totalPrice = advanceAll || pendingIds.length >= 2
            ? Math.min(pendingIds.length * ADVANCE_PRICING.SINGLE_MODULE_PRICE, plan?.advanceAllBonusPrice || ADVANCE_PRICING.ALL_BONUS_BASIC_PRICE)
            : pendingIds.length * (plan?.advanceSingleModulePrice || ADVANCE_PRICING.SINGLE_MODULE_PRICE);

        const advanceOrderId = `adv-${crypto.randomUUID()}`;
        const itemTitle = pendingIds.length === 1
            ? `Adiantamento Bônus — Módulo ${pendingIds[0]}`
            : `Adiantamento de ${pendingIds.length} Módulos Bônus`;

        await OrderModel.createOrder({
            preference_id: null,
            order_id: advanceOrderId,
            nome: sub.nome,
            email: sub.email,
            plano: `adiantamento_${pendingIds.join('_')}`,
            status: 'iniciando'
        });

        const safeFrontendUrl = getSafeFrontendUrl();
        const preferenceClient = mpPreferenceFactory
            ? mpPreferenceFactory()
            : new Preference(new MercadoPagoConfig({ accessToken: process.env.MP_ACCESS_TOKEN }));

        const body = {
            items: [
                {
                    id: `adiantamento_bonus_${pendingIds.join('_')}`,
                    title: itemTitle,
                    quantity: 1,
                    unit_price: totalPrice,
                    currency_id: 'BRL'
                }
            ],
            payer: {
                email: sub.email,
                name: sub.nome
            },
            external_reference: advanceOrderId,
            back_urls: {
                success: `${safeFrontendUrl}/sucesso.html?order_id=${encodeURIComponent(sub.order_id)}&advance_order_id=${encodeURIComponent(advanceOrderId)}`,
                failure: `${safeFrontendUrl}/falha.html?order_id=${encodeURIComponent(sub.order_id)}&advance_order_id=${encodeURIComponent(advanceOrderId)}`,
                pending: `${safeFrontendUrl}/pendente.html?order_id=${encodeURIComponent(sub.order_id)}&advance_order_id=${encodeURIComponent(advanceOrderId)}`
            },
            auto_return: 'approved'
        };

        if (process.env.MP_WEBHOOK_URL) {
            body.notification_url = process.env.MP_WEBHOOK_URL;
        }

        let mpResponse;
        try {
            mpResponse = await preferenceClient.create({ body });
        } catch (mpErr) {
            await OrderModel.updateOrderStatusByPayment(null, 'erro_mp', advanceOrderId);
            throw mpErr;
        }
        const initPoint = mpResponse.init_point || mpResponse.sandbox_init_point;
        if (!initPoint) {
            await OrderModel.updateOrderStatusByPayment(null, 'erro_mp', advanceOrderId);
            throw new Error('Mercado Pago não retornou link de pagamento para o adiantamento.');
        }

        try {
            await OrderModel.updatePreferenceId(advanceOrderId, mpResponse.id);
            await OrderModel.updateOrderStatusByPayment(null, 'pendente', advanceOrderId);

            await SubscriptionModel.createAdvanceItems({
                subscriptionId: sub.id,
                orderId: advanceOrderId,
                email: sub.email,
                moduleIds: pendingIds,
                tipo: 'pagamento_avulso',
                valorPago: totalPrice,
                mpPreferenceId: mpResponse.id,
                status: 'pendente'
            }, db);
        } catch (persistErr) {
            await OrderModel.updateOrderStatusByPayment(null, 'erro_mp', advanceOrderId);
            throw persistErr;
        }

        return {
            unlockedImmediately: false,
            advanceOrderId,
            preferenceId: mpResponse.id,
            init_point: initPoint,
            amount: totalPrice,
            moduleIds: pendingIds
        };
    }

    static async issueAccessToken({ email = null, orderId = null }, db = defaultDb) {
        const normalizedEmail = normalizeEmail(email);
        const cleanOrderId = typeof orderId === 'string' ? orderId.trim() : '';

        if (!normalizedEmail || !cleanOrderId) {
            throw new Error('Informe seu e-mail e o número do pedido (ou código da assinatura) para validar o acesso.');
        }

        const sub = cleanOrderId.toUpperCase().startsWith('MS-')
            ? await SubscriptionModel.findByOrderOrCode(cleanOrderId, db)
            : await this.ensureSyncedSubscription({ orderId: cleanOrderId }, db);

        if (!sub) {
            throw new Error('Assinatura não encontrada.');
        }
        if (normalizedEmail !== normalizeEmail(sub.email)) {
            throw new Error('E-mail não corresponde ao titular da assinatura.');
        }
        if (!ACTIVE_STATUSES.has(sub.status)) {
            throw new Error('Assinatura ainda não está ativa.');
        }

        const token = JwtHelper.generateToken({
            email: sub.email,
            nome: sub.nome,
            orderId: sub.order_id,
            subscriptionCode: sub.subscription_code,
            plan: sub.plano,
            role: 'aluno',
            subscriptionActive: true
        }, '7d');

        return { token, subscriptionCode: sub.subscription_code, orderId: sub.order_id, plan: sub.plano };
    }

    static async cancelSubscription({ email, orderId = null }, db = defaultDb, mpPreapprovalFactory = null) {
        const sub = await this.ensureSyncedSubscription({ orderId, email }, db);
        if (!sub) {
            throw new Error('Assinatura não encontrada.');
        }
        if (email && normalizeEmail(email) !== normalizeEmail(sub.email)) {
            throw new Error('E-mail não corresponde ao titular da assinatura.');
        }

        if (sub.mp_preapproval_id && process.env.MP_ACCESS_TOKEN) {
            const preapprovalClient = mpPreapprovalFactory
                ? mpPreapprovalFactory()
                : new PreApproval(new MercadoPagoConfig({ accessToken: process.env.MP_ACCESS_TOKEN }));

            await preapprovalClient.update({
                id: sub.mp_preapproval_id,
                body: { status: 'cancelled' }
            });
        }

        await OrderModel.updateOrderStatusByPayment(null, 'cancelado', sub.order_id);
        await SubscriptionModel.updateStatusByOrderId(sub.order_id, { status: 'cancelada' }, db);

        return { cancelled: true, orderId: sub.order_id, status: 'cancelada' };
    }
}

module.exports = {
    SubscriptionService,
    computeEntitlements,
    getCatalogSummary,
    generateDigitalSignatureHash,
    mapOrderStatusToSubscriptionStatus,
    assertPaymentMatchesOrder,
    getSafeFrontendUrl
};
