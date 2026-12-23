// =====================================================
// DINING SESSIONS  (PB-07, PB-08)
// Design: docs/dining-session-design.md
// =====================================================

const db = require('../config/db');
const { HttpError } = require('../utils/httpError');

// Used when a cafeteria has no row in cafeteria_dining_settings.
const DEFAULT_TIME_LIMIT_MINUTES = Number(process.env.DINING_TIME_LIMIT_MINUTES) || 30;
const DEFAULT_REMINDER_MINUTES = Number(process.env.DINING_REMINDER_MINUTES) || 5;

// -----------------------------------------------------
// Helpers
// -----------------------------------------------------

// The peak period happening now in this cafeteria, or null.
// Peak hours belong to the Peak-Hour Schedule module (PB-06). If its
// table does not exist yet, every time is treated as off-peak.
async function getCurrentPeakPeriod(cafeteriaId, connection = db) {
    try {
        const [rows] = await connection.execute(
            `SELECT period_name
             FROM peak_hour_schedules
             WHERE cafeteria_id = ?
               AND is_active = TRUE
               AND day_of_week = WEEKDAY(CURRENT_DATE()) + 1
               AND CURRENT_TIME() >= start_time
               AND CURRENT_TIME() < end_time
             ORDER BY start_time
             LIMIT 1`,
            [cafeteriaId]
        );

        return rows[0] || null;
    } catch (error) {
        if (error.code === 'ER_NO_SUCH_TABLE') {
            return null;
        }
        throw error;
    }
}

// Time limit and reminder time of a cafeteria (FR-15).
async function getDiningSettings(cafeteriaId, connection = db) {
    const [rows] = await connection.execute(
        `SELECT dining_time_limit_minutes, reminder_minutes_before
         FROM cafeteria_dining_settings
         WHERE cafeteria_id = ?`,
        [cafeteriaId]
    );

    return {
        time_limit_minutes: rows[0]?.dining_time_limit_minutes ?? DEFAULT_TIME_LIMIT_MINUTES,
        reminder_minutes_before: rows[0]?.reminder_minutes_before ?? DEFAULT_REMINDER_MINUTES
    };
}

// -----------------------------------------------------
// 1. START A SESSION WHEN A BOOKING IS CONFIRMED  (FR-16)
// Called by bookingService.confirmBooking inside its transaction.
// -----------------------------------------------------
async function startSession(bookingId, connection = db) {
    const [bookings] = await connection.execute(
        `SELECT b.booking_id, b.user_id, b.seat_id, s.cafeteria_id
         FROM bookings b
         JOIN seats s ON s.seat_id = b.seat_id
         WHERE b.booking_id = ?`,
        [bookingId]
    );

    const booking = bookings[0];

    const peak = await getCurrentPeakPeriod(booking.cafeteria_id, connection);
    const settings = await getDiningSettings(booking.cafeteria_id, connection);

    // Time limit only during peak hours.
    const limit = peak ? settings.time_limit_minutes : null;

    await connection.execute(
        `INSERT INTO dining_sessions
            (booking_id, user_id, seat_id, cafeteria_id,
             is_peak_hour, peak_period_name, time_limit_minutes,
             started_at, ends_at)
         VALUES
            (?, ?, ?, ?,
             ?, ?, ?,
             NOW(), ${limit ? 'DATE_ADD(NOW(), INTERVAL ? MINUTE)' : 'NULL'})`,
        [
            booking.booking_id,
            booking.user_id,
            booking.seat_id,
            booking.cafeteria_id,
            peak ? 1 : 0,
            peak ? peak.period_name : null,
            limit,
            ...(limit ? [limit] : [])
        ]
    );

    return {
        is_peak_hour: Boolean(peak),
        peak_period_name: peak ? peak.period_name : null,
        time_limit_minutes: limit
    };
}

module.exports = {
    getCurrentPeakPeriod,
    getDiningSettings,
    startSession
};
