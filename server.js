// server.js
const express = require('express');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const mysql = require('mysql2/promise');
const session = require('express-session');
const fs = require('fs').promises;
const crypto = require('crypto');

// Initialize MySQL pool
const dbConfig = {
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '',
    database: 'cardbank',
    connectionLimit: 10
};
const pool = mysql.createPool(dbConfig);
pool.query('SELECT 1')
    .then(() => console.log('Connected to MySQL.'))
    .catch(err => console.error('Failed to connect to MySQL:', err));

// === ROUTES & FUNCTIONS ===
const adminRoutes = require('./admin1/src/js/admin');
const displayRoutes = require('./admin1/src/js/display');
const { login: callerLogin, recallTicket } = require('./admin1/src/js/callerFunctions');
const {
    getCounterService,
    getServingTransactions,
    getPendingTransactions,
    getFinishedTransactions,
    getForwardedTransactions,
    getVoidedTransactions,
    getTransactionCounts,
    getAvailableTickets,
    callTicketById,
    holdTicket,
    setCalled,
    getHeldTickets,
    callTicket,
    releaseTicket,
    finishTicket,
    voidTicket,
    forwardTicket,
    forwardTicketPriority,
    getCounterOptions,
    getTicketDetails,
    getServices,
    getCtrLimit,
    getCounterStatus,
    checkTicketStatus
} = require('./admin1/src/js/callerFunctions');

const { 
    getAnnouncements, 
    getAnnouncementById, 
    updateMarquee, 
    updateAnnouncement, 
    getFooter,
    getFooterHash
} = require('./admin1/src/js/announcement');

const { 
    getLatestVideo, 
    notifyClients, 
    getAdvertisements, 
    uploadAdvertisement, 
    deleteAdvertisement, 
    selectVideo, 
    getVideo,
    getCurrentVideo 
} = require('./admin1/src/js/advertisement');

const { 
    updateService, 
    getServices: getAdminServices, 
    getServiceOptions 
} = require('./admin1/src/js/service');

const { 
    getCounterLimit, 
    getCounterServices, 
    getCounterGroups, 
    updateCounterServices, 
    getCounters 
} = require('./admin1/src/js/counter');

const { 
    getCounterReports, 
    getOverallReports, 
    getServiceSummary 
} = require('./admin1/src/js/report');

const { 
    login: authLogin, 
    getAccounts, 
    getUserData, 
    logout, 
    home 
} = require('./admin1/src/js/auth');

// === DISPLAY & TICKET LOGIC (ONLY FROM ticket.js) ===
const {
    notifyTicketClients,
    getTickets,
    notifyTicketUpdate,
    getQueueData,
    getTicketStatus,
    setCalledStatus,
    getPopupTicket,
    addTicket,
    printTicket,
    getClient,
    storeVoiceData,
    callNextTicket
} = require('./admin1/src/js/ticket');

const {
    sendAnnouncement,
    getLatestVideo: getLatestDisplayVideo,
    executephp,
    clearDbTransactions
} = require('./admin1/src/js/displayFunctions');

// === EXPRESS APP ===
const expressApp = express();
let clients = []; // SSE clients

const asyncHandler = fn => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

// === MIDDLEWARE ===
expressApp.use(session({
    secret: 'your-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false }
}));

expressApp.use(express.json({ limit: '1000mb' }));
expressApp.use(express.urlencoded({ extended: true, limit: '1000mb' }));

// === STATIC FILES ===
expressApp.use('/admin1', express.static(path.join(__dirname, 'admin1'), {
    setHeaders: (res, filePath) => {
        if (path.extname(filePath) === '.css') {
            res.setHeader('Content-Type', 'text/css');
        }
    }
}));

expressApp.use('/src/js', express.static(path.join(__dirname, 'admin1/src/js'), {
    setHeaders: (res, filePath) => {
        if (path.extname(filePath) === '.js') {
            res.setHeader('Content-Type', 'application/javascript');
        }
    }
}));

expressApp.use('/src', express.static(path.join(__dirname, 'admin1/src'), {
    setHeaders: (res, filePath) => {
        const ext = path.extname(filePath).toLowerCase();
        const mimeTypes = {
            '.css': 'text/css',
            '.mp3': 'audio/mpeg',
            '.mp4': 'video/mp4',
            '.otf': 'font/otf',
            '.ttf': 'font/ttf',
            '.png': 'image/png',
            '.json': 'application/json'
        };
        if (mimeTypes[ext]) res.setHeader('Content-Type', mimeTypes[ext]);
    }
}));

expressApp.use('/fonts', express.static(path.join(__dirname, 'admin1/fonts'), {
    setHeaders: (res, filePath) => {
        const ext = path.extname(filePath).toLowerCase();
        if (ext === '.otf') res.setHeader('Content-Type', 'font/otf');
        if (ext === '.ttf') res.setHeader('Content-Type', 'font/ttf');
    }
}));

