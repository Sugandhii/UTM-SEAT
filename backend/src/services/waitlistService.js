// =====================================================
// DIGITAL WAITING LIST  (PB-09)
// Design: docs/waiting-list-design.md
// =====================================================

const db = require('../config/db');
const { HttpError } = require('../utils/httpError');
const { releaseExpiredHolds, holdSeat } = require('./bookingService');

// How long a student has to claim an offered seat.
// Can be changed in .env (WAITLIST_OFFER_MINUTES=3).
const WAITLIST_OFFER_MINUTES = Number(process.env.WAITLIST_OFFER_MINUTES) || 3;

// -----------------------------------------------------
// Helpers
// -----------------------------------------------------

// SQL condition: the seat (alias s) is free right now. It is 'available',
// has no confirmed booking or unexpired hold, and is not offered to a
// student on the waiting list.
const SEAT_IS_FREE = `
    s.seat_status = 'available'
    AND NOT EXISTS (
        SELECT 1 FROM bookings b
        WHERE b.seat_id = s.seat_id
          AND (
              b.booking_status = 'confirmed'
              OR (b.booking_status = 'held' AND b.hold_expires_at > NOW())
          )
    )
    AND NOT EXISTS (
        SELECT 1 FROM waiting_list_entries w
        WHERE w.offered_seat_id = s.seat_id
          AND w.entry_status = 'offered'
          AND w.offer_expires_at > NOW()
    )
`;

// Number of seats a student could book right now in this cafeteria.
async function countAvailableSeats(cafeteriaId, connection = db) {
    const [rows] = await connection.execute(
        `SELECT COUNT(*) AS available
         FROM seats s
         WHERE s.cafeteria_id = ?
           AND ${SEAT_IS_FREE}`,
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
                w.entry_status, w.offered_seat_id,
                s.seat_number AS offered_seat_number,
                w.offer_expires_at,
                TIMESTAMPDIFF(SECOND, NOW(), w.offer_expires_at) AS offer_seconds_left,
                w.booking_id, w.created_at, w.updated_at
         FROM waiting_list_entries w
         JOIN cafeterias c ON c.cafeteria_id = w.cafeteria_id
         LEFT JOIN seats s ON s.seat_id = w.offered_seat_id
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

    // The countdown only matters while a seat is being offered.
    if (entry.entry_status === 'offered') {
        result.offer_seconds_left = Math.max(0, Number(entry.offer_seconds_left));
    } else {
        delete result.offer_seconds_left;
    }

    return result;
}

// Runs the work inside one database transaction (all or nothing).
// READ COMMITTED: every query sees the latest saved data, so two
// requests that wait for the same locked seat never both offer it.
async function withTransaction(work) {
    const connection = await db.getConnection();

    try {
        await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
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
    // Give out any free seats first, so the student sees a new offer.
    await processWaitlist();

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

        return formatEntry(await findEntryById(entryId, connection), connection);
    });
}

// -----------------------------------------------------
// 4. OFFER FREE SEATS TO THE QUEUE  (FR-24)
// -----------------------------------------------------
//
// Called whenever seats might have become free: when the seat map or
// a student's queue status is loaded, and after a booking is cancelled.
// Every free seat goes to the first student who is 'waiting' (FIFO).

