// สมัคร / ล็อกอิน / ล็อกเอาต์ (Session + Cookie week 12)
const { mysql, queryDB, hashPassword } = require('../db');

module.exports = (app) => {

    // สมัครสมาชิก
    app.post('/api/register', async (req, res) => {
        const { username, email, password } = req.body;

        if (!username || !email || !password) {
            return res.status(400).json({ ok: false, message: 'Please fill in every field.' });
        }
        if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) {
            return res.status(400).json({ ok: false, message: 'Username must be 3-30 letters, numbers or _.' });
        }
        if (password.length < 6) {
            return res.status(400).json({ ok: false, message: 'Password must be at least 6 characters.' });
        }

        const exists = await queryDB(mysql.format(
            'SELECT id FROM users WHERE username = ? OR email = ?', [username, email]
        ));
        if (exists.length > 0) {
            return res.status(400).json({ ok: false, message: 'Username or email is already used.' });
        }

        const result = await queryDB(mysql.format(
            'INSERT INTO users (username, email, password, display_name) VALUES (?, ?, ?, ?)',
            [username, email, hashPassword(password), username]
        ));

        // สมัครแล้วล็อกอินให้เลย
        req.session.user = { id: result.insertId, username: username, role: 'member' };
        res.cookie('username', username, { maxAge: 1000 * 60 * 60 * 24 });
        res.json({ ok: true, message: 'Welcome to Riftplace, ' + username });
    });

    // ล็อกอิน (username หรือ email)
    app.post('/api/login', async (req, res) => {
        const { username, password } = req.body;

        const rows = await queryDB(mysql.format(
            'SELECT id, username, role FROM users WHERE (username = ? OR email = ?) AND password = ?',
            [username, username, hashPassword(password || '')]
        ));

        if (rows.length === 0) {
            return res.status(401).json({ ok: false, message: 'Wrong username or password.' });
        }

        req.session.user = { id: rows[0].id, username: rows[0].username, role: rows[0].role };
        res.cookie('username', rows[0].username, { maxAge: 1000 * 60 * 60 * 24 });
        res.json({ ok: true, message: 'Welcome back, ' + rows[0].username, user: req.session.user });
    });

    // ล็อกเอาต์: ลบ session + cookie
    app.post('/api/logout', (req, res) => {
        req.session.destroy((err) => {
            if (err) return res.status(500).json({ ok: false, message: 'Cannot log out.' });
            res.clearCookie('connect.sid');
            res.clearCookie('username');
            res.json({ ok: true, message: 'Logged out.' });
        });
    });

    // ใครล็อกอินอยู่ + จำนวนในตะกร้า
    app.get('/api/me', async (req, res) => {
        if (!req.session.user) return res.json({ ok: true, user: null });

        const rows = await queryDB(mysql.format(
            `SELECT id, username, email, role, display_name, phone, contact, avatar, verified, balance,
                addr_name, addr_phone, addr_detail, addr_district, addr_province, addr_zipcode, created_at
             FROM users WHERE id = ?`,
            [req.session.user.id]
        ));
        const cart = await queryDB(mysql.format(
            'SELECT COALESCE(SUM(quantity), 0) AS count FROM cart_items WHERE user_id = ?', [req.session.user.id]
        ));

        res.json({ ok: true, user: rows[0] || null, cartCount: Number(cart[0].count) });
    });
};