// Advertisements (absolute path)
expressApp.use('/advertisements', express.static('F:/xampp/htdocs/QUEUENG/dist/win-unpacked/admin1/advertisments'));

// === CALLER MIDDLEWARE ===
expressApp.use('/caller', express.json());
expressApp.use('/caller', express.urlencoded({ extended: true }));
expressApp.use('/caller', express.static(path.join(__dirname, 'admin1')));

// === CALLER ROUTES ===
expressApp.get('/caller/login', asyncHandler(callerLogin(pool)));
expressApp.get('/caller/counter-service/:counter_id', getCounterService(pool));
expressApp.get('/caller/serving-transactions/:counter_id', getServingTransactions(pool));
expressApp.get('/caller/pending-transactions/:counter_id', getPendingTransactions(pool));
expressApp.get('/caller/finished-transactions/:counter_id', getFinishedTransactions(pool));
expressApp.get('/caller/forwarded-transactions/:counter_id', getForwardedTransactions(pool));
expressApp.get('/caller/voided-transactions/:counter_id', getVoidedTransactions(pool));
expressApp.get('/caller/transaction-counts/:counter_id', getTransactionCounts(pool));
expressApp.get('/caller/available-tickets/:counter_id', getAvailableTickets(pool));
expressApp.post('/caller/call-ticket-by-id/:ticket_id', callTicketById(pool));
expressApp.post('/caller/hold-ticket', holdTicket(pool));
expressApp.get('/caller/set-called/:ticket_id', setCalled(pool));
expressApp.get('/caller/held-tickets/:counter_id', getHeldTickets(pool));
expressApp.post('/caller/release-ticket', releaseTicket(pool));
expressApp.post('/caller/finish-ticket', finishTicket(pool));
expressApp.post('/caller/void-ticket', voidTicket(pool));
expressApp.post('/caller/forward-ticket', forwardTicket(pool));
expressApp.post('/caller/forward-ticket-priority', forwardTicketPriority(pool));
expressApp.get('/caller/counter-options/:counter_id', getCounterOptions(pool));
expressApp.get('/caller/ticket-details/:ticket_id', getTicketDetails(pool));
expressApp.get('/caller/services', getServices(pool));
expressApp.get('/caller/ctr-limit', getCtrLimit(pool));
expressApp.get('/caller/counter-status/:counter_id', getCounterStatus(pool));
expressApp.get('/caller/check-ticket-status/:ticket_id', checkTicketStatus(pool));
expressApp.get('/caller/call-ticket/:counter_id', callTicket(pool));
expressApp.post('/caller/recall-ticket', asyncHandler(recallTicket(pool)));

// === PAGE ROUTES ===
expressApp.use('/', adminRoutes(pool));
expressApp.use('/display', displayRoutes(pool));

expressApp.get('/display', (req, res) => {
    res.sendFile(path.join(__dirname, './admin1/display.html'));
});

expressApp.get('/caller', (req, res) => {
    res.sendFile(path.join(__dirname, './admin1/login.html'));
});

expressApp.get('/media', (req, res) => {
    res.sendFile(path.join(__dirname, './admin1/src/media.html'));
});

expressApp.get('/caller.html', (req, res) => {
    res.sendFile(path.join(__dirname, './admin1/caller.html'));
});

expressApp.get('/print.html', (req, res) => {
    res.sendFile(path.join(__dirname, './admin1/print.html'));
});

// === SSE FOR REAL-TIME UPDATES ===
expressApp.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const clientId = Date.now();
    const newClient = { id: clientId, res };
    clients.push(newClient);

    console.log(`New SSE client connected: ${clientId}`);

    req.on('close', () => {
        console.log(`SSE client disconnected: ${clientId}`);
        clients = clients.filter(client => client.id !== clientId);
    });
});

