// ============================================================
// MODULE 2: Giao dịch, ngân sách và cảnh báo
// Chức năng: FR-06, FR-07, FR-08, FR-09, FR-11, FR-13 (dữ liệu), FR-14 (CSV), FR-15
// Ràng buộc: BR-01 đến BR-08, BR-11, BR-12, NFR-06 (mọi thay đổi số dư nằm trong một transaction)
// ============================================================
const { getPool } = require('../db');
const { TransactionFactory, TransactionQueryBuilder, cloneWith } = require('../patterns/creational');
const {
  buildValidationChain,
  Subject,
  stateFromName,
  NormalState,
} = require('../patterns/behavioral');
const { AppError, fromDatabaseError } = require('../util/errors');
const { isValidDate, todayVN } = require('../util/dates');
const { CURRENCIES } = require('../util/currency');

const TX_TYPES = ['INCOME', 'EXPENSE', 'TRANSFER'];

// ---------- Budget: ngân sách có trạng thái (State) và có thể nhân bản (Prototype) ----------
class Budget {
  constructor({ id, name, limit, threshold, state }) {
    Object.assign(this, { id, name, limit, threshold, state });
  }

  // Chuyển trạng thái theo số tiền đã chi; trả về true nếu trạng thái đổi
  update(spent) {
    const next = this.state.next(this, spent);
    const changed = next.name !== this.state.name;
    this.state = next;
    return changed;
  }

  clone(overrides = {}) {
    return cloneWith(this, overrides);
  }
}

// Biểu thức tính tổng chi trong kỳ của một ngân sách (dùng chung cho các truy vấn)
// Chỉ tính chi tiêu trong ví có cùng loại tiền với ngân sách (đa tiền tệ)
const SPENT_EXPR = `COALESCE((
    SELECT SUM(t.amount) FROM transactions t
     WHERE t.user_id = b.user_id
       AND t.tx_type = 'EXPENSE'
       AND t.tx_date BETWEEN b.start_date AND b.end_date
       AND (b.category_id IS NULL OR t.category_id = b.category_id)
       AND EXISTS (SELECT 1 FROM wallets w
                    WHERE w.wallet_id = t.wallet_id AND w.currency = b.currency)
  ), 0)`;

// ---------- Mediator: điều phối Budget, CSDL và các Observer ----------
class BudgetMediator {
  constructor(pool = getPool(), observers = []) {
    this.pool = pool;
    this.subject = new Subject();
    observers.forEach((o) => this.subject.subscribe(o));
  }

  // Sau khi một khoản chi được thêm, sửa hoặc xóa: kiểm tra các ngân sách bị ảnh hưởng
  async refresh(userId, categoryId, date) {
    const { rows } = await this.pool.query(
      `SELECT b.budget_id, b.limit_amount, b.alert_threshold, b.last_alert_level,
              c.category_name, u.email, ${SPENT_EXPR} AS spent
         FROM budgets b
         JOIN users u ON u.user_id = b.user_id
         LEFT JOIN categories c ON c.category_id = b.category_id
        WHERE b.user_id = $1
          AND (b.category_id IS NULL OR b.category_id = $2)
          AND $3::date BETWEEN b.start_date AND b.end_date`,
      [userId, categoryId, date]
    );

    for (const row of rows) {
      const budget = new Budget({
        id: row.budget_id,
        name: row.category_name || 'Tổng chi',
        limit: Number(row.limit_amount),
        threshold: Number(row.alert_threshold),
        state: stateFromName(row.last_alert_level),
      });
      const changed = budget.update(Number(row.spent));
      if (!changed) continue;

      // Lưu mọi thay đổi mức để BR-08 luôn đúng (kể cả khi chi tiêu giảm xuống)
      await this.pool.query(
        'UPDATE budgets SET last_alert_level = $1 WHERE budget_id = $2',
        [budget.state.name, budget.id]
      );
      // Chỉ thông báo khi lên mức cảnh báo, không thông báo khi quay về bình thường
      if (budget.state.name !== 'BINH_THUONG') {
        await this.subject.emit({
          user: { id: userId, email: row.email },
          level: budget.state.name,
          budgetName: budget.name,
        });
      }
    }
  }
}

// ---------- Hỗ trợ giao dịch ----------

// Gộp các thay đổi số dư theo ví: { walletId -> tổng thay đổi }
function addEffects(net, effects, sign = 1) {
  for (const [walletId, delta] of effects) {
    net.set(walletId, (net.get(walletId) || 0) + sign * delta);
  }
  return net;
}

