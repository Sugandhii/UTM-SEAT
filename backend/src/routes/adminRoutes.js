
const express = require('express');
const db = require('../config/db');
const {
    authenticateToken,
    authorizeRoles
} = require('../middleware/auth');

const router = express.Router();

// ==============================
// ADMIN DASHBOARD
// ==============================
router.get(
    '/dashboard',
    authenticateToken,
    authorizeRoles('admin'),
    (req, res) => {
        res.json({
            success: true,
            message: 'Admin access granted.'
        });
    }
);

// ==============================
// ADMIN - VIEW ALL USERS
// ==============================
router.get(
    '/users',
    authenticateToken,
    authorizeRoles('admin'),
    async (req, res) => {
        try {
            const [users] = await db.execute(
                `SELECT user_id, student_id, full_name,
                        email, role, created_at
                 FROM users
                 ORDER BY created_at DESC`
            );

            return res.json({
                success: true,
                users: users.map(user => ({
                    userId: user.user_id,
                    studentId: user.student_id,
                    fullName: user.full_name,
                    email: user.email,
                    role: user.role,
                    createdAt: user.created_at
                }))
            });

        } catch (error) {
            console.error('Get users error:', error);

            return res.status(500).json({
                success: false,
                message: 'Unable to retrieve users.'
            });
        }
    }
);

module.exports = router;
