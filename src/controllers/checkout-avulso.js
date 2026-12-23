/**
 * Fallback de checkout avulso.
 *
 * Usado quando a assinatura recorrente (preApproval) nao pode ser criada,
 * normalmente porque MP_WEBHOOK_URL nao esta configurada com uma URL publica
 * HTTPS. Em vez de devolver HTTP 500 e perder a venda, criamos uma
 * preferencia de pagamento simples (PIX, boleto, cartao avulso).
 *
 * O pedido continua registrado, a assinatura digital e criada em estado
 * pendente e o webhook (quando chegar) ativa o acesso normalmente.
 */
const { MercadoPagoConfig, Preference } = require('mercadopago');
const OrderModel = require('../models/OrderModel');
const { getPaymentMethodConfig } = require('../services/checkout/paymentService');
const { registrarFiltroUsuario } = require('../services/checkout/userService');
const { SubscriptionService } = require('../services/subscription/subscriptionService');

const client = new MercadoPagoConfig({ accessToken: process.env.MP_ACCESS_TOKEN });
const preference = new Preference(client);

async function criarCheckoutAvulso({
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
}) {
    const paymentMethodsConfig = getPaymentMethodConfig(metodoPagamento);

    const body = {
        items: [{
            id: productId,
            title: productTitle,
            quantity: 1,
            unit_price: Number(productPrice),
            currency_id: 'BRL'
        }],
        payer: { email: normalizedEmail, name: nome },
        external_reference: orderId,
        payment_methods: paymentMethodsConfig,
        back_urls: {
            success: `${safeFrontendUrl}/sucesso.html?order_id=${encodeURIComponent(orderId)}`,
            failure: `${safeFrontendUrl}/falha.html?order_id=${encodeURIComponent(orderId)}`,
            pending: `${safeFrontendUrl}/pendente.html?order_id=${encodeURIComponent(orderId)}`
        },
        auto_return: 'approved',
        statement_descriptor: 'PRESENCA MAGNETICA'
    };

    if (webhookUrl) body.notification_url = webhookUrl;

    let mpResponse;
    try {
        mpResponse = await preference.create({ body });
    } catch (mpError) {
        await OrderModel.updateOrderStatusByPayment(null, 'erro_mp', orderId);
        console.error('[Checkout] Falha no checkout avulso:', mpError.message);
        return res.status(502).json({
            error: 'Nao foi possivel iniciar o pagamento agora. Tente novamente em instantes.'
        });
    }

    const checkoutUrl = mpResponse.init_point || mpResponse.sandbox_init_point;
    if (!checkoutUrl) {
        await OrderModel.updateOrderStatusByPayment(null, 'erro_mp', orderId);
        return res.status(502).json({ error: 'Mercado Pago nao retornou link de pagamento.' });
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
            valorMensal: Number(productPrice),
            cupom: cupomCodigo,
            desconto: descontoAplicado
        });
    } catch (subError) {
        console.error('[Checkout] Erro ao registrar assinatura digital (avulso):', subError.message);
    }

    try {
        await registrarFiltroUsuario({
            email: normalizedEmail,
            plano: plan,
            pagamento: metodoPagamento,
            cupom: cupomCodigo,
            desconto: descontoAplicado
        });
    } catch (filterError) {
        console.error('[Checkout] Erro ao registrar filtro:', filterError.message);
    }

    return res.status(200).json({
        is_subscription: false,
        modo_pagamento: 'avulso',
        aviso: 'Pagamento mensal avulso (a renovacao automatica nao foi ativada).',
        motivo_fallback: motivo,
        preferenceId: mpResponse.id,
        order_id: orderId,
        init_point: checkoutUrl,
        sandbox_init_point: mpResponse.sandbox_init_point || null,
        preco_final: Number(productPrice),
        desconto_aplicado: descontoAplicado,
        cupom_mensagem: cupomMensagem,
        subscription_code: subscriptionRecord?.subscription_code || null,
        assinatura_digital_hash: subscriptionRecord?.assinatura_digital_hash || null
    });
}

module.exports = { criarCheckoutAvulso };
