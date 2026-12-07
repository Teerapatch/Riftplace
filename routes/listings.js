// Marketplace + โพสต์ขายของฉัน + คลังการ์ด
const { mysql, queryDB } = require('../db');
const { requireLogin, saveImage } = require('../helpers');

const PAGE_SIZE = 12;
const CARD_PAGE_SIZE = 48;
const CONDITIONS = ['Mint', 'Near Mint', 'Played'];

// ราคาตลาด = AVG ราคาที่ขายได้จริง (order completed) + ราคาต่ำสุด/จำนวนที่วางขายอยู่
const MARKET_SQL = `
    (SELECT ROUND(AVG(oi.price), 2) FROM order_items oi
        JOIN orders o ON o.id = oi.order_id JOIN listings ls ON ls.id = oi.listing_id
        WHERE o.status = 'completed' AND ls.card_id = c.id) AS market_price,
    (SELECT COUNT(*) FROM order_items oi
        JOIN orders o ON o.id = oi.order_id JOIN listings ls ON ls.id = oi.listing_id
        WHERE o.status = 'completed' AND ls.card_id = c.id) AS sold_count,
    (SELECT MIN(l.price) FROM listings l WHERE l.status = 'approved' AND l.quantity > 0 AND l.card_id = c.id) AS lowest_price,
    (SELECT COUNT(*) FROM listings l WHERE l.status = 'approved' AND l.quantity > 0 AND l.card_id = c.id) AS listing_count`;

