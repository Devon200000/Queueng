const bcrypt = require('bcryptjs');
const path = require('path');

const requireAuth = (req, res, next) => {
    if (!req.session.username && !req.cookies.username) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
};

function login(pool) {
    return async (req, res) => {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.json({ success: false, error: 'Please enter username and password' });
        }

        try {
            const conn = await pool.getConnection();
            const [rows] = await conn.execute(
                'SELECT * FROM accounts WHERE username = ? LIMIT 1',
                [username]
            );
            conn.release();

            if (!rows.length) return res.json({ success: false, error: 'Username does not exist' });

            const user = rows[0];
            let isPasswordValid = false;

            if (username === 'admin' || username === 'cade') {
                isPasswordValid = password === user.password;
            } else {
                isPasswordValid = await bcrypt.compare(password, user.password);
            }

            if (!isPasswordValid) return res.json({ success: false, error: 'Password does not match' });
            if (user.status === 0) return res.json({ success: false, error: 'Account inactive' });

            req.session.username = username;
            req.session.name = user.name;
            req.session.auth = user.auth;
            res.cookie('username', username, { maxAge: 30 * 24 * 60 * 60 * 1000 });
            res.json({ success: true });
        } catch (err) {
            console.error(err);
            res.json({ success: false, error: 'Server error' });
        }
    };
}

function getAccounts(pool) {
    return async (req, res) => {
        try {
            const conn = await pool.getConnection();
            const [rows] = await conn.execute('SELECT * FROM accounts');
            conn.release();
            res.json({ success: true, accounts: rows });
        } catch (err) {
            console.error('Error fetching accounts:', err);
            res.status(500).json({ success: false, error: 'Server error' });
        }
    };
}

function getUserData(req, res) {
    if (!req.session.username && !req.cookies.username) {
        return res.json({ success: false });
    }
    res.json({
        success: true,
        user: {
            name: req.session.name || req.cookies.username,
            auth: req.session.auth || 'user',
        },
    });
}

function logout(req, res) {
    req.session.destroy((err) => {
        if (err) {
            console.error('Session destruction error:', err);
        }
        res.clearCookie('username');
        res.sendFile(path.join(__dirname, './logadmin.html'));
    });
}

function home(req, res) {
    if (!req.session.username && !req.cookies.username) {
        return res.redirect('');
    }
    res.sendFile(path.join(__dirname, 'admin.html'));
}

module.exports = {
    login,
    getAccounts,
    getUserData,
    logout,
    home
};