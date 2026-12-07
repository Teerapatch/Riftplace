// สั่งซื้อ + Escrow + แจ้งปัญหา + รีวิว
//
// สถานะ:
//   pending_payment -> paid (เงินพักไว้) -> shipped (มีเลขพัสดุ) -> received -> completed (จ่ายผู้ขาย - 3%)
//   paid/shipped/received -> disputed -> แอดมินตัดสิน refunded / completed
//
// สำคัญ: ไม่มี SQL transaction ทุกจุดที่เปลี่ยนเงิน/สถานะจึงใช้ UPDATE ... WHERE status = 'เดิม'
// แล้วเช็ค affectedRows -> กดซ้ำ 2 ครั้งก็ไม่จ่าย/โอนซ้ำ
const { mysql, queryDB } = require('../db');
const { FEE_RATE, requireLogin, saveImage, roundMoney, toNumberList, getField } = require('../helpers');

// order ของ user คนนี้ (field = buyer_id / seller_id ที่เราใส่เอง ไม่ใช่ค่าจากผู้ใช้)
const getOrder = async (orderId, field, userId) => {
    const rows = await queryDB(mysql.format(`SELECT * FROM orders WHERE id = ? AND ${field} = ?`, [orderId, userId]));
    return rows[0];
};

module.exports = (app) => {

    // checkout: ตะกร้า -> order แยกตามผู้ขาย
    app.post('/api/checkout', requireLogin, async (req, res) => {
        const userId = req.session.user.id;
        const ids = toNumberList(req.body.cartItemIds);
        if (ids.length === 0) return res.status(400).json({ ok: false, message: 'Please select at least 1 item.' });

        const users = await queryDB(mysql.format('SELECT * FROM users WHERE id = ?', [userId]));
        const me = users[0];
        if (!me.addr_name || !me.addr_phone || !me.addr_detail || !me.addr_province || !me.addr_zipcode) {
            return res.status(400).json({ ok: false, message: 'Please save your shipping address in Profile first.', needAddress: true });
        }

        const items = await queryDB(mysql.format(
            `SELECT ci.id AS cart_id, ci.quantity, l.id AS listing_id, l.card_name, l.image, l.price, l.seller_id
             FROM cart_items ci JOIN listings l ON l.id = ci.listing_id
             WHERE ci.user_id = ? AND ci.id IN (?)`,
            [userId, ids]
        ));
        if (items.length === 0) return res.status(400).json({ ok: false, message: 'Cart items not found.' });

        // สำคัญ: จองสต็อกทีละรายการ ถ้ารายการไหนไม่พอ คืนสต็อกที่ลดไปแล้วทั้งหมด
        const reserved = [];
        for (const item of items) {
            const result = await queryDB(mysql.format(
                "UPDATE listings SET quantity = quantity - ? WHERE id = ? AND status = 'approved' AND quantity >= ?",
                [item.quantity, item.listing_id, item.quantity]
            ));
            if (result.affectedRows === 0) {
                for (const r of reserved) {
                    await queryDB(mysql.format('UPDATE listings SET quantity = quantity + ? WHERE id = ?', [r.quantity, r.listing_id]));
                }
                return res.status(400).json({ ok: false, message: `${item.card_name} is out of stock. Please update your cart.` });
            }
            reserved.push(item);
        }

        // { sellerId: [items] }
        const bySeller = {};
        for (const item of items) {
            if (!bySeller[item.seller_id]) bySeller[item.seller_id] = [];
            bySeller[item.seller_id].push(item);
        }

        const shipAddress = `${me.addr_detail}, ${me.addr_district || ''}, ${me.addr_province} ${me.addr_zipcode}`;
        const orderIds = [];
        for (const sellerId in bySeller) {
            const sellerItems = bySeller[sellerId];
            const total = roundMoney(sellerItems.reduce((sum, i) => sum + i.price * i.quantity, 0));
            const fee = roundMoney(total * FEE_RATE);

            const result = await queryDB(mysql.format(
                `INSERT INTO orders (buyer_id, seller_id, total, fee, ship_name, ship_phone, ship_address)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [userId, sellerId, total, fee, me.addr_name, me.addr_phone, shipAddress]
            ));
            for (const i of sellerItems) {
                await queryDB(mysql.format(
                    'INSERT INTO order_items (order_id, listing_id, card_name, image, price, quantity) VALUES (?, ?, ?, ?, ?, ?)',
                    [result.insertId, i.listing_id, i.card_name, i.image, i.price, i.quantity]
                ));
            }
            orderIds.push(result.insertId);
        }

        await queryDB(mysql.format('DELETE FROM cart_items WHERE user_id = ? AND id IN (?)', [userId, getField(items, 'cart_id')]));
        res.json({ ok: true, message: `Created ${orderIds.length} order(s). Please pay to continue.`, orderIds: orderIds });
    });

    // order ของฉัน: ?role=buyer | seller
    app.get('/api/orders', requireLogin, async (req, res) => {
        const isSeller = req.query.role === 'seller';
        const field = isSeller ? 'o.seller_id' : 'o.buyer_id';

        const orders = await queryDB(mysql.format(
            `SELECT o.*, b.username AS buyer_name, s.username AS seller_name,
                (SELECT id FROM reviews WHERE order_id = o.id) AS review_id,
                (SELECT reason FROM disputes WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS dispute_reason,
                (SELECT admin_note FROM disputes WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS dispute_note
             FROM orders o
             JOIN users b ON b.id = o.buyer_id
             JOIN users s ON s.id = o.seller_id
             WHERE ${field} = ?
             ORDER BY o.id DESC`,
            [req.session.user.id]
        ));

        if (orders.length > 0) {
            const items = await queryDB(mysql.format(
                'SELECT * FROM order_items WHERE order_id IN (?)', [getField(orders, 'id')]
            ));
            for (const o of orders) o.items = items.filter((i) => i.order_id === o.id);
        }
        res.json({ ok: true, orders: orders });
    });

    // จ่ายเงิน: หักจากกระเป๋าผู้ซื้อ (balance >= ? กันติดลบ) แล้วพักไว้
    app.post('/api/orders/pay', requireLogin, async (req, res) => {
        const userId = req.session.user.id;
        const order = await getOrder(req.body.orderId, 'buyer_id', userId);
        if (!order || order.status !== 'pending_payment') {
            return res.status(400).json({ ok: false, message: 'This order cannot be paid.' });
        }

        const pay = await queryDB(mysql.format(
            'UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?', [order.total, userId, order.total]
        ));
        if (pay.affectedRows === 0) {
            return res.status(400).json({ ok: false, message: 'Not enough balance. Please top up your wallet in Profile.' });
        }

        const update = await queryDB(mysql.format(
            "UPDATE orders SET status = 'paid' WHERE id = ? AND status = 'pending_payment'", [order.id]
        ));
        if (update.affectedRows === 0) {
            // สถานะถูกเปลี่ยนไปก่อน (เช่นกดซ้ำ) -> คืนเงินที่เพิ่งหัก
            await queryDB(mysql.format('UPDATE users SET balance = balance + ? WHERE id = ?', [order.total, userId]));
            return res.status(400).json({ ok: false, message: 'This order cannot be paid.' });
        }
        res.json({ ok: true, message: 'Payment complete. Your money is held safely until you accept the card.' });
    });

    // ยกเลิก (เฉพาะยังไม่จ่าย) + คืนสต็อก
    app.post('/api/orders/cancel', requireLogin, async (req, res) => {
        const order = await getOrder(req.body.orderId, 'buyer_id', req.session.user.id);
        if (!order) return res.status(404).json({ ok: false, message: 'Order not found.' });

        const update = await queryDB(mysql.format(
            "UPDATE orders SET status = 'cancelled' WHERE id = ? AND status = 'pending_payment'", [order.id]
        ));
        if (update.affectedRows === 0) return res.status(400).json({ ok: false, message: 'Only unpaid orders can be cancelled.' });

        const items = await queryDB(mysql.format('SELECT * FROM order_items WHERE order_id = ?', [order.id]));
        for (const i of items) {
            await queryDB(mysql.format('UPDATE listings SET quantity = quantity + ? WHERE id = ?', [i.quantity, i.listing_id]));
        }
        res.json({ ok: true, message: 'Order cancelled.' });
    });

    // ผู้ขายส่งของ + เลขพัสดุ
    app.post('/api/orders/ship', requireLogin, async (req, res) => {
        const trackingNo = (req.body.trackingNo || '').trim();
        if (!trackingNo) return res.status(400).json({ ok: false, message: 'Please enter the tracking number.' });

        const update = await queryDB(mysql.format(
            "UPDATE orders SET status = 'shipped', tracking_no = ? WHERE id = ? AND seller_id = ? AND status = 'paid'",
            [trackingNo, req.body.orderId, req.session.user.id]
        ));
        if (update.affectedRows === 0) return res.status(400).json({ ok: false, message: 'This order cannot be shipped.' });
        res.json({ ok: true, message: 'Marked as shipped.' });
    });

    // ผู้ซื้อได้รับของ
    app.post('/api/orders/receive', requireLogin, async (req, res) => {
        const update = await queryDB(mysql.format(
            "UPDATE orders SET status = 'received' WHERE id = ? AND buyer_id = ? AND status = 'shipped'",
            [req.body.orderId, req.session.user.id]
        ));
        if (update.affectedRows === 0) return res.status(400).json({ ok: false, message: 'This order is not shipped yet.' });
        res.json({ ok: true, message: 'Please check your card, then press Accept.' });
    });

    // ยอมรับสินค้า -> โอนเงินให้ผู้ขาย (total - fee)
    app.post('/api/orders/accept', requireLogin, async (req, res) => {
        const order = await getOrder(req.body.orderId, 'buyer_id', req.session.user.id);
        if (!order) return res.status(404).json({ ok: false, message: 'Order not found.' });

        // สำคัญ: เปลี่ยนสถานะก่อนโอน กันกดซ้ำแล้วโอน 2 รอบ
        const update = await queryDB(mysql.format(
            "UPDATE orders SET status = 'completed' WHERE id = ? AND status IN ('shipped', 'received')", [order.id]
        ));
        if (update.affectedRows === 0) return res.status(400).json({ ok: false, message: 'This order cannot be accepted now.' });

        await queryDB(mysql.format(
            'UPDATE users SET balance = balance + ? WHERE id = ?', [roundMoney(order.total - order.fee), order.seller_id]
        ));
        res.json({ ok: true, message: 'Thank you! Payment has been released to the seller.' });
    });

    // แจ้งปัญหา / ขอคืนเงิน
    app.post('/api/orders/dispute', requireLogin, async (req, res) => {
        const reason = (req.body.reason || '').trim();
        if (!reason) return res.status(400).json({ ok: false, message: 'Please tell us what went wrong.' });

        const order = await getOrder(req.body.orderId, 'buyer_id', req.session.user.id);
        if (!order) return res.status(404).json({ ok: false, message: 'Order not found.' });

        let imagePath = null;
        try {
            imagePath = await saveImage(req.body.image);
        } catch (err) {
            return res.status(400).json({ ok: false, message: err.message });
        }

        const update = await queryDB(mysql.format(
            "UPDATE orders SET status = 'disputed' WHERE id = ? AND status IN ('paid', 'shipped', 'received')", [order.id]
        ));
        if (update.affectedRows === 0) return res.status(400).json({ ok: false, message: 'This order cannot be disputed.' });

        await queryDB(mysql.format(
            'INSERT INTO disputes (order_id, reporter_id, reason, image) VALUES (?, ?, ?, ?)',
            [order.id, req.session.user.id, reason, imagePath]
        ));
        res.json({ ok: true, message: 'Your report was sent. Admin will review the evidence and chat history.' });
    });

    // รีวิว (order completed เท่านั้น)
    app.post('/api/orders/review', requireLogin, async (req, res) => {
        const rating = parseInt(req.body.rating);
        if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ ok: false, message: 'Rating must be 1-5 stars.' });

        const order = await getOrder(req.body.orderId, 'buyer_id', req.session.user.id);
        if (!order || order.status !== 'completed') {
            return res.status(400).json({ ok: false, message: 'You can review only completed orders.' });
        }

        const existing = await queryDB(mysql.format('SELECT id FROM reviews WHERE order_id = ?', [order.id]));
        if (existing.length > 0) return res.status(400).json({ ok: false, message: 'You already reviewed this order.' });

        await queryDB(mysql.format(
            'INSERT INTO reviews (order_id, reviewer_id, seller_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
            [order.id, req.session.user.id, order.seller_id, rating, req.body.comment || null]
        ));
        res.json({ ok: true, message: 'Thanks for your review!' });
    });
};