module.exports = (app) => {

    // การ์ดที่วางขาย (approved + มีของ) ค้นหา/กรอง/แบ่งหน้า
    app.get('/api/listings', async (req, res) => {
        const where = ["l.status = 'approved'", 'l.quantity > 0'];
        const values = [];

        if (req.query.q) {
            where.push('(l.card_name LIKE ? OR l.card_code LIKE ?)');
            values.push('%' + req.query.q + '%', '%' + req.query.q + '%');
        }
        if (req.query.set) { where.push('c.set_id = ?'); values.push(req.query.set); }
        if (req.query.type) { where.push('l.type = ?'); values.push(req.query.type); }
        if (req.query.domain) { where.push('l.domain LIKE ?'); values.push('%' + req.query.domain + '%'); }
        if (req.query.rarity) { where.push('l.rarity = ?'); values.push(req.query.rarity); }
        if (req.query.condition) { where.push('l.card_condition = ?'); values.push(req.query.condition); }
        if (req.query.seller) { where.push('l.seller_id = ?'); values.push(req.query.seller); }

        // ช่วงราคา "100-500", "500-"
        if (req.query.price) {
            const [min, max] = req.query.price.split('-');
            if (min && !isNaN(min)) { where.push('l.price >= ?'); values.push(Number(min)); }
            if (max && !isNaN(max)) { where.push('l.price < ?'); values.push(Number(max)); }
        }

        // สำคัญ: ORDER BY ใส่ ? ไม่ได้ จึงเลือกจาก object นี้เท่านั้น ห้ามต่อค่าจากผู้ใช้ลง SQL
        const SORTS = {
            newest: 'l.created_at DESC, l.id DESC',
            price_asc: 'l.price ASC, l.id DESC',
            price_desc: 'l.price DESC, l.id DESC'
        };
        const orderSql = SORTS[req.query.sort] || SORTS.newest;

        const whereSql = where.join(' AND ');
        const page = Math.max(1, parseInt(req.query.page) || 1);

        const countRows = await queryDB(mysql.format(
            `SELECT COUNT(*) AS total FROM listings l LEFT JOIN cards c ON c.id = l.card_id WHERE ${whereSql}`, values
        ));
        const total = countRows[0].total;

        const rows = await queryDB(mysql.format(
            `SELECT l.*, u.username AS seller_name, u.verified AS seller_verified,
                c.variant, c.energy, c.might, c.description AS card_text,
                (SELECT ROUND(AVG(rating), 1) FROM reviews WHERE seller_id = u.id) AS seller_rating
             FROM listings l
             JOIN users u ON u.id = l.seller_id
             LEFT JOIN cards c ON c.id = l.card_id
             WHERE ${whereSql}
             ORDER BY ${orderSql}
             LIMIT ? OFFSET ?`,
            [...values, PAGE_SIZE, (page - 1) * PAGE_SIZE]
        ));

        res.json({ ok: true, listings: rows, total: total, page: page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) });
    });

    // โพสต์ของฉัน
    app.get('/api/listings/mine', requireLogin, async (req, res) => {
        const rows = await queryDB(mysql.format(
            "SELECT * FROM listings WHERE seller_id = ? AND status <> 'removed' ORDER BY created_at DESC, id DESC",
            [req.session.user.id]
        ));
        res.json({ ok: true, listings: rows });
    });

    // ลงขาย: รับ cardId + สภาพ/ราคา/จำนวน
    // สำคัญ: ชื่อ/รหัส/รูปการ์ด ดึงจากตาราง cards เอง ไม่เชื่อค่าจากหน้าเว็บ
    app.post('/api/listings', requireLogin, async (req, res) => {
        const { cardId, condition, price, quantity, description, photo } = req.body;

        const cards = await queryDB(mysql.format('SELECT * FROM cards WHERE id = ?', [cardId]));
        if (cards.length === 0) {
            return res.status(400).json({ ok: false, message: 'Please choose a card from the card list.' });
        }
        if (!CONDITIONS.includes(condition)) {
            return res.status(400).json({ ok: false, message: 'Please choose the card condition.' });
        }
        if (!(Number(price) > 0)) {
            return res.status(400).json({ ok: false, message: 'Please enter a price.' });
        }

        let photoPath = null;
        try {
            photoPath = await saveImage(photo);   // ไม่บังคับ
        } catch (err) {
            return res.status(400).json({ ok: false, message: err.message });
        }

        const c = cards[0];
        await queryDB(mysql.format(
            `INSERT INTO listings (seller_id, card_id, card_code, card_name, type, domain, rarity, card_condition, set_name,
                price, quantity, image, photo, description)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [req.session.user.id, c.id, c.card_code, c.name, c.type, c.domain, c.rarity, condition, c.set_name,
                Number(price), Math.max(1, parseInt(quantity) || 1), c.image, photoPath, description || null]
        ));

        res.json({ ok: true, message: `${c.name} was posted. Waiting for admin approval.` });
    });

    // ลบโพสต์ = เปลี่ยนเป็น removed (order_items ยังอ้างถึงอยู่)
    app.post('/api/listings/delete', requireLogin, async (req, res) => {
        const result = await queryDB(mysql.format(
            "UPDATE listings SET status = 'removed' WHERE id = ? AND seller_id = ?",
            [req.body.id, req.session.user.id]
        ));
        if (result.affectedRows === 0) return res.status(404).json({ ok: false, message: 'Listing not found.' });

        await queryDB(mysql.format('DELETE FROM cart_items WHERE listing_id = ?', [req.body.id]));
        res.json({ ok: true, message: 'Listing removed.' });
    });

    // รายชื่อ Set
    app.get('/api/sets', async (req, res) => {
        const rows = await queryDB('SELECT * FROM card_sets ORDER BY name');
        res.json({ ok: true, sets: rows });
    });

    // คลังการ์ด ค้นหา/กรอง/แบ่งหน้า
    app.get('/api/cards', async (req, res) => {
        const where = ['1 = 1'];
        const values = [];

        if (req.query.q) {
            where.push('(c.name LIKE ? OR c.card_code LIKE ?)');
            values.push('%' + req.query.q + '%', '%' + req.query.q + '%');
        }
        if (req.query.set) { where.push('c.set_id = ?'); values.push(req.query.set); }
        if (req.query.domain) { where.push('c.domain LIKE ?'); values.push('%' + req.query.domain + '%'); }
        if (req.query.type) { where.push('c.type = ?'); values.push(req.query.type); }
        if (req.query.rarity) { where.push('c.rarity = ?'); values.push(req.query.rarity); }
        if (req.query.energy) {
            if (req.query.energy === '7+') where.push('c.energy >= 7');
            else { where.push('c.energy = ?'); values.push(parseInt(req.query.energy)); }
        }

        const whereSql = where.join(' AND ');
        const page = Math.max(1, parseInt(req.query.page) || 1);

        const countRows = await queryDB(mysql.format(`SELECT COUNT(*) AS total FROM cards c WHERE ${whereSql}`, values));
        const total = countRows[0].total;

        const rows = await queryDB(mysql.format(
            `SELECT c.*, ${MARKET_SQL}
             FROM cards c
             WHERE ${whereSql}
             ORDER BY c.set_id, c.collector_number, c.card_code
             LIMIT ? OFFSET ?`,
            [...values, CARD_PAGE_SIZE, (page - 1) * CARD_PAGE_SIZE]
        ));

        res.json({ ok: true, cards: rows, total: total, page: page, pages: Math.max(1, Math.ceil(total / CARD_PAGE_SIZE)) });
    });

    // การ์ด 1 ใบ + ราคาตลาด (หน้า Trade)
    app.get('/api/cards/:id', async (req, res) => {
        const rows = await queryDB(mysql.format(`SELECT c.*, ${MARKET_SQL} FROM cards c WHERE c.id = ?`, [req.params.id]));
        if (rows.length === 0) return res.status(404).json({ ok: false, message: 'Card not found.' });
        res.json({ ok: true, card: rows[0] });
    });
};