// Khóa các ví liên quan theo thứ tự id (tránh deadlock). Ví phải thuộc người dùng và đang hoạt động.
async function lockWallets(client, userId, ids) {
  const unique = [...new Set(ids.filter((x) => x !== null && x !== undefined))].sort((a, b) => a - b);
  const { rows } = await client.query(
    `SELECT * FROM wallets
      WHERE user_id = $1 AND wallet_id = ANY($2::int[]) AND is_archived = FALSE
      ORDER BY wallet_id FOR UPDATE`,
    [userId, unique]
  );
  if (rows.length !== unique.length) {
    throw new AppError(400, 'Ví không tồn tại, đã lưu trữ hoặc không thuộc bạn (BR-05, BR-12).');
  }
  return rows;
}

// Chuyển tiền giữa hai loại tiền khác nhau cần tỷ giá, chưa được hỗ trợ
function assertTransferCurrency(wallets, fromId, toId) {
  const from = wallets.find((w) => w.wallet_id === fromId);
  const to = wallets.find((w) => w.wallet_id === toId);
  if (from && to && from.currency !== to.currency) {
    throw new AppError(400, 'Chuyển tiền giữa hai loại tiền khác nhau cần tỷ giá, chưa được hỗ trợ.');
  }
}

// Áp dụng thay đổi ròng lên số dư; BR-03: ví không phải thẻ tín dụng không được âm
async function applyNet(client, wallets, net) {
  for (const [walletId, delta] of net) {
    if (delta === 0) continue;
    const w = wallets.find((x) => x.wallet_id === walletId);
    const newBalance = Number(w.balance) + delta;
    if (w.wallet_type !== 'CREDIT' && newBalance < 0) {
      throw new AppError(400, `Số dư ví "${w.wallet_name}" không đủ (BR-03).`);
    }
    await client.query('UPDATE wallets SET balance = $1 WHERE wallet_id = $2', [newBalance, walletId]);
  }
}

// Hiệu ứng của một giao dịch đã lưu (để đảo lại khi sửa hoặc xóa)
function effectsOfRow(row) {
  return TransactionFactory.create(row.tx_type, {
    walletId: row.wallet_id,
    toWalletId: row.to_wallet_id,
    amount: Number(row.amount),
  }).effects();
}

// ---------- Dịch vụ giao dịch ----------
class TransactionService {
  constructor(pool = getPool(), mediator = new BudgetMediator(pool)) {
    this.pool = pool;
    this.mediator = mediator;
  }

  // Chuẩn hóa và kiểm tra dữ liệu đầu vào (Chain of Responsibility: BR-01, BR-02, BR-04)
  async #normalize(userId, raw) {
    if (!TX_TYPES.includes(raw.type)) throw new AppError(400, 'Loại giao dịch không hợp lệ.');
    const input = {
      type: raw.type,
      walletId: Number(raw.walletId),
      toWalletId: raw.toWalletId ? Number(raw.toWalletId) : null,
      categoryId: raw.categoryId ? Number(raw.categoryId) : null,
      amount: Number(raw.amount),
      date: raw.date,
      note: raw.note ? String(raw.note).trim().slice(0, 255) : null,
    };
    if (!Number.isInteger(input.walletId)) throw new AppError(400, 'Vui lòng chọn ví.');
    if (!isValidDate(input.date)) throw new AppError(400, 'Ngày giao dịch không hợp lệ.');

    let categoryType = null;
    if (input.categoryId) {
      const { rows } = await this.pool.query(
        `SELECT cat_type FROM categories
          WHERE category_id = $1 AND (is_default OR user_id = $2) AND is_archived = FALSE`,
        [input.categoryId, userId]
      );
      categoryType = rows[0] ? rows[0].cat_type : null;
    }

