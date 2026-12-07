// ลบ database ทิ้ง: npm run reset-db แล้ว npm start (สร้างใหม่ให้เอง)
const mysql = require('mysql2');
const fs = require('fs');
const path = require('path');

const con = mysql.createConnection({ host: '127.0.0.1', user: 'root', password: '' });

con.query('DROP DATABASE IF EXISTS riftplace', (err) => {
    if (err) {
        console.error('Cannot reset database:', err.message);
        process.exit(1);
    }

    // ลบรูปที่อัปโหลด
    const uploadDir = path.join(__dirname, 'public', 'uploads');
    for (const file of fs.readdirSync(uploadDir)) {
        if (file !== '.gitkeep') fs.unlinkSync(path.join(uploadDir, file));
    }

    console.log('Database "riftplace" removed. Run "npm start" to create it again with sample data.');
    con.end();
});
