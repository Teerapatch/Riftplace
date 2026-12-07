// แชทสด (Socket.io week 10) + เก็บประวัติลง MySQL
const { mysql, queryDB } = require('../db');
const { requireLogin } = require('../helpers');

module.exports = (app, io) => {

    // รายชื่อห้องแชท + ข้อความล่าสุด (MAX(id) ต่อคู่สนทนา)
    app.get('/api/chat/threads', requireLogin, async (req, res) => {
        const me = req.session.user.id;
        const rows = await queryDB(mysql.format(
            `SELECT u.id, u.username, u.avatar, u.verified, m.body AS last_message, m.sender_id AS last_sender, m.created_at
             FROM messages m
             JOIN users u ON u.id = IF(m.sender_id = ?, m.receiver_id, m.sender_id)
             WHERE m.id IN (
                SELECT MAX(id) FROM messages
                WHERE sender_id = ? OR receiver_id = ?
                GROUP BY IF(sender_id = ?, receiver_id, sender_id)
             )
             ORDER BY m.id DESC`,
            [me, me, me, me]
        ));
        res.json({ ok: true, threads: rows });
    });

    // ประวัติแชทกับ userId
    app.get('/api/chat/messages/:userId', requireLogin, async (req, res) => {
        const me = req.session.user.id;
        const other = parseInt(req.params.userId);
        const rows = await queryDB(mysql.format(
            `SELECT * FROM messages
             WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
             ORDER BY id ASC`,
            [me, other, other, me]
        ));
        res.json({ ok: true, messages: rows });
    });

    // ---------- Socket.io ----------
    io.on('connection', (socket) => {
        const user = socket.request.session.user;   // จาก io.engine.use(session) ใน server.js
        if (!user) {
            socket.disconnect();
            return;
        }

        // ห้องส่วนตัว "user-<id>" ไว้ส่งหาคนนั้นคนเดียว
        socket.join('user-' + user.id);
        console.log(`[chat] ${user.username} connected`);

        socket.on('send_message', async (data) => {
            const to = parseInt(data.to);
            const body = String(data.body || '').trim().slice(0, 1000);
            if (!to || !body || to === user.id) return;

            const exists = await queryDB(mysql.format('SELECT id FROM users WHERE id = ?', [to]));
            if (exists.length === 0) return;

            const result = await queryDB(mysql.format(
                'INSERT INTO messages (sender_id, receiver_id, body) VALUES (?, ?, ?)', [user.id, to, body]
            ));
            const message = {
                id: result.insertId,
                sender_id: user.id,
                sender_name: user.username,
                receiver_id: to,
                body: body,
                created_at: new Date()
            };

            // ส่งให้ผู้รับ + ตัวเอง (ทุกแท็บ)
            io.to('user-' + to).to('user-' + user.id).emit('new_message', message);
        });

        socket.on('disconnect', () => {
            console.log(`[chat] ${user.username} disconnected`);
        });
    });
};
