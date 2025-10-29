const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');

const getFooterJsonPath = () => path.join(app.getPath('userData'), 'footer.json');

const requireAuth = (req, res, next) => {
    if (!req.session.username && !req.cookies.username) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
};

async function getAnnouncements(req, res) {
    const footerJsonPath = getFooterJsonPath();
    try {
        let jsonData;
        try {
            jsonData = await fs.readFile(footerJsonPath, 'utf8');
        } catch (fileErr) {
            if (fileErr.code === 'ENOENT') {
                console.log(`footer.json not found at ${footerJsonPath}, creating with defaults`);
                const defaultData = {
                    announcements_txt: {
                        firstann: '',
                        secondann: '',
                        thirdann: '',
                    },
                    activated: {
                        ann1: false,
                        ann2: false,
                        ann3: false,
                    },
                    ann_data: {
                        speed: 10,
                        fontweight: '400',
                        fontsize: 16,
                        color: '#000000',
                        bgcolor: '#FFFFFF',
                    },
                };
                await fs.writeFile(footerJsonPath, JSON.stringify(defaultData, null, 2));
                jsonData = JSON.stringify(defaultData);
            } else {
                console.error(`Error reading footer.json at ${footerJsonPath}:`, fileErr);
                throw fileErr;
            }
        }
        const data = JSON.parse(jsonData);
        // Normalize activated to boolean
        for (const key in data.activated) {
            if (data.activated.hasOwnProperty(key)) {
                const val = data.activated[key];
                data.activated[key] = (typeof val === 'string' ? val === '1' : !!val);
            }
        }
        res.json({
            success: true,
            announcements_txt: [
                data.announcements_txt.firstann,
                data.announcements_txt.secondann,
                data.announcements_txt.thirdann,
            ],
            activated: data.activated,
            ann_data: {
                speed: data.ann_data.speed,
                fontweight: data.ann_data.fontweight,
                fontsize: data.ann_data.fontsize,
                color: data.ann_data.color,
                bgcolor: data.ann_data.bgcolor,
            },
        });
    } catch (err) {
        console.error('Error in /api/announcements:', err);
        res.status(500).json({ success: false, error: 'Server error' });
    }
}

async function getAnnouncementById(req, res) {
    const footerJsonPath = getFooterJsonPath();
    const id = parseInt(req.params.id);
    try {
        const jsonData = await fs.readFile(footerJsonPath, 'utf8');
        const data = JSON.parse(jsonData);
        // Normalize activated to boolean
        for (const key in data.activated) {
            if (data.activated.hasOwnProperty(key)) {
                const val = data.activated[key];
                data.activated[key] = (typeof val === 'string' ? val === '1' : !!val);
            }
        }

        let message = '';
        let activated = false;

        if (id === 1) {
            message = data.announcements_txt.firstann;
            activated = data.activated.ann1;
        } else if (id === 2) {
            message = data.announcements_txt.secondann;
            activated = data.activated.ann2;
        } else if (id === 3) {
            message = data.announcements_txt.thirdann;
            activated = data.activated.ann3;
        } else {
            return res.status(400).json({ success: false, error: 'Invalid ID' });
        }

        res.json({ success: true, message, activated });
    } catch (err) {
        console.error('Error reading footer.json:', err);
        res.status(500).json({ success: false, error: 'Server error' });
    }
}

async function updateMarquee(req, res) {
    const footerJsonPath = getFooterJsonPath();
    const { ann_speed, ann_font_weight, ann_font_size, ann_font_color, ann_bg_color } = req.body;
    try {
        let jsonData = await fs.readFile(footerJsonPath, 'utf8');
        let data = JSON.parse(jsonData);

        // Update marquee settings with fallback to existing values if not provided
        data.ann_data.speed = parseInt(ann_speed) || data.ann_data.speed;
        data.ann_data.fontweight = ann_font_weight || data.ann_data.fontweight;
        data.ann_data.fontsize = parseInt(ann_font_size) || data.ann_data.fontsize;
        data.ann_data.color = ann_font_color || data.ann_data.color;
        data.ann_data.bgcolor = ann_bg_color || data.ann_data.bgcolor;

        try {
            await fs.writeFile(footerJsonPath, JSON.stringify(data, null, 2), { flag: 'w' });
            res.json({ success: true });
        } catch (writeErr) {
            console.error('Error writing to footer.json:', writeErr);
            res.status(500).json({ success: false, error: 'Failed to write configuration file' });
            return;
        }
    } catch (err) {
        console.error('Error updating footer.json:', err);
        res.status(500).json({ success: false, error: 'Server error' });
    }
}

