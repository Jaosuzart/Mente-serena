const { getPlan } = require('../config/plans');
const { MercadoPagoConfig, Preference, PreApproval } = require('mercadopago');
const OrderModel = require('../models/OrderModel');
const crypto = require('crypto');
const { registrarFiltroUsuario, buscarFiltroUsuario } = require('../services/checkout/userService');
const { validarCupom, aplicarDesconto, reservarUsoCupom, liberarUsoCupom } = require('../services/checkout/couponService');
const { getPaymentMethodConfig, isMetodoPagamentoValido } = require('../services/checkout/paymentService');
const { reserveTrial, releaseTrial, TrialUnavailableError } = require('../services/checkout/trialService');
const { SubscriptionService } = require('../services/subscription/subscriptionService');
const { AuthService } = require('../services/auth/authService');
const { criarCheckoutAvulso } = require('./checkout-avulso');

const client = new MercadoPagoConfig({
    accessToken: process.env.MP_ACCESS_TOKEN
});

const preference = new Preference(client);
const preapproval = new PreApproval(client);

const isDev = process.env.NODE_ENV !== 'production';

if (isDev) {
    console.info(
        '🧪 [Mercado Pago] Modo DESENVOLVIMENTO ativo.'
    );
}

/**
 * Retorna a URL publica de webhook, ou null quando impossivel usar.
 * Nao lanca erro: quem chama decide o fallback. Assim uma variavel mal
 * configurada nao derruba a venda com HTTP 500.
 */
function getWebhookUrl() {
    const configuredUrl = process.env.MP_WEBHOOK_URL?.trim();
    if (!configuredUrl) return null;

    let url;
    try {
        url = new URL(configuredUrl);
    } catch {
        console.warn('[Checkout] MP_WEBHOOK_URL invalida (nao e uma URL). Ignorada.');
        return null;
    }

    if (url.protocol !== 'https:') {
        console.warn('[Checkout] MP_WEBHOOK_URL sem HTTPS. Ignorada para assinatura recorrente.');
        return null;
    }

    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
        console.warn('[Checkout] MP_WEBHOOK_URL aponta para localhost. O MP nao alcanca essa URL.');
        return null;
    }

    return url.toString();
}

function getSafeFrontendUrl() {
    // Em produção, FRONTEND_URL precisa ser um domínio público com HTTPS.
    // Se estiver localhost ou ausente, usa o domínio oficial (nunca um site de teste).
    const configured = (process.env.FRONTEND_URL || '').trim();
    if (configured && !configured.includes('localhost') && /^https:\/\//i.test(configured)) {
        return configured.replace(/\/$/, '');
    }
    return 'https://menteserena.life';
}

