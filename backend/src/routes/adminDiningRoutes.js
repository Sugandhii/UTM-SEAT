const express = require('express');
const router = express.Router();

const adminDiningController = require('../controllers/adminDiningController');

// Mounted at /api/admin/dining in server.js
router.get('/overdue', adminDiningController.getOverdueSessions);
router.post('/sessions/:sessionId/release', adminDiningController.releaseSession);

module.exports = router;
