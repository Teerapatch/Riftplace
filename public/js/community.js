// หน้า community.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    document.getElementById('postForm').addEventListener('submit', onPostFormSubmit);
    loadMe();
    loadPosts();
};

const loadPosts = async () => {
    const result = await api('/api/posts');
    const posts = result.posts || [];
    const list = document.getElementById('feedList');
    if (posts.length === 0) {
        list.innerHTML = '<p class="empty-state">No posts yet. Be the first!</p>';
        return;
    }
    let html = '';
    for (let i = 0; i < posts.length; i++) {
        const p = posts[i];
        html += `
        <article class="feed-post">
            <div class="feed-author">
                <img src="${escapeHtml(p.avatar || 'pic/Logos/people.png')}" alt="">
                <div>
                    <a href="profile.html?id=${p.user_id}">${escapeHtml(p.username)}</a> ${verifiedBadge(p.verified)}
                    <div class="muted-text">${formatDate(p.created_at)}</div>
                </div>
            </div>
            <div class="feed-body">${escapeHtml(p.body)}</div>
            ${p.image ? `<img src="${escapeHtml(p.image)}" alt="" class="feed-image">` : ''}
            <div class="feed-actions">
                <button type="button" class="like-btn ${p.liked ? 'liked' : ''}" data-count="${p.like_count}" onclick="toggleLike(${p.id}, this)">♥ ${p.like_count}</button>
                <span class="muted-text">${p.comments.length} comment(s)</span>
            </div>
            ${commentsHtml(p.comments)}
            <form class="feed-comment-form" onsubmit="addComment(event, ${p.id})">
                <input type="text" placeholder="Write a comment..." required maxlength="500">
                <button type="submit" class="btn-buy btn-small">Send</button>
            </form>
        </article>`;
    }
    list.innerHTML = html;
};

function commentsHtml(comments) {
    let html = '';
    for (let i = 0; i < comments.length; i++) {
        const c = comments[i];
        html += `<div class="feed-comment"><b>${escapeHtml(c.username)}</b> ${escapeHtml(c.body)}</div>`;
    }
    return html;
}

function needLogin() {
    if (currentUser) return false;
    location.href = 'login.html?next=community.html';
    return true;
}

// ไลก์: เปลี่ยนปุ่มก่อน ถ้า server ไม่สำเร็จค่อยโหลดใหม่
const toggleLike = async (postId, button) => {
    if (needLogin()) return;
    const liked = button.classList.toggle('liked');
    const count = Number(button.dataset.count) + (liked ? 1 : -1);
    button.dataset.count = count;
    button.textContent = '♥ ' + count;

    const result = await api('/api/posts/like', { postId: postId });
    if (!result.ok) {
        toastResult(result);
        loadPosts();
    }
};

const addComment = async (event, postId) => {
    event.preventDefault();
    if (needLogin()) return;
    const input = event.target.querySelector('input');
    const button = event.target.querySelector('button');
    const result = await withLoading(button, '...', () => api('/api/posts/comment', { postId: postId, body: input.value }));
    if (!toastResult(result, 'Comment added.')) return;
    loadPosts();
};

const onPostFormSubmit = async (event) => {
    event.preventDefault();
    if (needLogin()) return;
    const button = event.target.querySelector('button[type="submit"]');
    const image = await fileToBase64(document.getElementById('postImage').files[0]);
    const result = await withLoading(button, 'Posting...', () => api('/api/posts', {
        body: document.getElementById('postBody').value,
        image: image
    }));
    if (!toastResult(result, 'Your post is live!')) return;
    event.target.reset();
    loadPosts();
};
