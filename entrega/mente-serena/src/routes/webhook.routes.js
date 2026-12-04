const express = require('express');
const router = express.Router();
const { processWebhook } = require('../controllers/webhook.controller');
const { verifyMercadoPagoWebhook } = require('../middlewares/verifyWebhook');

/**
 * Endpoint único de notificações do Mercado Pago.
 * Responde tanto ao Webhook novo quanto ao IPN clássico
 * (`?topic=payment&id=...`), montado em /webhook e /ipn.
 */
router.post('/', verifyMercadoPagoWebhook, processWebhook);
router.get('/', verifyMercadoPagoWebhook, (req, res) => res.status(200).send('IPN OK'));

module.exports = router;
