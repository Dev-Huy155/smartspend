// Xác thực bằng JWT (NFR-03), phân quyền theo vai trò (BR-12) và xử lý lỗi chung
const jwt = require('jsonwebtoken');
const { getPool } = require('../db');
const { AppError, fromDatabaseError } = require('../util/errors');
const { JWT_SECRET } = require('../services/authService');

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new AppError(401, 'Vui lòng đăng nhập.'));

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch (_) {
    return next(new AppError(401, 'Phiên đăng nhập đã hết hạn (30 phút). Vui lòng đăng nhập lại.'));
  }

  try {
    // Kiểm tra trạng thái ở mỗi yêu cầu để tài khoản bị khóa có hiệu lực ngay
    const { rows } = await getPool().query('SELECT status, role FROM users WHERE user_id = $1', [payload.sub]);
    if (!rows[0] || rows[0].status !== 'ACTIVE') {
      return next(new AppError(403, 'Tài khoản không hoạt động. Vui lòng liên hệ quản trị viên.'));
    }
    req.user = { id: payload.sub, role: rows[0].role };
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'ADMIN') {
    return next(new AppError(403, 'Chỉ quản trị viên được truy cập chức năng này.'));
  }
  return next();
}

// Bọc các hàm async của Express 4 để lỗi được chuyển tới errorHandler
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  // Lỗi JSON gửi lên không đúng định dạng
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Dữ liệu gửi lên không đúng định dạng JSON.' });
  }
  const e = fromDatabaseError(err);
  const status = e.status || 500;
  if (status >= 500) {
    console.error(err);
    return res.status(500).json({ error: 'Lỗi hệ thống, vui lòng thử lại sau.' });
  }
  return res.status(status).json({ error: e.message });
}

module.exports = { requireAuth, requireAdmin, wrap, errorHandler };
