const OrderModel = require('../models/OrderModel');
const SubscriptionModel = require('../models/SubscriptionModel');
const userService = require('../services/checkout/userService');
const couponService = require('../services/checkout/couponService');
const { SubscriptionService } = require('../services/subscription/subscriptionService');
const { AuthService } = require('../services/auth/authService');

const MP_FETCH_TIMEOUT_MS = 15000;

/**
 * Normaliza o `topic`/`type` recebido do Mercado Pago.
 * O IPN antigo usa `topic=payment|merchant_order|...`; o Webhook novo usa `type=payment|...`.
 * @param {string|undefined} raw
 * @returns {string|null}
 */
function normalizeNotificationType(raw) {
    if (typeof raw !== 'string') return null;
    const value = raw.trim().toLowerCase();

    const aliases = {
        payment: 'payment',
        'subscription_preapproval': 'subscription_preapproval',
        'subscription_authorized_payment': 'subscription_authorized_payment',
        // IPN usa o nome "preapproval" para assinaturas.
        preapproval: 'subscription_preapproval',
        'preapproval_plan': 'subscription_preapproval',
        'authorized_payment': 'subscription_authorized_payment',
        'subscription_payment': 'subscription_authorized_payment'
    };

    return aliases[value] || null;
}

/**
 * Eventos que exigem confirmação com o Mercado Pago antes de liberar acesso.
 * merchant_order é consultado apenas para logging (não altera status por si só).
 */
const SUPPORTED_TYPES = new Set(['payment', 'subscription_preapproval', 'subscription_authorized_payment']);

function mapAuthorizedPaymentStatus(status) {
    if (status === 'approved') return 'aprovado';
    if (status === 'rejected') return 'recusado';
    if (status === 'cancelled') return 'cancelado';
    if (['refunded', 'charged_back'].includes(status)) return 'reembolsado';
    return null;
}

/**
 * Revalida e registra o cupom quando o pagamento é aprovado.
 *
 * Antes o cupom era validado só na criação da cobrança: um cupom desativado
 * depois disso continuava valendo. Agora o webhook revalida contra a tabela
 * `cupons` e grava o resultado em `pedidos.cupom_revalidado` para auditoria.
 *
 * Importante: o pagamento já foi recebido, então NÃO cancelamos a compra —
 * apenas registramos a divergência para análise.
 */
async function recordApprovedCouponUsage(email, orderId, order = null) {
    let codigo = order?.cupom_codigo || null;
    let desconto = order?.cupom_desconto ?? null;

    try {
        const sub = await SubscriptionModel.findByOrderId(orderId);
        if (!codigo && sub?.cupom_aplicado) codigo = sub.cupom_aplicado;
        if (desconto === null || desconto === undefined) {
            desconto = sub?.desconto_percentual ?? null;
        }
    } catch (_) { }

    if (!codigo) {
        // Compatibilidade com pedidos antigos, criados antes de o cupom ser
        // gravado em `pedidos`: cai para a tabela de filtros.
        const filtro = await userService.buscarFiltroUsuario(email);
        if (filtro?.cupom && (!order?.plano || !filtro.plano || filtro.plano === order.plano)) {
            codigo = filtro.cupom;
            desconto = filtro.desconto_aplicado;
        }
    }

    if (!codigo) return;

    let revalidacao = { ok: true, motivo: null };
    try {
        revalidacao = await couponService.revalidarCupomDoPedido({
            email,
            codigo,
            descontoEsperado: desconto
        });
    } catch (error) {
        console.error('[WEBHOOK] Falha ao revalidar cupom:', error.message);
    }

    if (!revalidacao.ok) {
        console.warn(
            `[WEBHOOK] Cupom ${codigo} do pedido ${orderId} não passou na revalidação: ${revalidacao.motivo}`
        );
        try {
            await OrderModel.registrarRevalidacaoCupom(orderId, revalidacao.motivo);
        } catch (_) { }
    } else {
        try {
            await OrderModel.registrarRevalidacaoCupom(orderId, 'ok');
        } catch (_) { }
    }

    try {
        await couponService.registrarUsoCupom(email, codigo, desconto || 0, orderId);
    } catch (error) {
        console.error('[WEBHOOK] Falha ao registrar uso do cupom:', error.message);
    }
}

