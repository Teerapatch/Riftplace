// ตะกร้า
const { mysql, queryDB } = require('../db');
const { requireLogin, toNumberList } = require('../helpers');

module.exports = (app) => {

    app.get('/api/cart', requireLogin, async (req, res) => {
        const rows = await queryDB(mysql.format(
            `SELECT ci.id, ci.quantity, ci.listing_id, l.card_name, l.card_code, l.type, l.domain, l.rarity, l.card_condition,
                l.price, l.quantity AS stock, l.status, l.image, l.seller_id, u.username AS seller_name
             FROM cart_items ci
             JOIN listings l ON l.id = ci.listing_id
             JOIN users u ON u.id = l.seller_id
             WHERE ci.user_id = ?
             ORDER BY ci.id DESC`,
            [req.session.user.id]
        ));
        res.json({ ok: true, items: rows });
    });

    // เพิ่มลงตะกร้า (มีแล้ว = บวกจำนวน, ไม่เกินสต็อก)
    app.post('/api/cart/add', requireLogin, async (req, res) => {
        const listingId = parseInt(req.body.listingId);
        const quantity = Math.max(1, parseInt(req.body.quantity) || 1);

        const rows = await queryDB(mysql.format(
            "SELECT * FROM listings WHERE id = ? AND status = 'approved'", [listingId]
        ));
        if (rows.length === 0) return res.status(404).json({ ok: false, message: 'This card is no longer available.' });

        const listing = rows[0];
        if (listing.seller_id === req.session.user.id) {
            return res.status(400).json({ ok: false, message: 'You cannot buy your own card.' });
        }

        const inCart = await queryDB(mysql.format(
            'SELECT quantity FROM cart_items WHERE user_id = ? AND listing_id = ?', [req.session.user.id, listingId]
        ));
        const newQty = (inCart.length ? inCart[0].quantity : 0) + quantity;
        if (newQty > listing.quantity) {
            return res.status(400).json({ ok: false, message: `Only ${listing.quantity} left in stock.` });
        }

        if (inCart.length) {
            await queryDB(mysql.format(
                'UPDATE cart_items SET quantity = ? WHERE user_id = ? AND listing_id = ?',
                [newQty, req.session.user.id, listingId]
            ));
        } else {
            await queryDB(mysql.format(
                'INSERT INTO cart_items (user_id, listing_id, quantity) VALUES (?, ?, ?)',
                [req.session.user.id, listingId, quantity]
            ));
        }
        res.json({ ok: true, message: `${listing.card_name} added to cart.` });
    });

    // ลบออกจากตะกร้า (ids = array)
    app.post('/api/cart/remove', requireLogin, async (req, res) => {
        const ids = toNumberList(req.body.ids);
        if (ids.length === 0) return res.json({ ok: true });

        await queryDB(mysql.format(
            'DELETE FROM cart_items WHERE user_id = ? AND id IN (?)', [req.session.user.id, ids]
        ));
        res.json({ ok: true, message: 'Removed from cart.' });
    });
};
