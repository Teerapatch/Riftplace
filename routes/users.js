// โปรไฟล์ / ที่อยู่ / กระเป๋าเงิน / รายงาน
const { mysql, queryDB } = require('../db');
const { requireLogin, saveImage } = require('../helpers');

module.exports = (app) => {

    // หน้าร้าน: ข้อมูล + คะแนน + รีวิว + ยอดขาย
    app.get('/api/users/:id', async (req, res) => {
        const rows = await queryDB(mysql.format(
            `SELECT id, username, display_name, contact, avatar, verified, role, created_at,
                (SELECT ROUND(AVG(rating), 1) FROM reviews WHERE seller_id = users.id) AS rating,
                (SELECT COUNT(*) FROM reviews WHERE seller_id = users.id) AS review_count,
                (SELECT COUNT(*) FROM orders WHERE seller_id = users.id AND status = 'completed') AS sold_count
             FROM users WHERE id = ?`,
            [req.params.id]
        ));
        if (rows.length === 0) return res.status(404).json({ ok: false, message: 'User not found.' });

        const reviews = await queryDB(mysql.format(
            `SELECT r.rating, r.comment, r.created_at, u.username AS reviewer_name
             FROM reviews r JOIN users u ON u.id = r.reviewer_id
             WHERE r.seller_id = ? ORDER BY r.id DESC LIMIT 20`,
            [req.params.id]
        ));
        res.json({ ok: true, user: rows[0], reviews: reviews });
    });

    // แก้โปรไฟล์ + รูป
    app.post('/api/profile', requireLogin, async (req, res) => {
        const { displayName, phone, contact, avatar } = req.body;

        let avatarPath = null;
        try {
            avatarPath = await saveImage(avatar);
        } catch (err) {
            return res.status(400).json({ ok: false, message: err.message });
        }

        if (avatarPath) {
            await queryDB(mysql.format(
                'UPDATE users SET display_name = ?, phone = ?, contact = ?, avatar = ? WHERE id = ?',
                [displayName, phone, contact, avatarPath, req.session.user.id]
            ));
        } else {
            await queryDB(mysql.format(
                'UPDATE users SET display_name = ?, phone = ?, contact = ? WHERE id = ?',
                [displayName, phone, contact, req.session.user.id]
            ));
        }
        res.json({ ok: true, message: 'Profile saved.' });
    });

    // ที่อยู่จัดส่ง (ต้องมีก่อน checkout)
    app.post('/api/profile/address', requireLogin, async (req, res) => {
        const { name, phone, detail, district, province, zipcode } = req.body;
        if (!name || !phone || !detail || !province || !/^[0-9]{5}$/.test(zipcode || '')) {
            return res.status(400).json({ ok: false, message: 'Please complete your address (5-digit postal code).' });
        }

        await queryDB(mysql.format(
            `UPDATE users SET addr_name = ?, addr_phone = ?, addr_detail = ?, addr_district = ?, addr_province = ?, addr_zipcode = ?
             WHERE id = ?`,
            [name, phone, detail, district, province, zipcode, req.session.user.id]
        ));
        res.json({ ok: true, message: 'Address has been saved.' });
    });

    // เติมเงิน (เงินจำลอง)
    app.post('/api/wallet/topup', requireLogin, async (req, res) => {
        const amount = Number(req.body.amount);
        if (!(amount > 0 && amount <= 50000)) {
            return res.status(400).json({ ok: false, message: 'Top up amount must be between 1 and 50,000.' });
        }
        await queryDB(mysql.format('UPDATE users SET balance = balance + ? WHERE id = ?', [amount, req.session.user.id]));
        res.json({ ok: true, message: `Added ฿${amount} to your wallet.` });
    });

    // รายงานโพสต์/ร้าน หรือข้อความจาก Support
    app.post('/api/reports', requireLogin, async (req, res) => {
        const reason = (req.body.reason || '').trim();
        if (!reason) return res.status(400).json({ ok: false, message: 'Please write a message.' });

        await queryDB(mysql.format(
            'INSERT INTO reports (reporter_id, listing_id, target_user_id, reason) VALUES (?, ?, ?, ?)',
            [req.session.user.id, req.body.listingId || null, req.body.targetUserId || null, reason]
        ));
        res.json({ ok: true, message: 'Message has been sent.' });
    });
};
