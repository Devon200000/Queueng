// admin1/src/js/displayFunctions.js
const fs = require('fs').promises;
const path = require('path');
const moment = require('moment-timezone');
const printTicket = require('./print-ticket'); // <-- your printer module

// Absolute path to the advertisements folder (as used in server.js)
const advertisementsDir = 'F:/xampp/htdocs/QUEUENG/dist/win-unpacked/admin1/advertisments';

/**
 * Sends SSE announcement to all connected display clients.
 */
function sendAnnouncement(clients, announcement) {
    clients.forEach(client => {
        client.res.write(`data: ${JSON.stringify(announcement)}\n\n`);
    });
}

/**
 * Returns the most recently modified .mp4 file from the advertisements folder.
 * If no videos exist, returns `null`.
 */
async function getLatestVideo() {
    try {
        const files = await fs.readdir(advertisementsDir);
        const videoFiles = files
            .filter(f => f.toLowerCase().endsWith('.mp4'))
            .sort(); // deterministic order

        if (videoFiles.length === 0) {
            console.warn('No .mp4 files found in advertisements folder');
            return null;
        }

        let newestFile = null;
        let newestTime = 0;

        for (const file of videoFiles) {
            const filePath = path.join(advertisementsDir, file);
            const stats = await fs.stat(filePath);
            if (stats.mtimeMs > newestTime) {
                newestTime = stats.mtimeMs;
                newestFile = file;
            }
        }

        return newestFile; // e.g. "promo-2025.mp4"
    } catch (err) {
        console.error('Error reading advertisements directory:', err);
        return null;
    }
}

/**
 * Wrapper for printing a ticket via the external print module.
 */
async function printTicketFunc(ticket, count, note, service_name, dateni, timeni, client_name) {
    try {
        await printTicket(ticket, count, note, service_name, dateni, timeni, client_name);
        console.log('Ticket printed successfully');
    } catch (err) {
        console.error('Error printing ticket:', err);
        throw err;
    }
}

/**
 * Daily cleanup: archive yesterday's transactions to CSV and delete them.
 */
async function clearDbTransactions(pool) {
    let connection;
    moment.tz.setDefault('Asia/Manila');
    const today = moment().format('YYYY-MM-DD');
    const yesterday = moment().subtract(1, 'day').format('YYYY-MM-DD');

    try {
        connection = await pool.getConnection();

        const [dates] = await connection.execute(
            `SELECT DISTINCT date FROM transaction WHERE date != ?`,
            [today]
        );

        if (dates.length === 0) {
            console.log('No old transactions to archive.');
            return;
        }

        const [rows] = await connection.execute(
            `SELECT service, ticket, status, date, time, counter, forward_stat,
                    cntr_grp, start_date, start_time, duration, end_date,
                    texted, sub_notes, for_service, status_updater,
                    recall, recall_check
               FROM transaction
              WHERE date != ?`,
            [today]
        );

        const backupRows = rows.map(r => {
            if (r.status !== 'finish') r.status = 'voided';
            return r;
        });

        const csvContent = backupRows
            .map(r => Object.values(r).join(','))
            .join('\n');

        const backupDir = path.join(__dirname, '../src/data_backup');
        await fs.mkdir(backupDir, { recursive: true });

        const backupPath = path.join(backupDir, `data_${yesterday}.csv`);
        await fs.writeFile(backupPath, csvContent, 'utf8');
        console.log(`Backup saved: ${backupPath}`);

        const [delResult] = await connection.execute(
            `DELETE FROM transaction WHERE date != ?`,
            [today]
        );
        console.log(`Deleted ${delResult.affectedRows} old transaction rows.`);

    } catch (err) {
        console.error('Error in clearDbTransactions:', err);
    } finally {
        if (connection) connection.release();
    }
}

/* =========================== EXPORT =========================== */
module.exports = {
    sendAnnouncement,
    getLatestVideo,        // returns filename or null
    printTicketFunc,       // renamed from executephp
    clearDbTransactions
};