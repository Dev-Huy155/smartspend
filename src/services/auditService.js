// Nhật ký hệ thống (FR-19, BR-11): ghi lại đăng nhập và thay đổi dữ liệu quan trọng
const { getPool } = require('../db');

async function audit(userId, action, detail, pool = getPool()) {
  try {
    await pool.query(
      'INSERT INTO audit_logs (user_id, action, detail) VALUES ($1, $2, $3)',
      [userId, action, String(detail || '').slice(0, 255)]
    );
  } catch (err) {
    // Nhật ký không được làm hỏng thao tác chính
    console.error('Ghi nhật ký thất bại:', err.message);
  }
}

module.exports = { audit };
