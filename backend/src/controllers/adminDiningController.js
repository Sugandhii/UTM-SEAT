const diningService = require('../services/diningService');
const waitlistService = require('../services/waitlistService');
const { sendError, parseId } = require('../utils/httpError');

// TEMPORARY: until login is ready, the admin's user_id is sent by the
// client (JSON body for POST, ?user_id= for GET) and must have role 'admin'.
function getAdminId(req) {
    const value = req.body?.user_id ?? req.query.user_id;
    return parseId(value, 'user_id');
}

// GET /api/admin/dining/overdue?user_id=3            (all cafeterias)
// GET /api/admin/dining/overdue?user_id=3&cafeteria_id=1
async function getOverdueSessions(req, res) {
    try {
        const adminId = getAdminId(req);
        const cafeteriaId = req.query.cafeteria_id
            ? parseId(req.query.cafeteria_id, 'cafeteria_id')
            : null;

        const sessions = await diningService.getOverdueSessions({ adminId, cafeteriaId });

        res.status(200).json({
            success: true,
            count: sessions.length,
            data: sessions
        });
    } catch (error) {
        sendError(res, error, 'Failed to retrieve overdue sessions.');
    }
}

// POST /api/admin/dining/sessions/:sessionId/release
// Body: { "user_id": 3 }
async function releaseSession(req, res) {
    try {
        const adminId = getAdminId(req);
        const sessionId = parseId(req.params.sessionId, 'sessionId');

        const session = await diningService.releaseSession({ sessionId, adminId });

        // The seat is free again: offer it to the waiting list first.
        await waitlistService.processWaitlist(session.cafeteria_id);

        res.status(200).json({
            success: true,
            message: `Seat ${session.seat_number} at ${session.cafeteria_name} has been released.`,
            data: session
        });
    } catch (error) {
        sendError(res, error, 'Failed to release the seat.');
    }
}

module.exports = {
    getOverdueSessions,
    releaseSession
};
