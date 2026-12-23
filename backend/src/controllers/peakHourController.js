
const peakHourService = require('../services/peakHourService');

// Standard API error response.
function handleError(res, error, action) {
    console.error(`Error ${action}:`, error);

    if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
            success: false,
            code: 'DUPLICATE_PEAK_HOUR',
            message: 'A schedule with this period name already exists for this day.'
        });
    }

    return res.status(error.status || 500).json({
        success: false,
        code: error.code || 'INTERNAL_SERVER_ERROR',
        message: error.status
            ? error.message
            : 'An unexpected error occurred.'
    });
}

// Validate positive integer IDs.
function getValidId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Validate and normalize a time value.
function normalizeTime(value) {
    if (typeof value !== 'string') return null;

    const time = value.trim();

    if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time)) {
        return null;
    }

    return time.length === 5 ? `${time}:00` : time;
}

// Validate schedule fields received from the client.
function validateSchedule(body, isCreate = false) {
    const dayOfWeek = Number(body.day_of_week);
    const periodName = typeof body.period_name === 'string'
        ? body.period_name.trim()
        : '';

    const startTime = normalizeTime(body.start_time);
    const endTime = normalizeTime(body.end_time);

    if (
        !Number.isInteger(dayOfWeek) ||
        dayOfWeek < 1 ||
        dayOfWeek > 7
    ) {
        return {
            error: 'day_of_week must be an integer from 1 (Monday) to 7 (Sunday).'
        };
    }

    if (!periodName || periodName.length > 50) {
        return {
            error: 'period_name is required and must not exceed 50 characters.'
        };
    }

    if (!startTime || !endTime) {
        return {
            error: 'start_time and end_time must use HH:MM or HH:MM:SS format.'
        };
    }

    if (startTime >= endTime) {
        return {
            error: 'end_time must be later than start_time.'
        };
    }

    let description = body.description ?? null;

    if (
        description !== null &&
        (typeof description !== 'string' || description.length > 255)
    ) {
        return {
            error: 'description must be text and must not exceed 255 characters.'
        };
    }

    if (
        body.is_active !== undefined &&
        typeof body.is_active !== 'boolean'
    ) {
        return {
            error: 'is_active must be true or false.'
        };
    }

    return {
        data: {
            day_of_week: dayOfWeek,
            period_name: periodName,
            start_time: startTime,
            end_time: endTime,
            description,
            is_active: body.is_active === undefined
                ? (isCreate ? true : undefined)
                : body.is_active
        }
    };
}

// GET /api/cafeterias/:id/peak-hours
// Public/student view: active schedules only.
async function getPeakHoursByCafeteria(req, res) {
    const cafeteriaId = getValidId(req.params.id);

    if (!cafeteriaId) {
        return res.status(400).json({
            success: false,
            message: 'Invalid cafeteria ID.'
        });
    }

    try {
        const peakHours =
            await peakHourService.getPeakHoursByCafeteria(cafeteriaId);

        return res.status(200).json({
            success: true,
            cafeteria_id: cafeteriaId,
            count: peakHours.length,
            data: peakHours
        });
    } catch (error) {
        return handleError(res, error, 'fetching peak hours');
    }
}

// GET /api/cafeterias/:id/peak-hours/manage
// Admin management view: active and inactive schedules.
async function getPeakHoursForManagement(req, res) {
    const cafeteriaId = getValidId(req.params.id);

    if (!cafeteriaId) {
        return res.status(400).json({
            success: false,
            message: 'Invalid cafeteria ID.'
        });
    }

    try {
        const schedules =
            await peakHourService.getPeakHoursForManagement(cafeteriaId);

        return res.status(200).json({
            success: true,
            cafeteria_id: cafeteriaId,
            count: schedules.length,
            data: schedules
        });
    } catch (error) {
        return handleError(res, error, 'fetching schedules for management');
    }
}

// POST /api/cafeterias/:id/peak-hours
// Create a new peak-hour schedule.
async function createPeakHourSchedule(req, res) {
    const cafeteriaId = getValidId(req.params.id);

    if (!cafeteriaId) {
        return res.status(400).json({
            success: false,
            message: 'Invalid cafeteria ID.'
        });
    }

    const validation = validateSchedule(req.body || {}, true);

    if (validation.error) {
        return res.status(400).json({
            success: false,
            message: validation.error
        });
    }

    try {
        const schedule = await peakHourService.createPeakHourSchedule(
            cafeteriaId,
            validation.data
        );

        return res.status(201).json({
            success: true,
            message: 'Peak-hour schedule created successfully.',
            data: schedule
        });
    } catch (error) {
        return handleError(res, error, 'creating peak-hour schedule');
    }
}

// PUT /api/cafeterias/:id/peak-hours/:peakHourId
// Update an existing schedule.
async function updatePeakHourSchedule(req, res) {
    const cafeteriaId = getValidId(req.params.id);
    const peakHourId = getValidId(req.params.peakHourId);

    if (!cafeteriaId || !peakHourId) {
        return res.status(400).json({
            success: false,
            message: 'Invalid cafeteria ID or peak-hour ID.'
        });
    }

    const validation = validateSchedule(req.body || {}, false);

    if (validation.error) {
        return res.status(400).json({
            success: false,
            message: validation.error
        });
    }

    try {
        const schedule = await peakHourService.updatePeakHourSchedule(
            cafeteriaId,
            peakHourId,
            validation.data
        );

        return res.status(200).json({
            success: true,
            message: 'Peak-hour schedule updated successfully.',
            data: schedule
        });
    } catch (error) {
        return handleError(res, error, 'updating peak-hour schedule');
    }
}

// PATCH /api/cafeterias/:id/peak-hours/:peakHourId/status
// Activate or deactivate a schedule.
async function updatePeakHourStatus(req, res) {
    const cafeteriaId = getValidId(req.params.id);
    const peakHourId = getValidId(req.params.peakHourId);
    const { is_active } = req.body || {};

    if (!cafeteriaId || !peakHourId) {
        return res.status(400).json({
            success: false,
            message: 'Invalid cafeteria ID or peak-hour ID.'
        });
    }

    if (typeof is_active !== 'boolean') {
        return res.status(400).json({
            success: false,
            message: 'is_active must be true or false.'
        });
    }

    try {
        const schedule = await peakHourService.updatePeakHourStatus(
            cafeteriaId,
            peakHourId,
            is_active
        );

        return res.status(200).json({
            success: true,
            message: `Peak-hour schedule ${is_active ? 'activated' : 'deactivated'} successfully.`,
            data: schedule
        });
    } catch (error) {
        return handleError(res, error, 'updating peak-hour status');
    }
}

module.exports = {
    getPeakHoursByCafeteria,
    getPeakHoursForManagement,
    createPeakHourSchedule,
    updatePeakHourSchedule,
    updatePeakHourStatus
};
