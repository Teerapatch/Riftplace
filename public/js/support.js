// หน้า support.html
// เริ่มเมื่อหน้าโหลดเสร็จ
window.onload = () => {
    document.getElementById('supportForm').addEventListener('submit', onSupportFormSubmit);
    loadMe();
};

// ส่งข้อความถึงแอดมิน (ตาราง reports)
const onSupportFormSubmit = async (event) => {
    event.preventDefault();
    if (!currentUser) {
        location.href = 'login.html?next=support.html';
        return;
    }
    const button = event.target.querySelector('button[type="submit"]');
    const result = await withLoading(button, 'Sending...', () => api('/api/reports', {
        reason: document.getElementById('supportMessageInput').value.trim()
    }));
    if (result.ok) {
        openModal('supportSuccessModal');
        event.target.reset();
    } else {
        toastResult(result);
    }
};
