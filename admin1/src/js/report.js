const requireAuth = (req, res, next) => {
    if (!req.session.username && !req.cookies.username) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
};

function getCounterReports(pool) {
    return async (req, res) => {
        const { date, cntr } = req.query;
        let [dateFrom, dateTo] = [null, null];

        if (!date || !date.includes(',')) {
            const today = new Date().toISOString().split('T')[0];
            dateFrom = today;
            dateTo = today;
        } else {
            [dateFrom, dateTo] = date.split(',');
            const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
            if (!dateRegex.test(dateFrom) || !dateRegex.test(dateTo)) {
                return res.status(400).json({ success: false, error: 'Invalid date format' });
            }
        }

        try {
            const conn = await pool.getConnection();

            let ticketQuery = `
                SELECT 
                    COALESCE(NULLIF(counter, ''), 'Unserved Tickets') AS counter,
                    SUM(CASE WHEN status = 'held' THEN 1 ELSE 0 END) AS held,
                    SUM(CASE WHEN status = 'voided' THEN 1 ELSE 0 END) AS voided,
                    SUM(CASE WHEN cntr_forwarded IS NOT NULL THEN 1 ELSE 0 END) AS forwarded,
                    SUM(CASE WHEN status = 'called' THEN 1 ELSE 0 END) AS called,
                    SUM(CASE WHEN status = 'finish' THEN 1 ELSE 0 END) AS finish,
                    COUNT(*) AS total_sum,
                    SUM(CASE WHEN LOWER(void_reasons) = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_sum,
                    SUM(CASE WHEN LOWER(void_reasons) = 'no-show' THEN 1 ELSE 0 END) AS no_show_sum,
                    SUM(CASE WHEN LOWER(void_reasons) = 'incomplete' THEN 1 ELSE 0 END) AS incomplete_sum,
                    SUM(CASE WHEN LOWER(void_reasons) NOT IN ('cancelled', 'no-show', 'incomplete') AND void_reasons IS NOT NULL THEN 1 ELSE 0 END) AS others_sum,
                    GROUP_CONCAT(CASE WHEN LOWER(void_reasons) NOT IN ('cancelled', 'no-show', 'incomplete') AND void_reasons IS NOT NULL THEN void_reasons END) AS others_data
                FROM transaction
                WHERE date BETWEEN ? AND ?
            `;
            const ticketParams = [dateFrom, dateTo];
            if (cntr !== 'all') {
                ticketQuery += ' AND counter = ?';
                ticketParams.push(cntr);
            }
            ticketQuery += ' GROUP BY counter';
            const [ticketRows] = await conn.execute(ticketQuery, ticketParams);

            let timeQuery = `
                SELECT 
                    counter,
                    COALESCE(
                        TIME_FORMAT(
                            SEC_TO_TIME(
                                AVG(
                                    CASE 
                                        WHEN start_time IS NOT NULL AND time IS NOT NULL 
                                        AND start_time > time AND TIME_TO_SEC(TIMEDIFF(start_time, time)) > 0
                                        THEN TIME_TO_SEC(TIMEDIFF(start_time, time))
                                        ELSE NULL 
                                    END
                                )
                            ), '%H:%i:%s'
                        ), '00:00:00'
                    ) AS avg_waiting,
                    COALESCE(
                        TIME_FORMAT(
                            SEC_TO_TIME(
                                AVG(
                                    CASE 
                                        WHEN duration IS NOT NULL AND duration > '00:00:00'
                                        THEN TIME_TO_SEC(duration)
                                        ELSE NULL 
                                    END
                                )
                            ), '%H:%i:%s'
                        ), '00:00:00'
                    ) AS avg_duration,
                    COALESCE(
                        TIME_FORMAT(
                            SEC_TO_TIME(
                                AVG(
                                    CASE 
                                        WHEN end_time IS NOT NULL AND time IS NOT NULL 
                                        AND end_time > time AND TIME_TO_SEC(TIMEDIFF(end_time, time)) > 0
                                        THEN TIME_TO_SEC(TIMEDIFF(end_time, time))
                                        ELSE CASE 
                                            WHEN start_time IS NOT NULL AND duration IS NOT NULL AND start_time > time
                                            THEN TIME_TO_SEC(TIMEDIFF(start_time, time)) + TIME_TO_SEC(duration)
                                            ELSE NULL 
                                        END
                                    END
                                )
                            ), '%H:%i:%s'
                        ), '00:00:00'
                    ) AS total_avg_lead_time,
                    COALESCE(
                        TIME_FORMAT(
                            SEC_TO_TIME(
                                MIN(
                                    CASE 
                                        WHEN duration IS NOT NULL AND duration > '00:00:00'
                                        THEN TIME_TO_SEC(duration)
                                        ELSE NULL 
                                    END
                                )
                            ), '%H:%i:%s'
                        ), '00:00:00'
                    ) AS shortest_duration,
                    COALESCE(
                        TIME_FORMAT(
                            SEC_TO_TIME(
                                MAX(
                                    CASE 
                                        WHEN duration IS NOT NULL AND duration > '00:00:00'
                                        THEN TIME_TO_SEC(duration)
                                        ELSE NULL 
                                    END
                                )
                            ), '%H:%i:%s'
                        ), '00:00:00'
                    ) AS longest_duration,
                    COALESCE(
                        TIME_FORMAT(
                            SEC_TO_TIME(
                                MIN(
                                    CASE 
                                        WHEN start_time IS NOT NULL AND time IS NOT NULL 
                                        AND start_time > time AND TIME_TO_SEC(TIMEDIFF(start_time, time)) > 0
                                        THEN TIME_TO_SEC(TIMEDIFF(start_time, time))
                                        ELSE NULL 
                                    END
                                )
                            ), '%H:%i:%s'
                        ), '00:00:00'
                    ) AS shortest_waiting,
                    COALESCE(
                        TIME_FORMAT(
                            SEC_TO_TIME(
                                MAX(
                                    CASE 
                                        WHEN start_time IS NOT NULL AND time IS NOT NULL 
                                        AND start_time > time AND TIME_TO_SEC(TIMEDIFF(start_time, time)) > 0
                                        THEN TIME_TO_SEC(TIMEDIFF(start_time, time))
                                        ELSE NULL 
                                    END
                                )
                            ), '%H:%i:%s'
                        ), '00:00:00'
                    ) AS longest_waiting
                FROM transaction
                WHERE date BETWEEN ? AND ?
                AND (status IN ('finish', 'held', 'forwarded', 'voided') OR start_time IS NOT NULL OR end_time IS NOT NULL)
            `;
            const timeParams = [dateFrom, dateTo];
            if (cntr !== 'all') {
                timeQuery += ' AND counter = ?';
                timeParams.push(cntr);
            }
            timeQuery += ' GROUP BY counter';
            const [timeRows] = await conn.execute(timeQuery, timeParams);

            let ticketDataQuery = `
                SELECT 
                    t.service AS initiala,
                    t.ticket AS ticketa,
                    t.counter AS countera,
                    t.time AS dispensea,
                    t.status AS statusa,
                    t.start_time AS start_timea,
                    t.duration AS durationa,
                    t.end_time AS end_timea,
                    COALESCE(
                        TIME_FORMAT(TIMEDIFF(t.start_time, t.time), '%H:%i:%s'),
                        '00:00:00'
                    ) AS waitinga,
                    s.service_name AS service_name
                FROM transaction t
                LEFT JOIN services s 
                    ON t.service = s.service_initial OR t.service = s.service_priority
                WHERE t.date BETWEEN ? AND ?
            `;
            const ticketDataParams = [dateFrom, dateTo];
            if (cntr !== 'all') {
                ticketDataQuery += ' AND t.counter = ?';
                ticketDataParams.push(cntr);
            }
            const [ticketDataRows] = await conn.execute(ticketDataQuery, ticketDataParams);

            conn.release();

            res.json({
                success: true,
                ticketSummary: ticketRows.length > 0 ? ticketRows : [],
                timeSummary: timeRows.length > 0 ? timeRows : [],
                ticketData: ticketDataRows.length > 0 ? ticketDataRows : [],
            });
        } catch (err) {
            console.error('Error executing query:', err);
            res.status(500).json({ success: false, error: 'Database query failed' });
        }
    };
}

