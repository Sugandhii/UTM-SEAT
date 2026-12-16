const express = require('express');
const router = express.Router();

const waitlistController = require('../controllers/waitlistController');

// Mounted at /api/waitlist in server.js
router.post('/join', waitlistController.joinWaitlist);

module.exports = router;