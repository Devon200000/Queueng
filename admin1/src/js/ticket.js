async function notifyTicketClients(pool, clients) {
    try {
        const conn = await pool.getConnection();
        const [rows] = await conn.execute(`
            SELECT t.ticket, t.service, t.counter, t.status, s.service_name
            FROM transaction t
            LEFT JOIN services s ON (t.service = s.service_initial OR t.service = s.service_priority)
            WHERE t.status IN ('calling', 'called') AND t.date = CURDATE()
            ORDER BY t.start_time DESC
            LIMIT 10
        `);
        conn.release();

        const tickets = rows.map(row => ({
            ticket: row.ticket,
            service: row.service_name || row.service,
            counter: row.counter || 'N/A',
            status: row.status
        }));

        clients.forEach(client => {
            client.res.write(`data: ${JSON.stringify({ type: 'ticketUpdate', tickets })}\n\n`);
        });
    } catch (err) {
        console.error('Error notifying display clients:', err.message, err.stack);
    }
}

function getTickets(pool, clients) {
    return async (req, res) => {
        try {
            const conn = await pool.getConnection();
            const [rows] = await conn.execute(`
                SELECT t.ticket, t.service, t.counter, t.status, s.service_name
                FROM transaction t
                LEFT JOIN services s ON (t.service = s.service_initial OR t.service = s.service_priority)
                WHERE t.status IN ('calling', 'called') AND t.date = CURDATE()
                ORDER BY t.start_time DESC
                LIMIT 10
            `);
            conn.release();

            const tickets = rows.map(row => ({
                ticket: row.ticket,
                service: row.service_name || row.service,
                counter: row.counter || 'N/A',
                status: row.status
            }));

            res.json({ success: true, tickets });
        } catch (err) {
            console.error('Error fetching tickets:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error: Failed to fetch tickets' });
        }
    };
}

function notifyTicketUpdate(pool, clients) {
    return async (req, res) => {
        try {
            await notifyTicketClients(pool, clients);
            res.json({ success: true });
        } catch (err) {
            console.error('Error triggering ticket update:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error' });
        }
    };
}

function getQueueData(pool) {
    return async (req, res) => {
      let connection;
    try {
        connection = await pool.getConnection();
        const [rows] = await connection.execute(`
            SELECT service, ticket, counter, sub_notes AS service_name
            FROM (
                SELECT service, ticket, counter, sub_notes,
                    ROW_NUMBER() OVER (PARTITION BY sub_notes ORDER BY 
                        CASE 
                            WHEN status = 'calling' THEN 1
                            WHEN status = 'called' THEN 2
                            WHEN status = 'finish' THEN 3
                        END ASC,
                        start_date DESC, start_time DESC) AS rn
                FROM transaction
                WHERE sub_notes IN ('DEPOSIT', 'WITHDRAWAL', 'OTHER TRANSACTION')
                AND status IN ('calling', 'called', 'finish')
                AND date = CURDATE()
            ) t
            WHERE rn = 1
        `);
        res.json(rows);
    } catch (err) {
        console.error('Error fetching queue data:', err.stack);
        res.status(500).json({ error: 'Failed to fetch queue data', details: err.message });
    } finally {
        if (connection) connection.release();
    }
}
};

function getTicketStatus(pool) {
    return async (req, res) => {
        const { id } = req.query;
        if (!id) {
            return res.status(400).json({ success: false, error: 'Ticket ID is required' });
        }

        try {
            const conn = await pool.getConnection();
            const [rows] = await conn.execute(
                'SELECT status FROM transaction WHERE id = ? AND date = CURDATE()',
                [id]
            );
            conn.release();

            if (rows.length === 0) {
                return res.status(404).json({ success: false, error: 'Ticket not found' });
            }

            res.json({ success: true, status: rows[0].status });
        } catch (err) {
            console.error('Error fetching ticket status:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error: Failed to fetch ticket status' });
        }
    };
}

