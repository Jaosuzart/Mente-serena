const ADVANCE_PRICING = Object.freeze({
    SINGLE_MODULE_PRICE: 10,
    ALL_BONUS_BASIC_PRICE: 20,
    ALL_BONUS_INTERMEDIARY_PRICE: 15
});

const PLANS = Object.freeze({
    trial: Object.freeze({
        id: 'trial',
        name: 'Teste Grátis (15 dias) + Básico',
        price: 30,
        title: 'Curso Presença Magnética - Teste Grátis de 15 dias (Básico)',
        productId: 'curso_mente_serena_trial_1',
        trialDays: 15,
        initialLessonsCount: 21,
        bonusModulesIncluded: Object.freeze([]),
        adiantamentoIncluso: false,
        scheduledBonusIntervalDays: 7,
        advanceSingleModulePrice: ADVANCE_PRICING.SINGLE_MODULE_PRICE,
        advanceAllBonusPrice: ADVANCE_PRICING.ALL_BONUS_BASIC_PRICE
    }),
    mensal1: Object.freeze({
        id: 'mensal1',
        name: 'Plano Básico',
        price: 30,
        title: 'Curso Presença Magnética - Básico (Mensal)',
        productId: 'curso_mente_serena_mensal_1',
        initialLessonsCount: 21,
        bonusModulesIncluded: Object.freeze([]),
        adiantamentoIncluso: false,
        scheduledBonusIntervalDays: 7,
        advanceSingleModulePrice: ADVANCE_PRICING.SINGLE_MODULE_PRICE,
        advanceAllBonusPrice: ADVANCE_PRICING.ALL_BONUS_BASIC_PRICE
    }),
    mensal2: Object.freeze({
        id: 'mensal2',
        name: 'Plano Intermediário',
        price: 40,
        title: 'Curso Presença Magnética - Intermediário (Mensal)',
        productId: 'curso_mente_serena_mensal_2',
        initialLessonsCount: 21,
        bonusModulesIncluded: Object.freeze([6, 7]),
        adiantamentoIncluso: false,
        scheduledBonusIntervalDays: 7,
        advanceSingleModulePrice: ADVANCE_PRICING.SINGLE_MODULE_PRICE,
        advanceAllBonusPrice: ADVANCE_PRICING.ALL_BONUS_INTERMEDIARY_PRICE
    }),
    mensal3: Object.freeze({
        id: 'mensal3',
        name: 'Plano Avançado (Pro)',
        price: 60,
        title: 'Curso Presença Magnética - Avançado (Mensal)',
        productId: 'curso_mente_serena_mensal_3',
        initialLessonsCount: 21,
        bonusModulesIncluded: Object.freeze([6, 7, 8, 9, 10, 11]),
        adiantamentoIncluso: true,
        scheduledBonusIntervalDays: 0,
        advanceSingleModulePrice: 0,
        advanceAllBonusPrice: 0
    }),

    // ─── Planos com pagamento parcelado (cobrança única, N meses) ───────────
    // `months` = quantos meses o acesso cobre. O preço é o total do período.
    bimestral1: Object.freeze({
        id: 'bimestral1',
        name: 'Plano Básico (Bimestral)',
        price: 54,
        months: 2,
        period: 'bimestral',
        title: 'Curso Presença Magnética - Básico (Bimestral)',
        productId: 'curso_mente_serena_bimestral_1',
        initialLessonsCount: 21,
        bonusModulesIncluded: Object.freeze([]),
        adiantamentoIncluso: false,
        scheduledBonusIntervalDays: 7,
        advanceSingleModulePrice: ADVANCE_PRICING.SINGLE_MODULE_PRICE,
        advanceAllBonusPrice: ADVANCE_PRICING.ALL_BONUS_BASIC_PRICE
    }),
    trimestral1: Object.freeze({
        id: 'trimestral1',
        name: 'Plano Básico (Trimestral)',
        price: 81,
        months: 3,
        period: 'trimestral',
        title: 'Curso Presença Magnética - Básico (Trimestral)',
        productId: 'curso_mente_serena_trimestral_1',
        initialLessonsCount: 21,
        bonusModulesIncluded: Object.freeze([]),
        adiantamentoIncluso: false,
        scheduledBonusIntervalDays: 7,
        advanceSingleModulePrice: ADVANCE_PRICING.SINGLE_MODULE_PRICE,
        advanceAllBonusPrice: ADVANCE_PRICING.ALL_BONUS_BASIC_PRICE
    }),
    anual1: Object.freeze({
        id: 'anual1',
        name: 'Plano Básico (Anual)',
        price: 300,
        months: 12,
        period: 'anual',
        title: 'Curso Presença Magnética - Básico (Anual)',
        productId: 'curso_mente_serena_anual_1',
        initialLessonsCount: 21,
        bonusModulesIncluded: Object.freeze([]),
        adiantamentoIncluso: false,
        scheduledBonusIntervalDays: 7,
        advanceSingleModulePrice: ADVANCE_PRICING.SINGLE_MODULE_PRICE,
        advanceAllBonusPrice: ADVANCE_PRICING.ALL_BONUS_BASIC_PRICE
    })
});

function getPlan(id) {
    return typeof id === 'string' && Object.hasOwn(PLANS, id) ? PLANS[id] : null;
}

function listPlans() {
    return Object.values(PLANS);
}

module.exports = { getPlan, listPlans, PLANS, ADVANCE_PRICING };