async function updateAnnouncement(req, res) {
    const footerJsonPath = getFooterJsonPath();
    const { id, status, message } = req.body;
    const announcementId = parseInt(id);
    console.log(`Updating announcement ID ${id} with message: ${message}, status: ${status}`);

    if (!id || !['1', '2', '3'].includes(id)) {
        return res.status(400).json({ success: false, error: 'Invalid ID' });
    }

    try {
        let jsonData = await fs.readFile(footerJsonPath, 'utf8');
        let data = JSON.parse(jsonData);

        if (announcementId === 1) {
            data.announcements_txt.firstann = message || data.announcements_txt.firstann;
            data.activated.ann1 = status === '1' ? true : false;
        } else if (announcementId === 2) {
            data.announcements_txt.secondann = message || data.announcements_txt.secondann;
            data.activated.ann2 = status === '1' ? true : false;
        } else if (announcementId === 3) {
            data.announcements_txt.thirdann = message || data.announcements_txt.thirdann;
            data.activated.ann3 = status === '1' ? true : false;
        }

        try {
            await fs.writeFile(footerJsonPath, JSON.stringify(data, null, 2), { flag: 'w' });
            console.log(`Successfully updated footer.json for ID ${id}`);
            res.json({ success: true });
        } catch (writeErr) {
            console.error('Error writing to footer.json:', writeErr);
            res.status(500).json({ success: false, error: 'Failed to write configuration file' });
            return;
        }
    } catch (err) {
        console.error('Error updating footer.json:', err);
        res.status(500).json({ success: false, error: 'Server error' });
    }
}

async function getFooter(req, res) {
    const footerJsonPath = getFooterJsonPath();
    try {
        const jsonData = await fs.readFile(footerJsonPath, 'utf8');
        const data = JSON.parse(jsonData);
        // Normalize activated to boolean
        for (const key in data.activated) {
            if (data.activated.hasOwnProperty(key)) {
                const val = data.activated[key];
                data.activated[key] = (typeof val === 'string' ? val === '1' : !!val);
            }
        }

        const activeAnnouncements = [];
        if (data.activated.ann1) activeAnnouncements.push(data.announcements_txt.firstann);
        if (data.activated.ann2) activeAnnouncements.push(data.announcements_txt.secondann);
        if (data.activated.ann3) activeAnnouncements.push(data.announcements_txt.thirdann);

        const result = activeAnnouncements.join('  ') || 'No active announcements';
        console.log(`Footer response: ${result}`);
        res.send(result);
    } catch (err) {
        console.error('Error reading footer.json:', err);
        res.status(500).send('Server error');
    }
}

async function getFooterHash(req, res) {
    const footerJsonPath = getFooterJsonPath();
    try {
        const data = await fs.readFile(footerJsonPath, 'utf8');
        const hash = crypto.createHash('md5').update(data).digest('hex');
        res.json({ hash });
    } catch (err) {
        console.error('Error getting footer hash:', err);
        res.status(500).json({ success: false, error: 'Server error' });
    }
}

module.exports = {
    getAnnouncements: [requireAuth, getAnnouncements],
    getAnnouncementById: [requireAuth, getAnnouncementById],
    updateMarquee: [requireAuth, updateMarquee],
    updateAnnouncement: [requireAuth, updateAnnouncement],
    getFooter,
    getFooterHash
};