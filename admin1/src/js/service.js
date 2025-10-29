const requireAuth = (req, res, next) => {
    if (!req.session.username && !req.cookies.username) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
};

function updateService(pool) {
    return async (req, res) => {
        const { id, service_name, service_initial, service_priority, extra_msg, status } = req.body;

        if (!id || !service_name || !service_initial || !status) {
            return res.status(400).json({ success: false, error: 'Missing required fields' });
        }

        try {
            const conn = await pool.getConnection();
            const [result] = await conn.execute(
                `UPDATE services SET 
                    service_name = ?, 
                    service_initial = ?, 
                    service_priority = ?, 
                    extra_msg = ?, 
                    status = ? 
                    WHERE id = ?`,
                [service_name, service_initial, service_priority || '', extra_msg || '', status, id]
            );
            conn.release();

            if (result.affectedRows > 0) {
                res.json({ success: true });
            } else {
                res.status(404).json({ success: false, error: 'Service not found' });
            }
        } catch (err) {
            console.error('Error updating service:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error' });
        }
    };
}

function getServices(pool) {
    return async (req, res) => {
        try {
            const conn = await pool.getConnection();
            const [rows] = await conn.execute(
                `SELECT id, 
                        service_name, 
                        service_initial, 
                        service_priority, 
                        cntr_grp, 
                        extra_msg, 
                        status 
                 FROM services 
                 WHERE status IN ('1', '2') 
                 ORDER BY id`
            );
            conn.release();

            console.log('Fetched services:', rows);

            if (!rows.length) {
                console.warn('No services found with status 1 or 2');
                return res.json({ success: true, services: [] });
            }

            const services = rows.map(row => ({
                id: row.id,
                service_name: row.service_name,
                service_initial: row.service_initial,
                service_priority: row.service_priority || '',
                cntr_grp: row.cntr_grp || 'None',
                extra_msg: row.extra_msg || '',
                status: row.status
            }));

            res.json({ success: true, services });
        } catch (err) {
            console.error('Error fetching services:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error: Failed to fetch services' });
        }
    };
}

function getServiceOptions(pool) {
    return async (req, res) => {
        try {
            const conn = await pool.getConnection();
            const [serviceRows] = await conn.execute(
                `SELECT id AS service_id, 
                        service_name, 
                        service_initial, 
                        service_priority, 
                        cntr_grp,
                        extra_msg, 
                        status 
                 FROM services 
                 WHERE service_name IN ('DEPOSIT', 'WITHDRAWAL', 'OTHER TRANSACTION') 
                 AND status IN ('1', '2') 
                 ORDER BY id`
            );
            conn.release();

            const services = serviceRows.map(row => ({
                service_id: row.service_id,
                service_name: row.service_name,
                service_initial: row.service_initial,
                service_priority: row.service_priority || '',
                cntr_grp: row.cntr_grp || 'None',
                extra_msg: row.extra_msg || '',
                status: row.status
            }));

            res.json({ success: true, services });
        } catch (err) {
            console.error('Error fetching service options:', err.message, err.stack);
            res.status(500).json({ success: false, error: 'Server error: Failed to fetch service options' });
        }
    };
}

module.exports = {
    updateService,
    getServices,
    getServiceOptions,
};