    try {
      buildValidationChain().handle({ ...input, categoryType });
    } catch (err) {
      throw new AppError(400, err.message);
    }
    return input;
  }

  // Thêm giao dịch (FR-06, FR-09)
  async createTransaction(userId, raw) {
    const input = await this.#normalize(userId, raw);
    const tx = TransactionFactory.create(input.type, { ...input, userId }); // Factory Method

    const client = await this.pool.connect();
    let saved;
    try {
      await client.query('BEGIN');
      const wallets = await lockWallets(client, userId, [input.walletId, input.toWalletId]);
      if (input.type === 'TRANSFER') assertTransferCurrency(wallets, input.walletId, input.toWalletId);
      await applyNet(client, wallets, addEffects(new Map(), tx.effects()));
      const { rows } = await client.query(
        `INSERT INTO transactions
           (user_id, wallet_id, to_wallet_id, category_id, tx_type, amount, tx_date, note, recurring_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [userId, input.walletId, input.toWalletId, input.categoryId, input.type,
          input.amount, input.date, input.note, raw.recurringId || null]
      );
      await client.query('COMMIT');
      saved = rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw fromDatabaseError(err);
    } finally {
      client.release();
    }

    if (input.type === 'EXPENSE') await this.mediator.refresh(userId, input.categoryId, input.date);
    return saved;
  }

  // Sửa giao dịch (FR-07): đảo hiệu ứng cũ, áp hiệu ứng mới, trong một transaction (BR-11)
  async updateTransaction(userId, txId, raw) {
    const input = await this.#normalize(userId, raw);
    const client = await this.pool.connect();
    let saved;
    let oldRow;
    try {
      await client.query('BEGIN');
      const { rows: found } = await client.query(
        'SELECT * FROM transactions WHERE transaction_id = $1 AND user_id = $2 FOR UPDATE',
        [txId, userId]
      );
      if (!found[0]) throw new AppError(404, 'Không tìm thấy giao dịch.');
      oldRow = found[0];

      const wallets = await lockWallets(client, userId, [
        oldRow.wallet_id, oldRow.to_wallet_id, input.walletId, input.toWalletId,
      ]);
      if (input.type === 'TRANSFER') assertTransferCurrency(wallets, input.walletId, input.toWalletId);
      const net = addEffects(new Map(), effectsOfRow(oldRow), -1);
      addEffects(net, TransactionFactory.create(input.type, input).effects(), 1);
      await applyNet(client, wallets, net);

      const { rows } = await client.query(
        `UPDATE transactions
            SET wallet_id = $1, to_wallet_id = $2, category_id = $3, tx_type = $4,
                amount = $5, tx_date = $6, note = $7
          WHERE transaction_id = $8 RETURNING *`,
        [input.walletId, input.toWalletId, input.categoryId, input.type,
          input.amount, input.date, input.note, txId]
      );
      await client.query('COMMIT');
      saved = rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw fromDatabaseError(err);
    } finally {
      client.release();
    }

    if (oldRow.tx_type === 'EXPENSE') await this.mediator.refresh(userId, oldRow.category_id, oldRow.tx_date);
    if (input.type === 'EXPENSE') await this.mediator.refresh(userId, input.categoryId, input.date);
    return saved;
  }

  // Xóa giao dịch (FR-07): đảo hiệu ứng, không để số dư vi phạm BR-03
  async deleteTransaction(userId, txId) {
    const client = await this.pool.connect();
    let oldRow;
    try {
      await client.query('BEGIN');
      const { rows: found } = await client.query(
        'SELECT * FROM transactions WHERE transaction_id = $1 AND user_id = $2 FOR UPDATE',
        [txId, userId]
      );
      if (!found[0]) throw new AppError(404, 'Không tìm thấy giao dịch.');
      oldRow = found[0];

      const wallets = await lockWallets(client, userId, [oldRow.wallet_id, oldRow.to_wallet_id]);
      await applyNet(client, wallets, addEffects(new Map(), effectsOfRow(oldRow), -1));
      await client.query('DELETE FROM transactions WHERE transaction_id = $1', [txId]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw fromDatabaseError(err);
    } finally {
      client.release();
    }

    if (oldRow.tx_type === 'EXPENSE') await this.mediator.refresh(userId, oldRow.category_id, oldRow.tx_date);
    return { deleted: true };
  }

  // Bộ lọc tìm kiếm (FR-08), dựng bằng Builder
  #builder(userId, q = {}) {
    const b = new TransactionQueryBuilder(userId);
    if (isValidDate(q.from) && isValidDate(q.to)) b.dateRange(q.from, q.to);
    if (q.categoryId) b.category(Number(q.categoryId));
    if (q.walletId) b.wallet(Number(q.walletId));
    if (TX_TYPES.includes(q.type)) b.type(q.type);
    if (q.minAmount || q.maxAmount) {
      b.amountRange(Number(q.minAmount) || 0, Number(q.maxAmount) || 1e15);
    }
    if (q.q && String(q.q).trim()) b.keyword(String(q.q).trim().slice(0, 100));
    return b;
  }

  async listTransactions(userId, q = {}) {
    const page = Math.max(1, parseInt(q.page, 10) || 1);
    const size = Math.min(100, Math.max(1, parseInt(q.size, 10) || 20));
    const builder = this.#builder(userId, q);
    const [items, count] = await Promise.all([
      this.pool.query(builder.build(page, size)),
      this.pool.query(builder.buildCount()),
    ]);
    return { items: items.rows, total: count.rows[0].total, page, size };
  }

  // Xuất CSV (FR-14, định dạng mở được bằng Excel)
  async exportCsv(userId, q = {}) {
    const { rows } = await this.pool.query(this.#builder(userId, q).build(1, 5000));
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Ngày', 'Loại', 'Số tiền', 'Ví', 'Danh mục', 'Ghi chú'];
    const lines = rows.map((r) => [
      r.tx_date, r.tx_type, r.amount, r.wallet_name, r.category_name, r.note,
    ].map(esc).join(','));
    return '﻿' + [header.map(esc).join(','), ...lines].join('\r\n');
  }
}

// ---------- Ngân sách (FR-11) ----------

// Trạng thái và mức đã chi của mọi ngân sách của người dùng
async function listBudgets(pool, userId) {
  const { rows } = await pool.query(
    `SELECT b.*, c.category_name, ${SPENT_EXPR} AS spent
       FROM budgets b
       LEFT JOIN categories c ON c.category_id = b.category_id
      WHERE b.user_id = $1
      ORDER BY b.start_date DESC, b.budget_id DESC`,
    [userId]
  );
  return rows.map((r) => {
    const limit = Number(r.limit_amount);
    const spent = Number(r.spent);
    const threshold = Number(r.alert_threshold);
    // Trạng thái tính theo số đã chi hiện tại
    const state = new NormalState().next({ limit, threshold }, spent).name;
    return {
      id: r.budget_id,
      categoryId: r.category_id,
      name: r.category_name || 'Tổng chi',
      startDate: r.start_date,
      endDate: r.end_date,
      limit,
      threshold,
      spent,
      remaining: limit - spent,
      percent: Math.round((spent / limit) * 100),
      state,
    };
  });
}

async function createBudget(pool, userId, raw) {
  const limit = Number(raw.limit);
  const threshold = raw.threshold === undefined || raw.threshold === '' ? 0.8 : Number(raw.threshold);
  const categoryId = raw.categoryId ? Number(raw.categoryId) : null;
  if (!Number.isInteger(limit) || limit <= 0) throw new AppError(400, 'Hạn mức phải là số nguyên lớn hơn 0.');
  if (!(threshold > 0 && threshold <= 1)) throw new AppError(400, 'Ngưỡng cảnh báo phải trong khoảng (0, 1].');
  if (!isValidDate(raw.startDate) || !isValidDate(raw.endDate) || raw.endDate <= raw.startDate) {
    throw new AppError(400, 'Khoảng thời gian không hợp lệ.');
  }
  const currency = raw.currency || 'VND';
  if (!CURRENCIES.includes(currency)) throw new AppError(400, 'Loại tiền không được hỗ trợ.');
  if (categoryId) {
    const { rows } = await pool.query(
      `SELECT 1 FROM categories WHERE category_id = $1 AND cat_type = 'EXPENSE'
         AND (is_default OR user_id = $2)`,
      [categoryId, userId]
    );
    if (!rows[0]) throw new AppError(400, 'Ngân sách chỉ áp dụng cho danh mục chi tiêu của bạn.');
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO budgets (user_id, category_id, limit_amount, start_date, end_date, alert_threshold, currency)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [userId, categoryId, limit, raw.startDate, raw.endDate, threshold, currency]
    );
    return rows[0];
  } catch (err) {
    throw fromDatabaseError(err);
  }
}

async function deleteBudget(pool, userId, budgetId) {
  const { rowCount } = await pool.query(
    'DELETE FROM budgets WHERE budget_id = $1 AND user_id = $2',
    [budgetId, userId]
  );
  if (rowCount !== 1) throw new AppError(404, 'Không tìm thấy ngân sách.');
  return { deleted: true };
}

module.exports = {
  TransactionService,
  BudgetMediator,
  Budget,
  listBudgets,
  createBudget,
  deleteBudget,
  todayVN,
};
