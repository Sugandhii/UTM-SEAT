const diningService = require('../services/diningService');
const waitlistService = require('../services/waitlistService');
const { sendError, parseId } = require('../utils/httpError');

// TEMPORARY: until login is ready, the student's user_id is sent by the
// client (JSON body for POST, ?user_id= for GET). Same as bookingController.
function getCurrentUserId(req) {
    const value = req.body?.user_id ?? req.query.user_id;
    return parseId(value, 'user_id');
}

// GET /api/dining/sessions/me?user_id=1
async function getMySession(req, res) {
    try {
        const userId = getCurrentUserId(req);

        const session = await diningService.getMySession(userId);

        res.status(200).json({
            success: true,
            data: session
        });
    } catch (error) {
        sendError(res, error, 'Failed to retrieve your dining session.');
    }
}

// POST /api/dining/sessions/:sessionId/checkout
// Body: { "user_id": 1 }
async function checkout(req, res) {
    try {
        const userId = getCurrentUserId(req);
        const sessionId = parseId(req.params.sessionId, 'sessionId');

        const session = await diningService.checkout({ sessionId, userId });

        // The seat is free again: offer it to the waiting list first.
        await waitlistService.processWaitlist(session.cafeteria_id);

        res.status(200).json({
            success: true,
            message: `You checked out of seat ${session.seat_number}. Thank you!`,
            data: session
        });
    } catch (error) {
        sendError(res, error, 'Failed to check out.');
    }
}

module.exports = {
    getMySession,
    checkout
};