function getOverallReports(pool) {
    return async (req, res) => {
        const dateParam = req.query.date;
        let [dateFrom, dateTo] = [null, null];

        if (dateParam) {
            [dateFrom, dateTo] = dateParam.split(',');
        } else {
            const today = new Date().toISOString().split('T')[0];
            dateFrom = today;
            dateTo = today;
        }

        try {
            const conn = await pool.getConnection();

            const [ticketRows] = await conn.execute(
                `
                SELECT 
                    COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS unserved_tickets,
                    COALESCE(SUM(CASE WHEN status IN ('held', 'voided', 'forwarded', 'finish') THEN 1 ELSE 0 END), 0) AS served_tickets,
                    COALESCE(SUM(CASE WHEN status = 'finish' THEN 1 ELSE 0 END), 0) AS finish,
                    COALESCE(SUM(CASE WHEN status = 'held' THEN 1 ELSE 0 END), 0) AS held,
                    COALESCE(SUM(CASE WHEN status = 'forwarded' THEN 1 ELSE 0 END), 0) AS forwarded,
                    COALESCE(SUM(CASE WHEN status = 'voided' AND void_reasons = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_sum,
                    COALESCE(SUM(CASE WHEN status = 'voided' AND void_reasons = 'No-show' THEN 1 ELSE 0 END), 0) AS no_show_sum,
                    COALESCE(SUM(CASE WHEN status = 'voided' AND void_reasons = 'Incomplete' THEN 1 ELSE 0 END), 0) AS incomplete_sum,
                    COALESCE(SUM(CASE WHEN status = 'voided' AND void_reasons NOT IN ('Cancelled', 'No-show', 'Incomplete') AND void_reasons IS NOT NULL THEN 1 ELSE 0 END), 0) AS others_sum,
                    COALESCE(COUNT(*), 0) AS total_sum
                FROM transaction
                WHERE date BETWEEN ? AND ?
            `,
                [dateFrom, dateTo]
            );

            const summary = ticketRows[0] || {
                unserved_tickets: 0,
                served_tickets: 0,
                finish: 0,
                held: 0,
                forwarded: 0,
                cancelled_sum: 0,
                no_show_sum: 0,
                incomplete_sum: 0,
                others_sum: 0,
                total_sum: 0,
            };

            const [timeRows] = await conn.execute(
                `
                SELECT 
                    COALESCE(
                        SEC_TO_TIME(
                            AVG(
                                CASE 
                                    WHEN start_time IS NOT NULL AND time IS NOT NULL 
                                    AND start_time > '00:00:00' AND time > '00:00:00'
                                    THEN TIME_TO_SEC(TIMEDIFF(start_time, time))
                                    ELSE NULL 
                                END
                            )
                        ), 
                        '00:00:00'
                    ) AS total_avg_waiting,
                    COALESCE(
                        SEC_TO_TIME(
                            AVG(
                                CASE 
                                    WHEN duration IS NOT NULL AND duration > '00:00:00'
                                    THEN TIME_TO_SEC(duration)
                                    ELSE NULL 
                                END
                            )
                        ), 
                        '00:00:00'
                    ) AS total_avg_duration,
                    COALESCE(
                        SEC_TO_TIME(
                            AVG(
                                CASE 
                                    WHEN end_time IS NOT NULL AND time IS NOT NULL 
                                    AND end_time > '00:00:00' AND time > '00:00:00'
                                    THEN TIME_TO_SEC(TIMEDIFF(end_time, time))
                                    ELSE NULL 
                                END
                            )
                        ), 
                        '00:00:00'
                    ) AS total_avg_lead_time,
                    COALESCE(
                        SEC_TO_TIME(
                            MIN(
                                CASE 
                                    WHEN duration IS NOT NULL AND duration > '00:00:00'
                                    THEN TIME_TO_SEC(duration)
                                    ELSE NULL 
                                END
                            )
                        ), 
                        '00:00:00'
                    ) AS total_shortest_duration,
                    COALESCE(
                        SEC_TO_TIME(
                            MAX(
                                CASE 
                                    WHEN duration IS NOT NULL AND duration > '00:00:00'
                                    THEN TIME_TO_SEC(duration)
                                    ELSE NULL 
                                END
                            )
                        ), 
                        '00:00:00'
                    ) AS total_longest_duration,
                    COALESCE(
                        SEC_TO_TIME(
                            MIN(
                                CASE 
                                    WHEN start_time IS NOT NULL AND time IS NOT NULL 
                                    AND start_time > '00:00:00' AND time > '00:00:00'
                                    THEN TIME_TO_SEC(TIMEDIFF(start_time, time))
                                    ELSE NULL 
                                END
                            )
                        ), 
                        '00:00:00'
                    ) AS total_shortest_waiting,
                    COALESCE(
                        SEC_TO_TIME(
                            MAX(
                                CASE 
                                    WHEN start_time IS NOT NULL AND time IS NOT NULL 
                                    AND start_time > '00:00:00' AND time > '00:00:00'
                                    THEN TIME_TO_SEC(TIMEDIFF(start_time, time))
                                    ELSE NULL 
                                END
                            )
                        ), 
                        '00:00:00'
                    ) AS total_longest_waiting
                FROM transaction
                WHERE date BETWEEN ? AND ? 
                AND (status IN ('finish', 'held', 'forwarded', 'voided') OR start_time IS NOT NULL OR end_time IS NOT NULL)
            `,
                [dateFrom, dateTo]
            );

            const timeSummary = timeRows[0] || {
                total_avg_waiting: '00:00:00',
                total_avg_duration: '00:00:00',
                total_avg_lead_time: '00:00:00',
                total_shortest_duration: '00:00:00',
                total_longest_duration: '00:00:00',
                total_shortest_waiting: '00:00:00',
                total_longest_waiting: '00:00:00',
            };

            conn.release();

            res.json({ summary, timeRows: [timeSummary] });
        } catch (err) {
            console.error('Error executing query:', err);
            res.status(500).json({ error: 'Database query failed' });
        }
    };
}

