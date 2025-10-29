const requireAuth = (req, res, next) => {
    if (!req.session.username && !req.cookies.username) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
};

function getCounterLimit(pool) {
    return async (req, res) => {
        try {
            const conn = await pool.getConnection();
            const [rows] = await conn.execute('SELECT ctr_limit FROM ctr_select_limit WHERE id = 1');
            conn.release();
            if (rows.length > 0) {
                res.json({ success: true, ctr_limit: rows[0].ctr_limit });
            } else {
                res.status(404).json({ success: false, error: 'Counter limit not found' });
            }
        } catch (err) {
            console.error('Error fetching counter limit:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error' });
        }
    };
}

function getCounterServices(pool) {
    return async (req, res) => {
        const { counter_id } = req.query;
        if (!counter_id) {
            return res.status(400).json({ success: false, error: 'Counter ID is required' });
        }
        try {
            const conn = await pool.getConnection();
            const [rows] = await conn.execute(
                'SELECT ctr_service FROM counter_number WHERE id = ?',
                [counter_id]
            );
            conn.release();
            if (rows.length > 0) {
                const services = rows[0].ctr_service ? rows[0].ctr_service.split(',') : [];
                res.json({ success: true, services });
            } else {
                res.json({ success: true, services: [] });
            }
        } catch (err) {
            console.error('Error fetching counter services:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error' });
        }
    };
}

function getCounterGroups(pool) {
    return async (req, res) => {
        const { counter_id } = req.query;
        if (!counter_id) {
            return res.status(400).json({ success: false, error: 'Counter ID is required' });
        }
        try {
            const conn = await pool.getConnection();
            const [columns] = await conn.execute('SHOW COLUMNS FROM counter_number LIKE "cntr_grp"');
            let groups = [];
            if (columns.length > 0) {
                const [rows] = await conn.execute(
                    'SELECT COALESCE(cntr_grp, "") AS cntr_grp FROM counter_number WHERE id = ?',
                    [counter_id]
                );
                if (rows.length > 0 && rows[0].cntr_grp) {
                    groups = rows[0].cntr_grp.split(',').filter(group => group.trim() !== '');
                }
            } else {
                console.warn('cntr_grp column not found in counter_number table');
            }
            conn.release();
            res.json({ success: true, groups });
        } catch (err) {
            console.error('Error fetching counter groups:', err.message, err.stack);
            res.status(500).json({ success: false, error: `Server error: ${err.message}` });
        }
    };
}

function updateCounterServices(pool) {
    return async (req, res) => {
        const { counter_id, 'serve[]': services = [], 'servegroup[]': groups = [] } = req.body;
        if (!counter_id) {
            return res.status(400).json({ success: false, error: 'Counter ID is required' });
        }
        try {
            const conn = await pool.getConnection();
            const [columns] = await conn.execute('SHOW COLUMNS FROM counter_number LIKE "cntr_grp"');
            const query = columns.length > 0
                ? 'UPDATE counter_number SET ctr_service = ?, cntr_grp = ? WHERE id = ?'
                : 'UPDATE counter_number SET ctr_service = ? WHERE id = ?';
            const params = columns.length > 0
                ? [services.join(','), groups.join(','), counter_id]
                : [services.join(','), counter_id];
            const [result] = await conn.execute(query, params);
            conn.release();
            if (result.affectedRows > 0) {
                res.json({ success: true });
            } else {
                res.status(404).json({ success: false, error: 'Counter not found' });
            }
        } catch (err) {
            console.error('Error updating counter services:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error' });
        }
    };
}

function getCounters(pool) {
    return async (req, res) => {
        try {
            const conn = await pool.getConnection();
            const [counters] = await conn.execute(
                'SELECT id, counter_num, ctr_service FROM counter_number WHERE ctr_service != "" ORDER BY counter_num'
            );
            conn.release();

            if (!counters.length) {
                return res.json({ success: true, counters: [] });
            }

            res.json({
                success: true,
                counters: counters.map(counter => ({
                    id: counter.id,
                    counter_num: counter.counter_num,
                    ctr_service: counter.ctr_service
                }))
            });
        } catch (err) {
            console.error('Error fetching counters:', err);
            res.status(500).json({ success: false, error: 'Server error' });
        }
    };
}

module.exports = {
    getCounterLimit,
    getCounterServices,
    getCounterGroups,
    updateCounterServices,
    getCounters,
};