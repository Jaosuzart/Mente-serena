(function () {
    'use strict';

    /**
     * Página de retorno do Mercado Pago (sucesso, pendente ou falha).
     * O status real vem SEMPRE do backend, que consulta a API do Mercado Pago.
     * Nunca confiamos apenas nos parâmetros da URL.
     */

    const api = globalThis.MenteSerenaApi;
    const feedback = document.getElementById('status-feedback');

    const MESSAGES = {
        success: {
            className: 'pagina-feedback pagina-feedback--success',
            text: 'Sua assinatura está ativa! Acesse suas aulas quando quiser.'
        },
        pending: {
            className: 'pagina-feedback pagina-feedback--info',
            text: 'Seu pagamento está sendo processado. A liberação acontece assim que o Mercado Pago confirmar.'
        },
        failure: {
            className: 'pagina-feedback pagina-feedback--error',
            text: 'Não conseguimos confirmar este pagamento. Se o valor foi debitado, fale com o suporte.'
        }
    };

    function show(type) {
        if (!feedback) return;
        const config = MESSAGES[type] || MESSAGES.pending;
        feedback.className = config.className;
        feedback.textContent = config.text;
    }

    function readOrderContext() {
        const params = new URLSearchParams(window.location.search);

        let stored = null;
        try {
            stored = sessionStorage.getItem('ms_order_id') || localStorage.getItem('ms_last_order_id');
        } catch {
            stored = null;
        }

        let email = params.get('email') || null;
        if (!email) {
            try {
                email = sessionStorage.getItem('ms_order_email') || null;
            } catch {
                email = null;
            }
        }

        return {
            orderId: params.get('external_reference') || params.get('order_id') || stored || null,
            preapprovalId: params.get('preapproval_id') || null,
            paymentId: params.get('payment_id') || params.get('collection_id') || null,
            advanceOrderId: params.get('advance_order_id') || null,
            email: email || null,
            status: params.get('status') || params.get('collection_status') || null
        };
    }

    function renderOrderId(orderId) {
        if (!orderId) return;
        const display = document.getElementById('order-id-display');
        const value = document.getElementById('order-id-value');
        if (value) value.textContent = orderId;
        if (display) display.hidden = false;

        try {
            sessionStorage.setItem('ms_order_id', orderId);
            localStorage.setItem('ms_last_order_id', orderId);
        } catch {
            // Sem persistência: a página ainda funciona.
        }
    }

    function renderSummary(subscription, entitlements) {
        if (!subscription) return;
        const plan = document.getElementById('sub-plan-name');
        const status = document.getElementById('sub-status-label');
        const count = document.getElementById('sub-unlocked-count');
        const summary = document.getElementById('subscription-summary');

        if (plan) plan.textContent = subscription.planoNome || subscription.plano || '—';
        if (status) status.textContent = String(subscription.status || 'pendente').toUpperCase();
        if (count && entitlements) {
            count.textContent = `${entitlements.unlockedLessonsCount} de ${entitlements.totalLessonsCount} aulas`;
        }
        if (summary) summary.hidden = false;

        if (subscription.email) {
            try {
                localStorage.setItem('ms_subscriber_email', subscription.email);
            } catch {
                // Ignora.
            }
        }
    }

    async function init() {
        const ctx = readOrderContext();
        renderOrderId(ctx.orderId);

        const link = document.getElementById('btn-go-aulas');
        if (link) link.href = 'login.html?next=aulas.html';

        if (!ctx.orderId && !ctx.preapprovalId && !ctx.paymentId && !ctx.advanceOrderId) {
            // Sem identificador: só mostramos a mensagem de status da URL.
            if (ctx.status === 'approved') show('success');
            else if (['rejected', 'cancelled', 'failure'].includes(ctx.status)) show('failure');
            else show('pending');
            return;
        }

        try {
            const { response, data } = await api.post('/api/v1/subscriptions/verify', {
                order_id: ctx.orderId || undefined,
                preapproval_id: ctx.preapprovalId || undefined,
                payment_id: ctx.paymentId || undefined,
                advance_order_id: ctx.advanceOrderId || undefined,
                email: ctx.email || undefined
            });

            const payload = data?.data;
            if (!response.ok || !payload?.found || !payload.subscription) {
                show('pending');
                return;
            }

            renderSummary(payload.subscription, payload.entitlements);

            const status = String(payload.subscription.status || '').toLowerCase();
            if (payload.entitlements?.isActive || ['ativa', 'ativa_trial', 'authorized', 'aprovada'].includes(status)) {
                show('success');
            } else if (['recusada', 'cancelada', 'reembolsada', 'erro'].includes(status)) {
                show('failure');
            } else {
                show('pending');
            }
        } catch (error) {
            console.warn('[Retorno] Não foi possível consultar o status:', error.message);
            show('pending');
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();
