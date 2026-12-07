// หน้า orders.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    document.getElementById('shipForm').addEventListener('submit', onShipFormSubmit);
    document.getElementById('disputeForm').addEventListener('submit', onDisputeFormSubmit);
    document.getElementById('reviewForm').addEventListener('submit', onReviewFormSubmit);
    document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            currentRole = btn.dataset.role;
            loadOrders();
        });
    });
    requireLogin().then((user) => {
        if (!user) return;
        if (getParam('role') === 'seller') document.querySelector('.tab-btn[data-role="seller"]').click();
        if (getParam('new')) showPopup('ORDER PLACED', 'Please press "Pay" to send your payment to escrow.', 'pic/Logos/package.png');
        refresh();
    });
};

let currentRole = 'buyer';
let orders = [];
let selectedOrderId = null;

const STEPS = [
    ['pending_payment', 'Waiting payment'],
    ['paid', 'Paid · Waiting ship'],
    ['shipped', 'Shipped'],
    ['received', 'Received · Checking'],
    ['completed', 'Completed']
];
const STATUS_TEXT = {
    pending_payment: ['WAITING PAYMENT', 'warn'],
    paid: ['PAID · WAITING SELLER TO SHIP', 'warn'],
    shipped: ['SHIPPED', ''],
    received: ['RECEIVED · CHECKING', ''],
    completed: ['COMPLETED', 'good'],
    disputed: ['DISPUTED · ADMIN REVIEWING', 'bad'],
    refunded: ['REFUNDED', 'bad'],
    cancelled: ['CANCELLED', 'bad']
};

function stepsHtml(status) {
    // หาว่าสถานะนี้อยู่ขั้นไหน (ไม่เจอ = disputed / refunded / cancelled -> ไม่แสดงแถบขั้นตอน)
    let index = -1;
    for (let i = 0; i < STEPS.length; i++) {
        if (STEPS[i][0] === status) index = i;
    }
    if (index === -1) return '';

    let html = '<div class="order-steps">';
    for (let i = 0; i < STEPS.length; i++) {
        html += `<div class="order-step ${i <= index ? 'done' : ''}">${STEPS[i][1]}</div>`;
    }
    return html + '</div>';
}

// รูป + ชื่อการ์ดในออเดอร์
function orderItemsHtml(items) {
    let html = '';
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        html += `
                <div class="order-item-line">
                    <img src="${escapeHtml(cardImage(item.image, 200))}" alt="${escapeHtml(item.card_name)}">
                    <div><b>${escapeHtml(item.card_name)}</b><br><span class="muted-text">${money(item.price)} × ${item.quantity}</span></div>
                </div>`;
    }
    return html;
}

// ปุ่มตาม role + status
function actionsHtml(o) {
    const buttons = [];
    const isBuyer = currentRole === 'buyer';
    const partnerId = isBuyer ? o.seller_id : o.buyer_id;

    if (isBuyer) {
        if (o.status === 'pending_payment') {
            buttons.push(`<button type="button" class="btn-deny-post btn-small" onclick="orderAction(this, 'cancel', ${o.id}, 'Cancel this order?')">Cancel</button>`);
            buttons.push(`<button type="button" class="btn-approve-post btn-small" onclick="orderAction(this, 'pay', ${o.id}, 'Pay ${money(o.total)} from your wallet?')">Pay ${money(o.total)}</button>`);
        }
        if (o.status === 'shipped') {
            buttons.push(`<button type="button" class="btn-approve-post btn-small" onclick="orderAction(this, 'receive', ${o.id})">I received it</button>`);
        }
        if (o.status === 'received' || o.status === 'shipped') {
            buttons.push(`<button type="button" class="btn-approve-post btn-small" onclick="orderAction(this, 'accept', ${o.id}, 'Accept the card and release payment to the seller? This cannot be undone.')">Accept card</button>`);
        }
        if (['paid', 'shipped', 'received'].includes(o.status)) {
            buttons.push(`<button type="button" class="btn-deny-post btn-small" onclick="openDispute(${o.id})">Report problem</button>`);
        }
        if (o.status === 'completed' && !o.review_id) {
            buttons.push(`<button type="button" class="btn-approve-post btn-small" onclick="openReview(${o.id})">Review seller</button>`);
        }
    } else if (o.status === 'paid') {
        buttons.push(`<button type="button" class="btn-approve-post btn-small" onclick="openShip(${o.id})">Ship now</button>`);
    }

    buttons.unshift(`<a class="btn-deny-post btn-small btn-anchor"
        href="chat.html?with=${partnerId}">Chat</a>`);
    return buttons.join('');
}

