const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { parse } = require('json2csv');

// Database connection pool configuration (same as in server.js)
const dbConfig = {
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '',
    database: 'cardbank',
    connectionLimit: 10
};

// Create a connection pool
const pool = mysql.createPool(dbConfig);

// Function to export transaction table to CSV and clear the table
async function exportTransactionToCSV() {
    let connection;
    try {
        // Get a connection from the pool
        connection = await pool.getConnection();

        // Fetch all data from the transaction table
        const [rows] = await connection.execute('SELECT * FROM transaction');

        if (rows.length === 0) {
            console.log('No data in transaction table to export.');
            return;
        }

        // Define CSV fields based on transaction table schema
        const fields = [
            'id', 'service', 'ticket', 'for_service', 'status', 'status_updater',
            'date', 'time', 'recall', 'recall_check', 'counter', 'forward_stat',
            'cntr_grp', 'start_date', 'start_time', 'duration', 'end_date',
            'texted', 'sub_notes'
        ];

        // Convert rows to CSV
        const csv = parse(rows, { fields });

        // Generate timestamped filename
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `transaction_export_${timestamp}.csv`;
        const filePath = path.join(__dirname, '../admin1/src/exports', filename);

        // Ensure the exports directory exists
        const exportDir = path.join(__dirname, '../admin1/src/exports');
        if (!fs.existsSync(exportDir)) {
            fs.mkdirSync(exportDir, { recursive: true });
        }

        // Write CSV to file
        fs.writeFileSync(filePath, csv);
        console.log(`Transaction data exported to ${filePath}`);

        // Clear the transaction table
        await connection.execute('TRUNCATE TABLE transaction');
        console.log('Transaction table cleared.');

    } catch (err) {
        console.error('Error exporting transaction data to CSV:', err.stack);
    } finally {
        if (connection) connection.release();
    }
}

// Handle application shutdown
function handleShutdown() {
    console.log('Application is closing, exporting transaction data...');
    exportTransactionToCSV().then(() => {
        console.log('Shutdown complete.');
        process.exit(0);
    }).catch(err => {
        console.error('Error during shutdown export:', err.stack);
        process.exit(1);
    });
}

// Listen for process termination signals
process.on('SIGINT', handleShutdown);  // Ctrl+C
process.on('SIGTERM', handleShutdown); // Termination signal

// Export the function for potential manual invocation
module.exports = { exportTransactionToCSV };