function buildSubscriptionCheckoutUrl(preapprovalId) {
    if (!preapprovalId) return null;
    if (/^https?:\/\//i.test(preapprovalId)) return preapprovalId;
    return `https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=${encodeURIComponent(preapprovalId)}`;
}

const createPreference = async (req, res) => {
    try {
        const {
            email,
            nome,
            plan,
            pagamento = 'todos',
            cupom = null
        } = req.body;

        const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        const selectedPlan = getPlan(plan);

        if (!selectedPlan) {
            return res.status(422).json({
                error: 'Plano inválido.'
            });
        }

        let productPrice = selectedPlan.price;

        const productTitle = selectedPlan.title;
        const productId = selectedPlan.productId;
        const safeFrontendUrl = getSafeFrontendUrl();

        const metodoPagamento =
            isMetodoPagamentoValido(pagamento)
                ? pagamento
                : 'todos';

        let descontoAplicado = 0;
        let cupomCodigo = null;
        let cupomMensagem = null;
        let cupomReservado = false;
        if (cupom && plan !== 'trial') {
            const resultadoCupom =
                await validarCupom(normalizedEmail, cupom);

            if (resultadoCupom.valido) {
                descontoAplicado =
                    resultadoCupom.desconto;

                cupomCodigo =
                    resultadoCupom.codigo;

                cupomMensagem =
                    resultadoCupom.mensagem;

                productPrice =
                    aplicarDesconto(
                        productPrice,
                        descontoAplicado
                    );

                // Reserva o uso antes de criar a cobrança. Se algo falhar
                // adiante, a reserva é devolvida (ver catch abaixo), evitando
                // que tentativas frustradas consumam o limite do cupom.
                cupomReservado = await reservarUsoCupom(cupomCodigo);
                if (!cupomReservado) {
                    descontoAplicado = 0;
                    cupomCodigo = null;
                    productPrice = selectedPlan.price;
                    cupomMensagem = 'Este cupom atingiu o limite de usos.';
                }
            } else {
                cupomMensagem =
                    resultadoCupom.mensagem;
            }
        }
        const isOneTimeMethod = ['pix', 'boleto'].includes(metodoPagamento);

        // Planos bimestral/trimestral/anual são cobrança ÚNICA pelo período
        // inteiro (não é assinatura recorrente): vão sempre pelo checkout avulso.
        const planosPeriodo = ['bimestral1', 'trimestral1', 'anual1'];
        if (planosPeriodo.includes(plan)) {
            const orderIdPeriodo = `MS-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
            try {
                await OrderModel.createOrder({
                    order_id: orderIdPeriodo,
                    usuario_id: null,
                    nome: nome || normalizedEmail,
                    email: normalizedEmail,
                    valor: productPrice,
                    plano: plan,
                    cupom_codigo: cupomCodigo,
                    cupom_desconto: descontoAplicado || 0
                });
            } catch (orderError) {
                console.error('[Checkout] Erro ao registrar pedido do plano de período:', orderError);
            }

            return await criarCheckoutAvulso({
                res,
                orderId: orderIdPeriodo,
                nome: nome || normalizedEmail,
                normalizedEmail,
                plan,
                productId,
                productTitle,
                productPrice,
                metodoPagamento,
                cupomCodigo,
                descontoAplicado,
                cupomMensagem,
                safeFrontendUrl,
                webhookUrl: getWebhookUrl(),
                motivo: 'plano_de_periodo_avulso'
            });
        }

        if (plan === 'trial' && isOneTimeMethod) {
            return res.status(422).json({
                error: 'O teste grátis de 15 dias exige cartão de crédito via assinatura recorrente.'
            });
        }

        if (
            plan === 'trial' ||
            (plan.includes('mensal') && !isOneTimeMethod)
        ) {
            let trialReserved = false;
            let dbOrderId = null;
            let orderId = null;

            try {
                const pedidoExistente = !cupomCodigo
                    ? await OrderModel.findPendingOrder(normalizedEmail, plan)
                    : null;

                if (pedidoExistente && pedidoExistente.preference_id) {
                    let initPoint = null;
                    let isReusable = false;
                    try {
                        const mpSub = await preapproval.get({ id: pedidoExistente.preference_id });
                        const mpAmount = Number(mpSub?.auto_recurring?.transaction_amount);
                        if (
                            mpSub &&
                            mpSub.status === 'pending' &&
                            Number.isFinite(mpAmount) &&
                            Math.abs(mpAmount - Number(productPrice)) <= 0.01
                        ) {
                            initPoint = mpSub.init_point || mpSub.sandbox_init_point || buildSubscriptionCheckoutUrl(pedidoExistente.preference_id);
                            isReusable = Boolean(initPoint);
                        }
                    } catch (_) {
                        isReusable = false;
                    }

                    if (isReusable) {
                        let existingSub = null;
                        try {
                            existingSub = await SubscriptionService.ensureSyncedSubscription({
                                orderId: pedidoExistente.order_id
                            });
                        } catch (_) { }

                        console.info(
                            `[Checkout] Pedido pendente reutilizado: ${pedidoExistente.order_id}`
                        );
                        return res
                            .status(200)
                            .json({
                                is_subscription: true,
                                order_id: pedidoExistente.order_id,
                                init_point: initPoint,
                                preco_final: productPrice,
                                desconto_aplicado: descontoAplicado,
                                cupom_mensagem: cupomMensagem,
                                subscription_code: existingSub?.subscription_code || null,
                                assinatura_digital_hash: existingSub?.assinatura_digital_hash || null
                            });
                    }
                }

                if (plan === 'trial') {
                    await reserveTrial(normalizedEmail);
                    trialReserved = true;
                }

                orderId = crypto.randomUUID();

                dbOrderId = await OrderModel.createOrder({
                    preference_id: null,
                    order_id: orderId,
                    nome,
                    email: normalizedEmail,
                    plano: plan,
                    status: 'iniciando',
                    cupom_codigo: cupomCodigo,
                    cupom_desconto: descontoAplicado
                });

                const autoRecurring = {
                    frequency: 1,
                    frequency_type: 'months',
                    transaction_amount:
                        productPrice,
                    currency_id: 'BRL'
                };

                if (plan === 'trial') {
                    autoRecurring.free_trial = {
                        frequency: selectedPlan.trialDays,
                        frequency_type: 'days'
                    };
                }

                const subscriptionBody = {
                    reason:
                        productTitle,

                    auto_recurring:
                        autoRecurring,

                    back_url:
                        `${safeFrontendUrl}/sucesso.html?order_id=${encodeURIComponent(orderId)}`,

                    payer_email:
                        normalizedEmail,

                    external_reference:
                        orderId,

                    status:
                        'pending'
                };

                const webhookUrl = getWebhookUrl();
                if (!webhookUrl) {
                    // Assinatura recorrente exige URL publica HTTPS para o MP
                    // avisar cada renovacao. Sem ela, caimos para o checkout
                    // avulso (preferencia simples), que funciona localmente.
                    console.warn(
                        '[Checkout] MP_WEBHOOK_URL ausente ou invalido. ' +
                        'Assinatura recorrente indisponivel; usando checkout avulso.'
                    );
                    return await criarCheckoutAvulso({
                        res,
                        orderId,
                        nome,
                        normalizedEmail,
                        plan,
                        productId,
                        productTitle,
                        productPrice,
                        metodoPagamento,
                        cupomCodigo,
                        descontoAplicado,
                        cupomMensagem,
                        safeFrontendUrl,
                        webhookUrl: null,
                        motivo: 'webhook_publico_indisponivel'
                    });
                }
                subscriptionBody.notification_url = webhookUrl;

                let response;
                try {
                    response = await preapproval.create({ body: subscriptionBody });
                } catch (subErro) {
                    // O Mercado Pago recusa a assinatura recorrente em varios
                    // cenarios (conta de teste sem comprador valido, e-mail
                    // igual ao do vendedor, site divergente). Antes isso
                    // virava "User bad request" e o cliente perdia a compra.
                    const motivo = traduzirErroAssinatura(subErro);
                    console.warn(`[Checkout] Assinatura recorrente recusada (${motivo}). Caindo para checkout avulso.`);
                    return await criarCheckoutAvulso({
                        res,
                        orderId,
                        nome,
                        normalizedEmail,
                        plan,
                        productId,
                        productTitle,
                        productPrice,
                        metodoPagamento,
                        cupomCodigo,
                        descontoAplicado,
                        cupomMensagem,
                        safeFrontendUrl,
                        webhookUrl,
                        motivo
                    });
                }

                const checkoutUrl =
                    response.init_point ||
                    response.sandbox_init_point ||
                    buildSubscriptionCheckoutUrl(response.id);

                if (!checkoutUrl) {
                    throw new Error('Mercado Pago não retornou URL de checkout válida.');
                }
                await OrderModel.updatePreferenceId(orderId, response.id);
                await OrderModel.updateOrderStatusByPayment(null, 'pendente', orderId);

                let subscriptionRecord = null;
                try {
                    subscriptionRecord = await SubscriptionService.registerPendingSubscription({
                        orderId,
                        mpPreapprovalId: response.id,
                        nome,
                        email: normalizedEmail,
                        plano: plan,
                        valorMensal: autoRecurring.transaction_amount,
                        cupom: cupomCodigo,
                        desconto: descontoAplicado
                    });
                } catch (subError) {
                    console.error('Erro ao registrar assinatura digital:', subError);
                }

                // Garante que o aluno tenha conta para entrar no painel após o pagamento.
                try {
                    await AuthService.ensureUserForOrder({ nome, email: normalizedEmail });
                } catch (accountError) {
                    console.error('Erro ao preparar conta do aluno:', accountError.message);
                }

                try {
                    await registrarFiltroUsuario({
                        email: normalizedEmail,
                        plano: plan,
                        pagamento: 'cartao',
                        cupom: cupomCodigo,
                        desconto:
                            descontoAplicado,
                    });
                } catch (
                filterError
                ) {
                    console.error(
                        'Erro ao registrar filtro:',
                        filterError
                    );
                }

                return res
                    .status(200)
                    .json({
                        is_subscription:
                            true,

                        order_id:
                            orderId,

                        init_point:
                            checkoutUrl,

                        preco_final:
                            autoRecurring
                                .transaction_amount,

                        desconto_aplicado:
                            descontoAplicado,

                        cupom_mensagem:
                            cupomMensagem,

                        subscription_code:
                            subscriptionRecord?.subscription_code || null,

                        assinatura_digital_hash:
                            subscriptionRecord?.assinatura_digital_hash || null,
                    });
            } catch (error) {
                if (trialReserved) {
                    try {
                        await releaseTrial(normalizedEmail);
                    } catch (releaseError) {
                        console.error('Erro ao liberar reserva de teste:', releaseError);
                    }
                }

                // Devolve o uso do cupom quando a cobrança não foi criada:
                // tentativa falha não deve consumir o limite do cupom.
                if (cupomReservado && cupomCodigo) {
                    try {
                        await liberarUsoCupom(cupomCodigo);
                    } catch (releaseCouponError) {
                        console.error('Erro ao liberar reserva de cupom:', releaseCouponError);
                    }
                }

                if (dbOrderId && orderId) {
                    try {
                        await OrderModel.updateOrderStatusByPayment(null, 'erro_mp', orderId);
                    } catch (_) { }
                }

                console.error(
                    'Erro ao criar assinatura:',
                    error
                );

                if (error instanceof TrialUnavailableError) {
                    return res.status(error.code === 'SOLD_OUT' ? 403 : 409).json({
                        error: error.message
                    });
                }

                const errorMsg =
                    error?.message ||
                    error?.cause?.message ||
                    JSON.stringify(error);

                if (errorMsg.includes('real or test users')) {
                    const isProdToken = process.env.MP_ACCESS_TOKEN && !process.env.MP_ACCESS_TOKEN.includes('TEST-');
                    return res.status(400).json({
                        error: isProdToken
                            ? 'Você está usando credenciais de produção do Mercado Pago. Para prosseguir, informe um e-mail real (ex: seu e-mail pessoal).'
                            : 'O e-mail informado não é de um usuário de teste do Mercado Pago.'
                    });
                }

                if (error?.status === 400) {
                    return res.status(400).json({
                        error: isDev ? (error?.message || 'Dados inválidos na requisição ao Mercado Pago.') : 'Erro ao processar pagamento.'
                    });
                }

                return res
                    .status(500)
                    .json({
                        error:
                            'Falha ao processar a assinatura.'
                    });
            }
        }
        const pedidoExistente = !cupomCodigo
            ? await OrderModel.findPendingOrder(normalizedEmail, plan)
            : null;

        if (pedidoExistente && pedidoExistente.preference_id) {
            let filtroAtual = null;
            try {
                filtroAtual = await buscarFiltroUsuario(normalizedEmail);
            } catch (_) { }

            const metodoCompativel = !filtroAtual?.pagamento || filtroAtual.pagamento === metodoPagamento;
            let initPoint = null;
            if (metodoCompativel) {
                try {
                    const mpPref = await preference.get({ id: pedidoExistente.preference_id });
                    const prefAmount = Number(mpPref?.items?.[0]?.unit_price);
                    const prefValida = !mpPref?.preference_expired &&
                        Number.isFinite(prefAmount) &&
                        Math.abs(prefAmount - Number(productPrice)) <= 0.01;
                    if (prefValida) {
                        initPoint = mpPref.init_point || mpPref.sandbox_init_point || null;
                    }
                } catch (_) { }
            }

            if (initPoint) {
                let existingSub = null;
                try {
                    existingSub = await SubscriptionService.ensureSyncedSubscription({
                        orderId: pedidoExistente.order_id
                    });
                } catch (_) { }

                console.info(
                    `[Checkout] Pedido pendente reutilizado: ${pedidoExistente.order_id}`
                );

                // A cobrança reaproveitada já tem o preço original do Mercado
                // Pago: não há nova reserva de cupom, então devolvemos a que
                // acabamos de fazer para não consumir o limite sem uso.
                if (cupomReservado && cupomCodigo) {
                    try {
                        await liberarUsoCupom(cupomCodigo);
                    } catch (_) { }
                }

                return res
                    .status(200)
                    .json({
                        preferenceId:
                            pedidoExistente.preference_id,

                        order_id:
                            pedidoExistente.order_id,

                        init_point:
                            initPoint,

                        preco_final:
                            productPrice,

                        desconto_aplicado:
                            descontoAplicado,

                        cupom_mensagem:
                            cupomMensagem,

                        subscription_code:
                            existingSub?.subscription_code || null,

                        assinatura_digital_hash:
                            existingSub?.assinatura_digital_hash || null,
                    });
            }
        }

        const orderId = crypto.randomUUID();

        const paymentMethodsConfig =
            getPaymentMethodConfig(
                metodoPagamento
            );

        const webhookUrl =
            getWebhookUrl();

        await OrderModel.createOrder({
            preference_id: null,
            order_id: orderId,
            nome,
            email: normalizedEmail,
            plano: plan,
            status: 'iniciando',
            cupom_codigo: cupomCodigo,
            cupom_desconto: descontoAplicado
        });

        const body = {
            items: [
                {
                    id: productId,
                    title:
                        productTitle,
                    quantity: 1,
                    unit_price:
                        productPrice,
                    currency_id:
                        'BRL'
                }
            ],

            payer: {
                email: normalizedEmail,
                name: nome
            },

            external_reference:
                orderId,

            payment_methods:
                paymentMethodsConfig,

            back_urls: {
                success:
                    `${safeFrontendUrl}/sucesso.html?order_id=${encodeURIComponent(orderId)}`,

                failure:
                    `${safeFrontendUrl}/falha.html?order_id=${encodeURIComponent(orderId)}`,

                pending:
                    `${safeFrontendUrl}/pendente.html?order_id=${encodeURIComponent(orderId)}`
            },

            auto_return:
                'approved'
        };

        if (webhookUrl) {
            body.notification_url =
                webhookUrl;
        }

        let mpResponse;
        try {
            mpResponse =
                await preference.create({
                    body
                });
        } catch (mpError) {
            await OrderModel.updateOrderStatusByPayment(null, 'erro_mp', orderId);
            if (cupomReservado && cupomCodigo) {
                try {
                    await liberarUsoCupom(cupomCodigo);
                } catch (_) { }
            }
            throw mpError;
        }

        const checkoutUrl = mpResponse.init_point || mpResponse.sandbox_init_point;
        if (!checkoutUrl) {
            await OrderModel.updateOrderStatusByPayment(null, 'erro_mp', orderId);
            throw new Error('Mercado Pago não retornou init_point válido.');
        }
        await OrderModel.updatePreferenceId(orderId, mpResponse.id);
        await OrderModel.updateOrderStatusByPayment(null, 'pendente', orderId);

        let subscriptionRecord = null;
        try {
            subscriptionRecord = await SubscriptionService.registerPendingSubscription({
                orderId,
                mpPreapprovalId: null,
                nome,
                email: normalizedEmail,
                plano: plan,
                valorMensal: productPrice,
                cupom: cupomCodigo,
                desconto: descontoAplicado
            });
        } catch (subError) {
            console.error('Erro ao registrar assinatura digital (avulso):', subError);
        }

        try {
            await registrarFiltroUsuario({
                email: normalizedEmail,
                plano: plan,
                pagamento:
                    metodoPagamento,
                cupom:
                    cupomCodigo,
                desconto:
                    descontoAplicado,
            });
        } catch (filterError) {
            console.error(
                'Erro ao registrar filtro:',
                filterError
            );
        }

        return res
            .status(200)
            .json({
                preferenceId:
                    mpResponse.id,

                order_id:
                    orderId,

                init_point:
                    checkoutUrl,

                sandbox_init_point:
                    mpResponse.sandbox_init_point,

                preco_final:
                    productPrice,

                desconto_aplicado:
                    descontoAplicado,

                cupom_mensagem:
                    cupomMensagem,

                subscription_code:
                    subscriptionRecord?.subscription_code || null,

                assinatura_digital_hash:
                    subscriptionRecord?.assinatura_digital_hash || null,
            });
    } catch (error) {
        console.error(
            'Erro ao criar preference:',
            error
        );

        return res
            .status(500)
            .json({
                error:
                    'Falha ao processar o checkout.'
            });
    }
};

/**
 * Traduz o erro do Mercado Pago em um motivo legivel.
 *
 * O SDK devolve mensagens genericas como "User bad request". Aqui
 * identificamos a causa real para o log e para o fallback.
 *
 * Codigos conhecidos do preApproval:
 *  - guest_site_mismatch .......... comprador de outro pais/site (ex.: MLM)
 *  - Payer and collector cannot be the same user
 *  - payer_email is required ...... conta sem campo payer_email
 */
function traduzirErroAssinatura(erro) {
    const bruto = String(erro?.message || '');
    const causa = erro?.cause || erro?.error || erro?.response || {};
    const codigo = String(causa?.code || erro?.code || '');
    const detalhe = String(causa?.message || '');
    const texto = `${bruto} ${codigo} ${detalhe}`.toLowerCase();

    if (texto.includes('site_mismatch') || texto.includes('different site')) {
        return 'comprador_de_outro_site';
    }
    if (texto.includes('same user')) {
        return 'comprador_igual_vendedor';
    }
    if (texto.includes('payer_email is required')) {
        return 'comprador_sem_email';
    }
    if (erro?.status === 401 || erro?.status === 403) {
        return 'credencial_recusada';
    }
    return 'assinatura_recusada';
}

module.exports = {
    createPreference
};