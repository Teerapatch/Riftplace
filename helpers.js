// ฟังก์ชันที่หลาย route ใช้ร่วมกัน
const fs = require('fs/promises');
const path = require('path');

const FEE_RATE = 0.03; // ค่าธรรมเนียม 3% หักจากผู้ขาย

// ต้องล็อกอิน
const requireLogin = (req, res, next) => {
    if (req.session.user) return next();
    res.status(401).json({ ok: false, message: 'Please log in first.' });
};

// ต้องเป็น admin
const requireAdmin = (req, res, next) => {
    if (req.session.user && req.session.user.role === 'admin') return next();
    res.status(403).json({ ok: false, message: 'Admin only.' });
};

// รูป base64 -> ไฟล์ใน public/uploads (fs week 9) คืนค่า "uploads/xxx.png"
const saveImage = async (dataUrl) => {
    if (!dataUrl) return null;

    // แยกนามสกุล + ข้อมูลรูป และรับเฉพาะไฟล์รูป
    const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/.exec(dataUrl);
    if (!match) throw new Error('Only PNG, JPG, WEBP or GIF images are allowed.');

    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 5 * 1024 * 1024) throw new Error('Image must be smaller than 5 MB.');

    const fileName = `${Date.now()}-${Math.floor(Math.random() * 100000)}.${ext}`;
    await fs.writeFile(path.join(__dirname, 'public', 'uploads', fileName), buffer);
    return 'uploads/' + fileName;
};

// ปัดเงิน 2 ตำแหน่ง
const roundMoney = (n) => Math.round(Number(n) * 100) / 100;

// array จากหน้าเว็บ -> array ตัวเลข (ไม่ใช่ array = [])
const toNumberList = (list) => {
    const numbers = [];
    if (!Array.isArray(list)) return numbers;
    for (let i = 0; i < list.length; i++) {
        numbers.push(Number(list[i]));
    }
    return numbers;
};

// แถวจาก DB -> array ของค่าใน field เดียว เช่น getField(orders, 'id') = [1, 2, 3]
const getField = (rows, field) => {
    const values = [];
    for (let i = 0; i < rows.length; i++) {
        values.push(rows[i][field]);
    }
    return values;
};

module.exports = { FEE_RATE, requireLogin, requireAdmin, saveImage, roundMoney, toNumberList, getField };
