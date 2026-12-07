// ฟังก์ชันที่ทุกหน้าใช้ร่วมกัน
let currentUser = null;

// fetch (week 10): มี data = POST JSON, ไม่มี = GET
async function api(url, data) {
    const options = {
        method: data ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include'   // ส่ง cookie session ไปด้วย
    };
    if (data) options.body = JSON.stringify(data);

    try {
        const response = await fetch(url, options);
        return await response.json();
    } catch (err) {
        return { ok: false, message: 'Cannot connect to server.' };
    }
}

// สำคัญ: ใช้กับทุกค่าจากผู้ใช้ที่ใส่ innerHTML (กัน XSS)
function escapeHtml(text) {
    return String(text == null ? '' : text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function money(n) {
    return '฿' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function formatDate(value) {
    const d = new Date(value);
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' +
        d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

// รูปจาก Riot CDN ขอขนาดเล็กได้ (&w=300&fm=webp)
function cardImage(url, width) {
    if (!url) return 'pic/Logos/card.png';
    if (url.startsWith('https://cmsassets.rgpub.io/')) {
        return url + (url.includes('?') ? '&' : '?') + 'w=' + (width || 300) + '&fm=webp';
    }
    return url;
}

// สีอยู่ใน style.css (.domain-fury, ...)
const DOMAINS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order', 'Colorless'];

// "Fury / Mind" -> ป้าย 2 อัน
function domainTags(domain) {
    if (!domain) return '';
    const names = domain.split(' / ');
    let html = '';
    for (let i = 0; i < names.length; i++) {
        const d = names[i];
        html += `<span class="domain-tag domain-${escapeHtml(d.toLowerCase())}">${escapeHtml(d)}</span>`;
    }
    return html;
}

// แท็บ Set (Marketplace / Cards / Trade), fnName = ฟังก์ชันที่เรียกตอนกด
function setTabsHtml(sets, activeId, fnName) {
    const all = [{ id: '', name: 'All Sets' }].concat(sets);
    let html = '';
    for (let i = 0; i < all.length; i++) {
        const s = all[i];
        html += `
        <button type="button" class="set-tab ${s.id === activeId ? 'active' : ''}" onclick="${fnName}('${escapeHtml(s.id)}')">
            ${escapeHtml(s.name)}${s.id ? ` <small>${escapeHtml(s.id)}</small>` : ''}
        </button>`;
    }
    return html;
}

// ปุ่ม Domain
function domainChipsHtml(activeDomain, fnName) {
    let html = '';
    for (let i = 0; i < DOMAINS.length; i++) {
        const d = DOMAINS[i];
        html += `
        <button type="button" class="domain-chip domain-${d.toLowerCase()} ${activeDomain === d ? 'active' : ''}"
            onclick="${fnName}('${d}')">${d}</button>`;
    }
    return html;
}

// :rb_energy_1: -> [1]
function cleanCardText(text) {
    return String(text || '')
        .replace(/:rb_energy_(\d+):/g, '[$1]')
        .replace(/:rb_rune_(\w+):/g, (m, r) => `[${r.charAt(0).toUpperCase() + r.slice(1)}]`)
        .replace(/:rb_(\w+):/g, (m, r) => `[${r}]`);
}

// ป้าย rarity
function rarityClass(rarity) {
    const r = String(rarity || '').toLowerCase();
    const known = ['common', 'uncommon', 'rare', 'epic', 'showcase'];
    return 'rarity-pill rarity-' + (known.includes(r) ? r : 'common');
}

function rarityPill(rarity) {
    return rarity ? `<span class="${rarityClass(rarity)}">${escapeHtml(rarity)}</span>` : '';
}

// การ์ด 1 ใบ (Marketplace / Trade / Profile / Home)
// options: onclick, showSeller, footerRight
function productCardHtml(l, options) {
    const seller = options.showSeller
        ? `<span class="card-seller-line">by ${escapeHtml(l.seller_name)} ${verifiedBadge(l.seller_verified)}</span>` : '';
    return `
        <article class="product-card" onclick="${options.onclick}">
            <div class="card-art-frame">
                <div class="card-art-placeholder">
                    <img src="${escapeHtml(cardImage(l.image))}" alt="${escapeHtml(l.card_name)}" class="card-img"
                        loading="lazy" onerror="this.src='pic/Logos/card.png'">
                </div>
            </div>
            <div class="card-details">
                <div class="card-meta-row">${rarityPill(l.rarity)}<span>${domainTags(l.domain)}</span></div>
                <h3 class="card-title" title="${escapeHtml(l.card_name)}">${escapeHtml(l.card_name)}</h3>
                <p class="card-code-line">${escapeHtml(l.card_code || '')} · ${escapeHtml(l.set_name || '')}</p>
                <p class="card-sub-line"><span class="condition-pill">${escapeHtml(l.card_condition)}</span>${seller}</p>
                <div class="card-footer">
                    <span class="card-price">${money(l.price)}</span>
                    ${options.footerRight || ''}
                </div>
            </div>
        </article>`;
}

function stars(rating) {
    const n = Math.round(Number(rating) || 0);
    return '★'.repeat(n) + '☆'.repeat(5 - n);
}

function verifiedBadge(verified) {
    return verified ? '<span class="verified-badge" title="Verified Seller">✔ Verified</span>' : '';
}

// ไฟล์รูป -> base64 (ส่งไปกับ JSON)
function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

// ?id=3 -> getParam('id') = "3"
function getParam(name) {
    return new URLSearchParams(location.search).get(name);
}

// ใครล็อกอิน + อัปเดต header
async function loadMe() {
    const result = await api('/api/me');
    currentUser = result.user || null;
    updateHeader(result.cartCount || 0);
    return currentUser;
}

// ไม่ได้ล็อกอิน -> ไปหน้า login
async function requireLogin() {
    const user = await loadMe();
    if (!user) {
        const next = location.pathname.split('/').pop() + location.search;
        location.href = 'login.html?next=' + encodeURIComponent(next);
    }
    return user;
}

function updateHeader(cartCount) {
    const profileBtn = document.querySelector('.cygames-id-btn');
    const headerRight = document.querySelector('.header-right');
    const navList = document.querySelector('header nav ul');

    // ไฮไลต์เมนู
    const page = location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('header nav a').forEach((a) => {
        if (a.getAttribute('href') === page) a.classList.add('nav-active');
    });

    if (!profileBtn || !headerRight) return;

    if (currentUser) {
        profileBtn.textContent = currentUser.username;
        profileBtn.href = 'profile.html';

        if (!document.getElementById('logoutBtn')) {
            const logoutBtn = document.createElement('button');
            logoutBtn.id = 'logoutBtn';
            logoutBtn.type = 'button';
            logoutBtn.className = 'header-logout-btn';
            logoutBtn.textContent = 'Logout';
            logoutBtn.addEventListener('click', logout);
            headerRight.appendChild(logoutBtn);
        }

        if (currentUser.role === 'admin' && navList && !document.getElementById('adminNavLink')) {
            const li = document.createElement('li');
            li.innerHTML = '<a id="adminNavLink" href="post_approve.html">Admin</a>';
            navList.appendChild(li);
            if (page === 'post_approve.html') li.querySelector('a').classList.add('nav-active');
        }
    } else {
        profileBtn.textContent = 'Login';
        profileBtn.href = 'login.html';
    }

    // ตัวเลขตะกร้า
    const cartLink = document.querySelector('.header-right a[href="cart.html"]');
    if (cartLink) {
        let badge = cartLink.querySelector('.cart-count-badge');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'cart-count-badge';
            cartLink.appendChild(badge);
        }
        badge.textContent = cartCount;
        badge.hidden = cartCount === 0;   // 0 = ซ่อน
    }
}

async function logout() {
    await api('/api/logout', {});
    location.href = 'index.html';
}

// Popup ใหญ่ (สร้างครั้งแรกครั้งเดียว)
function showPopup(title, text, icon) {
    let modal = document.getElementById('commonPopup');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'commonPopup';
        modal.className = 'modal-backdrop';
        modal.innerHTML = `
            <div class="support-popup-box">
                <button type="button" class="support-popup-close" aria-label="Close">&times;</button>
                <img id="commonPopupIcon" src="pic/Logos/Rift3_2.png" alt="" class="support-popup-icon">
                <h2 class="support-popup-title" id="commonPopupTitle"></h2>
                <p class="support-popup-subtitle" id="commonPopupText"></p>
                <button type="button" class="btn-support-popup-ok">OK</button>
            </div>`;
        document.body.appendChild(modal);
        const close = () => modal.classList.remove('open');
        modal.querySelector('.support-popup-close').addEventListener('click', close);
        modal.querySelector('.btn-support-popup-ok').addEventListener('click', close);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    }
    document.getElementById('commonPopupTitle').textContent = title;
    document.getElementById('commonPopupText').textContent = text || '';
    document.getElementById('commonPopupIcon').src = icon || 'pic/Logos/Rift3_2.png';
    modal.classList.add('open');
}

// ผลจาก API -> popup
function showResult(result, successTitle) {
    if (result.ok) showPopup(successTitle || 'DONE', result.message || '');
    else showPopup('OOPS', result.message || 'Something went wrong.', 'pic/Logos/support.png');
}

// เปิด/ปิด modal
function openModal(id) {
    document.getElementById(id).classList.add('open');
}

function closeModalById(id) {
    document.getElementById(id).classList.remove('open');
}

// คลิกพื้นหลัง = ปิด modal
document.addEventListener('click', (e) => {
    if (e.target.classList && e.target.classList.contains('modal-backdrop') && e.target.id !== 'commonPopup') {
        e.target.classList.remove('open');
    }
});

// ================= Feedback =================

// Toast มุมขวาล่าง หายเองใน 3 วิ, type: success | error | info
function showToast(message, type) {
    let box = document.getElementById('toastBox');
    if (!box) {
        box = document.createElement('div');
        box.id = 'toastBox';
        box.className = 'toast-box';
        document.body.appendChild(box);
    }
    const icons = { success: '✔', error: '✖', info: 'ℹ' };
    const toast = document.createElement('div');
    toast.className = 'toast toast-' + (type || 'info');
    toast.innerHTML = `<span class="toast-icon">${icons[type] || icons.info}</span><span></span>`;
    toast.lastElementChild.textContent = message;
    box.appendChild(toast);

    setTimeout(() => toast.classList.add('hide'), 2800);
    setTimeout(() => toast.remove(), 3200);
}

// ผลจาก API -> toast (คืนค่า ok)
function toastResult(result, successText) {
    if (result.ok) showToast(successText || result.message || 'Done', 'success');
    else showToast(result.message || 'Something went wrong.', 'error');
    return result.ok;
}

// ปิดปุ่มระหว่างรอ (กันกดซ้ำ) แล้วคืนค่าเดิม
async function withLoading(button, loadingText, task) {
    if (!button) return task();
    const oldHtml = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-loading');
    button.textContent = loadingText;
    try {
        return await task();
    } finally {
        button.disabled = false;
        button.classList.remove('is-loading');
        button.innerHTML = oldHtml;
    }
}

// จางลงระหว่างโหลด
function setBusy(element, busy) {
    if (element) element.classList.toggle('is-busy', busy);
}

// กรอบแดงจนกว่าจะพิมพ์ใหม่
function markInvalid(input) {
    input.classList.add('input-error');
    input.addEventListener('input', () => input.classList.remove('input-error'), { once: true });
}
