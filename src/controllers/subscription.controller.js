const { listPlans, ADVANCE_PRICING } = require('../config/plans');
const ResponseHelper = require('../helpers/response.helper');
const JwtHelper = require('../helpers/jwt.helper');
const { SubscriptionService, getCatalogSummary } = require('../services/subscription/subscriptionService');

function hasMatchingSubscriberToken(req, subscription) {
    if (!subscription) return false;
    const authHeader = req.headers?.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
    const decoded = JwtHelper.verifyToken(authHeader.split(' ')[1]);
    if (!decoded) return false;
    const tokenOrder = decoded.orderId ? String(decoded.orderId) : '';
    const tokenEmail = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    const subEmail = typeof subscription.email === 'string' ? subscription.email.trim().toLowerCase() : '';
    return (tokenOrder && tokenOrder === String(subscription.orderId)) || (tokenEmail && tokenEmail === subEmail);
}

function sanitizePublicSubscriptionPayload(req, result) {
    if (!result?.found || !result.subscription || hasMatchingSubscriberToken(req, result.subscription)) {
        return result;
    }
    const {
        email: _email,
        nome: _nome,
        mpPreapprovalId: _mpPreapprovalId,
        ...publicSubscription
    } = result.subscription;
    return {
        ...result,
        subscription: publicSubscription
    };
}

class SubscriptionController {
    static async getPlansCatalog(req, res) {
        try {
            return ResponseHelper.success(res, {
                plans: listPlans(),
                advancePricing: ADVANCE_PRICING,
                catalog: getCatalogSummary()
            });
        } catch (error) {
            return ResponseHelper.error(res, error.message, 500, error);
        }
    }

    static async getStatus(req, res) {
        try {
            const orderId = req.user?.orderId || null;
            const email = req.user?.email || null;

            if (!orderId && !email) {
                return ResponseHelper.error(res, 'A identidade autenticada não está vinculada a uma assinatura.', 401);
            }

            const result = await SubscriptionService.getSubscriptionStatus({ orderId, email });
            return ResponseHelper.success(res, result);
        } catch (error) {
            return ResponseHelper.error(res, error.message, 400, error);
        }
    }

    static async verifyWithMercadoPago(req, res) {
        try {
            const { order_id, preapproval_id, payment_id, advance_order_id } = req.body || {};
            const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
            if (!order_id && !preapproval_id && !payment_id && !advance_order_id) {
                return ResponseHelper.error(res, 'Informe order_id, preapproval_id ou payment_id.', 422);
            }

            // A rota é pública (o retorno do checkout acontece antes do login).
            // Sem isso, qualquer pessoa com um order_id adivinhado ou vazado
            // conseguiria ler o status, o plano e o e-mail de outro pagante.
            // Exigimos o e-mail do pedido quando o identificador é um order_id.
            if (order_id && !email) {
                return ResponseHelper.error(res, 'Informe o e-mail usado na compra.', 422);
            }

            if (advance_order_id) {
                await SubscriptionService.reconcileWithMercadoPago({
                    orderId: advance_order_id,
                    paymentId: payment_id
                });
            }

            const result = await SubscriptionService.reconcileWithMercadoPago({
                orderId: order_id,
                preapprovalId: preapproval_id,
                paymentId: payment_id
            });

            if (email && result?.found && result.subscription) {
                const subEmail = typeof result.subscription.email === 'string'
                    ? result.subscription.email.trim().toLowerCase()
                    : '';
                if (subEmail && subEmail !== email) {
                    // Não revela se o pedido existe: responde igual a "não encontrado".
                    return ResponseHelper.error(res, 'Pedido não encontrado.', 404);
                }
            }

            return ResponseHelper.success(res, sanitizePublicSubscriptionPayload(req, result));
        } catch (error) {
            return ResponseHelper.error(res, error.message, 400, error);
        }
    }

    static async issueAccessToken(req, res) {
        try {
            const { email, order_id, subscription_code } = req.body || {};
            const resolvedOrderId = order_id || subscription_code;
            if (!email || !resolvedOrderId) {
                return ResponseHelper.error(
                    res,
                    'Informe seu e-mail e o número do pedido (ou código da assinatura).',
                    422
                );
            }

            const tokenResult = await SubscriptionService.issueAccessToken({
                email,
                orderId: resolvedOrderId
            });
            return ResponseHelper.success(res, tokenResult, 'Acesso digital liberado com sucesso.');
        } catch (error) {
            return ResponseHelper.error(res, error.message, 403, error);
        }
    }

    static async requestAdvance(req, res) {
        try {
            const { modulo_id, advance_all = false } = req.body || {};
            const resolvedEmail = req.user?.email || null;
            const resolvedOrderId = req.user?.orderId || null;

            if (!resolvedEmail && !resolvedOrderId) {
                return ResponseHelper.error(res, 'A identidade autenticada não está vinculada a uma assinatura.', 401);
            }
            if (!advance_all && !modulo_id) {
                return ResponseHelper.error(res, 'Informe modulo_id ou advance_all=true para adiantar os módulos bônus.', 422);
            }

            const result = await SubscriptionService.requestLessonAdvance({
                email: resolvedEmail,
                orderId: resolvedOrderId,
                moduloId: modulo_id,
                advanceAll: Boolean(advance_all)
            });
            return ResponseHelper.success(
                res,
                result,
                result.unlockedImmediately
                    ? 'Módulos bônus adiantados e liberados imediatamente.'
                    : 'Link de pagamento gerado para adiantamento das aulas bônus.'
            );
        } catch (error) {
            return ResponseHelper.error(res, error.message, 400, error);
        }
    }

    static async cancelSubscription(req, res) {
        try {
            const resolvedEmail = req.user?.email || null;
            const resolvedOrderId = req.user?.orderId || null;

            if (!resolvedEmail && !resolvedOrderId) {
                return ResponseHelper.error(res, 'A identidade autenticada não está vinculada a uma assinatura.', 401);
            }

            const result = await SubscriptionService.cancelSubscription({
                email: resolvedEmail,
                orderId: resolvedOrderId
            });
            return ResponseHelper.success(res, result, 'Assinatura cancelada com sucesso.');
        } catch (error) {
            return ResponseHelper.error(res, error.message, 400, error);
        }
    }
}

module.exports = SubscriptionController;
