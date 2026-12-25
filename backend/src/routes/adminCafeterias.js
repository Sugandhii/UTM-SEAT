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

// PUT /api/admin/cafeterias/:id -> edit a cafeteria
router.put('/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        const name = (req.body.name || '').trim();
        const description = (req.body.description || '').trim();

        if (!name) {
            return res.status(400).json({ success: false, message: 'Name is required' });
        }

        const [result] = await db.query(
            'UPDATE cafeterias SET cafeteria_name = ?, description = ? WHERE cafeteria_id = ?',
            [name, description || null, id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Cafeteria not found' });
        }

        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'Failed to update cafeteria' });
    }
});

// PATCH /api/admin/cafeterias/:id/status -> activate or deactivate
router.patch('/:id/status', async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        const isActive = req.body.is_active ? 1 : 0;

        const [result] = await db.query(
            'UPDATE cafeterias SET is_active = ? WHERE cafeteria_id = ?',
            [isActive, id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Cafeteria not found' });
        }

        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'Failed to update status' });
    }
});
module.exports = router;