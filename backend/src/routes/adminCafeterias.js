const express = require('express');
const db = require('../config/db');

const router = express.Router();

// GET /api/admin/cafeterias -> all cafeterias with their seats
router.get('/', async (req, res) => {
    try {
        const [cafes] = await db.query(
            'SELECT cafeteria_id, cafeteria_name, description, is_active FROM cafeterias ORDER BY cafeteria_id'
        );
        const [seats] = await db.query(
            'SELECT seat_id, cafeteria_id, seat_number, seat_status FROM seats ORDER BY cafeteria_id, seat_id'
        );

        const data = cafes.map(c => ({
            ...c,
            seats: seats.filter(s => s.cafeteria_id === c.cafeteria_id)
        }));

        res.json({ success: true, data });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'Failed to load cafeterias' });
    }
});

module.exports = router;