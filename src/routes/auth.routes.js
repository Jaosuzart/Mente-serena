const express = require('express');
const router = express.Router();
const AuthController = require('../controllers/auth.controller');
const { authenticateToken } = require('../middlewares/rbac.middleware');
const { authLimiter, checkoutLimiter } = require('../middlewares/rateLimit');

// ─── E-mail + senha ───────────────────────────────────────────────────────────
router.post('/register', authLimiter, AuthController.register);
router.post('/login', authLimiter, AuthController.login);
router.post('/refresh', checkoutLimiter, AuthController.refresh);
router.post('/logout', AuthController.logout);
router.get('/me', authenticateToken, AuthController.me);

// ─── Senha ────────────────────────────────────────────────────────────────────
router.post('/forgot-password', authLimiter, AuthController.forgotPassword);
router.post('/reset-password', authLimiter, AuthController.resetPassword);
router.post('/change-password', authenticateToken, checkoutLimiter, AuthController.changePassword);

// ─── Mercado Pago OAuth ───────────────────────────────────────────────────────
router.get('/mercadopago/start', authLimiter, AuthController.startMercadoPagoLogin);
router.get('/mercadopago/callback', AuthController.handleMercadoPagoCallback);
router.get('/mercadopago/status', authenticateToken, AuthController.mercadoPagoStatus);

module.exports = router;
