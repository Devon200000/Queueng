const fs = require('fs').promises;
const path = require('path');
const multer = require('multer');
const { clients } = require('../../../server');

// Updated to use the absolute path provided
const advertisementsDir = 'F:/xampp/htdocs/QUEUENG/dist/win-unpacked/admin1/advertisments';

const requireAuth = (req, res, next) => {
    if (!req.session.username && !req.cookies.username) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
};

async function getLatestVideo() {
    try {
        await fs.access(advertisementsDir);
        const files = await fs.readdir(advertisementsDir);
        const videoFiles = files.filter(file => file.toLowerCase().endsWith('.mp4'));
        
        if (!videoFiles.length) {
            throw new Error('No MP4 videos found in advertisements directory');
        }

        let latestFile = null;
        let latestTime = 0;

        for (const file of videoFiles) {
            const filePath = path.join(advertisementsDir, file);
            const stats = await fs.stat(filePath);
            if (stats.mtimeMs > latestTime) {
                latestTime = stats.mtimeMs;
                latestFile = file;
            }
        }

        if (!latestFile) {
            throw new Error('No valid video file found');
        }

        return latestFile;
    } catch (err) {
        console.error('Error reading advertisements directory:', err.message, err.stack);
        throw err;
    }
}

async function notifyClients() {
    try {
        const video = await getLatestVideo();
        const videoPath = `/advertisements/${video}`;
        clients.forEach(client => {
            client.res.write(`data: ${JSON.stringify({ type: 'videoUpdate', videoPath })}\n\n`);
        });
    } catch (err) {
        console.error('Error notifying clients:', err.message, err.stack);
    }
}

const uploadDir = advertisementsDir;

const storage = multer.diskStorage({
    destination: async (req, file, cb) => {
        try {
            await fs.access(uploadDir);
            cb(null, uploadDir);
        } catch (err) {
            if (err.code === 'ENOENT') {
                await fs.mkdir(uploadDir, { recursive: true });
                cb(null, uploadDir);
            } else {
                cb(err);
            }
        }
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, `${path.basename(file.originalname, ext)}-${uniqueSuffix}${ext}`);
    }
});

const upload = multer({
    storage: storage,
    fileFilter: (req, file, cb) => {
        const allowedTypes = ['image/jpeg', 'image/png', 'video/mp4'];
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type. Only JPEG, PNG, and MP4 are allowed.'));
        }
    },
    limits: {
        fileSize: 1000 * 1024 * 1024 // 1GB limit (increased from 100MB)
    }
});

async function getAdvertisements(req, res) {
    try {
        await fs.access(uploadDir);
        const files = await fs.readdir(uploadDir);
        const validFiles = files.filter(file => 
            file.toLowerCase().endsWith('.jpg') || 
            file.toLowerCase().endsWith('.png') || 
            file.toLowerCase().endsWith('.mp4')
        );
        res.json({ success: true, files: validFiles });
    } catch (err) {
        console.error('Error fetching advertisement files:', err.message, err.stack);
        res.status(500).json({ success: false, error: `Server error: Failed to fetch files - ${err.message}` });
    }
}

async function uploadAdvertisement(req, res) {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, error: 'No file uploaded' });
        }
        if (req.file.mimetype === 'video/mp4') {
            await notifyClients();
        }
        res.json({ success: true, message: 'File uploaded successfully', filename: req.file.filename });
    } catch (err) {
        console.error('Error uploading file:', err.message, err.stack);
        res.status(500).json({ success: false, error: `Server error: Failed to upload file - ${err.message}` });
    }
}

async function deleteAdvertisement(req, res) {
    const { file } = req.body;
    if (!file) {
        return res.status(400).json({ success: false, error: 'File name is required' });
    }

    try {
        const filePath = path.join(uploadDir, file);
        await fs.access(filePath);
        await fs.unlink(filePath);
        if (file.toLowerCase().endsWith('.mp4')) {
            await notifyClients();
        }
        res.json({ success: true, message: 'File deleted successfully' });
    } catch (err) {
        console.error('Error deleting file:', err.message, err.stack);
        if (err.code === 'ENOENT') {
            res.status(404).json({ success: false, error: 'File not found' });
        } else {
            res.status(500).json({ success: false, error: `Server error: Failed to delete file - ${err.message}` });
        }
    }
}

async function selectVideo(req, res) {
    const { video } = req.body;
    if (!video || !video.toLowerCase().endsWith('.mp4')) {
        return res.status(400).json({ success: false, error: 'Invalid video file' });
    }

    try {
        const filePath = path.join(advertisementsDir, video);
        await fs.access(filePath);
        await notifyClients();
        res.json({ success: true, message: 'Video selection triggered successfully' });
    } catch (err) {
        console.error('Error selecting video:', err.message, err.stack);
        if (err.code === 'ENOENT') {
            res.status(404).json({ success: false, error: 'Video file not found' });
        } else {
            res.status(500).json({ success: false, error: `Server error: Failed to select video - ${err.message}` });
        }
    }
}

async function getVideo(req, res) {
    try {
        const video = await getLatestVideo();
        const videoPath = `/advertisements/${video}`;
        res.json({ success: true, videoPath });
    } catch (err) {
        console.error('Error fetching latest video:', err.message, err.stack);
        res.status(404).json({ success: false, error: 'No videos available in advertisements directory' });
    }
}

async function getCurrentVideo(req, res) {
    try {
        const video = await getLatestVideo();
        const videoPath = `/advertisements/${video}`;
        res.json({ success: true, videoPath });
    } catch (err) {
        console.error('Error fetching video:', err.message, err.stack);
        res.status(404).json({ success: false, error: 'No videos available in advertisements directory' });
    }
}

module.exports = {
    getLatestVideo,
    notifyClients,
    getAdvertisements: [requireAuth, getAdvertisements],
    uploadAdvertisement: [requireAuth, upload.single('file'), uploadAdvertisement],
    deleteAdvertisement: [requireAuth, deleteAdvertisement],
    selectVideo: [requireAuth, selectVideo],
    getVideo,
    getCurrentVideo
};