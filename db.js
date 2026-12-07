// เชื่อม MySQL (XAMPP) ด้วย mysql2 (week 11)
const mysql = require('mysql2');
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');

const DB_NAME = 'riftplace';

// XAMPP: root / ไม่มีรหัสผ่าน
const con = mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    password: '',
    charset: 'utf8mb4'
});

// queryDB แบบในสไลด์ (Promise + await)
const queryDB = (sql) => {
    return new Promise((resolve, reject) => {
        con.query(sql, (err, result) => {
            if (err) reject(err);
            else resolve(result);
        });
    });
};

// hash รหัสผ่านก่อนเก็บ (crypto ของ Node)
const hashPassword = (password) => {
    return crypto.createHash('sha256').update(password).digest('hex');
};

// สร้าง database + ตาราง (ถ้ายังไม่มี)
const setupDatabase = async () => {
    await queryDB(`CREATE DATABASE IF NOT EXISTS ${DB_NAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await queryDB(`USE ${DB_NAME}`);
    console.log('MySQL connected');

    // ผู้ใช้ (role: member / admin)
    await queryDB(`CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) NOT NULL UNIQUE,
        email VARCHAR(100) NOT NULL UNIQUE,
        password VARCHAR(100) NOT NULL,
        role VARCHAR(20) NOT NULL DEFAULT 'member',
        display_name VARCHAR(100),
        phone VARCHAR(20),
        contact VARCHAR(255),
        avatar VARCHAR(255) DEFAULT 'pic/Logos/people.png',
        addr_name VARCHAR(100),
        addr_phone VARCHAR(20),
        addr_detail TEXT,
        addr_district VARCHAR(100),
        addr_province VARCHAR(100),
        addr_zipcode VARCHAR(10),
        verified TINYINT NOT NULL DEFAULT 0,
        balance DECIMAL(10,2) NOT NULL DEFAULT 5000,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);

    // Set การ์ด
    await queryDB(`CREATE TABLE IF NOT EXISTS card_sets (
        id VARCHAR(10) PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        card_count INT NOT NULL DEFAULT 0
    )`);

    // คลังการ์ด: 1 แถว = 1 แบบพิมพ์
    await queryDB(`CREATE TABLE IF NOT EXISTS cards (
        id INT AUTO_INCREMENT PRIMARY KEY,
        card_code VARCHAR(20) NOT NULL,
        name VARCHAR(120) NOT NULL,
        set_id VARCHAR(10),
        set_name VARCHAR(100),
        collector_number INT,
        type VARCHAR(30),
        supertype VARCHAR(30),
        rarity VARCHAR(30),
        domain VARCHAR(50),
        energy INT NULL,
        might INT NULL,
        power INT NULL,
        variant VARCHAR(60),
        artist VARCHAR(150),
        image VARCHAR(255),
        description TEXT,
        INDEX (set_id),
        INDEX (name)
    )`);

    // โพสต์ขาย (waiting / approved / denied / removed), photo = รูปจริงจากผู้ขาย
    await queryDB(`CREATE TABLE IF NOT EXISTS listings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        seller_id INT NOT NULL,
        card_id INT NULL,
        card_code VARCHAR(20),
        card_name VARCHAR(120) NOT NULL,
        type VARCHAR(30),
        domain VARCHAR(50),
        rarity VARCHAR(30),
        card_condition VARCHAR(20) NOT NULL DEFAULT 'Near Mint',
        set_name VARCHAR(100),
        price DECIMAL(10,2) NOT NULL,
        quantity INT NOT NULL DEFAULT 1,
        image VARCHAR(255),
        photo VARCHAR(255),
        description TEXT,
        status VARCHAR(20) NOT NULL DEFAULT 'waiting',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (seller_id) REFERENCES users(id),
        FOREIGN KEY (card_id) REFERENCES cards(id)
    )`);

    // ตะกร้า
    await queryDB(`CREATE TABLE IF NOT EXISTS cart_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        listing_id INT NOT NULL,
        quantity INT NOT NULL DEFAULT 1,
        UNIQUE KEY one_row_per_listing (user_id, listing_id),
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (listing_id) REFERENCES listings(id)
    )`);

    // คำสั่งซื้อ: 1 order ต่อ 1 ผู้ขาย, เงินพักไว้ (Escrow) จนผู้ซื้อยอมรับ
    // pending_payment -> paid -> shipped -> received -> completed
    // (disputed -> refunded / completed), cancelled
    await queryDB(`CREATE TABLE IF NOT EXISTS orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        buyer_id INT NOT NULL,
        seller_id INT NOT NULL,
        total DECIMAL(10,2) NOT NULL,
        fee DECIMAL(10,2) NOT NULL DEFAULT 0,
        status VARCHAR(20) NOT NULL DEFAULT 'pending_payment',
        tracking_no VARCHAR(50),
        ship_name VARCHAR(100),
        ship_phone VARCHAR(20),
        ship_address TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (buyer_id) REFERENCES users(id),
        FOREIGN KEY (seller_id) REFERENCES users(id)
    )`);

    await queryDB(`CREATE TABLE IF NOT EXISTS order_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        listing_id INT NOT NULL,
        card_name VARCHAR(100) NOT NULL,
        image VARCHAR(255),
        price DECIMAL(10,2) NOT NULL,
        quantity INT NOT NULL,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (listing_id) REFERENCES listings(id)
    )`);

    // รีวิว (1 ต่อ 1 order)
    await queryDB(`CREATE TABLE IF NOT EXISTS reviews (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL UNIQUE,
        reviewer_id INT NOT NULL,
        seller_id INT NOT NULL,
        rating TINYINT NOT NULL,
        comment TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (reviewer_id) REFERENCES users(id),
        FOREIGN KEY (seller_id) REFERENCES users(id)
    )`);

    // ประวัติแชท
    await queryDB(`CREATE TABLE IF NOT EXISTS messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sender_id INT NOT NULL,
        receiver_id INT NOT NULL,
        body TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (sender_id) REFERENCES users(id),
        FOREIGN KEY (receiver_id) REFERENCES users(id)
    )`);

    // ข้อพิพาท (open / refunded / rejected)
    await queryDB(`CREATE TABLE IF NOT EXISTS disputes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        reporter_id INT NOT NULL,
        reason TEXT NOT NULL,
        image VARCHAR(255),
        status VARCHAR(20) NOT NULL DEFAULT 'open',
        admin_note TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (reporter_id) REFERENCES users(id)
    )`);

    // รายงาน + ข้อความจาก Support (open / closed)
    await queryDB(`CREATE TABLE IF NOT EXISTS reports (
        id INT AUTO_INCREMENT PRIMARY KEY,
        reporter_id INT NOT NULL,
        listing_id INT NULL,
        target_user_id INT NULL,
        reason TEXT NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'open',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (reporter_id) REFERENCES users(id)
    )`);

    // Community: โพสต์ / ไลก์ / คอมเมนต์
    await queryDB(`CREATE TABLE IF NOT EXISTS posts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        body TEXT NOT NULL,
        image VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )`);

    await queryDB(`CREATE TABLE IF NOT EXISTS post_likes (
        post_id INT NOT NULL,
        user_id INT NOT NULL,
        PRIMARY KEY (post_id, user_id),
        FOREIGN KEY (post_id) REFERENCES posts(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
    )`);

    await queryDB(`CREATE TABLE IF NOT EXISTS post_comments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        post_id INT NOT NULL,
        user_id INT NOT NULL,
        body TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (post_id) REFERENCES posts(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
    )`);

    await importCards();
    await seedData();
};

