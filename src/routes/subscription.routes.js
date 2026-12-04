const express = require('express');
const router = express.Router();
const SubscriptionController = require('../controllers/subscription.controller');
const { checkoutLimiter } = require('../middlewares/rateLimit');
const { authenticateToken } = require('../middlewares/rbac.middleware');

router.get('/plans', SubscriptionController.getPlansCatalog);
router.get('/status', authenticateToken, SubscriptionController.getStatus);
router.post('/verify', checkoutLimiter, SubscriptionController.verifyWithMercadoPago);
router.post('/access-token', checkoutLimiter, SubscriptionController.issueAccessToken);
router.post('/advance', checkoutLimiter, authenticateToken, SubscriptionController.requestAdvance);
router.post('/cancel', checkoutLimiter, authenticateToken, SubscriptionController.cancelSubscription);

module.exports = router;
