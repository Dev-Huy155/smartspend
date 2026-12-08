// Giao dịch định kỳ (FR-10): hệ thống tự sinh giao dịch đúng hạn
const { getPool } = require('../db');
const { AppError } = require('../util/errors');
const { isValidDate, todayVN, addFrequency } = require('../util/dates');

const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];

class RecurringService {
  constructor(transactionService, notificationService, pool = getPool()) {
    this.pool = pool;
    this.transactions = transactionService;
    this.notifications = notificationService;
  }

  async list(userId) {
    const { rows } = await this.pool.query(
      `SELECT r.*, w.wallet_name, w.currency AS wallet_currency, c.category_name
         FROM recurring_transactions r
         JOIN wallets w ON w.wallet_id = r.wallet_id
         JOIN categories c ON c.category_id = r.category_id
        WHERE r.user_id = $1 ORDER BY r.recurring_id`,
      [userId]
    );
    return rows;
  }

  async create(userId, raw) {
    const amount = Number(raw.amount);
    if (!Number.isInteger(amount) || amount <= 0) throw new AppError(400, 'Số tiền phải là số nguyên lớn hơn 0.');
    if (!['INCOME', 'EXPENSE'].includes(raw.type)) throw new AppError(400, 'Loại giao dịch định kỳ không hợp lệ.');
    if (!FREQUENCIES.includes(raw.frequency)) throw new AppError(400, 'Tần suất không hợp lệ.');
    if (!isValidDate(raw.startDate)) throw new AppError(400, 'Ngày bắt đầu không hợp lệ.');

    const { rows } = await this.pool.query(
      `INSERT INTO recurring_transactions
         (user_id, wallet_id, category_id, tx_type, amount, frequency, next_run_date, note)
       SELECT $1::int, w.wallet_id, c.category_id, $4::varchar, $5::numeric, $6::varchar, $7::date, $8::varchar
         FROM wallets w, categories c
        WHERE w.wallet_id = $2::int AND w.user_id = $1::int AND w.is_archived = FALSE
          AND c.category_id = $3::int AND c.cat_type = $4::varchar AND (c.is_default OR c.user_id = $1::int)
       RETURNING *`,
      [userId, Number(raw.walletId), Number(raw.categoryId), raw.type, amount,
        raw.frequency, raw.startDate, raw.note ? String(raw.note).slice(0, 255) : null]
    );
    if (!rows[0]) throw new AppError(400, 'Ví hoặc danh mục không hợp lệ cho giao dịch này.');
    return rows[0];
  }

  async toggle(userId, id) {
    const { rows } = await this.pool.query(
      `UPDATE recurring_transactions SET is_active = NOT is_active
        WHERE recurring_id = $1 AND user_id = $2 RETURNING *`,
      [id, userId]
    );
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy giao dịch định kỳ.');
    return rows[0];
  }

  async update(userId, id, raw) {
    const amount = Number(raw.amount);
    if (!Number.isInteger(amount) || amount <= 0) throw new AppError(400, 'Số tiền phải là số nguyên lớn hơn 0.');
    if (!['INCOME', 'EXPENSE'].includes(raw.type)) throw new AppError(400, 'Loại giao dịch định kỳ không hợp lệ.');
    if (!FREQUENCIES.includes(raw.frequency)) throw new AppError(400, 'Tần suất không hợp lệ.');
    if (!isValidDate(raw.startDate)) throw new AppError(400, 'Ngày bắt đầu không hợp lệ.');
    const { rows } = await this.pool.query(
      `UPDATE recurring_transactions r SET
         wallet_id = w.wallet_id,
         category_id = c.category_id,
         tx_type = $4,
         amount = $5,
         frequency = $6,
         next_run_date = $7,
         note = $8
       FROM wallets w, categories c
       WHERE r.recurring_id = $1 AND r.user_id = $2
         AND w.wallet_id = $3 AND w.user_id = $2 AND w.is_archived = FALSE
         AND c.category_id = $9 AND c.cat_type = $4 AND (c.is_default OR c.user_id = $2)
       RETURNING r.*`,
      [id, userId, Number(raw.walletId), raw.type, amount, raw.frequency, raw.startDate,
        raw.note ? String(raw.note).slice(0, 255) : null, Number(raw.categoryId)]
    );
    if (!rows[0]) throw new AppError(400, 'Không tìm thấy hoặc ví/danh mục không hợp lệ.');
    return rows[0];
  }

  async remove(userId, id) {
    const { rowCount } = await this.pool.query(
      'DELETE FROM recurring_transactions WHERE recurring_id = $1 AND user_id = $2',
      [id, userId]
    );
    if (rowCount !== 1) throw new AppError(404, 'Không tìm thấy giao dịch định kỳ.');
    return { deleted: true };
  }

  // Sinh mọi giao dịch đã đến hạn (kể cả các kỳ bị bỏ lỡ), tối đa 100 kỳ mỗi quy tắc
  async runDue(userId) {
    const today = todayVN();
    const { rows: rules } = await this.pool.query(
      `SELECT * FROM recurring_transactions
        WHERE user_id = $1 AND is_active = TRUE AND next_run_date <= $2
        ORDER BY next_run_date, recurring_id`,
      [userId, today]
    );

    let created = 0;
    for (const rule of rules) {
      let due = rule.next_run_date;
      let guard = 0;
      while (due <= today && guard++ < 100) {
        try {
          await this.transactions.createTransaction(userId, {
            type: rule.tx_type,
            walletId: rule.wallet_id,
            categoryId: rule.category_id,
            amount: Number(rule.amount),
            date: due,
            note: rule.note,
            recurringId: rule.recurring_id,
          });
        } catch (err) {
          // Không tạo được (ví không đủ tiền...): báo cho người dùng và dừng quy tắc này
          await this.notifications.notify(
            userId,
            'Không tạo được giao dịch định kỳ',
            `${rule.note || 'Giao dịch định kỳ'} (${due}): ${err.message}`,
            'DANGER'
          );
          break;
        }
        created++;
        due = addFrequency(due, rule.frequency);
        await this.pool.query(
          'UPDATE recurring_transactions SET next_run_date = $1 WHERE recurring_id = $2',
          [due, rule.recurring_id]
        );
      }
    }
    return { created };
  }
}

module.exports = { RecurringService, FREQUENCIES };
