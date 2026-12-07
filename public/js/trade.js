// หน้า trade.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    document.getElementById('searchBtn').addEventListener('click', renderListings);
    document.getElementById('searchInput').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') renderListings();
    });
    document.getElementById('statusFilter').addEventListener('change', renderListings);
    document.getElementById('pickerSearch').addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadPickerCards(true), 300);
    });
    document.getElementById('pickerType').addEventListener('change', () => loadPickerCards(true));
    document.getElementById('pickerRarity').addEventListener('change', () => loadPickerCards(true));
    document.getElementById('cardPhotoInput').addEventListener('change', onCardPhotoInputChange);
    document.getElementById('stepDetails').addEventListener('submit', onStepDetailsSubmit);
    requireLogin().then((user) => {
        if (!user) return;
        loadMyListings();
        loadSetTabs();
        renderDomainChips();
    });
};

let myListings = [];
let selectedListing = null;

const STATUS_TEXT = { waiting: 'Waiting', approved: 'Approve', denied: 'Denied' };

function statusPill(l) {
    if (l.status === 'approved' && l.quantity === 0) return '<span class="status-pill status-denied">Sold out</span>';
    return `<span class="status-pill status-${l.status === 'approved' ? 'approve' : l.status}">${STATUS_TEXT[l.status]}</span>`;
}

// ================= โพสต์ขายของฉัน =================
const loadMyListings = async () => {
    const result = await api('/api/listings/mine');
    if (!result.ok) return;
    myListings = result.listings;
    renderListings();
};

// กรองฝั่งหน้าเว็บ (ข้อมูลน้อย)
function renderListings() {
    const q = document.getElementById('searchInput').value.trim().toLowerCase();
    const status = document.getElementById('statusFilter').value;
    const shown = myListings.filter((l) =>
        (!q || l.card_name.toLowerCase().includes(q) || (l.card_code || '').toLowerCase().includes(q)) &&
        (!status || l.status === status));

    document.getElementById('resultsCount').textContent = `Listed cards: ${shown.length} of ${myListings.length}`;
    document.getElementById('filterFeedback').textContent = q || status ? 'Filter applied' : '';

    const grid = document.getElementById('tradeCardGrid');
    if (shown.length === 0) {
        grid.innerHTML = '<p class="empty-state">No listings yet. Click "ADD YOUR CARD" to post one.</p>';
        return;
    }
    let html = '';
    for (let i = 0; i < shown.length; i++) {
        html += productCardHtml(shown[i], {
            onclick: `openTradeCardPreview(${shown[i].id})`,
            footerRight: statusPill(shown[i])
        });
    }
    grid.innerHTML = html;
}

function openTradeCardPreview(id) {
    const l = myListings.find((item) => item.id === id);
    selectedListing = l;
    document.getElementById('modalTitle').textContent = l.card_name;
    document.getElementById('modalType').textContent = `${l.card_code || ''} · ${l.type || ''}`;
    document.getElementById('modalImage').src = cardImage(l.image, 600);
    document.getElementById('modalCondition').textContent = l.card_condition;
    document.getElementById('modalQty').textContent = l.quantity;
    document.getElementById('modalStatus').innerHTML = statusPill(l);
    document.getElementById('modalPrice').textContent = money(l.price);
    const badge = document.getElementById('modalBadge');
    badge.textContent = l.rarity;
    badge.className = rarityClass(l.rarity);
    openModal('cardModal');
}

const deleteListing = async (event) => {
    if (!confirm(`Remove "${selectedListing.card_name}" from the marketplace?`)) return;
    const button = event.target;
    const result = await withLoading(button, 'Removing...', () => api('/api/listings/delete', { id: selectedListing.id }));
    if (!toastResult(result, `"${selectedListing.card_name}" was removed.`)) return;
    closeModalById('cardModal');
    loadMyListings();
};

// ================= ลงขาย ขั้น 1: เลือกการ์ด =================
const picker = { set: '', domain: '', page: 1, cards: [] };
let chosenCard = null;

function showStep(step) {
    const isPick = step === 'pick';
    document.getElementById('stepPick').hidden = !isPick;
    document.getElementById('stepDetails').hidden = isPick;
    document.getElementById('wizardStepBadge').textContent = isPick ? 'STEP 1 OF 2' : 'STEP 2 OF 2';
    document.getElementById('wizardTitle').textContent = isPick ? 'Choose Your Card' : 'Condition & Price';
    document.getElementById('wizardSubtitle').textContent = isPick
        ? 'PICK THE EXACT PRINTING YOU OWN' : 'TELL BUYERS ABOUT YOUR COPY';
}

function openAddCard() {
    showStep('pick');
    openModal('addCardModal');
    if (picker.cards.length === 0) loadPickerCards(true);
}

// แท็บ Set (setTabsHtml ใน common.js)
let allSets = [];

const loadSetTabs = async () => {
    const result = await api('/api/sets');
    allSets = result.sets || [];
    renderSetTabs();
};

function renderSetTabs() {
    document.getElementById('setTabs').innerHTML = setTabsHtml(allSets, picker.set, 'chooseSet');
}

function chooseSet(setId) {
    picker.set = setId;
    renderSetTabs();
    loadPickerCards(true);
}

// ปุ่ม Domain (กดซ้ำ = ยกเลิก)
function renderDomainChips() {
    document.getElementById('domainChips').innerHTML = domainChipsHtml(picker.domain, 'chooseDomain');
}

function chooseDomain(domain) {
    picker.domain = picker.domain === domain ? '' : domain;
    renderDomainChips();
    loadPickerCards(true);
}

