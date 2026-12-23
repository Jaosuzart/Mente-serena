const crypto = require('crypto');
const { safeCompare } = require('../helpers/sanitize.helper');
const { AppError } = require('../errors/AppError');

/**
 * Valida notificações do Mercado Pago.
 *
 * Existem dois formatos:
 * 1. Webhooks (novo): header `x-signature: ts=...,v1=...` — sempre validamos o HMAC.
 * 2. IPN (clássico): `?topic=payment&id=123` sem header de assinatura.
 *    Nesse caso o Mercado Pago NÃO envia assinatura; a segurança vem de
 *    consultar a API do MP com nosso access token antes de liberar acesso
 *    (o controller faz isso). Aceitamos apenas com `ALLOW_IPN=true`.
 *
 * Em qualquer caso, o controller nunca confia no corpo: consulta a API oficial.
 */
function verifyMercadoPagoWebhook(req, res, next) {
    const webhookSecret = process.env.MP_WEBHOOK_SECRET;
    const signatureHeader = req.headers['x-signature'];
    const isIpnRequest = Boolean(req.query?.topic || req.body?.topic) && !signatureHeader;
    // Fail-closed: IPN sem assinatura só é aceito se explicitamente liberado.
    // Sem assinatura, a única prova de autenticidade é a consulta à API do MP
    // feita pelo controller — mas isso gasta cota e aceita chamadas de qualquer
    // IP. O Mercado Pago envia `x-signature` nas notificações atuais.
    const allowIpn = String(process.env.ALLOW_IPN || 'false').toLowerCase() === 'true';

    // IPN clássico sem assinatura: liberamos a passagem, mas o controller
    // confirma o pagamento diretamente na API do Mercado Pago.
    if (isIpnRequest) {
        if (!allowIpn) {
            console.warn(`[WEBHOOK] IPN recusado (ALLOW_IPN=false) — IP: ${req.ip}`);
            return res.status(401).json({ error: 'Notificação IPN desabilitada.' });
        }
        console.info(`[IPN] Notificação recebida — topic=${req.query?.topic || req.body?.topic} — IP: ${req.ip}`);
        return next();
    }

    if (!webhookSecret) {
        console.error('[WEBHOOK] MP_WEBHOOK_SECRET não configurado. Bloqueando por segurança.');
        return res.status(503).json({ error: 'Configuração de segurança incompleta.' });
    }

    if (!signatureHeader) {
        console.warn(`[WEBHOOK] Notificação sem assinatura — IP: ${req.ip}`);
        return res.status(401).json({ error: 'Webhook não autorizado: assinatura ausente.' });
    }

    const parts = {};
    String(signatureHeader).split(',').forEach(part => {
        const [key, value] = part.split('=');
        if (key && value) parts[key.trim()] = value.trim();
    });

    const { ts, v1: receivedHash } = parts;

    if (!ts || !receivedHash) {
        console.warn(`[WEBHOOK] Header x-signature malformado — IP: ${req.ip}`);
        return res.status(401).json({ error: 'Webhook não autorizado: assinatura malformada.' });
    }

    const now = Math.floor(Date.now() / 1000);
    const tsNumber = Number.parseInt(ts, 10);
    const MAX_AGE_SEC = 300;
    if (!Number.isFinite(tsNumber) || Math.abs(now - tsNumber) > MAX_AGE_SEC) {
        console.warn(`[WEBHOOK] Timestamp expirado (possível replay) — IP: ${req.ip}`);
        return res.status(401).json({ error: 'Webhook não autorizado: timestamp expirado.' });
    }

    const rawDataId = req.query['data.id'] || req.query.id || req.body?.data?.id || '';
    const dataId = typeof rawDataId === 'string' ? rawDataId.trim().toLowerCase() : String(rawDataId).toLowerCase();
    const requestId = req.headers['x-request-id'];
    const manifest = `id:${dataId};request-id:${requestId || ''};ts:${ts};`;

    if (!/^[a-f0-9]{64}$/i.test(receivedHash)) {
        console.warn(`[WEBHOOK] Hash em formato inválido — IP: ${req.ip}`);
        return res.status(401).json({ error: 'Webhook não autorizado: assinatura inválida.' });
    }

    const expectedHash = crypto
        .createHmac('sha256', webhookSecret)
        .update(manifest)
        .digest('hex');

    if (!safeCompare(expectedHash, receivedHash.toLowerCase())) {
        console.warn(`[WEBHOOK] ASSINATURA INVÁLIDA — possível tentativa de fraude. IP: ${req.ip}`);
        return res.status(401).json({ error: 'Webhook não autorizado: assinatura inválida.' });
    }

    console.info(`[WEBHOOK] Notificação autenticada — ID: ${dataId}`);
    return next();
}

module.exports = { verifyMercadoPagoWebhook, AppError };
