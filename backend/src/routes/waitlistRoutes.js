const express = require('express');
const router = express.Router();

const waitlistController = require('../controllers/waitlistController');

// Mounted at /api/waitlist in server.js
router.post('/join', waitlistController.joinWaitlist);
router.get('/me', waitlistController.getMyEntry);
router.post('/:entryId/leave', waitlistController.leaveWaitlist);
router.post('/:entryId/claim', waitlistController.claimOffer);

module.exports = router;