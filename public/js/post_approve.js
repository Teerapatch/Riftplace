// หน้า post_approve.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    // สลับแท็บ
    document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            document.querySelectorAll('.admin-tab').forEach((t) => t.hidden = true);
            document.getElementById('tab-' + btn.dataset.tab).hidden = false;
            if (btn.dataset.tab === 'posts') loadPending();
            if (btn.dataset.tab === 'disputes') loadDisputes();
            if (btn.dataset.tab === 'reports') loadReports();
            if (btn.dataset.tab === 'users') loadUsers();
        });
    });
    // admin เท่านั้น
    requireLogin().then((user) => {
        if (!user) return;
        if (user.role !== 'admin') {
            document.querySelector('main').innerHTML = '<p class="empty-state">This page is for admins only.</p>';
            return;
        }
        loadPending();
    });
};

let pendingListings = [];
let selectedId = null;

// ---------- 1. Post Approve ----------
const loadPending = async () => {
    const result = await api('/api/admin/listings');
    pendingListings = result.listings || [];
    document.getElementById('postApproveHeading').textContent = `Post Approve (${pendingListings.length})`;

    const list = document.getElementById('postApproveList');
    if (pendingListings.length === 0) {
        list.innerHTML = '<p class="empty-state">No posts waiting for approval.</p>';
        return;
    }
    let html = '';
    for (let i = 0; i < pendingListings.length; i++) {
        const l = pendingListings[i];
        html += `
        <article class="order-history-card post-approve-item" data-listing-id="${l.id}" onclick="openSubmittedCardDetail(${l.id})">
            <img src="${escapeHtml(cardImage(l.image, 200))}" alt="${escapeHtml(l.card_name)}" class="order-card-thumb">
            <div class="order-card-info">
                <h4 class="order-card-title">${escapeHtml(l.card_name)}</h4>
                <p class="order-card-subtext">${money(l.price)} · ${escapeHtml(l.card_condition)} · by ${escapeHtml(l.seller_name)} ${verifiedBadge(l.seller_verified)}</p>
                <p class="order-card-subtext">Click for detail</p>
            </div>
            <div class="post-approve-actions" onclick="event.stopPropagation()">
                <button type="button" class="btn-approve-post" onclick="setListingStatus(${l.id}, 'approved', this)">Approve</button>
                <button type="button" class="btn-deny-post" onclick="setListingStatus(${l.id}, 'denied', this)">Deny</button>
            </div>
        </article>`;
    }
    list.innerHTML = html;
};

function openSubmittedCardDetail(id) {
    const l = pendingListings.find((item) => item.id === id);
    selectedId = id;
    const badge = document.getElementById('detailRarityBadge');
    badge.textContent = l.rarity;
    badge.className = rarityClass(l.rarity);
    document.getElementById('detailCardImage').src = cardImage(l.image, 600);
    document.getElementById('detailCardCode').textContent = l.card_code || '-';
    document.getElementById('detailPhotoRow').hidden = !l.photo;
    document.getElementById('detailPhoto').src = l.photo || '';
    document.getElementById('detailPhotoLink').href = l.photo || '#';
    document.getElementById('detailCardName').textContent = l.card_name;
    document.getElementById('detailCardType').innerHTML = `${escapeHtml(l.type || '-')} / ${domainTags(l.domain)}`;
    document.getElementById('detailCardCondition').textContent = l.card_condition;
    document.getElementById('detailCardSet').textContent = l.set_name || '-';
    document.getElementById('detailCardPrice').textContent = `${money(l.price)} × ${l.quantity}`;
    document.getElementById('detailCardSeller').textContent = l.seller_name;
    document.getElementById('detailCardDesc').textContent = l.description || '';
    openModal('submittedCardModal');
}

// อนุมัติ/ไม่อนุมัติ: fade-out + toast
const setListingStatus = async (id, status, button) => {
    const result = await withLoading(button, status === 'approved' ? 'Approving...' : 'Denying...',
        () => api('/api/admin/listings/status', { id: id, status: status }));
    if (!toastResult(result, status === 'approved' ? 'Approved — the card is now on the Marketplace.' : 'Listing denied.')) return;

    closeModalById('submittedCardModal');
    const row = document.querySelector(`[data-listing-id="${id}"]`);
    if (row) row.classList.add('fade-out');
    setTimeout(loadPending, 350);
};

// ---------- 2. Disputes ----------
const loadDisputes = async () => {
    const result = await api('/api/admin/disputes');
    const disputes = result.disputes || [];
    const list = document.getElementById('disputeList');
    if (disputes.length === 0) {
        list.innerHTML = '<p class="empty-state">No disputes.</p>';
        return;
    }
    let html = '';
    for (let i = 0; i < disputes.length; i++) {
        const d = disputes[i];
        html += `
        <div class="order-box">
            <div class="order-box-top">
                <strong>Order #${d.order_id} · ${money(d.total)}</strong>
                <span class="order-status-tag ${d.status === 'open' ? 'warn' : 'good'}">${d.status.toUpperCase()}</span>
            </div>
            <div class="muted-text">Buyer: <b>${escapeHtml(d.buyer_name)}</b> · Seller: <b>${escapeHtml(d.seller_name)}</b>
                · Tracking: ${escapeHtml(d.tracking_no || '-')} · ${formatDate(d.created_at)}</div>
            ${disputeItemsHtml(d.items)}
            <div class="order-note"><b>Buyer says:</b> ${escapeHtml(d.reason)}</div>
            ${d.image ? `<a href="${escapeHtml(d.image)}" target="_blank"><img src="${escapeHtml(d.image)}" alt="Evidence" class="evidence-img"></a>` : ''}
            ${d.admin_note ? `<div class="order-note"><b>Admin note:</b> ${escapeHtml(d.admin_note)}</div>` : ''}
            <div>
                <button type="button" class="btn-link" onclick="toggleChatLog(${d.id}, ${d.buyer_id}, ${d.seller_id})">View chat history</button>
                <div class="chat-log-box" id="chatLog-${d.id}" hidden></div>
            </div>
            ${d.status === 'open' ? `
            <input type="text" class="form-input" id="note-${d.id}" placeholder="Note to users (optional)">
            <div class="order-actions">
                <button type="button" class="btn-deny-post btn-small" onclick="resolveDispute(${d.id}, 'release', this)">Release to seller</button>
                <button type="button" class="btn-approve-post btn-small" onclick="resolveDispute(${d.id}, 'refund', this)">Refund buyer</button>
            </div>` : ''}
        </div>`;
    }
    list.innerHTML = html;
};

