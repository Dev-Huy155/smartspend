// ============================================================
// Xác thực: đăng ký, đăng nhập, khóa tạm, đổi mật khẩu
// Chức năng: FR-01, FR-02, FR-03 (mật khẩu). Ràng buộc: BR-09, NFR-03
// ============================================================
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getPool } = require('../db');
const { AppError, fromDatabaseError } = require('../util/errors');
const { WalletService } = require('../module1/walletCategory');
const { audit } = require('./auditService');
const { SmtpMailClient } = require('./mailer');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const TOKEN_TTL = '30m';          // NFR-03: phiên hết hạn sau 30 phút
const MAX_FAILED = 5;             // FR-02: sai 5 lần liên tiếp thì khóa
const LOCK_MINUTES = 15;          // FR-02: khóa 15 phút
const RESET_MINUTES = 30;         // mã đặt lại mật khẩu hết hạn sau 30 phút

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function validatePassword(pw) {
  // BR-09: tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số
  if (typeof pw !== 'string' || pw.length < 8 || !/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/\d/.test(pw)) {
    throw new AppError(400, 'Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số (BR-09).');
  }
}

function validateEmail(email) {
  if (typeof email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new AppError(400, 'Email không đúng định dạng.');
  }
}

function publicUser(u) {
  return { id: u.user_id, email: u.email, fullName: u.full_name, role: u.role };
}

