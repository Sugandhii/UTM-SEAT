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

module.exports = {
    joinWaitlist
};