function disputeItemsHtml(items) {
    let html = '';
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        html += `<div class="order-item-line"><img src="${escapeHtml(cardImage(item.image, 200))}" alt="">
                <span>${escapeHtml(item.card_name)} × ${item.quantity}</span></div>`;
    }
    return html;
}

const toggleChatLog = async (disputeId, buyerId, sellerId) => {
    const box = document.getElementById('chatLog-' + disputeId);
    if (!box.hidden) {
        box.hidden = true;
        return;
    }
    const result = await api(`/api/admin/messages?a=${buyerId}&b=${sellerId}`);
    const messages = result.messages || [];
    let html = '';
    for (let i = 0; i < messages.length; i++) {
        const m = messages[i];
        html += `<div><b>${escapeHtml(m.sender_name)}:</b> ${escapeHtml(m.body)}
            <span class="muted-text">(${formatDate(m.created_at)})</span></div>`;
    }
    box.innerHTML = html || '<div class="muted-text">No chat between these users.</div>';
    box.hidden = false;
};

const resolveDispute = async (id, decision, button) => {
    const text = decision === 'refund' ? 'Refund the buyer?' : 'Release payment to the seller?';
    if (!confirm(text)) return;
    const result = await withLoading(button, 'Saving...', () => api('/api/admin/disputes/resolve', {
        id: id,
        decision: decision,
        note: document.getElementById('note-' + id).value.trim()
    }));
    showResult(result, 'RESOLVED');
    loadDisputes();
};

// ---------- 3. Reports ----------
const loadReports = async () => {
    const result = await api('/api/admin/reports');
    const reports = result.reports || [];
    const list = document.getElementById('reportList');
    if (reports.length === 0) {
        list.innerHTML = '<p class="empty-state">No reports.</p>';
        return;
    }
    let html = '';
    for (let i = 0; i < reports.length; i++) {
        const r = reports[i];
        html += `
        <div class="order-box">
            <div class="order-box-top">
                <strong>${r.listing_id ? 'Listing report' : 'Support message'} · from ${escapeHtml(r.reporter_name)}</strong>
                <span class="order-status-tag ${r.status === 'open' ? 'warn' : ''}">${r.status.toUpperCase()}</span>
            </div>
            ${r.card_name ? `<div class="order-item-line"><img src="${escapeHtml(cardImage(r.listing_image, 200))}" alt="">
                <span>${escapeHtml(r.card_name)} · seller <b>${escapeHtml(r.target_name || '-')}</b></span></div>` : ''}
            <div class="order-note">${escapeHtml(r.reason)}</div>
            <div class="muted-text">${formatDate(r.created_at)}</div>
            ${r.status === 'open' ? `<div class="order-actions">
                ${r.listing_id ? `<button type="button" class="btn-deny-post btn-small" onclick="removeReportedListing(${r.listing_id}, ${r.id})">Remove listing</button>` : ''}
                <button type="button" class="btn-approve-post btn-small" onclick="closeReport(${r.id}, this)">Mark as done</button>
            </div>` : ''}
        </div>`;
    }
    list.innerHTML = html;
};

const closeReport = async (id, button) => {
    const result = await withLoading(button, 'Saving...', () => api('/api/admin/reports/close', { id: id }));
    toastResult(result, 'Report marked as done.');
    loadReports();
};

const removeReportedListing = async (listingId, reportId) => {
    if (!confirm('Remove this listing from the marketplace?')) return;
    const result = await api('/api/admin/listings/status', { id: listingId, status: 'removed' });
    if (!toastResult(result, 'Listing removed from the marketplace.')) return;
    await closeReport(reportId);
};

// ---------- 4. Users ----------
const loadUsers = async () => {
    const result = await api('/api/admin/users');
    const users = result.users || [];
    let html = '';
    for (let i = 0; i < users.length; i++) {
        const u = users[i];
        html += `
        <tr>
            <td><a href="profile.html?id=${u.id}">${escapeHtml(u.username)}</a><br><span class="muted-text">${escapeHtml(u.email)}</span></td>
            <td>${escapeHtml(u.role)}</td>
            <td>${u.listing_count}</td>
            <td>${u.rating ? u.rating + ' ★' : '-'}</td>
            <td>${money(u.balance)}</td>
            <td><input type="checkbox" ${u.verified ? 'checked' : ''} onchange="setVerified(${u.id}, this.checked)"></td>
        </tr>`;
    }
    document.getElementById('userTableBody').innerHTML = html;
};

const setVerified = async (id, verified) => {
    const result = await api('/api/admin/users/verify', { id: id, verified: verified });
    toastResult(result);
    if (!result.ok) loadUsers();   // คืน checkbox ให้ตรง DB
};
