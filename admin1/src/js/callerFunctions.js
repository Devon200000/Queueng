const login = (pool) => async (req, res) => {
    const { counter_id } = req.query;
    if (!counter_id) {
        return res.status(400).json({ success: false, message: 'Counter ID is required' });
    }
    try {
        const [results] = await pool.query('SELECT * FROM counter_number WHERE counter_num = ?', [counter_id]);
        if (results.length > 0) {
            return res.json({ success: true, message: 'Login successful' });
        } else {
            return res.json({ success: false, message: 'Counter ID not registered' });
        }
    } catch (err) {
        console.error('Error during login:', err);
        return res.status(500).json({ success: false, message: 'Server error: ' + err.message });
    }
};

const getCounterService = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    try {
        const [results] = await pool.query('SELECT ctr_service FROM counter_number WHERE counter_num = ?', [counterId]);
        if (results.length === 0) {
            return res.json({ success: false, message: 'Counter not found' });
        }
        const services = results[0].ctr_service ? results[0].ctr_service.split(',').map(s => s.trim()) : [];
        return res.json({ success: true, services });
    } catch (err) {
        console.error('Error fetching counter services:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};


const getTransactionCounts = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    const query = `
        SELECT t.sub_notes, COUNT(*) as count
        FROM transaction t
        JOIN counter_number c ON FIND_IN_SET(t.sub_notes, c.ctr_service)
        WHERE c.counter_num = ?
        AND t.sub_notes IN ('WITHDRAWAL', 'DEPOSIT', 'OTHER TRANSACTION')
        AND t.status = 'pending'
        GROUP BY t.sub_notes
    `;
    try {
        const [results] = await pool.query(query, [counterId]);
        const counts = {
            WITHDRAWAL: 0,
            DEPOSIT: 0,
            'OTHER TRANSACTION': 0,
        };
        results.forEach(row => {
            counts[row.sub_notes] = row.count;
        });
        res.json({ success: true, counts });
    } catch (err) {
        console.error('Error fetching transaction counts:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getAvailableTickets = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    const query = `
        SELECT t.id, t.ticket, t.service, t.sub_notes, t.time, t.status, t.forward_stat, t.date, t.forwarded_to, t.forwarded_from
        FROM transaction t
        JOIN counter_number c ON FIND_IN_SET(t.sub_notes, c.ctr_service)
        WHERE c.counter_num = ? 
        AND t.status = 'pending' 
        AND (t.forward_stat = 0 OR t.forward_stat IS NULL OR t.forwarded_to = ?)
        UNION
        SELECT t.id, t.ticket, t.service, t.sub_notes, t.time, t.status, t.forward_stat, t.date, t.forwarded_to, t.forwarded_from
        FROM transaction t
        WHERE t.forwarded_to = ? 
        AND t.status = 'received' 
        AND t.forward_stat = 1 
        ORDER BY time ASC
    `;
    try {
        const [results] = await pool.query(query, [counterId, counterId, counterId]);
        res.json({ success: true, tickets: results });
    } catch (err) {
        console.error('Error fetching available tickets:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const callTicketById = (pool) => async (req, res) => {
    const ticketId = req.params.ticket_id;
    const counterId = req.body.counter_id;
    try {
        const [counterCheck] = await pool.query('SELECT counter_num FROM counter_number WHERE counter_num = ?', [counterId]);
        if (counterCheck.length === 0) {
            return res.status(400).json({ success: false, message: 'Invalid counter ID' });
        }
        const query = `
            UPDATE transaction
            SET status = 'calling', counter = ?, start_date = CURDATE(), start_time = CURTIME()
            WHERE id = ? AND (status IN ('pending', 'hold') OR (status = 'received' AND forwarded_to = ?))
        `;
        const [result] = await pool.query(query, [counterId, ticketId, counterId]);
        if (result.affectedRows === 0) {
            console.warn(`No rows updated for ticket ${ticketId}. Possibly not found or not callable.`);
            return res.json({
                success: false,
                message: 'Ticket not found or not in a callable status'
            });
        }
        const [details] = await pool.query(
            'SELECT id, service, sub_notes, ticket AS ticket_number FROM transaction WHERE id = ?',
            [ticketId]
        );
        if (details.length === 0) {
            console.error(`Error fetching ticket details for ${ticketId}`);
            return res.status(500).json({ success: false, message: 'Failed to fetch ticket details' });
        }
        const ticket = details[0];
        console.log(`Ticket ${ticketId} set to calling:`, {
            id: ticket.id,
            service: ticket.service,
            sub_notes: ticket.sub_notes,
            ticket_number: ticket.ticket_number
        });
        res.json({
            success: true,
            ticket: ticket.id,
            service: ticket.service,
            sub_notes: ticket.sub_notes,
            ticket_number: ticket.ticket_number
        });
    } catch (err) {
        console.error(`Error calling ticket ${ticketId}:`, err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const holdTicket = (pool) => async (req, res) => {
    const { ticket_id, counter_id } = req.body;
    try {
        const [counterCheck] = await pool.query('SELECT counter_num FROM counter_number WHERE counter_num = ?', [counter_id]);
        if (counterCheck.length === 0) {
            return res.status(400).json({ success: false, message: 'Invalid counter ID' });
        }
        const query = `
            UPDATE transaction
            SET status = 'hold' 
            WHERE id = ? AND counter = ? AND status = 'called'
        `;
        const [result] = await pool.query(query, [ticket_id, counter_id]);
        if (result.affectedRows === 0) {
            return res.json({
                success: false,
                message: 'Ticket not found or not in called status'
            });
        }
        res.json({ success: true });
    } catch (err) {
        console.error('Error holding ticket:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const setCalled = (pool) => async (req, res) => {
    const ticketId = req.params.ticket_id;
    try {
        const query = `
            UPDATE transaction 
            SET status = 'called', start_time = CURTIME()
            WHERE id = ? AND status = 'calling'
        `;
        const [result] = await pool.query(query, [ticketId]);
        if (result.affectedRows === 0) {
            const [statusResults] = await pool.query('SELECT status FROM transaction WHERE id = ?', [ticketId]);
            const currentStatus = statusResults.length > 0 ? statusResults[0].status : 'not found';
            console.warn(`Failed to set ticket ${ticketId} to called: Current status is ${currentStatus}`);
            return res.json({ success: false, message: `Ticket not in calling status, current status: ${currentStatus}` });
        }
        console.log(`Ticket ${ticketId} successfully set to called`);
        res.json({ success: true });
    } catch (err) {
        console.error(`Error setting ticket ${ticketId} to called:`, err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getHeldTickets = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    const service = req.query.service;
    const status = req.query.status;
    try {
        const [counterCheck] = await pool.query('SELECT ctr_service FROM counter_number WHERE counter_num = ?', [counterId]);
        if (counterCheck.length === 0) {
            console.warn(`Counter ${counterId} not found`);
            return res.status(400).json({ success: false, message: 'Invalid counter ID' });
        }
        const services = counterCheck[0].ctr_service ? counterCheck[0].ctr_service.split(',').map(s => s.trim()) : [];
        if (service && !services.includes(service)) {
            console.warn(`Service ${service} not valid for counter ${counterId}`);
            return res.status(400).json({ success: false, message: `Service ${service} not assigned to this counter` });
        }
        let query = `
            SELECT id, service, sub_notes, ticket AS ticket_number, time AS time_created
            FROM transaction
            WHERE counter = ? AND status = ?
        `;
        let params = [counterId, status];
        if (service) {
            query += ` AND sub_notes = ?`;
            params.push(service);
        }
        query += ` ORDER BY time ASC`;
        const [results] = await pool.query(query, params);
        // console.log(`Fetched ${results.length} held tickets for counter ${counterId}${service ? ', service: ' + service : ''}`);
        // console.log('Tickets:', results); // Debug log to inspect fetched tickets
        res.json({ success: true, tickets: results });
    } catch (err) {
        console.error('Error fetching held tickets for counter', counterId, ':', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const releaseTicket = (pool) => async (req, res) => {
    const { ticket_id, counter_id, service, ticket_number, sub_notes } = req.body;
    try {
        if (!ticket_id || !counter_id || !service || !ticket_number || !sub_notes) {
            return res.status(400).json({ success: false, message: 'Missing required fields' });
        }
        const [counterCheck] = await pool.query('SELECT ctr_service FROM counter_number WHERE counter_num = ?', [counter_id]);
        if (counterCheck.length === 0) {
            return res.status(400).json({ success: false, message: 'Invalid counter ID' });
        }
        const services = counterCheck[0].ctr_service ? counterCheck[0].ctr_service.split(',').map(s => s.trim()) : [];
        if (!services.includes(sub_notes)) {
            return res.status(400).json({ success: false, message: `Sub_notes ${sub_notes} not assigned to counter ${counter_id}` });
        }
        const query = `
            UPDATE transaction
            SET status = 'calling', counter = ?, start_date = CURDATE(), start_time = CURTIME()
            WHERE id = ? AND status = 'hold'
        `;
        const [result] = await pool.query(query, [counter_id, ticket_id]);
        if (result.affectedRows === 0) {
            console.warn(`No rows updated for ticket ${ticket_id}. Possibly not found or not in hold status.`);
            return res.json({
                success: false,
                message: 'Ticket not found or not held by this counter'
            });
        }
        console.log(`Ticket ${ticket_id} released to status 'calling' at counter ${counter_id}`);
        res.json({
            success: true,
            ticket: ticket_id,
            service,
            ticket_number,
            sub_notes,
            counter: counter_id
        });
    } catch (err) {
        console.error(`Error releasing ticket ${ticket_id}:`, err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const finishTicket = (pool) => async (req, res) => {
    const { ticket_id } = req.body;
    try {
        const query = `
            UPDATE transaction
            SET status = 'finish', end_date = CURDATE(), end_time = CURTIME(), recall_check = 0
            WHERE id = ?
        `;
        const [result] = await pool.query(query, [ticket_id]);
        if (result.affectedRows === 0) {
            return res.json({ success: false, message: 'Ticket not found' });
        }
        res.json({ success: true });
    } catch (err) {
        console.error('Error finishing ticket:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const voidTicket = (pool) => async (req, res) => {
    const { ticket_id, void_reason } = req.body;
    try {
        const query = `
            UPDATE transaction
            SET status = 'voided', void_reasons = ?, end_date = CURDATE(), end_time = CURTIME()
            WHERE id = ?
        `;
        const [result] = await pool.query(query, [void_reason, ticket_id]);
        if (result.affectedRows === 0) {
            return res.json({ success: false, message: 'Ticket not found' });
        }
        res.json({ success: true });
    } catch (err) {
        console.error('Error voiding ticket:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const forwardTicket = (pool) => async (req, res) => {
    const { ticket_id, from_counter, to_counter, message, for_service } = req.body;
    try {
        const query = `
            UPDATE transaction
            SET status = 'received', counter = ?, forward_hist = 'sent', forwarded_from = ?, forwarded_to = ?, forward_stat = 1, cntr_message = ?
            WHERE id = ?
        `;
        const [result] = await pool.query(query, [to_counter, from_counter, to_counter, message, ticket_id]);
        if (result.affectedRows === 0) {
            return res.json({ success: false, message: 'Ticket not found' });
        }
        res.json({ success: true, ticket_id });
    } catch (err) {
        console.error('Error forwarding ticket:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const forwardTicketPriority = (pool) => async (req, res) => {
    const { ticket_id, from_counter, to_counter, message, for_service } = req.body;
    try {
        const query = `
            UPDATE transaction
            SET status = 'received', counter = ?, forward_hist = 'sent', forwarded_from = ?, forwarded_to = ?, forward_stat = 1
            WHERE id = ?
        `;
        const [result] = await pool.query(query, [to_counter, from_counter, to_counter, ticket_id]);
        if (result.affectedRows === 0) {
            return res.json({ success: false, message: 'Ticket not found' });
        }
        res.json({ success: true, ticket_id });
    } catch (err) {
        console.error('Error forwarding priority ticket:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getCounterOptions = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    try {
        const query = `
            SELECT counter_num, cntr_grp
            FROM counter_number
            WHERE counter_num != ? AND ctr_service != ''
            UNION
            SELECT cntr_grp AS counter_num, cntr_grp
            FROM cntr_group
        `;
        const [results] = await pool.query(query, [counterId]);
        const options = results.map(row => ({
            counter_num: row.counter_num,
            cntr_grp: row.cntr_grp
        }));
        res.json({ success: true, options });
    } catch (err) {
        console.error('Error fetching counter options:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getTicketDetails = (pool) => async (req, res) => {
    const ticketId = req.params.ticket_id;
    try {
        const query = `
            SELECT t.*, s.service_name, s.cntr_grp, s.service_initial, s.service_priority
            FROM transaction t
            LEFT JOIN services s ON (t.service = s.service_initial OR t.service = s.service_priority)
            WHERE t.id = ?
        `;
        const [results] = await pool.query(query, [ticketId]);
        if (results.length === 0) {
            return res.json({ success: false, message: 'Ticket not found' });
        }
        const ticket = results[0];
        res.json({
            success: true,
            ticket: {
                id: ticket.id,
                service: ticket.service,
                service_name: ticket.service_name,
                cntr_grp: ticket.cntr_grp,
                service_initial: ticket.service_initial,
                service_priority: ticket.service_priority,
                ticket_number: ticket.ticket
            }
        });
    } catch (err) {
        console.error('Error fetching ticket details:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getServices = (pool) => async (req, res) => {
    try {
        const query = `
            SELECT service_name, cntr_grp, service_initial
            FROM services
            WHERE status IN ('1', '2')
        `;
        const [results] = await pool.query(query);
        const services = results.map((row, index) => ({
            service_name: row.service_name,
            service_initial: row.service_initial,
            cntr_grp: row.cntr_grp,
            service_id: index + 1
        }));
        res.json({ success: true, services });
    } catch (err) {
        console.error('Error fetching services:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getCtrLimit = (pool) => async (req, res) => {
    try {
        const query = 'SELECT ctr_limit FROM ctr_select_limit WHERE id = 1';
        const [results] = await pool.query(query);
        if (results.length === 0) {
            return res.json({ success: false, message: 'ctr_limit not found' });
        }
        res.json({ success: true, ctr_limit: results[0].ctr_limit });
    } catch (err) {
        console.error('Error fetching ctr_limit:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getCounterStatus = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    try {
        const query = 'SELECT status FROM counter_number WHERE counter_num = ?';
        const [results] = await pool.query(query, [counterId]);
        if (results.length === 0) {
            return res.json({ success: false, message: 'Counter not found' });
        }
        res.json({ success: true, status: results[0].status });
    } catch (err) {
        console.error('Error fetching counter status:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const checkTicketStatus = (pool) => async (req, res) => {
    const ticketId = req.params.ticket_id;
    try {
        const query = `
            SELECT status, date, recall_check, start_time
            FROM transaction
            WHERE id = ?
        `;
        const [results] = await pool.query(query, [ticketId]);
        if (results.length === 0) {
            return res.json({ success: false, message: 'Ticket not found' });
        }
        res.json({
            success: true,
            status: results[0].status,
            date: results[0].date,
            recall_check: results[0].recall_check,
            start_time: results[0].start_time,
        });
    } catch (err) {
        console.error('Error checking ticket status:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const recallTicket = (pool) => async (req, res) => {
    const { id, counter_id } = req.body;
    if (!id || !counter_id) {
        return res.status(400).json({ success: false, message: 'Ticket ID and Counter ID are required' });
    }
    try {
        const [statusResults] = await pool.query(
            'SELECT status, recall_check, service, sub_notes, ticket FROM transaction WHERE id = ? AND counter = ?',
            [id, counter_id]
        );
        if (statusResults.length === 0) {
            return res.json({ success: false, message: 'Ticket not found or not assigned to this counter' });
        }
        const { status, recall_check, service, sub_notes, ticket } = statusResults[0];
        if (status !== 'called') {
            return res.json({ success: false, message: `Ticket cannot be recalled, current status: ${status}` });
        }
        const newRecallCheck = (recall_check || 0) + 1;
        const query = `
            UPDATE transaction
            SET status = 'calling', recall_check = ?, start_time = CURTIME()
            WHERE id = ? AND counter = ? AND status = 'called'
        `;
        const [result] = await pool.query(query, [newRecallCheck, id, counter_id]);
        if (result.affectedRows === 0) {
            return res.json({ success: false, message: 'Failed to recall ticket, ticket not in called status' });
        }
        console.log(`Ticket ${id} recalled successfully. New recall count: ${newRecallCheck}`);
        res.json({
            success: true,
            ticket: id,
            service,
            sub_notes,
            ticket_number: ticket,
            recall_check: newRecallCheck
        });
    } catch (err) {
        console.error(`Error recalling ticket ${id}:`, err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const callTicket = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    const callType = req.query.type;
    const service = req.query.service;
    try {
        const [serviceResult] = await pool.query('SELECT ctr_service FROM counter_number WHERE counter_num = ?', [counterId]);
        if (serviceResult.length === 0) {
            return res.status(400).json({ success: false, message: 'Counter not found' });
        }
        const services = serviceResult[0].ctr_service ? serviceResult[0].ctr_service.split(',').map(s => s.trim()) : [];
        let ticket = null;
        if (callType === 'auto') {
            let [forwardedPriorityResults] = await pool.query(
                `SELECT id, service, sub_notes, ticket
                FROM transaction
                WHERE forwarded_to = ? AND status = 'received' AND forward_stat = 1 AND service LIKE 'P%'
                ORDER BY time ASC
                LIMIT 1`,
                [counterId]
            );
            if (forwardedPriorityResults.length > 0) {
                ticket = forwardedPriorityResults[0];
            } else {
                let [forwardedRegularResults] = await pool.query(
                    `SELECT id, service, sub_notes, ticket
                    FROM transaction
                    WHERE forwarded_to = ? AND status = 'received' AND forward_stat = 1 AND service LIKE 'R%'
                    ORDER BY time ASC
                    LIMIT 1`,
                    [counterId]
                );
                if (forwardedRegularResults.length > 0) {
                    ticket = forwardedRegularResults[0];
                } else {
                    let [heldPriorityResults] = await pool.query(
                        `SELECT id, service, sub_notes, ticket
                        FROM transaction
                        WHERE counter = ? AND status = 'hold' AND service LIKE 'P%'
                        ORDER BY time ASC
                        LIMIT 1`,
                        [counterId]
                    );
                    if (heldPriorityResults.length > 0) {
                        ticket = heldPriorityResults[0];
                    } else {
                        let [heldRegularResults] = await pool.query(
                            `SELECT id, service, sub_notes, ticket
                            FROM transaction
                            WHERE counter = ? AND status = 'hold' AND service LIKE 'R%'
                            ORDER BY time ASC
                            LIMIT 1`,
                            [counterId]
                        );
                        if (heldRegularResults.length > 0) {
                            ticket = heldRegularResults[0];
                        } else {
                            let [priorityResults] = await pool.query(
                                `SELECT id, service, sub_notes, ticket
                                FROM transaction
                                WHERE sub_notes IN (?) AND status = 'pending' AND service LIKE 'P%'
                                ORDER BY id ASC
                                LIMIT 1`,
                                [services]
                            );
                            if (priorityResults.length > 0) {
                                ticket = priorityResults[0];
                            } else {
                                let [regularResults] = await pool.query(
                                    `SELECT id, service, sub_notes, ticket
                                    FROM transaction
                                    WHERE sub_notes IN (?) AND status = 'pending' AND service LIKE 'R%'
                                    ORDER BY id ASC
                                    LIMIT 1`,
                                    [services]
                                );
                                if (regularResults.length > 0) {
                                    ticket = regularResults[0];
                                }
                            }
                        }
                    }
                }
            }
            if (!ticket) {
                return res.json({ success: false, message: 'No ticket available for call' });
            }
        } else {
            let queryStr;
            let params = service ? [service] : [services];
            if (service && services.includes(service)) {
                if (callType === 'priority') {
                    queryStr = `
                        SELECT id, service, sub_notes, ticket
                        FROM transaction
                        WHERE sub_notes = ? AND status = 'pending' AND service LIKE 'P%'
                        ORDER BY id ASC
                        LIMIT 1
                    `;
                } else {
                    queryStr = `
                        SELECT id, service, sub_notes, ticket
                        FROM transaction
                        WHERE sub_notes = ? AND status = 'pending' AND service LIKE 'R%'
                        ORDER BY id ASC
                        LIMIT 1
                    `;
                }
            } else {
                if (callType === 'priority') {
                    queryStr = `
                        SELECT id, service, sub_notes, ticket
                        FROM transaction
                        WHERE sub_notes IN (?) AND status = 'pending' AND service LIKE 'P%'
                        ORDER BY id ASC
                        LIMIT 1
                    `;
                } else {
                    queryStr = `
                        SELECT id, service, sub_notes, ticket
                        FROM transaction
                        WHERE sub_notes IN (?) AND status = 'pending' AND service LIKE 'R%'
                        ORDER BY id ASC
                        LIMIT 1
                    `;
                }
            }
            const [ticketResults] = await pool.query(queryStr, params);
            if (ticketResults.length === 0) {
                return res.json({ success: false, message: 'No ticket available for call' });
            }
            ticket = ticketResults[0];
        }
        return await processTicket(pool, res, ticket, counterId);
    } catch (err) {
        console.error('Error in callTicket:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

async function processTicket(pool, res, ticket, counterId) {
    const validSubNotes = ['DEPOSIT', 'WITHDRAWAL', 'OTHER TRANSACTION'];
    if (!validSubNotes.includes(ticket.sub_notes)) {
        console.error(`Invalid sub_notes for ticket ${ticket.id}: ${ticket.sub_notes}`);
        return res.status(400).json({ success: false, message: 'Invalid ticket data: sub_notes' });
    }
    try {
        const query = `
            UPDATE transaction
            SET status = 'calling', counter = ?, start_date = CURDATE(), start_time = CURTIME()
            WHERE id = ? AND status IN ('pending', 'hold', 'received')
        `;
        const [result] = await pool.query(query, [counterId, ticket.id]);
        if (result.affectedRows === 0) {
            console.warn(`No rows updated for ticket ID ${ticket.id}`);
            return res.status(404).json({ success: false, message: 'Ticket not found or already updated' });
        }
        return res.json({
            success: true,
            service: ticket.service,
            sub_notes: ticket.sub_notes,
            ticket: ticket.id,
            ticket_number: ticket.ticket
        });
    } catch (err) {
        console.error('Error updating ticket status:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
}

const getServingTransactions = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    try {
        const [counterCheck] = await pool.query('SELECT counter_num FROM counter_number WHERE counter_num = ?', [counterId]);
        if (counterCheck.length === 0) {
            return res.status(400).json({ success: false, message: 'Invalid counter ID' });
        }
        const query = `
            SELECT ticket, time, counter
            FROM transaction
            WHERE counter = ? AND status IN ('calling', 'called')
            ORDER BY time ASC
        `;
        const [results] = await pool.query(query, [counterId]);
        res.json({ success: true, transactions: results });
    } catch (err) {
        console.error('Error fetching serving transactions:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getPendingTransactions = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    try {
        const [counterCheck] = await pool.query('SELECT counter_num FROM counter_number WHERE counter_num = ?', [counterId]);
        if (counterCheck.length === 0) {
            return res.status(400).json({ success: false, message: 'Invalid counter ID' });
        }
        const query = `
            SELECT service, ticket, time
        FROM transaction
        WHERE status IN ('pending', 'hold', 'received')
        ORDER BY time ASC
        `;
        const [results] = await pool.query(query, [counterId]);
        res.json({ success: true, transactions: results });
    } catch (err) {
        console.error('Error fetching pending transactions:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getFinishedTransactions = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    try {
        const [counterCheck] = await pool.query('SELECT counter_num FROM counter_number WHERE counter_num = ?', [counterId]);
        if (counterCheck.length === 0) {
            return res.status(400).json({ success: false, message: 'Invalid counter ID' });
        }
        const query = `
            SELECT ticket, end_time, counter
            FROM transaction
            WHERE counter = ? AND status = 'finish'
            ORDER BY end_time ASC
        `;
        const [results] = await pool.query(query, [counterId]);
        res.json({ success: true, transactions: results });
    } catch (err) {
        console.error('Error fetching finished transactions:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getForwardedTransactions = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    try {
        const [counterCheck] = await pool.query('SELECT counter_num FROM counter_number WHERE counter_num = ?', [counterId]);
        if (counterCheck.length === 0) {
            return res.status(400).json({ success: false, message: 'Invalid counter ID' });
        }
        const query = `
            SELECT ticket, time, forwarded_from AS 'from', forwarded_to AS 'to'
            FROM transaction
            WHERE counter = ? AND forward_stat = 1
            ORDER BY time ASC
        `;
        const [results] = await pool.query(query, [counterId]);
        res.json({ success: true, transactions: results });
    } catch (err) {
        console.error('Error fetching forwarded transactions:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

const getVoidedTransactions = (pool) => async (req, res) => {
    const counterId = req.params.counter_id;
    try {
        const [counterCheck] = await pool.query('SELECT counter_num FROM counter_number WHERE counter_num = ?', [counterId]);
        if (counterCheck.length === 0) {
            return res.status(400).json({ success: false, message: 'Invalid counter ID' });
        }
        const query = `
            SELECT ticket, time, counter, void_reasons
            FROM transaction
            WHERE counter = ? AND status = 'voided'
            ORDER BY time ASC
        `;
        const [results] = await pool.query(query, [counterId]);
        res.json({ success: true, transactions: results });
    } catch (err) {
        console.error('Error fetching voided transactions:', err);
        return res.status(500).json({ success: false, message: 'Database error: ' + err.message });
    }
};

module.exports = {
    login,
    getCounterService,
    getTransactionCounts,
    getAvailableTickets,
    callTicketById,
    holdTicket,
    setCalled,
    getHeldTickets,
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
    checkTicketStatus,
    callTicket,
    recallTicket,
    getServingTransactions,
    getPendingTransactions,
    getFinishedTransactions,
    getForwardedTransactions,
    getVoidedTransactions
};