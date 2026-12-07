// หน้า index.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = function () {
    // ปุ่ม Scroll Down
    const scrollBtn = document.querySelector("#scrollBtn");
    if (scrollBtn) {
        scrollBtn.addEventListener("click", function () {
            document.querySelector("#news-section").scrollIntoView({ behavior: "smooth" });
        });
    }

    loadMe();
    loadLatestListings();
};

// การ์ดล่าสุด 4 ใบ
async function loadLatestListings() {
    const grid = document.getElementById("latestGrid");
    if (!grid) return;

    const result = await api("/api/listings?page=1");
    const listings = (result.listings || []).slice(0, 4);

    if (listings.length === 0) {
        grid.innerHTML = '<p class="empty-state">No cards for sale yet.</p>';
        return;
    }

    let html = '';
    for (let i = 0; i < listings.length; i++) {
        const l = listings[i];
        html += productCardHtml(l, {
            onclick: `location.href='marketplace.html?q=${encodeURIComponent(l.card_code)}'`,
            showSeller: true,
            footerRight: `<span class="stock-pill">x${l.quantity}</span>`
        });
    }
    grid.innerHTML = html;
}
