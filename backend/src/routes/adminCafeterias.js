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

// POST /api/admin/cafeterias -> add a cafeteria
router.post('/', async (req, res) => {
    try {
        const name = (req.body.name || '').trim();
        const description = (req.body.description || '').trim();

        if (!name) {
            return res.status(400).json({ success: false, message: 'Name is required' });
        }

        const [result] = await db.query(
            'INSERT INTO cafeterias (cafeteria_name, description) VALUES (?, ?)',
            [name, description || null]
        );

        res.status(201).json({ success: true, cafeteria_id: result.insertId });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'Failed to add cafeteria' });
    }
});
module.exports = router;