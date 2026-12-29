
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');

const db = require('./config/db');

const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const adminRoutes = require('./routes/adminRoutes');

const {
    authenticateToken,
    authorizeRoles
} = require('./middleware/auth');

const app = express();

// ==============================
// MIDDLEWARE
// ==============================
app.use(cors());
app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: false }));

// Serve frontend
app.use(express.static(path.join(__dirname, '../../frontend')));

// ==============================
// ROOT ROUTE
// ==============================
app.get('/', (req, res) => {
    res.sendFile(
        path.join(__dirname, '../../frontend/index.html')
    );
});

// ==============================
// DATABASE HEALTH CHECK
// ==============================
app.get('/api/health', async (req, res) => {
    try {
        await db.query('SELECT 1');

        res.json({
            success: true,
            message: 'API and MySQL are connected.'
        });
    } catch (error) {
        console.error('Database health error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Database connection failed.'
        });
    }
});

// Retain old database test endpoint
app.get('/api/test-db', async (req, res) => {
    try {
        const [result] = await db.query(
            'SELECT DATABASE() AS database_name'
        );

        res.json({
            success: true,
            message: 'MySQL connected successfully!',
            database: result[0].database_name
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            success: false,
            message: 'Database connection failed.'
        });
    }
});

// ==============================
// API ROUTES
// ==============================
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/admin', adminRoutes);

// ==============================
// STUDENT DASHBOARD
// ==============================
app.get(
    '/api/student/dashboard',
    authenticateToken,
    authorizeRoles('student'),
    (req, res) => {
        res.json({
            success: true,
            message: 'Student access granted.'
        });
    }
);

// ==============================
// START SERVER
// ==============================
const PORT = Number(process.env.PORT || 5000);

async function startServer() {
    try {
        const connection = await db.getConnection();
        await connection.ping();
        connection.release();

        console.log('MySQL connected successfully.');

        app.listen(PORT, () => {
            console.log(
                `UTM SE&AT is running at http://localhost:${PORT}`
            );
        });

    } catch (error) {
        console.error(
            'Could not connect to MySQL:',
            error.message
        );

        process.exit(1);
    }
}

startServer();