function setCalledStatus(pool) {
    return async (req, res) => {
        const { id } = req.body;
        if (!id) {
            return res.status(400).json({ success: false, error: 'Ticket ID is required' });
        }

        try {
            const conn = await pool.getConnection();
            const [result] = await conn.execute(
                'UPDATE transaction SET status = ? WHERE id = ? AND date = CURDATE()',
                ['called', id]
            );
            conn.release();

            if (result.affectedRows === 0) {
                return res.status(404).json({ success: false, error: 'Ticket not found or already updated' });
            }

            res.json({ success: true });
        } catch (err) {
            console.error('Error updating ticket status:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error: Failed to update ticket status' });
        }
    };
}

function getPopupTicket(pool) {
    return async (req, res) => {
       let connection;
    try {
        connection = await pool.getConnection();
        const [rows] = await connection.execute(`
            SELECT id, CONCAT(service, ticket) AS ticket, COALESCE(counter, '') AS counter, 
                service, sub_notes, recall, recall_check, recall_time, start_time
            FROM transaction
            WHERE status IN ('calling', 'receive')
            AND date = CURDATE()
            ORDER BY GREATEST(COALESCE(recall_time, '0000-00-00 00:00:00'), start_time) DESC
            LIMIT 1
        `);
        // console.log('Popup tick query result:', rows);
        if (rows.length > 0) {
            const { id, ticket, counter, service, recall, recall_check, recall_time, start_time } = rows[0];
            res.json({
                shouldAnnounce: true,
                data: {
                    id: id,
                    ticket: ticket || 'N/A',
                    counter: counter || 'N/A',
                    service: service || 'N/A',
                    recall: recall || 0,
                    recall_check: recall_check || 0,
                    recall_time: recall_time || start_time || null
                }
            });
        } else {
            res.json({ shouldAnnounce: false, data: {} });
        }
    } catch (err) {
        console.error('Error fetching popup data:', err.stack);
        res.status(500).json({ error: 'Failed to fetch popup data', details: err.message });
    } finally {
        if (connection) connection.release();
    }
};
}
function addTicket(pool) {
    return async (req, res) => {
        let connection;
    try {
        const { service, service_name } = req.body;
        if (!service || !service_name) {
            return res.status(400).json({ success: false, error: 'Missing service or service_name' });
        }
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT ticket
            FROM transaction
            WHERE service = ? AND date = CURDATE()
            ORDER BY CAST(ticket AS UNSIGNED) DESC
            LIMIT 1`,
            [service]
        );
        let newTicketNumber = rows.length > 0 ? parseInt(rows[0].ticket) + 1 : 1;
        const currentDate = new Date().toISOString().slice(0, 10);
        const currentTime = new Date().toTimeString().slice(0, 8);
        const [result] = await connection.execute(
            `INSERT INTO transaction (
                service, ticket, for_service, status, status_updater,
                date, time, recall, recall_check, counter,
                forward_stat, cntr_grp, start_date, start_time, duration,
                end_date, texted, sub_notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                service, newTicketNumber, '', 'pending', 0,
                currentDate, currentTime, 0, 0, '',
                '', '', currentDate, currentTime, '',
                '0000-00-00', 0, service_name
            ]
        );
        if (result.affectedRows > 0) {
            res.json({
                success: true,
                ticket: newTicketNumber.toString().padStart(3, ''),
                service: service,
                service_name: service_name
            });
        } else {
            res.status(500).json({ success: false, error: 'Failed to insert ticket' });
        }
    } catch (err) {
        console.error('Error adding ticket:', err.stack);
        res.status(500).json({ success: false, error: 'Failed to add ticket', details: err.message });
    } finally {
        if (connection) connection.release();
    }
};
}

function printTicket(pool) {
    return async (req, res) => {
        const { ticket, service_name, dateni, timeni, client_name, note } = req.body;
        if (!ticket || !service_name || !dateni || !timeni || !client_name) {
            return res.status(400).json({ success: false, error: 'Missing required fields' });
        }

        // Placeholder for printing logic
        // In a real implementation, this would interact with a printer service
        console.log('Printing ticket:', { ticket, service_name, dateni, timeni, client_name, note });
        
        // Simulate storing print data in the database
        try {
           

            res.json({ success: true });
        } catch (err) {
            console.error('Error storing print data:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error: Failed to store print data' });
        }
    };
}

