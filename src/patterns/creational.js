// ============================================================
// MẪU KHỞI TẠO (Creational) - 5 mẫu
// ============================================================

// 1. SINGLETON - cài đặt thật trong src/db.js (hàm getPool)
//    Áp dụng: chỉ một connection pool tới PostgreSQL cho toàn ứng dụng.

// ---------- 2. FACTORY METHOD ----------
// Áp dụng: tạo đúng loại giao dịch Thu / Chi / Chuyển ví (FR-06, FR-09)
class Transaction {
  constructor(data) {
    Object.assign(this, data);
  }
  // Danh sách [walletId, độ thay đổi số dư]; lớp con định nghĩa
  effects() {
    return [];
  }
}

class IncomeTransaction extends Transaction {
  effects() {
    return [[this.walletId, Number(this.amount)]];
  }
}

class ExpenseTransaction extends Transaction {
  effects() {
    return [[this.walletId, -Number(this.amount)]];
  }
}

class TransferTransaction extends Transaction {
  effects() {
    return [
      [this.walletId, -Number(this.amount)],
      [this.toWalletId, Number(this.amount)],
    ];
  }
}

class TransactionFactory {
  static create(type, data) {
    const map = {
      INCOME: IncomeTransaction,
      EXPENSE: ExpenseTransaction,
      TRANSFER: TransferTransaction,
    };
    if (!map[type]) throw new Error(`Loại giao dịch không hợp lệ: ${type}`);
    return new map[type](data);
  }
}

// ---------- 3. ABSTRACT FACTORY ----------
// Áp dụng: họ dữ liệu mặc định khi sinh viên mới đăng ký
class DefaultDataFactory {
  createCategories() {
    throw new Error('Phải cài đặt ở lớp con');
  }
  createWallets() {
    throw new Error('Phải cài đặt ở lớp con');
  }
}

class StudentDefaultFactory extends DefaultDataFactory {
  createCategories() {
    return [
      { name: 'Ăn uống', type: 'EXPENSE' },
      { name: 'Đi lại', type: 'EXPENSE' },
      { name: 'Học phí', type: 'EXPENSE' },
      { name: 'Trợ cấp gia đình', type: 'INCOME' },
    ];
  }
  createWallets() {
    return [{ name: 'Tiền mặt', type: 'CASH' }];
  }
}

// ---------- 4. BUILDER ----------
// Áp dụng: xây câu truy vấn lọc giao dịch (FR-08)
class TransactionQueryBuilder {
  constructor(userId) {
    this.params = [userId];
    this.conditions = ['user_id = $1'];
  }
  dateRange(from, to) {
    this.params.push(from, to);
    const n = this.params.length;
    this.conditions.push(`tx_date BETWEEN $${n - 1} AND $${n}`);
    return this;
  }
  category(id) {
    this.params.push(id);
    this.conditions.push(`category_id = $${this.params.length}`);
    return this;
  }
  wallet(id) {
    this.params.push(id);
    this.conditions.push(`wallet_id = $${this.params.length}`);
    return this;
  }
  amountRange(min, max) {
    this.params.push(min, max);
    const n = this.params.length;
    this.conditions.push(`amount BETWEEN $${n - 1} AND $${n}`);
    return this;
  }
  // Tìm theo từ khóa trong ghi chú (FR-08)
  keyword(text) {
    this.params.push(`%${text}%`);
    this.conditions.push(`note ILIKE $${this.params.length}`);
    return this;
  }
  // Loại giao dịch (INCOME / EXPENSE / TRANSFER)
  type(txType) {
    this.params.push(txType);
    this.conditions.push(`tx_type = $${this.params.length}`);
    return this;
  }
  // Truy vấn danh sách có phân trang
  build(page = 1, size = 20) {
    const values = [...this.params, size, (page - 1) * size];
    const n = values.length;
    return {
      text: `SELECT t.*, w.wallet_name, w.currency AS wallet_currency, c.category_name
               FROM transactions t
               JOIN wallets w ON w.wallet_id = t.wallet_id
               LEFT JOIN categories c ON c.category_id = t.category_id
              WHERE ${this.conditions.map((c) => `t.${c}`).join(' AND ')}
              ORDER BY t.tx_date DESC, t.transaction_id DESC
              LIMIT $${n - 1} OFFSET $${n}`,
      values,
    };
  }
  // Đếm tổng số bản ghi khớp bộ lọc (để phân trang)
  buildCount() {
    return {
      text: `SELECT COUNT(*)::int AS total FROM transactions t
              WHERE ${this.conditions.map((c) => `t.${c}`).join(' AND ')}`,
      values: this.params,
    };
  }
}

// ---------- 5. PROTOTYPE ----------
// Áp dụng: nhân bản ngân sách sang kỳ mới (Budget.clone dùng hàm này)
function cloneWith(proto, overrides = {}) {
  return Object.assign(Object.create(Object.getPrototypeOf(proto)), proto, overrides);
}

module.exports = {
  Transaction,
  IncomeTransaction,
  ExpenseTransaction,
  TransferTransaction,
  TransactionFactory,
  DefaultDataFactory,
  StudentDefaultFactory,
  TransactionQueryBuilder,
  cloneWith,
};
