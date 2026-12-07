// หน้า cards.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    // ค้นหาเมื่อหยุดพิมพ์ 300ms / Enter = ค้นทันที
    const searchInput = document.getElementById('searchInput');
    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadCards(1), 300);
    });
    searchInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        clearTimeout(searchTimer);
        loadCards(1);
    });
    document.querySelectorAll('.filter-select').forEach((s) => s.addEventListener('change', () => loadCards(1)));
    loadMe();
    loadSets();
    renderDomainChips();
    loadCards(1);
};

let currentPage = 1;
let cards = [];   // การ์ดหน้าปัจจุบัน (ใช้ใน popup)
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
    loadCards(1);
}

// ปุ่ม Domain (กดซ้ำ = ยกเลิก)
function renderDomainChips() {
    document.getElementById('domainChips').innerHTML = domainChipsHtml(filters.domain, 'chooseDomain');
}

function chooseDomain(domain) {
    filters.domain = filters.domain === domain ? '' : domain;
    renderDomainChips();
    loadCards(1);
}

const loadCards = async (page) => {
    currentPage = page || 1;
    const params = new URLSearchParams({
        q: document.getElementById('searchInput').value.trim(),
        set: filters.set,
        domain: filters.domain,
        type: document.getElementById('typeFilter').value,
        energy: document.getElementById('energyFilter').value,
        rarity: document.getElementById('rarityFilter').value,
        page: currentPage
    });
    const grid = document.getElementById('cardDbGrid');
    setBusy(grid, true);
    const result = await api('/api/cards?' + params.toString());
    setBusy(grid, false);
    cards = result.cards || [];
    document.getElementById('resultsCount').textContent =
        `${result.total || 0} card(s) · Page ${result.page || 1} of ${result.pages || 1}`;
    renderPagination(result.page || 1, result.pages || 1);

    if (cards.length === 0) {
        grid.innerHTML = '<p class="empty-state">No cards match your filters.</p>';
        return;
    }
    // ตาราง: รูป ชื่อ รหัส rarity ราคา (รายละเอียดอยู่ใน popup)
    let html = '';
    for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        html += `
        <article class="card-db-item" onclick="openCardDetail(${i})">
            <img src="${escapeHtml(cardImage(c.image, 240))}" alt="${escapeHtml(c.name)}" loading="lazy"
                onerror="this.src='pic/Logos/card.png'">
            <h3>${escapeHtml(c.name)}</h3>
            <div class="card-db-meta">${escapeHtml(c.card_code)}</div>
            <div class="card-db-bottom">
                ${rarityPill(c.rarity)}
                <span class="card-db-price">${c.market_price ? money(c.market_price) : '—'}</span>
            </div>
        </article>`;
    }
    grid.innerHTML = html;
};

// popup รายละเอียดการ์ด
function openCardDetail(index) {
    const c = cards[index];
    document.getElementById('detailRarity').innerHTML = rarityPill(c.rarity);
    document.getElementById('detailName').textContent = c.name;
    document.getElementById('detailType').textContent = [c.supertype, c.type].filter(Boolean).join(' ');
    document.getElementById('detailImage').src = cardImage(c.image, 450);
    document.getElementById('detailImage').alt = c.name;
    document.getElementById('detailCode').textContent = c.card_code;
    document.getElementById('detailSet').textContent = `${c.set_name} (${c.set_id})`;
    document.getElementById('detailVariant').textContent = c.variant || 'Standard';
    document.getElementById('detailDomain').innerHTML = domainTags(c.domain) || '-';
    document.getElementById('detailStats').textContent =
        `${c.energy !== null ? c.energy : '-'} / ${c.might !== null ? c.might : '-'}`;
    document.getElementById('detailArtist').textContent = c.artist || '-';
    document.getElementById('detailText').textContent = cleanCardText(c.description) || 'No card text.';
    document.getElementById('detailMarket').textContent = c.market_price ? money(c.market_price) : 'No sales yet';
    document.getElementById('detailSold').textContent = c.sold_count;
    document.getElementById('detailForSale').innerHTML = c.listing_count > 0
        ? `<a class="btn-buy btn-anchor card-detail-buy" href="marketplace.html?q=${encodeURIComponent(c.card_code)}">
               ${c.listing_count} for sale from ${money(c.lowest_price)}</a>`
        : '<p class="muted-text">Not for sale right now.</p>';
    openModal('cardDetailModal');
}

// ปุ่มเลขหน้า (±3 จากหน้าปัจจุบัน)
function renderPagination(page, pages) {
    let html = '';
    if (page > 1) html += `<button type="button" class="page-btn" onclick="loadCards(${page - 1})">&lt; Prev</button>`;
    const from = Math.max(1, page - 3);
    const to = Math.min(pages, page + 3);
    for (let i = from; i <= to; i++) {
        html += `<button type="button" class="page-btn ${i === page ? 'active' : ''}" onclick="loadCards(${i})">${i}</button>`;
    }
    if (page < pages) html += `<button type="button" class="page-btn" onclick="loadCards(${page + 1})">Next &gt;</button>`;
    document.getElementById('pagination').innerHTML = html;
}