// === API ROUTES ===
expressApp.get('/footer-hash', asyncHandler(getFooterHash));
expressApp.get('/api/announcements', getAnnouncements);
expressApp.get('/api/announcements/:id', getAnnouncementById);
expressApp.post('/api/update-marquee', updateMarquee);
expressApp.post('/api/update-announcement', updateAnnouncement);
expressApp.get('/api/footer', asyncHandler(getFooter));
expressApp.get('/api/advertisements', getAdvertisements);
expressApp.post('/api/advertisements/upload', uploadAdvertisement);
expressApp.post('/api/advertisements/delete', deleteAdvertisement);
expressApp.post('/api/advertisements/select-video', selectVideo);
expressApp.get('/get-video', asyncHandler(async (req, res) => {
    try {
        const video = await getLatestVideo();
        res.json({ success: true, videoPath: `/advertisements/${video}` });
    } catch (err) {
        res.status(404).json({ success: false, error: err.message });
    }
}));
expressApp.get('/api/current-video', asyncHandler(getCurrentVideo));
expressApp.post('/api/update-service', asyncHandler(updateService(pool)));
expressApp.get('/api/services', asyncHandler(getAdminServices(pool)));
expressApp.get('/api/service-options', asyncHandler(getServiceOptions(pool)));
expressApp.get('/api/ctr-limit', asyncHandler(getCounterLimit(pool)));
expressApp.get('/api/counter-services', asyncHandler(getCounterServices(pool)));
expressApp.get('/api/counter-groups', asyncHandler(getCounterGroups(pool)));
expressApp.post('/api/update-counter-services', asyncHandler(updateCounterServices(pool)));
expressApp.get('/api/counters', asyncHandler(getCounters(pool)));
expressApp.get('/api/counter_reports', asyncHandler(getCounterReports(pool)));
expressApp.get('/rep_over_reports', asyncHandler(getOverallReports(pool)));
expressApp.get('/api/service-summary', asyncHandler(getServiceSummary(pool)));
expressApp.post('/login', asyncHandler(authLogin(pool)));
expressApp.get('/api/accounts', asyncHandler(getAccounts(pool)));
expressApp.get('/user-data', asyncHandler(getUserData));
expressApp.get('/logout', asyncHandler(logout));
expressApp.get('/home', asyncHandler(home));
expressApp.get('/api/tickets', asyncHandler(getTickets(pool, clients)));
expressApp.post('/api/notify-ticket-update', asyncHandler(notifyTicketUpdate(pool, clients)));

// === DISPLAY-SIDE TICKET ROUTES (ONLY FROM ticket.js) ===
expressApp.get('/data-gatherer', asyncHandler(getQueueData(pool)));
expressApp.get('/get-ticket-status', asyncHandler(getTicketStatus(pool)));
expressApp.post('/set-called-status', asyncHandler(setCalledStatus(pool)));
expressApp.get('/get-popup-tick', asyncHandler(getPopupTicket(pool)));
expressApp.post('/add-ticket', asyncHandler(addTicket(pool)));
expressApp.post('/print-ticket', asyncHandler(printTicket(pool)));
expressApp.get('/get-client', asyncHandler(getClient(pool)));
expressApp.post('/store-voice-data', asyncHandler(storeVoiceData(pool)));
expressApp.post('/call-next-ticket', asyncHandler(callNextTicket(pool, clients)));

// === ERROR HANDLING ===
expressApp.use((err, req, res, next) => {
    console.error('Server error:', err.message, err.stack);
    res.status(500).json({ success: false, error: `Server error: ${err.message}` });
});

// === INITIALIZE FOOTER.JSON ===
async function initFooterJson() {
    const userDataPath = app.getPath('userData');
    const footerPath = path.join(userDataPath, 'footer.json');
    try {
        await fs.access(footerPath);
        console.log('footer.json exists in user data.');
    } catch (err) {
        if (err.code === 'ENOENT') {
            const defaultData = {
                announcements_txt: { firstann: '', secondann: '', thirdann: '' },
                activated: { ann1: false, ann2: false, ann3: false },
                ann_data: { speed: 10, fontweight: '400', fontsize: 16, color: '#000000', bgcolor: '#FFFFFF' },
            };
            await fs.writeFile(footerPath, JSON.stringify(defaultData, null, 2));
            console.log('Created default footer.json in user data.');
        } else {
            console.error('Error accessing footer.json:', err);
        }
    }
}

// === START SERVER ===
const PORT = 5000;
const server = expressApp.listen(PORT, '0.0.0.0', () => {
    console.log(`Express server running on port ${PORT}`);
    clearDbTransactions(pool);
});

// === ELECTRON WINDOWS ===
let displayWindow;
let callerWindow;

function createWindows() {
    displayWindow = new BrowserWindow({
        width: 1920,
        height: 1080,
        webPreferences: { nodeIntegration: true, contextIsolation: false }
    });
    displayWindow.loadURL(`http://localhost:${PORT}/display`);
    displayWindow.on('closed', () => { displayWindow = null; });

    callerWindow = new BrowserWindow({
        width: 800,
        height: 600,
        webPreferences: { nodeIntegration: true, contextIsolation: false }
    });
    callerWindow.loadURL(`http://localhost:${PORT}/caller`);
    callerWindow.on('closed', () => { callerWindow = null; });
}

app.on('ready', () => {
    createWindows();
    initFooterJson();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
    if (!displayWindow && !callerWindow) createWindows();
});

app.on('quit', () => {
    server.close(() => console.log('Express server closed'));
    pool.end(() => console.log('Database connection pool closed'));
});

module.exports = { expressApp, clients, createWindows, pool };