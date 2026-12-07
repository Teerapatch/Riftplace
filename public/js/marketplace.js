// หน้า marketplace.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    document.getElementById('reportForm').addEventListener('submit', onReportFormSubmit);
    // ค้นหาเมื่อหยุดพิมพ์ 300ms / Enter = ค้นทันที
    const searchInput = document.getElementById('searchInput');
    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadListings(1), 300);
    });
    searchInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        clearTimeout(searchTimer);
        loadListings(1);
    });
    document.querySelectorAll('.filter-select').forEach((select) => {
        select.addEventListener('change', () => loadListings(1));
    });
    // มาจากหน้า Cards (?q=)
    if (getParam('q')) searchInput.value = getParam('q');
    loadMe();
    loadSets();
    renderDomainChips();
    loadListings(1);
};

let listings = [];
let selectedListing = null;
let currentPage = 1;
let searchTimer = null;
let allSets = [];
const filters = { set: '', domain: '' };   // แท็บ Set + ปุ่ม Domain

// แท็บ Set (setTabsHtml ใน common.js)
const loadSets = async () => {
    const result = await api('/api/sets');
    allSets = result.sets || [];
    renderSetTabs();
};

function renderSetTabs() {
    document.getElementById('setTabs').innerHTML = setTabsHtml(allSets, filters.set, 'chooseSet');
}

function chooseSet(setId) {
    filters.set = setId;
    renderSetTabs();
    loadListings(1);
}

// ปุ่ม Domain (กดซ้ำ = ยกเลิก)
function renderDomainChips() {
    document.getElementById('domainChips').innerHTML = domainChipsHtml(filters.domain, 'chooseDomain');
}

function chooseDomain(domain) {
    filters.domain = filters.domain === domain ? '' : domain;
    renderDomainChips();
    loadListings(1);
}

// โหลดการ์ดตามตัวกรอง
const loadListings = async (page) => {
    currentPage = page || 1;
    const params = new URLSearchParams({
        q: document.getElementById('searchInput').value.trim(),
        set: filters.set,
        domain: filters.domain,
        type: document.getElementById('typeFilter').value,
        rarity: document.getElementById('gradeFilter').value,
        condition: document.getElementById('conditionFilter').value,
        price: document.getElementById('priceFilter').value,     // "100-500"
        sort: document.getElementById('sortFilter').value,
        page: currentPage
    });

    const grid = document.getElementById('cardGrid');
    setBusy(grid, true);
    const result = await api('/api/listings?' + params.toString());
    setBusy(grid, false);
    if (!result.ok) return toastResult(result);

    listings = result.listings;
    renderCards();
    renderPagination(result.page, result.pages);
    document.getElementById('resultsCount').textContent =
        `Total ${result.total} listing(s) · Page ${result.page} of ${result.pages}`;
    showFilterState();
};

function renderCards() {
    const grid = document.getElementById('cardGrid');
    if (listings.length === 0) {
        grid.innerHTML = '<p class="empty-state">No cards found. Try other filters.</p>';
        return;
    }

    let html = '';
    for (let i = 0; i < listings.length; i++) {
        html += productCardHtml(listings[i], {
            onclick: `openCardPreview(${i})`,
            showSeller: true,
            footerRight: `<span class="stock-pill">x${listings[i].quantity}</span>`
        });
    }
    grid.innerHTML = html;
}

function renderPagination(page, pages) {
    let html = '';
    for (let i = 1; i <= pages; i++) {
        html += `<button type="button" class="page-btn ${i === page ? 'active' : ''}" onclick="loadListings(${i})">${i}</button>`;
    }
    if (page < pages) {
        html += `<button type="button" class="page-btn" onclick="loadListings(${page + 1})">Next &gt;</button>`;
    }
    document.getElementById('pagination').innerHTML = html;
}

function showFilterState() {
    const active = [];
    const q = document.getElementById('searchInput').value.trim();
    if (q) active.push(`"${q}"`);
    const set = allSets.find((s) => s.id === filters.set);
    if (set) active.push(set.name);
    if (filters.domain) active.push(filters.domain);
    ['typeFilter', 'gradeFilter', 'conditionFilter'].forEach((id) => {
        const select = document.getElementById(id);
        if (select.value) active.push(select.options[select.selectedIndex].text);
    });
    document.getElementById('filterFeedback').textContent = active.length ? `Filter selected: ${active.join(' · ')}` : '';
}

function openCardPreview(index) {
    const l = listings[index];
    selectedListing = l;

    document.getElementById('modalTitle').textContent = l.card_name;
    document.getElementById('modalType').textContent = [l.type, l.variant].filter(Boolean).join(' · ');
    document.getElementById('modalImage').src = cardImage(l.image, 600);
    document.getElementById('modalCode').textContent = l.card_code || '-';
    document.getElementById('modalDomain').innerHTML = domainTags(l.domain) || '-';
    document.getElementById('modalPhotoWrap').hidden = !l.photo;
    if (l.photo) {
        document.getElementById('modalPhoto').src = l.photo;
        document.getElementById('modalPhotoLink').href = l.photo;
    }
    document.getElementById('modalSeller').textContent = l.seller_name;
    document.getElementById('modalSeller').href = 'profile.html?id=' + l.seller_id;
    document.getElementById('modalSellerBadge').innerHTML = verifiedBadge(l.seller_verified);
    document.getElementById('modalRating').innerHTML = l.seller_rating
        ? `<span class="rating-stars">${stars(l.seller_rating)}</span> ${l.seller_rating}` : 'No reviews yet';
    document.getElementById('modalCondition').textContent = l.card_condition;
    document.getElementById('modalSet').textContent = l.set_name || '-';
    document.getElementById('modalStock').textContent = 'x' + l.quantity;
    document.getElementById('modalDescription').textContent = l.description || '';
    document.getElementById('modalPrice').textContent = money(l.price);
    document.getElementById('modalQty').value = 1;
    document.getElementById('modalQty').max = l.quantity;
    document.getElementById('modalChatBtn').href = 'chat.html?with=' + l.seller_id;

    const badge = document.getElementById('modalBadge');
    badge.textContent = l.rarity;
    badge.className = rarityClass(l.rarity);

    openModal('cardModal');
}

const addToCart = async () => {
    if (!currentUser) {
        location.href = 'login.html?next=marketplace.html';
        return;
    }
    const button = document.getElementById('addToCartBtn');
    const result = await withLoading(button, 'Adding...', () => api('/api/cart/add', {
        listingId: selectedListing.id,
        quantity: Number(document.getElementById('modalQty').value) || 1
    }));

    // ไม่สำเร็จ -> popup ค้างไว้ให้แก้จำนวน
    if (!toastResult(result)) {
        markInvalid(document.getElementById('modalQty'));
        return;
    }
    closeModalById('cardModal');
    loadMe(); // อัปเดตตัวเลขตะกร้า
};

function openReport() {
    if (!currentUser) {
        location.href = 'login.html?next=marketplace.html';
        return;
    }
    closeModalById('cardModal');
    document.getElementById('reportReason').value = '';
    openModal('reportModal');
}

const onReportFormSubmit = async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    const result = await withLoading(button, 'Sending...', () => api('/api/reports', {
        listingId: selectedListing.id,
        targetUserId: selectedListing.seller_id,
        reason: document.getElementById('reportReason').value
    }));
    if (toastResult(result, 'Report sent. Admin will check this listing.')) closeModalById('reportModal');
};