function noteHtml(o) {
    const notes = [];
    if (o.tracking_no) {
        notes.push(`Tracking: <a href="https://track.thailandpost.co.th/?trackNumber=${encodeURIComponent(o.tracking_no)}"
            target="_blank" rel="noopener noreferrer">${escapeHtml(o.tracking_no)}</a>`);
    }
    if (currentRole === 'seller') {
        notes.push(`Ship to: ${escapeHtml(o.ship_name)} (${escapeHtml(o.ship_phone)}) ${escapeHtml(o.ship_address)}`);
        notes.push(`You will receive ${money(o.total - o.fee)} after the buyer accepts (fee ${money(o.fee)}).`);
    }
    if (['paid', 'shipped', 'received'].includes(o.status) && currentRole === 'buyer') {
        notes.push('Your payment is held safely by Riftplace until you accept the card.');
    }
    if (o.dispute_reason) notes.push('Problem reported: ' + escapeHtml(o.dispute_reason));
    if (o.dispute_note) notes.push('Admin: ' + escapeHtml(o.dispute_note));
    return notes.length ? `<div class="order-note">${notes.join('<br>')}</div>` : '';
}

const loadOrders = async () => {
    const list = document.getElementById('orderList');
    setBusy(list, true);
    const result = await api('/api/orders?role=' + currentRole);
    setBusy(list, false);
    orders = result.orders || [];

    if (orders.length === 0) {
        list.innerHTML = `<p class="empty-state">No ${currentRole === 'buyer' ? 'purchases' : 'sales'} yet.</p>`;
        return;
    }

    let html = '';
    for (let i = 0; i < orders.length; i++) {
        const o = orders[i];
        const status = STATUS_TEXT[o.status] || [o.status, ''];
        const who = currentRole === 'buyer'
            ? `Seller: <a href="profile.html?id=${o.seller_id}">${escapeHtml(o.seller_name)}</a>`
            : `Buyer: ${escapeHtml(o.buyer_name)}`;
        html += `
        <div class="order-box">
            <div class="order-box-top">
                <div><strong>Order #${o.id}</strong> <span class="muted-text">· ${formatDate(o.created_at)} · ${who}</span></div>
                <span class="order-status-tag ${status[1]}">${status[0]}</span>
            </div>
            ${orderItemsHtml(o.items)}
            ${stepsHtml(o.status)}
            ${noteHtml(o)}
            <div class="order-box-top">
                <span class="card-price">Total ${money(o.total)}</span>
                <div class="order-actions">${actionsHtml(o)}</div>
            </div>
        </div>`;
    }
    list.innerHTML = html;
};

// pay / cancel / receive / accept (เรื่องเงิน = popup, อื่น ๆ = toast)
const ACTION_TEXT = {
    pay: ['Paying...', 'PAID'],
    cancel: ['Cancelling...', 'CANCELLED'],
    receive: ['Saving...', 'RECEIVED'],
    accept: ['Releasing...', 'COMPLETED']
};

const orderAction = async (button, action, orderId, confirmText) => {
    if (confirmText && !confirm(confirmText)) return;
    const text = ACTION_TEXT[action];
    const result = await withLoading(button, text[0], () => api('/api/orders/' + action, { orderId: orderId }));
    if (action === 'pay' || action === 'accept') showResult(result, text[1]);
    else toastResult(result);
    refresh();
};

function openShip(orderId) {
    selectedOrderId = orderId;
    const o = orders.find((item) => item.id === orderId);
    document.getElementById('shipToText').textContent = `SHIP TO: ${o.ship_name} · ${o.ship_address}`;
    document.getElementById('trackingInput').value = '';
    openModal('shipModal');
}

function openDispute(orderId) {
    selectedOrderId = orderId;
    document.getElementById('disputeForm').reset();
    openModal('disputeModal');
}

function openReview(orderId) {
    selectedOrderId = orderId;
    const o = orders.find((item) => item.id === orderId);
    document.getElementById('reviewSellerName').textContent = o.seller_name;
    document.getElementById('reviewForm').reset();
    openModal('reviewModal');
}

const onShipFormSubmit = async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    const result = await withLoading(button, 'Saving...', () => api('/api/orders/ship', {
        orderId: selectedOrderId,
        trackingNo: document.getElementById('trackingInput').value
    }));
    if (!toastResult(result, 'Marked as shipped. The buyer can now track the parcel.')) {
        markInvalid(document.getElementById('trackingInput'));
        return;
    }
    closeModalById('shipModal');
    loadOrders();
};

const onDisputeFormSubmit = async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    const image = await fileToBase64(document.getElementById('disputeImage').files[0]);
    const result = await withLoading(button, 'Sending...', () => api('/api/orders/dispute', {
        orderId: selectedOrderId,
        reason: document.getElementById('disputeReason').value,
        image: image
    }));
    if (!result.ok) return toastResult(result);
    closeModalById('disputeModal');
    showResult(result, 'REPORT SENT');
    loadOrders();
};

const onReviewFormSubmit = async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    const result = await withLoading(button, 'Submitting...', () => api('/api/orders/review', {
        orderId: selectedOrderId,
        rating: document.getElementById('reviewRating').value,
        comment: document.getElementById('reviewComment').value
    }));
    if (!toastResult(result)) return;
    closeModalById('reviewModal');
    loadOrders();
};

async function refresh() {
    const user = await loadMe();
    if (user) document.getElementById('walletAmount').textContent = money(user.balance);
    loadOrders();
}
