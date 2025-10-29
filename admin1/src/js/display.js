const express = require('express');
const path = require('path');
const router = express.Router();
const { getLatestVideo } = require('./displayFunctions'); // Updated path

// Middleware
router.use(express.json());
router.use(express.urlencoded({ extended: true }));
router.use(express.static(path.join(__dirname, '/admin1')));

// Route to serve the main display page
router.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'display.html'));
});

// Route to get the latest video
router.get('/get-video', async (req, res) => {
    try {
        const video = await getLatestVideo();
        res.json({ success: true, videoPath: `/advertisements/${video}` });
    } catch (err) {
        res.status(404).json({ success: false, error: err.message });
    }
});

// Error handling middleware
router.use((err, req, res, next) => {
    console.error('Server error:', err.message, err.stack);
    res.status(500).json({ success: false, error: `Server error: ${err.message}` });
});

module.exports = (pool) => router;