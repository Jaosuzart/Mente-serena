const express = require('express');
const router = express.Router();
const { getConnectionState } = require('../services/whatsapp');
const ResponseHelper = require('../helpers/response.helper');
const crypto = require('crypto');

/**
 * Acesso administrativo ao status do WhatsApp.
 * Falha FECHADA: se nenhum token estiver configurado, a rota fica bloqueada.
 * O token só é aceito pelo header `x-admin-token` (nunca pela URL, que vaza em logs).
 */
function requireAdminAuth(req, res, next) {
    const adminToken = process.env.ADMIN_TOKEN || process.env.WHATSAPP_ADMIN_TOKEN;

    if (!adminToken) {
        return ResponseHelper.error(
            res,
            'Painel do WhatsApp desativado: defina ADMIN_TOKEN nas variáveis de ambiente.',
            503
        );
    }

    const provided = req.headers['x-admin-token'];
    if (typeof provided !== 'string' || !provided.trim()) {
        return ResponseHelper.error(res, 'Não autorizado: token de administrador ausente.', 401);
    }

    const providedBuffer = Buffer.from(provided.trim(), 'utf8');
    const expectedBuffer = Buffer.from(adminToken, 'utf8');
    const sameLength = providedBuffer.length === expectedBuffer.length;
    const matches = sameLength && crypto.timingSafeEqual(providedBuffer, expectedBuffer);

    if (!matches) {
        return ResponseHelper.error(res, 'Não autorizado: token de administrador inválido.', 401);
    }

    return next();
}

router.use(requireAdminAuth);

router.get('/status', (req, res) => {
    try {
        const state = getConnectionState();
        return ResponseHelper.success(res, state, 'Status da conexão recuperado');
    } catch (error) {
        return ResponseHelper.error(res, 'Erro ao consultar status da conexão', 500, error);
    }
});

module.exports = router;

