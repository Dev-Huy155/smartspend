// ============================================================
// MODULE 1: Quản lý ví và danh mục
// Chức năng: FR-04 (ví), FR-05 (danh mục), BR-06 (lưu trữ thay vì xóa), BR-12
// ============================================================
const { getPool } = require('../db');
const { AppError } = require('../util/errors');
const { CURRENCIES } = require('../util/currency');
const { StudentDefaultFactory } = require('../patterns/creational');

const WALLET_TYPES = ['CASH', 'BANK', 'EWALLET', 'CREDIT'];

class WalletService {
  constructor(pool = getPool()) {
    this.pool = pool;
  }

  async createWallet(userId, raw) {
    const { name, type, currency = 'VND', provider = null, accountLast4 = null, icon = 'wallet', color = '#2563EB' } = raw;
    if (!name || !name.trim()) throw new AppError(400, 'Tên ví không được để trống.');
    if (!WALLET_TYPES.includes(type)) throw new AppError(400, 'Loại ví không hợp lệ.');
    if (!CURRENCIES.includes(currency)) throw new AppError(400, 'Loại tiền không được hỗ trợ.');
    const initialBalance = raw.initialBalance === undefined ? 0 : Number(raw.initialBalance);
    if (!Number.isInteger(initialBalance) || initialBalance < 0) throw new AppError(400, 'Số dư ban đầu không hợp lệ.');
    if (type === 'CREDIT' && initialBalance !== 0) throw new AppError(400, 'Thẻ tín dụng không dùng số dư ban đầu.');
    const cleanLast4 = accountLast4 ? String(accountLast4).replace(/\D/g, '').slice(-4) : null;
    const { rows } = await this.pool.query(
      `INSERT INTO wallets (user_id, wallet_name, wallet_type, currency, balance, provider, account_last4, wallet_icon, wallet_color)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [userId, name.trim(), type, currency, initialBalance, provider ? String(provider).trim().slice(0, 50) : null,
       cleanLast4 || null, String(icon).slice(0, 30), /^#[0-9A-F]{6}$/i.test(color) ? color : '#2563EB']
    );
    return rows[0];
  }

  // Ví đang hoạt động và tổng số dư (FR-04)
  async listWallets(userId, includeArchived = false) {
    const { rows } = await this.pool.query(
      `SELECT * FROM wallets
        WHERE user_id = $1 AND ($2::boolean OR is_archived = FALSE)
        ORDER BY wallet_id`,
      [userId, includeArchived]
    );
    // Không cộng lẫn các loại tiền khác nhau: tổng được tính riêng cho từng loại
    const totals = {};
    rows.forEach((w) => {
      totals[w.currency] = (totals[w.currency] || 0) + Number(w.balance);
    });
    return { wallets: rows, totals };
  }

  async renameWallet(userId, walletId, raw) {
    const name = typeof raw === 'string' ? raw : raw?.name;
    if (!name || !name.trim()) throw new AppError(400, 'Tên ví không được để trống.');
    const provider = typeof raw === 'string' ? null : raw.provider;
    const accountLast4 = typeof raw === 'string' ? null : raw.accountLast4;
    const cleanLast4 = accountLast4 ? String(accountLast4).replace(/\D/g, '').slice(-4) : null;
    const icon = typeof raw === 'string' ? null : raw.icon;
    const color = typeof raw === 'string' ? null : raw.color;
    const { rows } = await this.pool.query(
      `UPDATE wallets SET wallet_name = $1,
        provider = COALESCE($2, provider),
        account_last4 = CASE WHEN $3::varchar IS NULL THEN account_last4 ELSE $3 END,
        wallet_icon = COALESCE($4, wallet_icon),
        wallet_color = COALESCE($5, wallet_color)
        WHERE wallet_id = $6 AND user_id = $7 RETURNING *`,
      [name.trim(), provider ? String(provider).trim().slice(0, 50) : null, cleanLast4 || null,
       icon ? String(icon).slice(0, 30) : null, /^#[0-9A-F]{6}$/i.test(color || '') ? color : null,
       walletId, userId]
    );
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy ví.');
    return rows[0];
  }

  // BR-06: không xóa ví, chỉ lưu trữ
  async archiveWallet(userId, walletId) {
    const { rows } = await this.pool.query(
      `UPDATE wallets SET is_archived = TRUE
        WHERE wallet_id = $1 AND user_id = $2 RETURNING *`,
      [walletId, userId]
    );
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy ví.');
    return rows[0];
  }

  async restoreWallet(userId, walletId) {
    const { rows } = await this.pool.query(
      `UPDATE wallets SET is_archived = FALSE
        WHERE wallet_id = $1 AND user_id = $2 RETURNING *`,
      [walletId, userId]
    );
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy ví.');
    return rows[0];
  }

  // Tạo bộ dữ liệu mặc định khi đăng ký (Abstract Factory)
  async seedDefaults(userId, client = this.pool) {
    const factory = new StudentDefaultFactory();
    for (const w of factory.createWallets()) {
      await client.query(
        'INSERT INTO wallets (user_id, wallet_name, wallet_type) VALUES ($1, $2, $3)',
        [userId, w.name, w.type]
      );
    }
  }
}

class CategoryService {
  constructor(pool = getPool()) {
    this.pool = pool;
  }

  async createCategory(userId, { name, type, parentId = null }) {
    if (!name || !name.trim()) throw new AppError(400, 'Tên danh mục không được để trống.');
    if (!['INCOME', 'EXPENSE'].includes(type)) throw new AppError(400, 'Loại danh mục không hợp lệ.');
    if (parentId) {
      // Danh mục cha phải là danh mục của người dùng hoặc mặc định, cùng loại
      const { rows } = await this.pool.query(
        `SELECT 1 FROM categories
          WHERE category_id = $1 AND cat_type = $2 AND (is_default OR user_id = $3)`,
        [parentId, type, userId]
      );
      if (!rows[0]) throw new AppError(400, 'Danh mục cha không hợp lệ.');
    }
    const { rows } = await this.pool.query(
      `INSERT INTO categories (user_id, parent_id, category_name, cat_type, is_default)
       VALUES ($1, $2, $3, $4, FALSE) RETURNING *`,
      [userId, parentId, name.trim(), type]
    );
    return rows[0];
  }

  // Danh mục mặc định và danh mục riêng, chưa lưu trữ (FR-05)
  async listForUser(userId) {
    const { rows } = await this.pool.query(
      `SELECT * FROM categories
        WHERE (is_default OR user_id = $1) AND is_archived = FALSE
        ORDER BY is_default DESC, category_name`,
      [userId]
    );
    return rows;
  }

  // Người dùng chỉ lưu trữ danh mục của mình (BR-12)
  async archiveCategory(userId, categoryId) {
    const { rows } = await this.pool.query(
      `UPDATE categories SET is_archived = TRUE
        WHERE category_id = $1 AND user_id = $2 RETURNING *`,
      [categoryId, userId]
    );
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy danh mục của bạn.');
    return rows[0];
  }

  async updateCategory(userId, categoryId, name) {
    if (!name || !String(name).trim()) throw new AppError(400, 'Tên danh mục không được để trống.');
    const { rows } = await this.pool.query(
      `UPDATE categories SET category_name = $1
        WHERE category_id = $2 AND user_id = $3 AND is_default = FALSE AND is_archived = FALSE
        RETURNING *`,
      [String(name).trim().slice(0, 100), categoryId, userId]
    );
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy danh mục của bạn.');
    return rows[0];
  }
}

module.exports = { WalletService, CategoryService, WALLET_TYPES };
