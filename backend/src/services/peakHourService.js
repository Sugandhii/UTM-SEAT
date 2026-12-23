
const db = require('../config/db');

// Create a consistent error for service operations.
function createServiceError(status, code, message) {
    const error = new Error(message);
    error.status = status;
    error.code = code;
    return error;
}

// Check whether the cafeteria exists and is active.
async function ensureCafeteriaExists(cafeteriaId) {
    const [rows] = await db.execute(
        `SELECT cafeteria_id
         FROM cafeterias
         WHERE cafeteria_id = ? AND is_active = TRUE`,
        [cafeteriaId]
    );

    if (rows.length === 0) {
        throw createServiceError(
            404,
            'CAFETERIA_NOT_FOUND',
            'Cafeteria not found.'
        );
    }
}

// Retrieve one schedule.
async function getPeakHourById(cafeteriaId, peakHourId) {
    const [rows] = await db.execute(
        `SELECT
            peak_hour_id,
            cafeteria_id,
            day_of_week,
            CASE day_of_week
                WHEN 1 THEN 'Monday'
                WHEN 2 THEN 'Tuesday'
                WHEN 3 THEN 'Wednesday'
                WHEN 4 THEN 'Thursday'
                WHEN 5 THEN 'Friday'
                WHEN 6 THEN 'Saturday'
                WHEN 7 THEN 'Sunday'
            END AS day_name,
            period_name,
            start_time,
            end_time,
            description,
            is_active,
            CASE
                WHEN is_active = TRUE
                    AND day_of_week = WEEKDAY(CURRENT_DATE()) + 1
                    AND CURRENT_TIME() >= start_time
                    AND CURRENT_TIME() < end_time
                THEN TRUE
                ELSE FALSE
            END AS is_current_peak
         FROM peak_hour_schedules
         WHERE cafeteria_id = ? AND peak_hour_id = ?`,
        [cafeteriaId, peakHourId]
    );

    return rows[0] || null;
}

// Check for overlapping active schedules.
async function ensureNoScheduleOverlap(
    cafeteriaId,
    dayOfWeek,
    startTime,
    endTime,
    excludePeakHourId = null
) {
    let sql = `
        SELECT peak_hour_id
        FROM peak_hour_schedules
        WHERE cafeteria_id = ?
          AND day_of_week = ?
          AND is_active = TRUE
          AND start_time < ?
          AND end_time > ?
    `;

    const params = [
        cafeteriaId,
        dayOfWeek,
        endTime,
        startTime
    ];

    if (excludePeakHourId !== null) {
        sql += ' AND peak_hour_id <> ?';
        params.push(excludePeakHourId);
    }

    const [rows] = await db.execute(sql, params);

    if (rows.length > 0) {
        throw createServiceError(
            409,
            'PEAK_HOUR_CONFLICT',
            'This schedule overlaps with another active peak-hour schedule.'
        );
    }
}

// Student-facing endpoint: return active schedules only.
async function getPeakHoursByCafeteria(cafeteriaId) {
    const [rows] = await db.execute(`
        SELECT
            peak_hour_id,
            cafeteria_id,
            day_of_week,
            CASE day_of_week
                WHEN 1 THEN 'Monday'
                WHEN 2 THEN 'Tuesday'
                WHEN 3 THEN 'Wednesday'
                WHEN 4 THEN 'Thursday'
                WHEN 5 THEN 'Friday'
                WHEN 6 THEN 'Saturday'
                WHEN 7 THEN 'Sunday'
            END AS day_name,
            period_name,
            start_time,
            end_time,
            CASE
                WHEN day_of_week = WEEKDAY(CURRENT_DATE()) + 1
                    AND CURRENT_TIME() >= start_time
                    AND CURRENT_TIME() < end_time
                THEN TRUE
                ELSE FALSE
            END AS is_current_peak,
            description,
            is_active
        FROM peak_hour_schedules
        WHERE cafeteria_id = ?
          AND is_active = TRUE
        ORDER BY day_of_week, start_time ASC
    `, [cafeteriaId]);

    return rows;
}