function signToken(user) {
  return jwt.sign({ sub: user.user_id, role: user.role }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

class AuthService {
  constructor(pool = getPool(), walletService = new WalletService(pool), mailer = new SmtpMailClient()) {
    this.pool = pool;
    this.walletService = walletService;
    this.mailer = mailer;
  }

  // Luôn trả về cùng một kết quả để không tiết lộ email nào đã đăng ký
  async requestPasswordReset(email) {
    const reply = { sent: true, message: 'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.' };
    email = String(email || '').trim().toLowerCase();
    if (typeof email !== 'string' || !email) return reply;

    const { rows } = await this.pool.query(
      `SELECT user_id, email, full_name FROM users WHERE email = $1 AND status = 'ACTIVE'`,
      [email]
    );
    const u = rows[0];
    if (!u) return reply;

    const token = crypto.randomBytes(32).toString('base64url');
    await this.pool.query(
      'UPDATE password_reset_tokens SET used = TRUE WHERE user_id = $1 AND used = FALSE',
      [u.user_id]
    );
    await this.pool.query(
      `INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
       VALUES ($1, $2, now() + ($3 || ' minutes')::interval)`,
      [hashToken(token), u.user_id, RESET_MINUTES]
    );
    const link = `${APP_URL}/#reset=${token}`;
    await this.mailer.sendMail({
      to: u.email,
      subject: 'Đặt lại mật khẩu SmartSpend',
      html: `<p>Chào ${u.full_name},</p>
             <p>Nhấn vào liên kết sau để đặt lại mật khẩu. Liên kết hết hạn sau ${RESET_MINUTES} phút.</p>
             <p><a href="${link}">${link}</a></p>
             <p>Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`,
    });
    await audit(u.user_id, 'PASSWORD_RESET_REQUEST', 'Yêu cầu đặt lại mật khẩu', this.pool);
    return reply;
  }

  async resetPassword(token, newPassword) {
    validatePassword(newPassword);
    if (typeof token !== 'string' || !token) {
      throw new AppError(400, 'Liên kết đặt lại mật khẩu không hợp lệ.');
    }
    const client = await this.pool.connect();
    let userId;
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT user_id, used, (expires_at > now()) AS valid
           FROM password_reset_tokens WHERE token_hash = $1 FOR UPDATE`,
        [hashToken(token)]
      );
      const t = rows[0];
      if (!t || t.used || !t.valid) {
        throw new AppError(400, 'Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu liên kết mới.');
      }
      userId = t.user_id;
      const hash = await bcrypt.hash(newPassword, 10);
      await client.query(
        'UPDATE users SET password_hash = $1, failed_attempts = 0, locked_until = NULL WHERE user_id = $2',
        [hash, userId]
      );
      await client.query('UPDATE password_reset_tokens SET used = TRUE WHERE token_hash = $1', [hashToken(token)]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err instanceof AppError ? err : fromDatabaseError(err);
    } finally {
      client.release();
    }
    await audit(userId, 'PASSWORD_RESET', 'Đặt lại mật khẩu qua email', this.pool);
    return { reset: true };
  }

  async register({ email, password, fullName }) {
    email = String(email || '').trim().toLowerCase();
    validateEmail(email);
    validatePassword(password);
    if (!fullName || !String(fullName).trim()) throw new AppError(400, 'Vui lòng nhập họ tên.');

    const client = await this.pool.connect();
    let user;
    try {
      await client.query('BEGIN');
      const hash = await bcrypt.hash(password, 10);
      const { rows } = await client.query(
        `INSERT INTO users (email, password_hash, full_name) VALUES ($1, $2, $3) RETURNING *`,
        [email, hash, String(fullName).trim()]
      );
      user = rows[0];
      await this.walletService.seedDefaults(user.user_id, client); // Abstract Factory
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw fromDatabaseError(err);
    } finally {
      client.release();
    }
    await audit(user.user_id, 'REGISTER', 'Tạo tài khoản mới', this.pool);
    return { token: signToken(user), user: publicUser(user) };
  }

  async login({ email, password }) {
    email = String(email || '').trim().toLowerCase();
    const generic = new AppError(401, 'Email hoặc mật khẩu không đúng.');
    const { rows } = await this.pool.query(
      `SELECT *, (locked_until IS NOT NULL AND locked_until > now()) AS is_locked
         FROM users WHERE email = $1`,
      [email]
    );
    const u = rows[0];
    if (!u) throw generic;   // không tiết lộ email có tồn tại hay không
    if (u.is_locked) {
      throw new AppError(423, `Đăng nhập tạm khóa do nhập sai nhiều lần. Thử lại sau ${LOCK_MINUTES} phút.`);
    }
    if (u.status === 'LOCKED') throw new AppError(403, 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.');

    const ok = await bcrypt.compare(String(password || ''), u.password_hash);
    if (!ok) {
      const attempts = u.failed_attempts + 1;
      if (attempts >= MAX_FAILED) {
        await this.pool.query(
          `UPDATE users SET failed_attempts = 0,
                  locked_until = now() + ($1 || ' minutes')::interval
            WHERE user_id = $2`,
          [LOCK_MINUTES, u.user_id]
        );
        await audit(u.user_id, 'LOGIN_LOCKED', `Khóa ${LOCK_MINUTES} phút sau ${MAX_FAILED} lần sai`, this.pool);
      } else {
        await this.pool.query('UPDATE users SET failed_attempts = $1 WHERE user_id = $2', [attempts, u.user_id]);
        await audit(u.user_id, 'LOGIN_FAILED', `Sai mật khẩu lần ${attempts}`, this.pool);
      }
      throw generic;
    }

    await this.pool.query(
      'UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE user_id = $1',
      [u.user_id]
    );
    await audit(u.user_id, 'LOGIN', 'Đăng nhập thành công', this.pool);
    return { token: signToken(u), user: publicUser(u) };
  }

  async loginWithGoogle({ sub, email, name }) {
    if (!sub || !email) throw new AppError(400, 'Thông tin tài khoản Google không hợp lệ.');
    email = String(email).trim().toLowerCase();
    const client = await this.pool.connect();
    let user;
    try {
      await client.query('BEGIN');
      const linked = await client.query(
        'SELECT * FROM users WHERE google_subject = $1 OR email = $2',
        [sub, email]
      );
      user = linked.rows[0];
      if (user) {
        if (user.status === 'LOCKED') throw new AppError(403, 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.');
        await client.query(
          `UPDATE users SET google_subject = COALESCE(google_subject, $1),
                           auth_provider = CASE WHEN google_subject IS NULL THEN 'GOOGLE' ELSE auth_provider END
           WHERE user_id = $2`,
          [sub, user.user_id]
        );
      } else {
        const inserted = await client.query(
          `INSERT INTO users (email, full_name, auth_provider, google_subject)
           VALUES ($1, $2, 'GOOGLE', $3) RETURNING *`,
          [email, String(name || email.split('@')[0]).trim().slice(0, 100), sub]
        );
        user = inserted.rows[0];
        await this.walletService.seedDefaults(user.user_id, client);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err instanceof AppError ? err : fromDatabaseError(err);
    } finally {
      client.release();
    }
    await audit(user.user_id, 'LOGIN_GOOGLE', 'Đăng nhập bằng Google', this.pool);
    return { token: signToken(user), user: publicUser(user) };
  }

  async changePassword(userId, oldPassword, newPassword) {
    const { rows } = await this.pool.query('SELECT password_hash FROM users WHERE user_id = $1', [userId]);
    if (!rows[0] || !(await bcrypt.compare(String(oldPassword || ''), rows[0].password_hash))) {
      throw new AppError(400, 'Mật khẩu hiện tại không đúng.');
    }
    validatePassword(newPassword);
    const hash = await bcrypt.hash(newPassword, 10);
    await this.pool.query('UPDATE users SET password_hash = $1 WHERE user_id = $2', [hash, userId]);
    await audit(userId, 'PASSWORD_CHANGED', 'Đổi mật khẩu', this.pool);
    return { changed: true };
  }

  async me(userId) {
    const { rows } = await this.pool.query('SELECT * FROM users WHERE user_id = $1', [userId]);
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy tài khoản.');
    return publicUser(rows[0]);
  }
}

module.exports = { AuthService, JWT_SECRET, validatePassword, validateEmail };
