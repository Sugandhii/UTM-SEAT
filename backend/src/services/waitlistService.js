// =====================================================
// DIGITAL WAITING LIST  (PB-09)
// Design: docs/waiting-list-design.md
// =====================================================

const db = require('../config/db');
const { HttpError } = require('../utils/httpError');
const { releaseExpiredHolds } = require('./bookingService');

// -----------------------------------------------------
// Helpers
// -----------------------------------------------------

// Number of seats a student could book right now in this cafeteria:
// seat is 'available' and has no confirmed booking or unexpired hold.
async function countAvailableSeats(cafeteriaId, connection = db) {
    const [rows] = await connection.execute(
        `SELECT COUNT(*) AS available
         FROM seats s
         WHERE s.cafeteria_id = ?
           AND s.seat_status = 'available'
           AND NOT EXISTS (
               SELECT 1 FROM bookings b
               WHERE b.seat_id = s.seat_id
                 AND (
                     b.booking_status = 'confirmed'
                     OR (b.booking_status = 'held' AND b.hold_expires_at > NOW())
                 )
           )`,
        [cafeteriaId]
    );

    return Number(rows[0].available);
}

// Queue position: how many 'waiting' entries in the same cafeteria
// joined before this one (FIFO), plus this one itself.
async function getQueuePosition(entry, connection = db) {
    const [rows] = await connection.execute(
        `SELECT COUNT(*) AS position
         FROM waiting_list_entries
         WHERE cafeteria_id = ?
           AND entry_status = 'waiting'
           AND entry_id <= ?`,
        [entry.cafeteria_id, entry.entry_id]
    );

    return Number(rows[0].position);
}

async function countWaiting(cafeteriaId, connection = db) {
    const [rows] = await connection.execute(
        `SELECT COUNT(*) AS total
         FROM waiting_list_entries
         WHERE cafeteria_id = ? AND entry_status = 'waiting'`,
        [cafeteriaId]
    );

    return Number(rows[0].total);
}

async function findEntryById(entryId, connection = db) {
    const [rows] = await connection.execute(
        `SELECT w.entry_id, w.user_id, w.cafeteria_id, c.cafeteria_name,
                w.entry_status, w.offered_seat_id, w.offer_expires_at,
                w.booking_id, w.created_at, w.updated_at
         FROM waiting_list_entries w
         JOIN cafeterias c ON c.cafeteria_id = w.cafeteria_id
         WHERE w.entry_id = ?`,
        [entryId]
    );

    return rows[0] || null;
}

// Adds queue information to an entry before sending it to the client.
async function formatEntry(entry, connection = db) {
    if (!entry) return null;

    const result = { ...entry };

    if (entry.entry_status === 'waiting') {
        result.queue_position = await getQueuePosition(entry, connection);
        result.waiting_count = await countWaiting(entry.cafeteria_id, connection);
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

// -----------------------------------------------------
// 1. JOIN THE WAITING LIST  (FR-22, FR-23)
// -----------------------------------------------------
async function joinWaitlist({ userId, cafeteriaId }) {
    await releaseExpiredHolds();

    return withTransaction(async (connection) => {
        // Lock the student row so two join requests cannot both pass.
        const [users] = await connection.execute(
            'SELECT user_id FROM users WHERE user_id = ? FOR UPDATE',
            [userId]
        );

        if (users.length === 0) {
            throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
        }

        const [cafeterias] = await connection.execute(
            `SELECT cafeteria_id FROM cafeterias
             WHERE cafeteria_id = ? AND is_active = TRUE`,
            [cafeteriaId]
        );

        if (cafeterias.length === 0) {
            throw new HttpError(404, 'CAFETERIA_NOT_FOUND', 'Cafeteria not found.');
        }

        // Rule: a student already holding or using a seat cannot join.
        const [bookings] = await connection.execute(
            `SELECT booking_id FROM bookings
             WHERE user_id = ? AND booking_status IN ('held', 'confirmed')`,
            [userId]
        );

        if (bookings.length > 0) {
            throw new HttpError(
                409,
                'USER_HAS_ACTIVE_BOOKING',
                'You already have a seat, so you cannot join the waiting list.'
            );
        }

        // Rule: only one active waiting list entry per student.
        const [entries] = await connection.execute(
            `SELECT entry_id FROM waiting_list_entries
             WHERE user_id = ? AND entry_status IN ('waiting', 'offered')`,
            [userId]
        );

        if (entries.length > 0) {
            throw new HttpError(
                409,
                'ALREADY_IN_WAITLIST',
                'You are already in a waiting list.'
            );
        }

        // Rule: the waiting list is only for when the cafeteria is full.
        const available = await countAvailableSeats(cafeteriaId, connection);

        if (available > 0) {
            throw new HttpError(
                409,
                'SEATS_AVAILABLE',
                `There are ${available} seats available. Please book a seat directly.`
            );
        }

        const [result] = await connection.execute(
            `INSERT INTO waiting_list_entries (user_id, cafeteria_id)
             VALUES (?, ?)`,
            [userId, cafeteriaId]
        );

        const entry = await findEntryById(result.insertId, connection);
        return formatEntry(entry, connection);
    });
}

// -----------------------------------------------------
// 2. MY WAITING LIST ENTRY + QUEUE POSITION  (FR-23)
// -----------------------------------------------------
async function getMyEntry(userId) {
    const [rows] = await db.execute(
        `SELECT entry_id FROM waiting_list_entries
         WHERE user_id = ? AND entry_status IN ('waiting', 'offered')
         ORDER BY entry_id DESC
         LIMIT 1`,
        [userId]
    );

    if (rows.length === 0) {
        return null;
    }

    const entry = await findEntryById(rows[0].entry_id);
    return formatEntry(entry);
}

// -----------------------------------------------------
// 3. LEAVE THE WAITING LIST
// -----------------------------------------------------
async function leaveWaitlist({ entryId, userId }) {
    return withTransaction(async (connection) => {
        const [rows] = await connection.execute(
            `SELECT entry_id, user_id, entry_status
             FROM waiting_list_entries
             WHERE entry_id = ?
             FOR UPDATE`,
            [entryId]
        );

        const entry = rows[0];

        if (!entry) {
            throw new HttpError(404, 'ENTRY_NOT_FOUND', 'Waiting list entry not found.');
        }

        if (entry.user_id !== userId) {
            throw new HttpError(403, 'NOT_YOUR_ENTRY', 'This waiting list entry belongs to another user.');
        }

        if (!['waiting', 'offered'].includes(entry.entry_status)) {
            throw new HttpError(
                409,
                'INVALID_ENTRY_STATUS',
                `You are no longer in the waiting list. Current status: ${entry.entry_status}.`
            );
        }

        await connection.execute(
            `UPDATE waiting_list_entries
             SET entry_status = 'cancelled'
             WHERE entry_id = ?`,
            [entryId]
        );

        return findEntryById(entryId, connection);
    });
}

module.exports = {
    countAvailableSeats,
    joinWaitlist,
    getMyEntry,
    leaveWaitlist
};