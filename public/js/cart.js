// หน้า cart.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    requireLogin().then((user) => {
        if (!user) return;
        document.getElementById('shipToText').textContent = user.addr_detail
            ? `Ship to: ${user.addr_name}, ${user.addr_detail}, ${user.addr_district || ''} ${user.addr_province} ${user.addr_zipcode}`
            : 'No shipping address yet — please add it in Profile before buying.';
        loadCart();
    });
};

let cartItems = [];

const loadCart = async () => {
    const result = await api('/api/cart');
    cartItems = result.items || [];
    renderCart();
};

function renderCart() {
    const list = document.getElementById('cartList');
    document.getElementById('cartHeading').textContent = `Cart (${cartItems.length})`;

    if (cartItems.length === 0) {
        list.innerHTML = '<p class="empty-state">Your cart is empty. <a href="marketplace.html">Browse the marketplace</a></p>';
        updateCartSummary();
        return;
    }

    let html = '';
    for (let i = 0; i < cartItems.length; i++) {
        const item = cartItems[i];
        const available = item.status === 'approved' && item.stock >= item.quantity;
        html += `
        <div class="cart-item-row" data-id="${item.id}">
            <label class="cart-checkbox-wrap">
                <input type="checkbox" class="cart-item-checkbox" value="${item.id}" ${available ? 'checked' : 'disabled'}
                    onchange="updateCartSummary()">
            </label>
            <article class="order-history-card post-approve-item cart-card-box">
                <img src="${escapeHtml(cardImage(item.image, 200))}" alt="${escapeHtml(item.card_name)}" class="order-card-thumb">
                <div class="order-card-info">
                    <h4 class="order-card-title">${escapeHtml(item.card_name)} <span class="cart-qty-text">x${item.quantity}</span></h4>
                    <p class="order-card-subtext">${escapeHtml(item.card_condition)} · seller
                        <a href="profile.html?id=${item.seller_id}">${escapeHtml(item.seller_name)}</a></p>
                    ${available ? '' : '<p class="order-card-subtext text-danger">Not available anymore</p>'}
                </div>
                <div class="cart-item-right">
                    <span class="cart-item-price">${money(item.price * item.quantity)}</span>
                    <button type="button" class="btn-deny-post btn-cart-remove" onclick="removeItems([${item.id}])">Remove</button>
                </div>
            </article>
        </div>`;
    }
    list.innerHTML = html;
    updateCartSummary();
}

function getSelectedIds() {
    const boxes = document.querySelectorAll('.cart-item-checkbox:checked');
    const ids = [];
    for (let i = 0; i < boxes.length; i++) {
        ids.push(Number(boxes[i].value));
    }
    return ids;
}

function updateCartSummary() {
    const ids = getSelectedIds();
    let qty = 0;
    let total = 0;
    cartItems.filter((i) => ids.includes(i.id)).forEach((i) => {
        qty += i.quantity;
        total += i.price * i.quantity;
    });
    document.getElementById('cartSumLabel').textContent = `sum (${qty})`;
    document.getElementById('cartSumPrice').textContent = money(total);
    document.getElementById('cartBuyBtn').disabled = qty === 0;
}

function toggleSelectAll() {
    const boxes = Array.from(document.querySelectorAll('.cart-item-checkbox:not(:disabled)'));
    const allChecked = boxes.every((cb) => cb.checked);
    boxes.forEach((cb) => cb.checked = !allChecked);
    updateCartSummary();
}

// ลบ: fade-out แล้วโหลดใหม่
const removeItems = async (ids) => {
    ids.forEach((id) => {
        const row = document.querySelector(`.cart-item-row[data-id="${id}"]`);
        if (row) row.classList.add('fade-out');
    });
    const result = await api('/api/cart/remove', { ids: ids });
    toastResult(result, `Removed ${ids.length} item(s) from cart.`);
    setTimeout(async () => {
        await loadCart();
        loadMe();
    }, 300);
};

function removeSelectedItems() {
    const ids = getSelectedIds();
    if (ids.length) removeItems(ids);
}

// BUY -> สร้าง order -> ไปหน้า Orders จ่ายเงิน
const handleBuyClick = async () => {
    const ids = getSelectedIds();
    if (ids.length === 0) return;

    const button = document.getElementById('cartBuyBtn');
    const result = await withLoading(button, 'Placing...', () => api('/api/checkout', { cartItemIds: ids }));
    if (result.ok) {
        location.href = 'orders.html?new=1';
    } else if (result.needAddress) {
        showToast(result.message, 'error');
        setTimeout(() => location.href = 'profile.html#address', 1500);
    } else {
        toastResult(result);
        loadCart();
    }
};
