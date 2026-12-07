// หน้า profile.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    document.getElementById('profileForm').addEventListener('submit', onProfileFormSubmit);
    document.getElementById('addressForm').addEventListener('submit', onAddressFormSubmit);
    document.getElementById('topupForm').addEventListener('submit', onTopupFormSubmit);
    document.getElementById('reportForm').addEventListener('submit', onReportFormSubmit);
    init();
};

let profileId = null;

// หัวโปรไฟล์ + รีวิว
const loadPublicProfile = async (id) => {
    const result = await api('/api/users/' + id);
    if (!result.ok) {
        document.querySelector('main').innerHTML = '<p class="empty-state">User not found.</p>';
        return;
    }
    const u = result.user;
    document.getElementById('profileAvatar').src = u.avatar || 'pic/Logos/people.png';
    document.getElementById('profileName').textContent = u.display_name || u.username;
    document.getElementById('profileVerified').innerHTML = verifiedBadge(u.verified);
    document.getElementById('profileUsername').textContent = u.username;
    document.getElementById('profileSince').textContent = new Date(u.created_at).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
    document.getElementById('profileStars').textContent = u.rating ? stars(u.rating) : '';
    document.getElementById('profileRatingText').textContent = u.rating
        ? `${u.rating} / 5 (${u.review_count} reviews)` : 'No reviews yet';
    document.getElementById('profileSold').textContent = u.sold_count + ' order(s)';

    const contact = document.getElementById('profileContact');
    if (u.contact && /^https?:\/\//.test(u.contact)) {
        contact.innerHTML = `<a class="profile-info-link" href="${escapeHtml(u.contact)}" target="_blank" rel="noopener noreferrer">${escapeHtml(u.contact)}</a>`;
    } else {
        contact.textContent = u.contact || '-';
    }

    document.getElementById('reviewHeading').textContent = `Shop Reviews (${result.reviews.length})`;
    let html = '';
    for (let i = 0; i < result.reviews.length; i++) {
        const r = result.reviews[i];
        html += `
            <div class="review-item">
                <span class="rating-stars">${stars(r.rating)}</span> <b>${escapeHtml(r.reviewer_name)}</b>
                <span class="muted-text">· ${formatDate(r.created_at)}</span>
                <div>${escapeHtml(r.comment || '')}</div>
            </div>`;
    }
    document.getElementById('reviewList').innerHTML = html || '<p class="empty-state">No reviews yet.</p>';
};

// ฟอร์มของเจ้าของบัญชี
function fillOwnForms(user) {
    document.getElementById('profileEmail').textContent = user.email;
    document.getElementById('profilePhone').textContent = user.phone || '-';
    document.getElementById('walletAmount').textContent = money(user.balance);

    document.getElementById('editDisplayName').value = user.display_name || '';
    document.getElementById('editPhone').value = user.phone || '';
    document.getElementById('editContact').value = user.contact || '';

    document.getElementById('addrDisplayName').value = user.addr_name || '';
    document.getElementById('addrPhone').value = user.addr_phone || '';
    document.getElementById('addrDetail').value = user.addr_detail || '';
    document.getElementById('addrDistrict').value = user.addr_district || '';
    document.getElementById('addrProvince').value = user.addr_province || '';
    document.getElementById('addrZipcode').value = user.addr_zipcode || '';
}

// การ์ดที่ร้านนี้ขาย
const loadShopListings = async (id) => {
    const result = await api('/api/listings?seller=' + id);
    const listings = result.listings || [];
    let html = '';
    for (let i = 0; i < listings.length; i++) {
        const l = listings[i];
        html += productCardHtml(l, {
            onclick: `location.href='marketplace.html?q=${encodeURIComponent(l.card_code)}'`,
            footerRight: `<span class="stock-pill">x${l.quantity}</span>`
        });
    }
    document.getElementById('shopListings').innerHTML = html || '<p class="empty-state">No cards for sale right now.</p>';
};

const onProfileFormSubmit = async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    const avatar = await fileToBase64(document.getElementById('editAvatar').files[0]);
    const result = await withLoading(button, 'Saving...', () => api('/api/profile', {
        displayName: document.getElementById('editDisplayName').value.trim(),
        phone: document.getElementById('editPhone').value.trim(),
        contact: document.getElementById('editContact').value.trim(),
        avatar: avatar
    }));
    if (toastResult(result)) init();
};

const onAddressFormSubmit = async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    const result = await withLoading(button, 'Saving...', () => api('/api/profile/address', {
        name: document.getElementById('addrDisplayName').value.trim(),
        phone: document.getElementById('addrPhone').value.trim(),
        detail: document.getElementById('addrDetail').value.trim(),
        district: document.getElementById('addrDistrict').value.trim(),
        province: document.getElementById('addrProvince').value.trim(),
        zipcode: document.getElementById('addrZipcode').value.trim()
    }));
    if (result.ok) showToast('Address saved. You can now check out from your cart.', 'success');
    else {
        toastResult(result);
        markInvalid(document.getElementById('addrZipcode'));
    }
};

const onTopupFormSubmit = async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    const result = await withLoading(button, 'Adding...', () =>
        api('/api/wallet/topup', { amount: document.getElementById('topupAmount').value }));
    if (!toastResult(result)) return markInvalid(document.getElementById('topupAmount'));
    event.target.reset();
    init();
};

const onReportFormSubmit = async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    const result = await withLoading(button, 'Sending...', () => api('/api/reports', {
        targetUserId: profileId,
        reason: 'Shop report: ' + document.getElementById('reportReason').value
    }));
    if (toastResult(result, 'Report sent. Admin will check this shop.')) closeModalById('reportModal');
};

// ?id=3 = ร้านคนอื่น, ไม่มี id = ของตัวเอง
async function init() {
    const me = await loadMe();
    const paramId = getParam('id');
    const isOwn = !paramId || (me && Number(paramId) === me.id);

    if (isOwn && !me) {
        location.href = 'login.html?next=profile.html';
        return;
    }

    profileId = isOwn ? me.id : Number(paramId);
    document.querySelectorAll('.own-only').forEach((el) => el.hidden = !isOwn);
    document.querySelectorAll('.other-only').forEach((el) => el.hidden = isOwn);

    if (isOwn) {
        fillOwnForms(me);
    } else {
        document.getElementById('pageTitle').textContent = 'Shop';
        document.getElementById('pageSubtitle').textContent = 'SELLER PROFILE & REVIEWS.';
        document.getElementById('chatWithBtn').href = 'chat.html?with=' + profileId;
        loadShopListings(profileId);
    }
    loadPublicProfile(profileId);
}
