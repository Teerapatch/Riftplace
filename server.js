// จุดเริ่มต้น server (Express + Socket.io + MySQL)
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const bodyParser = require('body-parser');
const session = require('express-session');
const { setupDatabase } = require('./db');

const hostname = 'localhost';
const port = 3000;

const app = express();
const server = http.createServer(app);   // Express + Socket.io ใช้ server เดียวกัน
const io = new Server(server);

// Session (week 12)
const sessionMiddleware = session({
    secret: 'riftplace-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 1000 * 60 * 60 * 24, // 1 วัน
        httpOnly: true
    }
});

app.use(sessionMiddleware);
app.use(bodyParser.json({ limit: '10mb' }));   // 10mb เพราะรูปส่งมาเป็น base64
app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.static('public'));

// สำคัญ: ให้ Socket.io อ่าน session เดียวกับ Express -> รู้ว่าใครส่งข้อความ
io.engine.use(sessionMiddleware);

// route แยกไฟล์ตามระบบ
require('./routes/auth')(app);
require('./routes/listings')(app);
require('./routes/cart')(app);
require('./routes/orders')(app);
require('./routes/users')(app);
require('./routes/chat')(app, io);
require('./routes/admin')(app);
require('./routes/community')(app);

// error ที่หลุดมา -> ตอบเป็น JSON
app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ ok: false, message: err.message || 'Server error' });
});

setupDatabase()
    .then(() => {
        server.listen(port, hostname, () => {
            console.log(`Server running at http://${hostname}:${port}/`);
        });
    })
    .catch((err) => {
        console.error('Cannot connect to MySQL. Please start MySQL in XAMPP first.');
        console.error(err.message);
        process.exit(1);
    });