const processWebhook = async (req, res) => {
    // Mercado Pago envia IPN por `topic`/`id` (query) e Webhooks por `type`/`data.id` (query ou body).
    // Aceitamos os dois formatos; o IPN é a notificação clássica "Instant Payment Notification".
    const paymentId = req.query['data.id'] || req.query.id || req.body?.data?.id || req.body?.id;
    const rawType = req.query.topic || req.body?.type || req.body?.topic;
    const type = normalizeNotificationType(rawType);

    try {
        if (!paymentId || !type) {
            // 200 para não gerar reenvio infinito de notificações que não tratamos.
            return res.status(200).send('Ignorado');
        }

        if (type === 'subscription_preapproval') {
            console.log(`[WEBHOOK] Assinatura recebida: ${paymentId}`);

            const preapprovalResp = await fetch(
                `https://api.mercadopago.com/preapproval/${encodeURIComponent(paymentId)}`,
                {
                    headers: {
                        Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`
                    },
                    signal: AbortSignal.timeout(MP_FETCH_TIMEOUT_MS)
                }
            );

            if (!preapprovalResp.ok) {
                console.error('Falha ao consultar assinatura preapproval:', preapprovalResp.status);
                return res.status(502).send('Falha ao consultar assinatura');
            }

            const subscriptionData = await preapprovalResp.json();
            const orderId = subscriptionData.external_reference;
            const subStatus = subscriptionData.status;

            if (!orderId) {
                console.warn(`[WEBHOOK] Assinatura ${paymentId} sem external_reference.`);
                return res.status(200).send('Sem referencia');
            }

            const order = await OrderModel.getOrderByOrderId(orderId);
            if (!order) {
                console.warn(`[WEBHOOK] Assinatura: pedido ${orderId} não encontrado no banco.`);
                return res.status(200).send('Pedido nao encontrado');
            }

            if (order.preference_id && String(order.preference_id) !== String(paymentId)) {
                console.warn(`[WEBHOOK] Assinatura ${paymentId} não corresponde ao pedido ${orderId}.`);
                return res.status(200).send('Assinatura não corresponde');
            }

            let mappedStatus = 'pendente';
            if (subStatus === 'authorized') {
                mappedStatus = 'aprovado';
            } else if (subStatus === 'cancelled') {
                mappedStatus = 'cancelado';
            } else if (subStatus === 'paused') {
                mappedStatus = 'pausado';
            }

            if (['cancelado', 'reembolsado'].includes(order.status) && mappedStatus !== order.status) {
                return res.status(200).send('Estado terminal');
            }

            // Idempotência: ignora notificações repetidas e evita regressão de pedido já aprovado para pendente.
            if (order.status === mappedStatus || (order.status === 'aprovado' && mappedStatus === 'pendente')) {
                return res.status(200).send('Duplicata');
            }

            await SubscriptionService.syncFromWebhook({
                orderId,
                paymentId,
                mappedStatus,
                type: 'subscription_preapproval'
            });
            await OrderModel.updateOrderStatusByPayment(null, mappedStatus, orderId);

            if (mappedStatus === 'aprovado') {
                await recordApprovedCouponUsage(order.email, orderId, order);
            }

            console.log(`[WEBHOOK] Assinatura ${paymentId} → '${mappedStatus}' (Pedido: ${orderId})`);
            return res.status(200).send('OK');
        }

        if (type === 'subscription_authorized_payment') {
            const response = await fetch(
                `https://api.mercadopago.com/authorized_payments/${encodeURIComponent(paymentId)}`,
                {
                    headers: {
                        Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`
                    },
                    signal: AbortSignal.timeout(MP_FETCH_TIMEOUT_MS)
                }
            );

            if (!response.ok) {
                console.error('Falha ao consultar fatura de assinatura:', response.status);
                return res.status(502).send('Falha ao consultar fatura');
            }

            const invoice = await response.json();
            const orderId = invoice.external_reference ? String(invoice.external_reference) : '';
            if (!orderId || !invoice.id) {
                console.warn(`[WEBHOOK] Fatura autorizada ${paymentId} sem referência ou ID.`);
                return res.status(200).send('Sem referencia');
            }

            const order = await OrderModel.getOrderByOrderId(orderId);
            if (!order) {
                console.warn(`[WEBHOOK] Pedido ${orderId} da fatura não encontrado.`);
                return res.status(200).send('Pedido nao encontrado');
            }

            if (!order.preference_id || String(order.preference_id) !== String(invoice.preapproval_id)) {
                console.warn(`[WEBHOOK] Fatura ${invoice.id} não corresponde à assinatura do pedido ${orderId}.`);
                return res.status(200).send('Assinatura não corresponde');
            }

            const subscription = await SubscriptionService.ensureSyncedSubscription({ orderId });
            if (!subscription) {
                console.warn(`[WEBHOOK] Assinatura do pedido ${orderId} não encontrada.`);
                return res.status(200).send('Assinatura nao encontrada');
            }

            const payment = invoice.payment || {};
            const paymentIdFromInvoice = payment.id ? String(payment.id) : null;
            const providerStatus = payment.status || invoice.summarized || invoice.status || 'desconhecido';
            const mappedStatus = mapAuthorizedPaymentStatus(providerStatus);
            const currency = invoice.currency_id || null;
            const amount = Number(invoice.transaction_amount);
            let ledgerStatus = providerStatus;
            let statusToApply = mappedStatus;

            if (mappedStatus === 'aprovado' && (
                currency !== 'BRL' ||
                !Number.isFinite(amount) ||
                amount !== Number(subscription.valor_mensal)
            )) {
                ledgerStatus = 'amount_mismatch';
                statusToApply = null;
                console.error(`[WEBHOOK] Valor/moeda divergente na fatura ${invoice.id}; acesso não foi atualizado.`);
            }

            if (statusToApply && !paymentIdFromInvoice) {
                ledgerStatus = 'payment_id_missing';
                statusToApply = null;
            }

            await SubscriptionModel.upsertAuthorizedPayment({
                subscriptionId: subscription.id,
                orderId,
                authorizedPaymentId: invoice.id,
                paymentId: paymentIdFromInvoice,
                status: ledgerStatus,
                statusDetail: payment.status_detail || null,
                amount: Number.isFinite(amount) ? amount : null,
                currency,
                debitDate: invoice.debit_date || invoice.date_created || null
            });

            if (statusToApply) {
                const effectiveAt = payment.date_approved || invoice.debit_date || invoice.date_created;
                await SubscriptionService.syncFromWebhook({
                    orderId,
                    paymentId: paymentIdFromInvoice,
                    mappedStatus: statusToApply,
                    type: 'subscription_authorized_payment',
                    effectiveAt
                });
                await OrderModel.updateOrderStatusByPayment(paymentIdFromInvoice, statusToApply, orderId);
            }

            console.log(`[WEBHOOK] Fatura ${invoice.id} (${ledgerStatus}) registrada para o pedido ${orderId}.`);
            return res.status(200).send(statusToApply ? 'OK' : 'Fatura registrada');
        }

        const response = await fetch(
            `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
            {
                headers: {
                    Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`
                },
                signal: AbortSignal.timeout(MP_FETCH_TIMEOUT_MS)
            }
        );

        if (!response.ok) {
            console.error('Falha ao consultar pagamento:', response.status);
            return res.status(502).send('Falha ao consultar pagamento');
        }

        const paymentInfo = await response.json();
        const orderId = paymentInfo.external_reference;

        if (!orderId) {
            console.warn(`Pagamento ${paymentId} sem external_reference.`);
            return res.status(200).send('Sem referencia');
        }

        const order = await OrderModel.getOrderByOrderId(orderId);
        if (!order) {
            console.warn(`[WEBHOOK] Pedido ${orderId} não encontrado no banco.`);
            return res.status(200).send('Pedido nao encontrado');
        }

        const existingPayment = await OrderModel.getOrderByPaymentId(paymentId);
        if (existingPayment && existingPayment.order_id !== orderId) {
            console.error(`[WEBHOOK] Pagamento ${paymentId} já vinculado ao pedido ${existingPayment.order_id}; tentativa em ${orderId} bloqueada.`);
            return res.status(200).send('Pagamento vinculado a outro pedido');
        }
        if (paymentInfo.status === 'approved' && (
            (existingPayment && existingPayment.status === 'aprovado') ||
            order.status === 'aprovado'
        )
        ) {
            return res.status(200).send('Duplicata');
        }

        let newStatus = 'pendente';
        if (paymentInfo.status === 'approved') {
            newStatus = 'aprovado';
        } else if (paymentInfo.status === 'rejected') {
            newStatus = 'recusado';
        } else if (['refunded', 'charged_back', 'cancelled'].includes(paymentInfo.status)) {
            newStatus = 'reembolsado';
        }

        if (['cancelado', 'reembolsado'].includes(order.status) && newStatus !== order.status) {
            return res.status(200).send('Estado terminal');
        }

        if (order.status === 'aprovado' && ['pendente', 'recusado'].includes(newStatus)) {
            return res.status(200).send('Duplicata');
        }

        if (newStatus === 'aprovado') {
            if (paymentInfo.currency_id !== 'BRL') {
                console.error(`[WEBHOOK] Moeda inválida (${paymentInfo.currency_id}) no pagamento ${paymentId} do pedido ${orderId}.`);
                return res.status(200).send('Moeda divergente');
            }
            const expectedAmount = typeof SubscriptionService.resolveExpectedOrderAmount === 'function'
                ? await SubscriptionService.resolveExpectedOrderAmount(orderId)
                : null;
            const paidAmount = Number(paymentInfo.transaction_amount);
            if (expectedAmount !== null && (!Number.isFinite(paidAmount) || Math.abs(paidAmount - expectedAmount) > 0.01)) {
                console.error(`[WEBHOOK] Valor divergente (${paidAmount} != ${expectedAmount}) no pagamento ${paymentId} do pedido ${orderId}.`);
                return res.status(200).send('Valor divergente');
            }
        }

        await SubscriptionService.syncFromWebhook({
            orderId,
            paymentId,
            mappedStatus: newStatus,
            type: 'payment'
        });
        await OrderModel.updateOrderStatusByPayment(paymentId, newStatus, orderId);

        if (newStatus === 'aprovado') {
            await recordApprovedCouponUsage(order.email, orderId, order);
            // Cria/ativa a conta do aluno para ele conseguir entrar no painel.
            try {
                await AuthService.ensureUserForOrder({ nome: order.nome, email: order.email });
            } catch (accountError) {
                console.error('[WEBHOOK] Não foi possível garantir a conta do aluno:', accountError.message);
            }
            console.log(`[WEBHOOK] Pagamento ${paymentId} aprovado. Pedido ${orderId} liberado.`);
        }

        return res.status(200).send('OK');
    } catch (error) {
        console.error('Erro no webhook:', error);
        return res.status(500).send('Erro');
    }
};

module.exports = {
    processWebhook
};
