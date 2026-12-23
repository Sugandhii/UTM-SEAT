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

// Columns returned to the client for a session.
const SESSION_COLUMNS = `
    d.session_id,
    d.booking_id,
    d.user_id,
    d.seat_id,
    s.seat_number,
    d.cafeteria_id,
    c.cafeteria_name,
    d.session_status,
    d.is_peak_hour,
    d.peak_period_name,
    d.time_limit_minutes,
    d.started_at,
    d.ends_at,
    TIMESTAMPDIFF(SECOND, NOW(), d.ends_at) AS seconds_left,
    COALESCE(ds.reminder_minutes_before, ${DEFAULT_REMINDER_MINUTES}) AS reminder_minutes_before,
    d.reminder_sent_at,
    d.overdue_at,
    TIMESTAMPDIFF(MINUTE, d.overdue_at, NOW()) AS overdue_minutes,
    d.ended_at
`;

async function findSessionById(sessionId, connection = db) {
    const [rows] = await connection.execute(
        `SELECT ${SESSION_COLUMNS}
         FROM dining_sessions d
         JOIN seats s ON s.seat_id = d.seat_id
         JOIN cafeterias c ON c.cafeteria_id = d.cafeteria_id
         LEFT JOIN cafeteria_dining_settings ds ON ds.cafeteria_id = d.cafeteria_id
         WHERE d.session_id = ?`,
        [sessionId]
    );

    return rows[0] || null;
}

function formatSession(session) {
    if (!session) return null;

    const result = {
        ...session,
        is_peak_hour: Boolean(session.is_peak_hour),
        has_time_limit: session.time_limit_minutes !== null
    };

    // Remaining time only for a running session with a limit (FR-17).
    if (result.has_time_limit && ['active', 'overdue'].includes(session.session_status)) {
        result.seconds_left = Math.max(0, Number(session.seconds_left));
    } else {
        delete result.seconds_left;
    }

    // Reminder is due in the last minutes of an active, limited session (FR-18).
    result.reminder_due = Boolean(
        result.has_time_limit &&
        session.session_status === 'active' &&
        result.seconds_left > 0 &&
        result.seconds_left <= session.reminder_minutes_before * 60
    );

    // How long past the limit, only while overdue (FR-19).
    if (session.session_status === 'overdue') {
        result.overdue_minutes = Math.max(0, Number(session.overdue_minutes));
    } else {
        delete result.overdue_minutes;
    }

    return result;
}

