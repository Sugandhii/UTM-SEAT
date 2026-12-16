const waitlistService = require('../services/waitlistService');
const { sendError, parseId } = require('../utils/httpError');

// TEMPORARY: until login is ready, the student's user_id is sent by the
// client (JSON body for POST, ?user_id= for GET). Same as bookingController.
function getCurrentUserId(req) {
    const value = req.body?.user_id ?? req.query.user_id;
    return parseId(value, 'user_id');
}

// POST /api/waitlist/join
// Body: { "user_id": 1, "cafeteria_id": 3 }
async function joinWaitlist(req, res) {
    try {
        const userId = getCurrentUserId(req);
        const cafeteriaId = parseId(req.body?.cafeteria_id, 'cafeteria_id');

        const entry = await waitlistService.joinWaitlist({ userId, cafeteriaId });

        res.status(201).json({
            success: true,
            message: `You joined the waiting list. Your position: ${entry.queue_position}.`,
            data: entry
        });
    } catch (error) {
        sendError(res, error, 'Failed to join the waiting list.');
    }
}

// GET /api/waitlist/me?user_id=1
async function getMyEntry(req, res) {
    try {
        const userId = getCurrentUserId(req);

        const entry = await waitlistService.getMyEntry(userId);

        res.status(200).json({
            success: true,
            data: entry
        });
    } catch (error) {
        sendError(res, error, 'Failed to retrieve your waiting list entry.');
    }
}

// POST /api/waitlist/:entryId/leave
// Body: { "user_id": 1 }
async function leaveWaitlist(req, res) {
    try {
        const userId = getCurrentUserId(req);
        const entryId = parseId(req.params.entryId, 'entryId');

        const entry = await waitlistService.leaveWaitlist({ entryId, userId });

        res.status(200).json({
            success: true,
            message: 'You left the waiting list.',
            data: entry
        });
    } catch (error) {
        sendError(res, error, 'Failed to leave the waiting list.');
    }
}

module.exports = {
    joinWaitlist,
    getMyEntry,
    leaveWaitlist
};