function getClient(pool) {
    return async (req, res) => {
        try {
            const conn = await pool.getConnection();
            const [rows] = await conn.execute('SELECT client_name FROM client_data LIMIT 1');
            conn.release();

            const client_name = rows.length > 0 ? rows[0].client_name : 'CARD BANK';
            res.json({ success: true, client_name });
        } catch (err) {
            console.error('Error fetching client data:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error: Failed to fetch client data' });
        }
    };
}

function storeVoiceData(pool) {
    return async (req, res) => {
        const voiceData = req.body;
        if (!Array.isArray(voiceData)) {
            return res.status(400).json({ success: false, error: 'Invalid voice data format' });
        }
        let conn;
        try {
            conn = await pool.getConnection();
            await conn.beginTransaction();
            await conn.execute('TRUNCATE TABLE voices');  // Changed from voice_settings
            for (const voice of voiceData) {
                const { voiceName, voiceURI, lang, isDefault, voiceIndex } = voice;
                if (!voiceName || !voiceURI || !lang || isDefault === undefined || voiceIndex === undefined) {
                    throw new Error(`Invalid voice data: ${JSON.stringify(voice)}`);
                }
                await conn.execute(
                    'INSERT INTO voices (voiceName, voiceURI, lang, isDefault, voiceIndex) VALUES (?, ?, ?, ?, ?)',  // Changed from voice_settings
                    [voiceName, voiceURI, lang, isDefault, voiceIndex]
                );
            }
            await conn.commit();
            conn.release();
            res.json({ success: true });
        } catch (err) {
            if (conn) {
                await conn.rollback();
                conn.release();
            }
            console.error('Error storing voice data:', err.message, err.stack);
            res.status(500).json({ success: false, error: `Server error: Failed to store voice data - ${err.message}` });
        }
    };
}

function callNextTicket(pool, clients) {
    return async (req, res) => {
        let connection;
    try {
        const { service, counter } = req.body;
        if (!service || !counter) {
            return res.status(400).json({ error: 'Missing service or counter' });
        }
        connection = await pool.getConnection();
        const currentTime = new Date().toTimeString().slice(0, 8);
        const currentDate = new Date().toISOString().slice(0, 10);

        const [rows] = await connection.execute(
            `SELECT id, ticket, service, sub_notes
             FROM transaction
             WHERE (service = ? OR service LIKE ? OR service LIKE ?) 
             AND status IN ('pending', 'receive') 
             AND date = CURDATE()
             ORDER BY time ASC
             LIMIT 1`,
            [service, `***${service}%`, `****${service}%`]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'No pending or receive tickets found for this service' });
        }

        const { id, ticket, service: ticketService, sub_notes } = rows[0];

        const [result] = await connection.execute(
            `UPDATE transaction 
             SET status = ?, start_time = ?, counter = ?
             WHERE id = ? AND date = CURDATE()`,
            ['calling', currentTime, counter, id]
        );

        if (result.affectedRows > 0) {
            console.log(`Ticket ${ticketService}${ticket} (ID: ${id}) called at counter ${counter}`);
            const announcement = {
                shouldAnnounce: true,
                data: {
                    id,
                    ticket: `${ticketService}${ticket}`,
                    counter,
                    service: ticketService,
                    recall: 0,
                    recall_check: 0,
                    recall_time: null,
                    start_time: currentTime
                }
            };
            sendAnnouncement(announcement);
            res.json({
                success: true,
                ticket: `${ticketService}${ticket}`,
                counter,
                service: ticketService,
                service_name: sub_notes,
                id
            });
        } else {
            res.status(500).json({ error: 'Failed to update ticket status' });
        }
    } catch (err) {
        console.error('Error calling next ticket:', err.stack);
        res.status(500).json({ error: 'Failed to call next ticket', details: err.message });
    } finally {
        if (connection) connection.release();
    }
};
}

module.exports = {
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
};