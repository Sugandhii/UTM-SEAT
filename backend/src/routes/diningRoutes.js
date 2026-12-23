const express = require('express');
const router = express.Router();

const diningController = require('../controllers/diningController');

// Mounted at /api/dining in server.js
router.get('/sessions/me', diningController.getMySession);
router.post('/sessions/:sessionId/checkout', diningController.checkout);

module.exports = router;
