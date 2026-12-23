
const express = require('express');
const router = express.Router();

const peakHourController = require('../controllers/peakHourController');

// Student/public endpoint: active schedules only.
router.get(
    '/:id/peak-hours',
    peakHourController.getPeakHoursByCafeteria
);

// Admin management endpoints.
router.get(
    '/:id/peak-hours/manage',
    peakHourController.getPeakHoursForManagement
);

router.post(
    '/:id/peak-hours',
    peakHourController.createPeakHourSchedule
);

router.put(
    '/:id/peak-hours/:peakHourId',
    peakHourController.updatePeakHourSchedule
);

router.patch(
    '/:id/peak-hours/:peakHourId/status',
    peakHourController.updatePeakHourStatus
);

module.exports = router;