function getServiceSummary(pool) {
    return async (req, res) => {
        try {
            const { date } = req.query;
            if (!date || !date.includes(',')) {
                return res.status(400).json({ success: false, error: 'Invalid date range format' });
            }

            const [startDate, endDate] = date.split(',');

            if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
                return res.status(400).json({ success: false, error: 'Invalid date format' });
            }

            const conn = await pool.getConnection();

            const [rows] = await conn.execute(
                `
                SELECT 
                    s.service_name,
                    s.service_initial,
                    s.service_priority,
                    COALESCE(
                        SUM(CASE 
                            WHEN t.status = 'pending' 
                            AND (t.service = s.service_initial OR t.service = s.service_priority) 
                            THEN 1 
                            ELSE 0 
                        END), 
                        0
                    ) AS pending,
                    COALESCE(
                        SUM(CASE 
                            WHEN t.status = 'held' 
                            AND (t.service = s.service_initial OR t.service = s.service_priority) 
                            THEN 1 
                            ELSE 0 
                        END), 
                        0
                    ) AS held,
                    COALESCE(
                        SUM(CASE 
                            WHEN t.cntr_forwarded IS NOT NULL 
                            AND (t.service = s.service_initial OR t.service = s.service_priority) 
                            THEN 1 
                            ELSE 0 
                        END), 
                        0
                    ) AS forwarded,
                    COALESCE(
                        SUM(CASE 
                            WHEN t.status = 'finish' 
                            AND (t.service = s.service_initial OR t.service = s.service_priority) 
                            THEN 1 
                            ELSE 0 
                        END), 
                        0
                    ) AS finish,
                    COALESCE(
                        SUM(CASE 
                            WHEN (t.status = 'voided' OR t.void_reasons IS NOT NULL) 
                            AND (t.service = s.service_initial OR t.service = s.service_priority) 
                            THEN 1 
                            ELSE 0 
                        END), 
                        0
                    ) AS voided
                FROM services s
                LEFT JOIN transaction t
                    ON (t.service = s.service_initial OR t.service = s.service_priority)
                    AND t.date BETWEEN ? AND ?
                WHERE s.status IN ('1', '2')
                GROUP BY s.id, s.service_name, s.service_initial, s.service_priority
                ORDER BY s.id
            `,
                [startDate, endDate]
            );

            conn.release();

            res.json(rows.length > 0 ? rows : []);
        } catch (error) {
            console.error('Error fetching service summary:', error);
            res.status(500).json({ success: false, error: 'Internal server error' });
        }
    };
}

module.exports = {
    getCounterReports,
    getOverallReports,
    getServiceSummary,
};