async function offerSeatsInCafeteria(cafeteriaId) {
    return withTransaction(async (connection) => {
        // Lock the cafeteria's available seats first. A student holding
        // one of these seats at the same moment has to wait, and so does
        // another offer process, so a seat is never given out twice.
        const [seats] = await connection.execute(
            `SELECT seat_id FROM seats
             WHERE cafeteria_id = ? AND seat_status = 'available'
             ORDER BY seat_id
             FOR UPDATE`,
            [cafeteriaId]
        );

        if (seats.length === 0) return 0;

        // Of those, which are really free (no booking, no offer)?
        const [freeSeats] = await connection.execute(
            `SELECT s.seat_id
             FROM seats s
             WHERE s.cafeteria_id = ?
               AND ${SEAT_IS_FREE}
             ORDER BY s.seat_id`,
            [cafeteriaId]
        );

        if (freeSeats.length === 0) return 0;

        // First students in the queue, one for each free seat.
        const [waiting] = await connection.execute(
            `SELECT entry_id FROM waiting_list_entries
             WHERE cafeteria_id = ? AND entry_status = 'waiting'
             ORDER BY entry_id
             LIMIT ${Number(freeSeats.length)}
             FOR UPDATE`,
            [cafeteriaId]
        );

        for (let i = 0; i < waiting.length; i += 1) {
            await connection.execute(
                `UPDATE waiting_list_entries
                 SET entry_status = 'offered',
                     offered_seat_id = ?,
                     offer_expires_at = DATE_ADD(NOW(), INTERVAL ? MINUTE)
                 WHERE entry_id = ?`,
                [freeSeats[i].seat_id, WAITLIST_OFFER_MINUTES, waiting[i].entry_id]
            );
        }

        return waiting.length;
    });
}

// Offers that were not claimed in time become 'expired' (FR-25).
// Their seats are then free again for the next student in the queue.
async function expireOffers(connection = db) {
    await connection.execute(
        `UPDATE waiting_list_entries
         SET entry_status = 'expired'
         WHERE entry_status = 'offered'
           AND offer_expires_at <= NOW()`
    );
}

// Runs the offer process for one cafeteria, or for every cafeteria
// that has students waiting when no id is given.
async function processWaitlist(cafeteriaId = null) {
    await releaseExpiredHolds();
    await expireOffers();

    const [rows] = cafeteriaId
        ? await db.execute(
            `SELECT DISTINCT cafeteria_id FROM waiting_list_entries
             WHERE entry_status = 'waiting' AND cafeteria_id = ?`,
            [cafeteriaId]
        )
        : await db.execute(
            `SELECT DISTINCT cafeteria_id FROM waiting_list_entries
             WHERE entry_status = 'waiting'`
        );

    for (const row of rows) {
        await offerSeatsInCafeteria(row.cafeteria_id);
    }
}

// -----------------------------------------------------
// 5. CLAIM AN OFFERED SEAT
// -----------------------------------------------------
//
// Claiming turns the offer into a normal seat hold (Sprint 1 flow):
// the student then confirms the seat as usual.

async function claimOffer({ entryId, userId, latitude, longitude }) {
    // An offer whose time is over can no longer be claimed.
    await expireOffers();

    const entry = await findEntryById(entryId);

    if (!entry) {
        throw new HttpError(404, 'ENTRY_NOT_FOUND', 'Waiting list entry not found.');
    }

    if (entry.user_id !== userId) {
        throw new HttpError(403, 'NOT_YOUR_ENTRY', 'This waiting list entry belongs to another user.');
    }

    if (entry.entry_status === 'expired') {
        throw new HttpError(
            409,
            'OFFER_EXPIRED',
            'Your seat offer has expired and went to the next student. You can join the waiting list again.'
        );
    }

    if (entry.entry_status !== 'offered') {
        throw new HttpError(
            409,
            'INVALID_ENTRY_STATUS',
            `There is no seat offer to claim. Current status: ${entry.entry_status}.`
        );
    }

    // The offer keeps the seat reserved for this student, so holdSeat
    // lets them take it. It also checks the GPS location as usual.
    const booking = await holdSeat({
        userId,
        seatId: entry.offered_seat_id,
        latitude,
        longitude
    });

    await db.execute(
        `UPDATE waiting_list_entries
         SET entry_status = 'claimed', booking_id = ?
         WHERE entry_id = ?`,
        [booking.booking_id, entryId]
    );

    return {
        entry: await formatEntry(await findEntryById(entryId)),
        booking
    };
}

module.exports = {
    WAITLIST_OFFER_MINUTES,
    countAvailableSeats,
    joinWaitlist,
    getMyEntry,
    leaveWaitlist,
    processWaitlist,
    claimOffer
};