// หน้า login.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    document.getElementById('loginForm').addEventListener('submit', login);
    // ล็อกอินอยู่แล้ว -> ออกจากหน้านี้
    loadMe().then((user) => {
        if (user) location.href = nextPage();
    });
};

// กลับไปหน้า ?next= (เฉพาะไฟล์ .html ในเว็บเรา)
function nextPage() {
    const next = getParam('next');
    return next && /^[a-z_]+\.html/.test(next) ? next : 'marketplace.html';
}

const login = async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button[type="submit"]');
    const result = await withLoading(button, 'Signing in...', () => api('/api/login', {
        username: document.getElementById('username').value.trim(),
        password: document.getElementById('password').value
    }));

    if (result.ok) {
        showToast(result.message, 'success');
        setTimeout(() => location.href = nextPage(), 500);
    } else {
        document.getElementById('loginError').textContent = result.message;
        markInvalid(document.getElementById('username'));
        markInvalid(document.getElementById('password'));
    }
};
