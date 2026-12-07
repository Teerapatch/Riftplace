// หน้า chat.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    document.getElementById('chatComposerForm').addEventListener('submit', onChatComposerFormSubmit);
    document.getElementById('chatSearchInput').addEventListener('input', renderThreads);
    requireLogin().then((user) => {
        if (!user) return;

        // เชื่อม Socket.io (cookie session ส่งไปเอง server จึงรู้ว่าเราเป็นใคร)
        socket = io();

        // สถานะ Live / Offline
        const liveStatus = document.getElementById('liveStatus');
        socket.on('connect', () => {
            liveStatus.textContent = 'Live';
            liveStatus.classList.remove('offline');
        });
        socket.on('disconnect', () => {
            liveStatus.textContent = 'Offline';
            liveStatus.classList.add('offline');
            showToast('Chat disconnected. Reconnecting...', 'error');
        });

        // ข้อความใหม่ (ของเราเองหรืออีกฝ่าย)
        socket.on('new_message', (msg) => {
            const otherId = msg.sender_id === currentUser.id ? msg.receiver_id : msg.sender_id;
            if (activeUser && otherId === activeUser.id) appendMessage(msg);
            else if (msg.sender_id !== currentUser.id) showToast(`New message from ${msg.sender_name}`, 'info');
            loadThreads();
        });

        const withId = Number(getParam('with'));
        if (withId && withId !== user.id) openChat(withId);
        else loadThreads();
    });
};

let socket = null;
let threads = [];
let activeUser = null;   // คนที่คุยอยู่

// รายชื่อแชท
const loadThreads = async () => {
    const result = await api('/api/chat/threads');
    threads = result.threads || [];

    // คนใหม่ที่ยังไม่เคยคุย -> ใส่ไว้บนสุด
    if (activeUser && !threads.find((t) => t.id === activeUser.id)) {
        threads.unshift({ id: activeUser.id, username: activeUser.username, avatar: activeUser.avatar, last_message: '' });
    }
    renderThreads();
};

function renderThreads() {
    const q = document.getElementById('chatSearchInput').value.trim().toLowerCase();
    const list = document.getElementById('chatThreadList');
    const shown = threads.filter((t) => !q || t.username.toLowerCase().includes(q));

    if (shown.length === 0) {
        list.innerHTML = '<p class="muted-text chat-empty">No chats yet.</p>';
        return;
    }
    let html = '';
    for (let i = 0; i < shown.length; i++) {
        const t = shown[i];
        html += `
        <button type="button" class="chat-thread-item ${activeUser && activeUser.id === t.id ? 'active' : ''}"
            onclick="openChat(${t.id})">
            <img src="${escapeHtml(t.avatar || 'pic/Logos/people.png')}" alt="" class="chat-avatar">
            <div class="chat-thread-meta">
                <div class="chat-thread-name">${escapeHtml(t.username)} ${verifiedBadge(t.verified)}</div>
                <div class="chat-thread-preview">${t.last_sender === currentUser.id ? 'You: ' : ''}${escapeHtml(t.last_message || 'Start chatting')}</div>
            </div>
        </button>`;
    }
    list.innerHTML = html;
}

// เปิดแชท + โหลดประวัติ
const openChat = async (userId) => {
    const profile = await api('/api/users/' + userId);
    if (!profile.ok) return;
    activeUser = profile.user;

    document.getElementById('activeChatName').textContent = activeUser.username;
    document.getElementById('activeChatAvatar').src = activeUser.avatar || 'pic/Logos/people.png';
    document.getElementById('activeChatStatus').innerHTML =
        `<a href="profile.html?id=${activeUser.id}">View shop</a> ${verifiedBadge(activeUser.verified)}`;
    document.getElementById('chatMessageInput').disabled = false;
    document.getElementById('chatSendBtn').disabled = false;
    history.replaceState(null, '', 'chat.html?with=' + userId);

    const result = await api('/api/chat/messages/' + userId);
    const area = document.getElementById('chatMessagesArea');
    area.innerHTML = '';
    (result.messages || []).forEach(appendMessage);
    if (!result.messages || result.messages.length === 0) {
        area.innerHTML = '<p class="chat-empty">Say hi to start the conversation!</p>';
    }
    await loadThreads();
    document.getElementById('chatMessageInput').focus();
};

// เพิ่ม 1 ข้อความ (คนเดิมส่งติดกัน = กลุ่มเดียวกัน)
function appendMessage(msg) {
    const area = document.getElementById('chatMessagesArea');
    const empty = area.querySelector('.chat-empty');
    if (empty) empty.remove();

    const isMine = msg.sender_id === currentUser.id;
    const lastGroup = area.lastElementChild;
    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    bubble.textContent = msg.body;
    bubble.title = formatDate(msg.created_at);

    const sameSide = lastGroup && lastGroup.classList.contains(isMine ? 'outgoing' : 'incoming');
    if (sameSide) {
        lastGroup.querySelector('.chat-bubbles-stack').appendChild(bubble);
    } else {
        const group = document.createElement('div');
        group.className = 'chat-message-group ' + (isMine ? 'outgoing' : 'incoming');
        if (!isMine) {
            const avatar = document.createElement('img');
            avatar.src = activeUser.avatar || 'pic/Logos/people.png';
            avatar.className = 'chat-msg-avatar';
            avatar.alt = '';
            group.appendChild(avatar);
        }
        const stack = document.createElement('div');
        stack.className = 'chat-bubbles-stack';
        stack.appendChild(bubble);
        group.appendChild(stack);
        area.appendChild(group);
    }
    area.scrollTop = area.scrollHeight;
}

// ส่งข้อความ
const onChatComposerFormSubmit = (event) => {
    event.preventDefault();
    const input = document.getElementById('chatMessageInput');
    const text = input.value.trim();
    if (!text || !activeUser) return;

    if (!socket.connected) {
        showToast('Chat is offline. Please wait while we reconnect.', 'error');
        return;
    }
    socket.emit('send_message', { to: activeUser.id, body: text });
    input.value = '';
};