// Runs the work inside one database transaction (all or nothing).
async function withTransaction(work) {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();
        const result = await work(connection);
        await connection.commit();
        return result;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// Ends a session and frees its seat. Used by checkout (student),
// cancelling a confirmed booking, and the staff release.
async function endSession(connection, session, { sessionStatus, releasedBy = null }) {
    await connection.execute(
        `UPDATE dining_sessions
         SET session_status = ?, ended_at = NOW(), released_by = ?
         WHERE session_id = ?`,
        [sessionStatus, releasedBy, session.session_id]
    );

    await connection.execute(
        `UPDATE bookings SET booking_status = 'completed'
         WHERE booking_id = ? AND booking_status = 'confirmed'`,
        [session.booking_id]
    );

    await connection.execute(
        `UPDATE seats SET seat_status = 'available'
         WHERE seat_id = ? AND seat_status = 'occupied'`,
        [session.seat_id]
    );
}

// -----------------------------------------------------
// OVERDUE SESSIONS  (FR-19)
// A limited session whose time is up becomes 'overdue'.
// The seat is NOT released: the student must check out, or staff
// must confirm the seat is empty and release it.
// Called before sessions are read.
// -----------------------------------------------------
async function markOverdueSessions() {
    await db.execute(
        `UPDATE dining_sessions
         SET session_status = 'overdue', overdue_at = ends_at
         WHERE session_status = 'active'
           AND ends_at IS NOT NULL
           AND ends_at <= NOW()`
    );
}

// -----------------------------------------------------
// 2. THE STUDENT'S CURRENT SESSION + REMAINING TIME  (FR-17)
// -----------------------------------------------------
async function getMySession(userId) {
    await markOverdueSessions();

    const [rows] = await db.execute(
        `SELECT session_id FROM dining_sessions
         WHERE user_id = ? AND session_status IN ('active', 'overdue')
         ORDER BY session_id DESC
         LIMIT 1`,
        [userId]
    );

    if (rows.length === 0) {
        return null;
    }

    const session = formatSession(await findSessionById(rows[0].session_id));

    // Record when the reminder was first given to the student (FR-18).
    if (session.reminder_due && !session.reminder_sent_at) {
        await db.execute(
            `UPDATE dining_sessions SET reminder_sent_at = NOW()
             WHERE session_id = ? AND reminder_sent_at IS NULL`,
            [session.session_id]
        );
        session.reminder_sent_at = new Date();
    }

    return session;
}

// -----------------------------------------------------
// 3. CHECKOUT: THE STUDENT LEAVES THE SEAT
// -----------------------------------------------------
async function checkout({ sessionId, userId }) {
    return withTransaction(async (connection) => {
        const [rows] = await connection.execute(
            `SELECT session_id, booking_id, user_id, seat_id, cafeteria_id, session_status
             FROM dining_sessions
             WHERE session_id = ?
             FOR UPDATE`,
            [sessionId]
        );

        const session = rows[0];

        if (!session) {
            throw new HttpError(404, 'SESSION_NOT_FOUND', 'Dining session not found.');
        }

        if (session.user_id !== userId) {
            throw new HttpError(403, 'NOT_YOUR_SESSION', 'This dining session belongs to another user.');
        }

        if (!['active', 'overdue'].includes(session.session_status)) {
            throw new HttpError(
                409,
                'INVALID_SESSION_STATUS',
                `This session has already ended. Current status: ${session.session_status}.`
            );
        }

        await endSession(connection, session, { sessionStatus: 'completed' });

        return formatSession(await findSessionById(sessionId, connection));
    });
}

// =====================================================
// STAFF / ADMIN  (FR-20, FR-21)
// =====================================================

// TEMPORARY: until login is ready, the admin is identified by user_id.
// Only users with role 'admin' may use these functions.
async function requireAdmin(userId) {
    const [rows] = await db.execute(
        'SELECT role FROM users WHERE user_id = ?',
        [userId]
    );

    if (rows.length === 0 || rows[0].role !== 'admin') {
        throw new HttpError(403, 'ADMIN_ONLY', 'Only administrators can do this.');
    }
}

// -----------------------------------------------------
// 4. OVERDUE SESSIONS FOR STAFF  (FR-20)
// -----------------------------------------------------
async function getOverdueSessions({ adminId, cafeteriaId = null }) {
    await requireAdmin(adminId);
    await markOverdueSessions();

    const [rows] = await db.execute(
        `SELECT
            d.session_id,
            d.cafeteria_id,
            c.cafeteria_name,
            d.seat_id,
            s.seat_number,
            d.user_id,
            u.full_name,
            u.student_id,
            d.time_limit_minutes,
            d.started_at,
            d.ends_at,
            d.overdue_at,
            TIMESTAMPDIFF(MINUTE, d.overdue_at, NOW()) AS overdue_minutes
         FROM dining_sessions d
         JOIN cafeterias c ON c.cafeteria_id = d.cafeteria_id
         JOIN seats s ON s.seat_id = d.seat_id
         JOIN users u ON u.user_id = d.user_id
         WHERE d.session_status = 'overdue'
           AND (? IS NULL OR d.cafeteria_id = ?)
         ORDER BY d.overdue_at`,
        [cafeteriaId, cafeteriaId]
    );

    return rows.map((row) => ({
        ...row,
        overdue_minutes: Math.max(0, Number(row.overdue_minutes))
    }));
}

// -----------------------------------------------------
// 5. STAFF RELEASES A SEAT  (FR-21)
// Staff confirm the seat is empty, then release it. Works for active
// and overdue sessions (e.g. a student who left without checking out).
// -----------------------------------------------------
async function releaseSession({ sessionId, adminId }) {
    await requireAdmin(adminId);

    return withTransaction(async (connection) => {
        const [rows] = await connection.execute(
            `SELECT session_id, booking_id, user_id, seat_id, cafeteria_id, session_status
             FROM dining_sessions
             WHERE session_id = ?
             FOR UPDATE`,
            [sessionId]
        );

        const session = rows[0];

        if (!session) {
            throw new HttpError(404, 'SESSION_NOT_FOUND', 'Dining session not found.');
        }

        if (!['active', 'overdue'].includes(session.session_status)) {
            throw new HttpError(
                409,
                'INVALID_SESSION_STATUS',
                `This session has already ended. Current status: ${session.session_status}.`
            );
        }

        await endSession(connection, session, { sessionStatus: 'released', releasedBy: adminId });

        return formatSession(await findSessionById(sessionId, connection));
    });
}

module.exports = {
    getCurrentPeakPeriod,
    getDiningSettings,
    startSession,
    endSession,
    markOverdueSessions,
    getMySession,
    checkout,
    getOverdueSessions,
    releaseSession
};
