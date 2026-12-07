// Báo cáo thống kê (FR-13): chi theo danh mục, thu - chi theo tháng
const { getPool } = require('../db');
const { SpendByCategoryReport, IncomeExpenseByMonthReport } = require('../patterns/behavioral');
const { isValidDate, monthRange, todayVN } = require('../util/dates');
const { AppError } = require('../util/errors');
const { CURRENCIES } = require('../util/currency');

class ReportService {
  constructor(pool = getPool()) {
    this.pool = pool;
  }

  async summary(userId, from, to, currency = 'VND') {
    if (!from || !to) [from, to] = monthRange(todayVN());
    if (!isValidDate(from) || !isValidDate(to) || to < from) {
      throw new AppError(400, 'Khoảng thời gian không hợp lệ.');
    }
    if (!CURRENCIES.includes(currency)) throw new AppError(400, 'Loại tiền không được hỗ trợ.');

    // Chỉ tổng hợp các giao dịch trong ví cùng loại tiền, để không cộng lẫn VND với USD
    const { rows } = await this.pool.query(
      `SELECT t.tx_date, t.tx_type, t.amount, t.category_id, c.category_name
         FROM transactions t
         JOIN wallets w ON w.wallet_id = t.wallet_id
         LEFT JOIN categories c ON c.category_id = t.category_id
        WHERE t.user_id = $1 AND t.tx_date BETWEEN $2 AND $3 AND w.currency = $4`,
      [userId, from, to, currency]
    );

    // Template Method: lớp báo cáo định nghĩa bước tổng hợp
    const spendByCat = new SpendByCategoryReport().aggregate(rows);
    const byMonth = new IncomeExpenseByMonthReport().aggregate(rows);

    const names = {};
    rows.forEach((r) => {
      if (r.category_id) names[r.category_id] = r.category_name;
    });
    const byCategory = Object.entries(spendByCat)
      .map(([id, total]) => ({ categoryId: Number(id), name: names[id], total }))
      .sort((a, b) => b.total - a.total);

    const totals = rows.reduce(
      (acc, r) => {
        if (r.tx_type === 'INCOME') acc.income += Number(r.amount);
        if (r.tx_type === 'EXPENSE') acc.expense += Number(r.amount);
        return acc;
      },
      { income: 0, expense: 0 }
    );
    totals.net = totals.income - totals.expense;

    const months = Object.entries(byMonth)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([month, v]) => ({ month, ...v }));

    return { from, to, currency, totals, byCategory, byMonth: months };
  }
}

module.exports = { ReportService };
