// หน้า register.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    document.getElementById('registerForm').addEventListener('submit', register);
    loadMe();
};

const register = async (event) => {
    event.preventDefault();
    const errorText = document.getElementById('registerError');
    const password = document.getElementById('password').value;

    if (password !== document.getElementById('confirmPassword').value) {
        errorText.textContent = 'Passwords do not match.';
        markInvalid(document.getElementById('confirmPassword'));
        return;
    }

    const button = event.target.querySelector('button[type="submit"]');
    const result = await withLoading(button, 'Creating account...', () => api('/api/register', {
        username: document.getElementById('username').value.trim(),
        email: document.getElementById('email').value.trim(),
        password: password
    }));

    if (result.ok) {
        showToast(result.message, 'success');
        setTimeout(() => location.href = 'profile.html', 600);
    } else {
        errorText.textContent = result.message;
        if (/username|email/i.test(result.message)) {
            markInvalid(document.getElementById('username'));
            markInvalid(document.getElementById('email'));
        }
        if (/password/i.test(result.message)) markInvalid(document.getElementById('password'));
    }
};