// โหลดการ์ดจาก data/riftbound-cards.json (ครั้งแรกครั้งเดียว)
// ที่มา: https://github.com/Dystorted888/riftbound-card-data
const importCards = async () => {
    const rows = await queryDB('SELECT COUNT(*) AS total FROM cards');
    if (rows[0].total > 0) return;

    console.log('Importing Riftbound card database...');
    const text = await fs.readFile(path.join(__dirname, 'data', 'riftbound-cards.json'), 'utf8');
    const data = JSON.parse(text);

    for (const s of data.sets) {
        await queryDB(mysql.format(
            'INSERT INTO card_sets (id, name, card_count) VALUES (?, ?, ?)',
            [s.id, s.name, s.known_printings]
        ));
    }

    // JSON 1 ใบ -> 1 แถว
    const values = [];
    for (let i = 0; i < data.cards.length; i++) {
        const c = data.cards[i];
        const variant = [];
        if (c.printing.alternate_art) variant.push('Alt Art');
        if (c.printing.overnumbered) variant.push('Overnumbered');
        if (c.printing.signature) variant.push('Signature');

        values.push([
            c.public_code,
            c.display_name,
            c.set.id,
            c.set.name,
            c.collector_number,
            c.type,
            c.supertype,
            c.rarity,
            c.domains.join(' / '),          // "Fury / Mind"
            c.attributes.energy,
            c.attributes.might,
            c.attributes.power,
            variant.length ? variant.join(', ') : 'Standard',
            (c.image.artists || []).join(', '),
            c.image.url,
            c.text ? c.text.plain : null
        ]);
    }

    // INSERT ทีละ 200 แถว (VALUES ? + array ซ้อน array)
    for (let i = 0; i < values.length; i += 200) {
        await queryDB(mysql.format(
            `INSERT INTO cards (card_code, name, set_id, set_name, collector_number, type, supertype, rarity,
                domain, energy, might, power, variant, artist, image, description) VALUES ?`,
            [values.slice(i, i + 200)]
        ));
    }
    console.log(`Imported ${values.length} cards from ${data.sets.length} sets`);
};

