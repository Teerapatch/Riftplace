// Admin: อนุมัติโพสต์ / ข้อพิพาท / รายงาน / Verified Seller
const { mysql, queryDB } = require('../db');
const { requireAdmin, roundMoney, getField } = require('../helpers');

module.exports = (app) => {

    // โพสต์ที่รออนุมัติ
    app.get('/api/admin/listings', requireAdmin, async (req, res) => {
        const rows = await queryDB(
            `SELECT l.*, u.username AS seller_name, u.verified AS seller_verified
             FROM listings l JOIN users u ON u.id = l.seller_id
             WHERE l.status = 'waiting' ORDER BY l.id ASC`
        );
        res.json({ ok: true, listings: rows });
    });

    // status = approved | denied | removed
    app.post('/api/admin/listings/status', requireAdmin, async (req, res) => {
        const { id, status } = req.body;
        if (!['approved', 'denied', 'removed'].includes(status)) {
            return res.status(400).json({ ok: false, message: 'Invalid status.' });
        }
        await queryDB(mysql.format('UPDATE listings SET status = ? WHERE id = ?', [status, id]));
        if (status !== 'approved') {
            await queryDB(mysql.format('DELETE FROM cart_items WHERE listing_id = ?', [id]));
        }
        res.json({ ok: true, message: `Listing ${status}.` });
    });

    // ข้อโต้แย้ง
    app.get('/api/admin/disputes', requireAdmin, async (req, res) => {
        const rows = await queryDB(
            `SELECT d.*, o.total, o.fee, o.status AS order_status, o.tracking_no, o.buyer_id, o.seller_id,
                b.username AS buyer_name, s.username AS seller_name
             FROM disputes d
             JOIN orders o ON o.id = d.order_id
             JOIN users b ON b.id = o.buyer_id
             JOIN users s ON s.id = o.seller_id
             ORDER BY d.status = 'open' DESC, d.id DESC`
        );
        if (rows.length > 0) {
            const items = await queryDB(mysql.format(
                'SELECT * FROM order_items WHERE order_id IN (?)', [getField(rows, 'order_id')]
            ));
            for (const d of rows) d.items = items.filter((i) => i.order_id === d.order_id);
        }
        res.json({ ok: true, disputes: rows });
    });

    // แชทผู้ซื้อ-ผู้ขาย (หลักฐาน)
    app.get('/api/admin/messages', requireAdmin, async (req, res) => {
        const a = parseInt(req.query.a);
        const b = parseInt(req.query.b);
        const rows = await queryDB(mysql.format(
            `SELECT m.*, u.username AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
             WHERE (m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?)
             ORDER BY m.id ASC`,
            [a, b, b, a]
        ));
        res.json({ ok: true, messages: rows });
    });

    // ตัดสิน: refund = คืนผู้ซื้อ | release = จ่ายผู้ขาย
    // สำคัญ: เปลี่ยนสถานะ (WHERE status = 'disputed') ก่อนโอน กันโอนซ้ำ
    app.post('/api/admin/disputes/resolve', requireAdmin, async (req, res) => {
        const { id, decision, note } = req.body;
        const rows = await queryDB(mysql.format(
            "SELECT d.*, o.total, o.fee, o.buyer_id, o.seller_id FROM disputes d JOIN orders o ON o.id = d.order_id WHERE d.id = ? AND d.status = 'open'",
            [id]
        ));
        if (rows.length === 0) return res.status(404).json({ ok: false, message: 'Dispute not found or already closed.' });
        const d = rows[0];

        const newOrderStatus = decision === 'refund' ? 'refunded' : 'completed';
        const update = await queryDB(mysql.format(
            "UPDATE orders SET status = ? WHERE id = ? AND status = 'disputed'", [newOrderStatus, d.order_id]
        ));
        if (update.affectedRows === 0) return res.status(400).json({ ok: false, message: 'Order is not in dispute.' });

        if (decision === 'refund') {
            await queryDB(mysql.format('UPDATE users SET balance = balance + ? WHERE id = ?', [d.total, d.buyer_id]));
        } else {
            await queryDB(mysql.format('UPDATE users SET balance = balance + ? WHERE id = ?', [roundMoney(d.total - d.fee), d.seller_id]));
        }

        await queryDB(mysql.format(
            'UPDATE disputes SET status = ?, admin_note = ? WHERE id = ?',
            [decision === 'refund' ? 'refunded' : 'rejected', note || null, id]
        ));
        res.json({ ok: true, message: decision === 'refund' ? 'Buyer has been refunded.' : 'Payment released to seller.' });
    });

    // รายงาน + ข้อความ Support
    app.get('/api/admin/reports', requireAdmin, async (req, res) => {
        const rows = await queryDB(
            `SELECT r.*, u.username AS reporter_name, l.card_name, l.image AS listing_image, t.username AS target_name
             FROM reports r
             JOIN users u ON u.id = r.reporter_id
             LEFT JOIN listings l ON l.id = r.listing_id
             LEFT JOIN users t ON t.id = r.target_user_id
             ORDER BY r.status = 'open' DESC, r.id DESC`
        );
        res.json({ ok: true, reports: rows });
    });

    app.post('/api/admin/reports/close', requireAdmin, async (req, res) => {
        await queryDB(mysql.format("UPDATE reports SET status = 'closed' WHERE id = ?", [req.body.id]));
        res.json({ ok: true, message: 'Report closed.' });
    });

    // ผู้ใช้ทั้งหมด + Verified
    app.get('/api/admin/users', requireAdmin, async (req, res) => {
        const rows = await queryDB(
            `SELECT id, username, email, role, verified, balance, created_at,
                (SELECT COUNT(*) FROM listings WHERE seller_id = users.id AND status = 'approved') AS listing_count,
                (SELECT ROUND(AVG(rating), 1) FROM reviews WHERE seller_id = users.id) AS rating
             FROM users ORDER BY id ASC`
        );
        res.json({ ok: true, users: rows });
    });

    app.post('/api/admin/users/verify', requireAdmin, async (req, res) => {
        await queryDB(mysql.format('UPDATE users SET verified = ? WHERE id = ?', [req.body.verified ? 1 : 0, req.body.id]));
        res.json({ ok: true, message: req.body.verified ? 'Seller verified.' : 'Verification removed.' });
    });
};