// Admin-facing endpoint: return active and inactive schedules.
async function getPeakHoursForManagement(cafeteriaId) {
    await ensureCafeteriaExists(cafeteriaId);

    const [rows] = await db.execute(`
        SELECT
            peak_hour_id,
            cafeteria_id,
            day_of_week,
            CASE day_of_week
                WHEN 1 THEN 'Monday'
                WHEN 2 THEN 'Tuesday'
                WHEN 3 THEN 'Wednesday'
                WHEN 4 THEN 'Thursday'
                WHEN 5 THEN 'Friday'
                WHEN 6 THEN 'Saturday'
                WHEN 7 THEN 'Sunday'
            END AS day_name,
            period_name,
            start_time,
            end_time,
            CASE
                WHEN is_active = TRUE
                    AND day_of_week = WEEKDAY(CURRENT_DATE()) + 1
                    AND CURRENT_TIME() >= start_time
                    AND CURRENT_TIME() < end_time
                THEN TRUE
                ELSE FALSE
            END AS is_current_peak,
            description,
            is_active
        FROM peak_hour_schedules
        WHERE cafeteria_id = ?
        ORDER BY day_of_week, start_time ASC
    `, [cafeteriaId]);

    return rows;
}

// Create a new schedule.
async function createPeakHourSchedule(cafeteriaId, schedule) {
    await ensureCafeteriaExists(cafeteriaId);

    if (schedule.is_active) {
        await ensureNoScheduleOverlap(
            cafeteriaId,
            schedule.day_of_week,
            schedule.start_time,
            schedule.end_time
        );
    }

    const [result] = await db.execute(
        `INSERT INTO peak_hour_schedules (
            cafeteria_id,
            day_of_week,
            period_name,
            start_time,
            end_time,
            description,
            is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            cafeteriaId,
            schedule.day_of_week,
            schedule.period_name,
            schedule.start_time,
            schedule.end_time,
            schedule.description || null,
            schedule.is_active
        ]
    );

    return getPeakHourById(cafeteriaId, result.insertId);
}

// Update an existing schedule.
async function updatePeakHourSchedule(
    cafeteriaId,
    peakHourId,
    schedule
) {
    await ensureCafeteriaExists(cafeteriaId);

    const current = await getPeakHourById(
        cafeteriaId,
        peakHourId
    );

    if (!current) {
        throw createServiceError(
            404,
            'PEAK_HOUR_NOT_FOUND',
            'Peak-hour schedule not found.'
        );
    }

    const isActive = schedule.is_active === undefined
        ? Boolean(current.is_active)
        : schedule.is_active;

    if (isActive) {
        await ensureNoScheduleOverlap(
            cafeteriaId,
            schedule.day_of_week,
            schedule.start_time,
            schedule.end_time,
            peakHourId
        );
    }

    await db.execute(
        `UPDATE peak_hour_schedules
         SET
            day_of_week = ?,
            period_name = ?,
            start_time = ?,
            end_time = ?,
            description = ?,
            is_active = ?
         WHERE cafeteria_id = ?
           AND peak_hour_id = ?`,
        [
            schedule.day_of_week,
            schedule.period_name,
            schedule.start_time,
            schedule.end_time,
            schedule.description || null,
            isActive,
            cafeteriaId,
            peakHourId
        ]
    );

    return getPeakHourById(cafeteriaId, peakHourId);
}

// Activate or deactivate a schedule without deleting its record.
async function updatePeakHourStatus(
    cafeteriaId,
    peakHourId,
    isActive
) {
    await ensureCafeteriaExists(cafeteriaId);

    const current = await getPeakHourById(
        cafeteriaId,
        peakHourId
    );

    if (!current) {
        throw createServiceError(
            404,
            'PEAK_HOUR_NOT_FOUND',
            'Peak-hour schedule not found.'
        );
    }

    if (isActive) {
        await ensureNoScheduleOverlap(
            cafeteriaId,
            current.day_of_week,
            current.start_time,
            current.end_time,
            peakHourId
        );
    }

    await db.execute(
        `UPDATE peak_hour_schedules
         SET is_active = ?
         WHERE cafeteria_id = ?
           AND peak_hour_id = ?`,
        [isActive, cafeteriaId, peakHourId]
    );

    return getPeakHourById(cafeteriaId, peakHourId);
}

module.exports = {
    getPeakHoursByCafeteria,
    getPeakHoursForManagement,
    createPeakHourSchedule,
    updatePeakHourSchedule,
    updatePeakHourStatus
};
