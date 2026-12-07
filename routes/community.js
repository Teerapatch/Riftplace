// Community: โพสต์ / ไลก์ / คอมเมนต์
const { mysql, queryDB } = require('../db');
const { requireLogin, saveImage, getField } = require('../helpers');

module.exports = (app) => {

    app.get('/api/posts', async (req, res) => {
        const me = req.session.user ? req.session.user.id : 0;
        const posts = await queryDB(mysql.format(
            `SELECT p.*, u.username, u.avatar, u.verified,
                (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS like_count,
                (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id AND user_id = ?) AS liked
             FROM posts p JOIN users u ON u.id = p.user_id
             ORDER BY p.id DESC LIMIT 50`,
            [me]
        ));

        if (posts.length > 0) {
            const comments = await queryDB(mysql.format(
                `SELECT c.*, u.username FROM post_comments c JOIN users u ON u.id = c.user_id
                 WHERE c.post_id IN (?) ORDER BY c.id ASC`,
                [getField(posts, 'id')]
            ));
            for (const p of posts) p.comments = comments.filter((c) => c.post_id === p.id);
        }
        res.json({ ok: true, posts: posts });
    });

    app.post('/api/posts', requireLogin, async (req, res) => {
        const body = (req.body.body || '').trim();
        if (!body) return res.status(400).json({ ok: false, message: 'Please write something.' });

        let imagePath = null;
        try {
            imagePath = await saveImage(req.body.image);
        } catch (err) {
            return res.status(400).json({ ok: false, message: err.message });
        }

        await queryDB(mysql.format(
            'INSERT INTO posts (user_id, body, image) VALUES (?, ?, ?)', [req.session.user.id, body, imagePath]
        ));
        res.json({ ok: true, message: 'Posted!' });
    });

    // ไลก์ / เลิกไลก์
    app.post('/api/posts/like', requireLogin, async (req, res) => {
        const postId = parseInt(req.body.postId);
        const existing = await queryDB(mysql.format(
            'SELECT * FROM post_likes WHERE post_id = ? AND user_id = ?', [postId, req.session.user.id]
        ));
        if (existing.length > 0) {
            await queryDB(mysql.format('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?', [postId, req.session.user.id]));
        } else {
            await queryDB(mysql.format('INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)', [postId, req.session.user.id]));
        }
        res.json({ ok: true });
    });

    app.post('/api/posts/comment', requireLogin, async (req, res) => {
        const body = (req.body.body || '').trim();
        if (!body) return res.status(400).json({ ok: false, message: 'Comment is empty.' });

        await queryDB(mysql.format(
            'INSERT INTO post_comments (post_id, user_id, body) VALUES (?, ?, ?)', [req.body.postId, req.session.user.id, body]
        ));
        res.json({ ok: true });
    });
};
