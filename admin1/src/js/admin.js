const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const session = require('express-session');
require('dotenv').config();

const router = express.Router();

router.use(express.urlencoded({ extended: true }));
router.use(express.json());
router.use(cookieParser());
router.use(
    session({
        secret: process.env.SESSION_SECRET || 'fallback-secret',
        resave: false,
        saveUninitialized: false,
        cookie: { maxAge: 30 * 24 * 60 * 60 * 1000 },
    })
);
router.use(express.static(path.join(__dirname, 'src')));

// Serve modal content
router.get('/admin1/src/html/serve_service_pop.html', (req, res) => {
    res.sendFile(path.join(__dirname, '/admin1/src/html/serve_service_pop.html'));
});

router.get('/admin1/src/html/cntr_okpop.html', (req, res) => {
    res.sendFile(path.join(__dirname, '/admin1/src/html/cntr_okpop.html'));
});

router.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '/logadmin.html'));
});

// Error handling middleware
router.use((err, req, res, next) => {
    console.error('Server error:', err.message, err.stack);
    res.status(500).json({ success: false, error: `Server error: ${err.message}` });
});

module.exports = (pool) => router;