
const express = require('express');
const db = require('../config/db');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// ==============================
// GET CURRENT USER PROFILE
// ==============================
router.get('/me', authenticateToken, async (req, res) => {
    try {
        const [users] = await db.execute(
            `SELECT user_id, student_id, full_name, email, role
             FROM users
             WHERE user_id = ?`,
            [req.user.userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'User not found.'
            });
        }

        const user = users[0];

        return res.json({
            success: true,
            user: {
                userId: user.user_id,
                studentId: user.student_id,
                fullName: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error('Get profile error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to retrieve profile.'
        });
    }
});

// ==============================
// UPDATE CURRENT USER PROFILE
// ==============================
router.put('/me', authenticateToken, async (req, res) => {
    try {
        const { fullName } = req.body;

        if (typeof fullName !== 'string' ||
            fullName.trim().length < 2 ||
            fullName.trim().length > 100) {
            return res.status(400).json({
                success: false,
                message: 'Full name must contain 2–100 characters.'
            });
        }

        await db.execute(
            `UPDATE users
             SET full_name = ?
             WHERE user_id = ?`,
            [fullName.trim(), req.user.userId]
        );

        return res.json({
            success: true,
            message: 'Profile updated successfully.'
        });

    } catch (error) {
        console.error('Update profile error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to update profile.'
        });
    }
});

module.exports = router;