// reset = true -> หน้า 1 ใหม่, false -> ต่อท้ายหน้าถัดไป
const loadPickerCards = async (reset) => {
    picker.page = reset ? 1 : picker.page + 1;
    const params = new URLSearchParams({
        q: document.getElementById('pickerSearch').value.trim(),
        set: picker.set,
        domain: picker.domain,
        type: document.getElementById('pickerType').value,
        rarity: document.getElementById('pickerRarity').value,
        page: picker.page
    });
    const grid = document.getElementById('pickerGrid');
    const moreBtn = document.getElementById('pickerMoreBtn');
    if (reset) setBusy(grid, true);
    else moreBtn.textContent = 'Loading...';

    const result = await api('/api/cards?' + params.toString());
    setBusy(grid, false);
    moreBtn.textContent = 'Load more cards';
    const cards = result.cards || [];
    picker.cards = reset ? cards : picker.cards.concat(cards);

    let html = '';
    for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        html += `
        <button type="button" class="picker-card" onclick="chooseCard(${c.id}, this)" title="${escapeHtml(c.name)}">
            <img src="${escapeHtml(cardImage(c.image, 240))}" alt="${escapeHtml(c.name)}" loading="lazy"
                onerror="this.src='pic/Logos/card.png'">
            <span class="picker-name">${escapeHtml(c.name)}</span>
            <span class="picker-code">${escapeHtml(c.card_code)} · ${escapeHtml(c.rarity || '')}</span>
        </button>`;
    }

    if (reset) grid.innerHTML = html || '<p class="empty-state">No cards match. Try another set or search.</p>';
    else grid.innerHTML += html;   // Load more = ต่อท้าย

    document.getElementById('pickerCount').textContent = `${result.total || 0} card(s) found · showing ${picker.cards.length}`;
    document.getElementById('pickerMoreBtn').hidden = picker.page >= (result.pages || 1);
};

// รอ 300ms หลังหยุดพิมพ์
let searchTimer = null;

// ================= ลงขาย ขั้น 2: สภาพ / ราคา / จำนวน =================
const chooseCard = async (cardId, tile) => {
    if (tile) tile.classList.add('is-picked');   // ไฮไลต์ระหว่างโหลด
    const result = await api('/api/cards/' + cardId);
    if (tile) tile.classList.remove('is-picked');
    if (!result.ok) return toastResult(result);
    chosenCard = result.card;
    const c = chosenCard;

    document.getElementById('chosenImage').src = cardImage(c.image, 500);
    document.getElementById('chosenName').textContent = c.name;
    document.getElementById('chosenCode').textContent = `${c.card_code} · ${c.set_name} · ${c.variant}`;
    document.getElementById('chosenDomain').innerHTML = domainTags(c.domain);
    const rarity = document.getElementById('chosenRarity');
    rarity.textContent = c.rarity || '-';
    rarity.className = rarityClass(c.rarity);

    const stats = [c.type, c.supertype];
    if (c.energy !== null) stats.push('Energy ' + c.energy);
    if (c.might !== null) stats.push('Might ' + c.might);
    if (c.power !== null) stats.push('Power ' + c.power);
    document.getElementById('chosenStats').textContent = stats.filter(Boolean).join(' · ');
    document.getElementById('chosenText').textContent = cleanCardText(c.description);
    document.getElementById('chosenArtist').textContent = c.artist ? 'Art: ' + c.artist : '';

    // ราคาตลาดช่วยตั้งราคา
    const market = [];
    market.push(c.market_price ? `Market price <b>${money(c.market_price)}</b> (${c.sold_count} sold)` : 'No sales yet');
    if (c.listing_count > 0) market.push(`Lowest on Riftplace <b>${money(c.lowest_price)}</b> (${c.listing_count} listing)`);
    document.getElementById('marketBox').innerHTML = market.join(' · ');
    document.getElementById('cardPriceInput').value = c.lowest_price || c.market_price || '';

    document.getElementById('addCardError').textContent = '';
    showStep('details');
};

// พรีวิวรูปจริง
const onCardPhotoInputChange = async (event) => {
    const dataUrl = await fileToBase64(event.target.files[0]);
    const preview = document.getElementById('cardPhotoPreview');
    preview.hidden = !dataUrl;
    preview.src = dataUrl || '';
    document.getElementById('cardPhotoText').textContent = dataUrl ? 'Change photo' : '+ Add photo (PNG, JPG, WEBP)';
};

function resetDetailsForm() {
    document.getElementById('stepDetails').reset();
    document.getElementById('cardPhotoPreview').hidden = true;
    document.getElementById('cardPhotoText').textContent = '+ Add photo (PNG, JPG, WEBP)';
}

const onStepDetailsSubmit = async (event) => {
    event.preventDefault();
    const button = document.getElementById('postCardBtn');
    const photo = await fileToBase64(document.getElementById('cardPhotoInput').files[0]);
    const result = await withLoading(button, 'Posting...', () => api('/api/listings', {
        cardId: chosenCard.id,
        condition: document.querySelector('input[name="condition"]:checked').value,
        price: document.getElementById('cardPriceInput').value,
        quantity: document.getElementById('cardQtyInput').value,
        description: document.getElementById('cardDescInput').value.trim(),
        photo: photo
    }));

    if (!result.ok) {
        document.getElementById('addCardError').textContent = result.message;
        if (/price/i.test(result.message)) markInvalid(document.getElementById('cardPriceInput'));
        return;
    }
    resetDetailsForm();
    closeModalById('addCardModal');
    showResult(result, 'POSTED');
    loadMyListings();
};
