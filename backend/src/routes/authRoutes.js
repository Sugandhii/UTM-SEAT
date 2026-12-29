
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

const router = express.Router();

// ==============================
// STUDENT REGISTRATION
// ==============================
router.post('/register', async (req, res) => {
    try {
        const {
            studentId,
            fullName,
            email,
            password,
            confirmPassword
        } = req.body;

        if (!studentId || !fullName || !email || !password || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required.'
            });
        }

        const cleanStudentId = studentId.trim();
        const cleanName = fullName.trim();
        const cleanEmail = email.trim().toLowerCase();

        if (cleanStudentId.length < 5 || cleanStudentId.length > 30) {
            return res.status(400).json({
                success: false,
                message: 'Student ID must contain 5–30 characters.'
            });
        }

        if (cleanName.length < 2 || cleanName.length > 100) {
            return res.status(400).json({
                success: false,
                message: 'Full name must contain 2–100 characters.'
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Please enter a valid email address.'
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 8 characters.'
            });
        }

        if (password !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'Passwords do not match.'
            });
        }

        const [existingUsers] = await db.execute(
            'SELECT user_id FROM users WHERE email = ? OR student_id = ?',
            [cleanEmail, cleanStudentId]
        );

        if (existingUsers.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'Email or Student ID is already registered.'
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        await db.execute(
            `INSERT INTO users
            (student_id, full_name, email, password_hash, role)
            VALUES (?, ?, ?, ?, 'student')`,
            [cleanStudentId, cleanName, cleanEmail, passwordHash]
        );

        return res.status(201).json({
            success: true,
            message: 'Student account created successfully. Please sign in.'
        });

    } catch (error) {
        console.error('Registration error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to register account.'
        });
    }
});

// ==============================
// USER LOGIN
// ==============================
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.'
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        const [users] = await db.execute(
            `SELECT user_id, student_id, full_name,
                    email, password_hash, role
             FROM users
             WHERE email = ?`,
            [cleanEmail]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            });
        }

        const user = users[0];

        const passwordMatch = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!passwordMatch) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            });
        }

        const token = jwt.sign(
            {
                userId: user.user_id,
                email: user.email,
                role: user.role
            },
            process.env.JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || '1d'
            }
        );

        return res.json({
            success: true,
            message: 'Login successful.',
            token,
            user: {
                userId: user.user_id,
                studentId: user.student_id,
                fullName: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error('Login error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to login.'
        });
    }
});

module.exports = router;