// หาการ์ดจากรหัส เช่น "OGN-035/298"
const findCardByCode = async (code) => {
    const rows = await queryDB(mysql.format('SELECT * FROM cards WHERE card_code = ? LIMIT 1', [code]));
    return rows[0];
};

// ข้อมูลตัวอย่าง (ครั้งแรกครั้งเดียว)
const seedData = async () => {
    const rows = await queryDB('SELECT COUNT(*) AS total FROM users');
    if (rows[0].total > 0) return;

    console.log('Seeding sample data...');
    const pw = hashPassword('123456');

    // id: 1 admin, 2 jmes_tcg, 3 FreljordVault, 4 DemaciaCardShop, 5 demo_buyer
    const users = [
        ['admin', 'admin@riftplace.test', 'admin', 'Riftplace Admin', 1, 'pic/Logos/Rift3_2.png'],
        ['jmes_tcg', 'jmes@riftplace.test', 'member', 'Jmes TCG', 1, 'pic/chat/chat1.jpg'],
        ['FreljordVault', 'freljord@riftplace.test', 'member', 'Freljord Vault', 1, 'pic/chat/chat2.jpg'],
        ['DemaciaCardShop', 'demacia@riftplace.test', 'member', 'Demacia Card Shop', 0, 'pic/chat/chat3.jpg'],
        ['demo_buyer', 'buyer@riftplace.test', 'member', 'Demo Buyer', 0, 'pic/chat/chat4.jpg']
    ];
    for (const u of users) {
        await queryDB(mysql.format(
            `INSERT INTO users (username, email, password, role, display_name, verified, avatar,
                addr_name, addr_phone, addr_detail, addr_district, addr_province, addr_zipcode)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, '0812345678', '126 Pracha Uthit Rd.', 'Thung Khru', 'Bangkok', '10140')`,
            [u[0], u[1], pw, u[2], u[3], u[4], u[5], u[3]]
        ));
    }

    // [seller_id, รหัสการ์ด, รูปจริง, condition, price, quantity, status]
    const listings = [
        [4, 'OGN-035/298', 'pic/cards/card1.png', 'Near Mint', 60, 1, 'approved'],   // 1 Vayne - Hunter
        [3, 'OGN-202/298', null, 'Mint', 30, 1, 'approved'],                         // 2 Jinx - Rebel
        [2, 'OGN-037/298', 'pic/cards/card3.png', 'Near Mint', 360, 1, 'approved'],  // 3 Immortal Phoenix
        [2, 'OGN-030/298', 'pic/cards/card4.png', 'Played', 20, 2, 'approved'],      // 4 Jinx - Demolitionist
        [4, 'OGN-036/298', 'pic/cards/card5.png', 'Near Mint', 15, 4, 'approved'],   // 5 Vi - Destructive
        [3, 'OGN-031/298', 'pic/cards/card6.png', 'Mint', 45, 2, 'approved'],        // 6 Raging Firebrand
        [2, 'OGN-041/298', 'pic/cards/card7.png', 'Near Mint', 85, 1, 'approved'],   // 7 Volibear - Furious
        [3, 'OGN-039/298', 'pic/cards/card8.png', 'Near Mint', 25, 3, 'approved'],   // 8 Kai'Sa - Survivor
        [2, 'OGN-202a/298', null, 'Near Mint', 120, 1, 'waiting'],                   // 9 Jinx - Rebel (Showcase)
        [2, 'OGN-041a/298', null, 'Played', 250, 1, 'waiting']                       // 10 Volibear (Showcase)
    ];
    for (const l of listings) {
        const c = await findCardByCode(l[1]);
        await queryDB(mysql.format(
            `INSERT INTO listings (seller_id, card_id, card_code, card_name, type, domain, rarity, card_condition, set_name,
                price, quantity, image, photo, description, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [l[0], c.id, c.card_code, c.name, c.type, c.domain, c.rarity, l[3], c.set_name,
                l[4], l[5], c.image, l[2], 'Sleeved right after pull. Ships with top loader.', l[6]]
        ));
    }

    // order ที่เสร็จแล้ว (ให้มีราคาตลาด + รีวิว): [buyer, seller, listing_id, price, rating, comment]
    const pastOrders = [
        [5, 2, 3, 340, 5, 'Fast shipping, card was mint!'],
        [5, 3, 2, 28, 4, 'Good seller, well packed.'],
        [5, 4, 1, 55, 3, 'OK but shipping took a while.']
    ];
    for (const o of pastOrders) {
        const fee = Math.round(o[3] * 0.03 * 100) / 100;
        const result = await queryDB(mysql.format(
            `INSERT INTO orders (buyer_id, seller_id, total, fee, status, tracking_no, ship_name, ship_phone, ship_address)
             VALUES (?, ?, ?, ?, 'completed', 'TH0123456789A', 'Demo Buyer', '0812345678', '126 Pracha Uthit Rd. Thung Khru Bangkok 10140')`,
            [o[0], o[1], o[3], fee]
        ));
        await queryDB(mysql.format(
            `INSERT INTO order_items (order_id, listing_id, card_name, image, price, quantity)
             SELECT ?, id, card_name, image, ?, 1 FROM listings WHERE id = ?`,
            [result.insertId, o[3], o[2]]
        ));
        await queryDB(mysql.format(
            'INSERT INTO reviews (order_id, reviewer_id, seller_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
            [result.insertId, o[0], o[1], o[4], o[5]]
        ));
    }

    const messages = [
        [5, 3, 'Hi! Is Jinx - Rebel still available?'],
        [3, 5, 'Yes, near mint condition, sleeved right after pull.'],
        [5, 3, 'Can you ship it with a protective top loader?'],
        [3, 5, 'Sure, comes with sleeve and top loader.']
    ];
    for (const m of messages) {
        await queryDB(mysql.format('INSERT INTO messages (sender_id, receiver_id, body) VALUES (?, ?, ?)', m));
    }

    await queryDB(mysql.format(
        'INSERT INTO posts (user_id, body, image) VALUES (?, ?, ?), (?, ?, ?)',
        [2, 'Noxus aggro tip: run 3x Immortal Phoenix and keep one spell to protect it on turn 6. Works great in the current meta!', 'pic/cards/card3.png',
            3, 'Freljord ramp deck list: Volibear + Raging Firebrand core. Anyone tried it at locals?', 'pic/cards/card7.png']
    ));
    await queryDB('INSERT INTO post_likes (post_id, user_id) VALUES (1, 3), (1, 5), (2, 2)');
    await queryDB(mysql.format(
        'INSERT INTO post_comments (post_id, user_id, body) VALUES (?, ?, ?)',
        [1, 5, 'Thanks! Going to try this weekend.']
    ));

    console.log('Sample data ready (all test accounts use password 123456)');
};

module.exports = { mysql, queryDB, hashPassword, setupDatabase };
