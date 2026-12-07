// ============================================================
// MẪU HÀNH VI (Behavioral) - 11 mẫu
// ============================================================

// ---------- 13. CHAIN OF RESPONSIBILITY ----------
// Áp dụng: kiểm tra hợp lệ giao dịch: BR-01, BR-02, BR-04
class Handler {
  setNext(handler) {
    this.next = handler;
    return handler;
  }
  handle(tx) {
    const error = this.check(tx);
    if (error) throw new Error(error);
    if (this.next) this.next.handle(tx);
  }
  check() {
    return null;
  }
}

class PositiveAmountHandler extends Handler {
  check(tx) {
    return Number(tx.amount) > 0 ? null : 'Số tiền phải lớn hơn 0 (BR-01)';
  }
}

class NotFutureHandler extends Handler {
  check(tx) {
    // So sánh theo múi giờ nghiệp vụ Asia/Ho_Chi_Minh
    const { todayVN } = require('../util/dates');
    const today = todayVN();
    return tx.date <= today ? null : 'Ngày giao dịch không được ở tương lai (BR-02)';
  }
}

class CategoryTypeHandler extends Handler {
  check(tx) {
    if (tx.type === 'TRANSFER') {
      return tx.categoryId ? 'Giao dịch chuyển ví không gắn danh mục (BR-04)' : null;
    }
    return tx.categoryType === tx.type
      ? null
      : 'Danh mục phải cùng loại với giao dịch (BR-04)';
  }
}

function buildValidationChain() {
  const first = new PositiveAmountHandler();
  first.setNext(new NotFutureHandler()).setNext(new CategoryTypeHandler());
  return first;
}

// ---------- 14. COMMAND ----------
// Áp dụng: sửa số tiền giao dịch có thể hoàn tác (UC07, BR-11)
class Command {
  async execute() {
    throw new Error('Phải cài đặt ở lớp con');
  }
  async undo() {
    throw new Error('Phải cài đặt ở lớp con');
  }
}

class UpdateTransactionAmountCommand extends Command {
  constructor(repo, txId, newAmount) {
    super();
    Object.assign(this, { repo, txId, newAmount });
  }
  async execute() {
    this.oldAmount = await this.repo.getAmount(this.txId);
    await this.repo.setAmount(this.txId, this.newAmount);
  }
  async undo() {
    await this.repo.setAmount(this.txId, this.oldAmount);
  }
}

// ---------- 15. INTERPRETER ----------
// Áp dụng: biểu thức lọc đơn giản, ví dụ "amount>100000 AND categoryId=1"
class Expr {
  interpret() {
    throw new Error('Phải cài đặt ở lớp con');
  }
}

class Compare extends Expr {
  constructor(field, op, value) {
    super();
    Object.assign(this, { field, op, value });
  }
  interpret(row) {
    const v = Number(row[this.field]);
    switch (this.op) {
      case '>':
        return v > this.value;
      case '<':
        return v < this.value;
      case '>=':
        return v >= this.value;
      case '<=':
        return v <= this.value;
      case '=':
        return v === this.value;
      default:
        throw new Error('Toán tử không hỗ trợ');
    }
  }
}

class And extends Expr {
  constructor(left, right) {
    super();
    this.left = left;
    this.right = right;
  }
  interpret(row) {
    return this.left.interpret(row) && this.right.interpret(row);
  }
}

function parseFilter(text) {
  const parts = text.split(/\s+AND\s+/i).map((p) => {
    const m = p.trim().match(/^(\w+)\s*(>=|<=|>|<|=)\s*(-?\d+(\.\d+)?)$/);
    if (!m) throw new Error(`Biểu thức không hợp lệ: ${p}`);
    return new Compare(m[1], m[2], Number(m[3]));
  });
  return parts.reduce((acc, e) => new And(acc, e));
}

// ---------- 16. ITERATOR ----------
// Áp dụng: duyệt giao dịch theo trang, không tải toàn bộ vào bộ nhớ (FR-08)
async function* paginate(fetchPage, pageSize = 20) {
  for (let page = 0; ; page++) {
    const rows = await fetchPage(page * pageSize, pageSize); // (offset, limit)
    yield* rows;
    if (rows.length < pageSize) return;
  }
}

// ---------- 17. MEDIATOR ----------
// Cài đặt thật: BudgetMediator trong src/module2/transactionService.js
// Điều phối TransactionService, Budget, CSDL và Observer khi chi tiêu đạt ngưỡng.

// ---------- 18. MEMENTO ----------
// Áp dụng: lưu trạng thái ví trước khi sửa để khôi phục khi lỗi
class WalletMemento {
  constructor(state) {
    this.state = Object.freeze({ ...state });
  }
}

class WalletOriginator {
  constructor(wallet) {
    this.wallet = wallet;
  }
  save() {
    return new WalletMemento(this.wallet);
  }
  restore(memento) {
    this.wallet = { ...memento.state };
  }
}

// ---------- 19. OBSERVER ----------
// Áp dụng: khi ngân sách đổi mức, thông báo cho mọi kênh đã đăng ký (UC15)
class Subject {
  constructor() {
    this.observers = [];
  }
  subscribe(observer) {
    this.observers.push(observer);
    return this;
  }
  async emit(event) {
    for (const o of this.observers) {
      await o.update(event);
    }
  }
}

class BudgetAlertObserver {
  constructor(budgetWarning) {
    this.budgetWarning = budgetWarning;
  }
  async update(event) {
    await this.budgetWarning.warn(event.user, event.level, event.budgetName);
  }
}

// ---------- 20. STATE ----------
// Áp dụng: trạng thái ngân sách: BINH_THUONG, DAT_NGUONG, VUOT_HAN_MUC, DA_DONG
const LEVEL = {
  NORMAL: 'BINH_THUONG',
  REACHED: 'DAT_NGUONG',
  OVER: 'VUOT_HAN_MUC',
  CLOSED: 'DA_DONG',
};

class BudgetState {
  get name() {
    throw new Error('Phải cài đặt ở lớp con');
  }
  next() {
    return this;
  }
}

class NormalState extends BudgetState {
  get name() {
    return LEVEL.NORMAL;
  }
  next(budget, spent) {
    return levelOf(budget, spent);
  }
}

class ReachedState extends BudgetState {
  get name() {
    return LEVEL.REACHED;
  }
  next(budget, spent) {
    return levelOf(budget, spent);
  }
}

class OverState extends BudgetState {
  get name() {
    return LEVEL.OVER;
  }
}

class ClosedState extends BudgetState {
  get name() {
    return LEVEL.CLOSED;
  }
}

function levelOf(budget, spent) {
  if (spent > budget.limit) return new OverState();
  if (spent >= budget.limit * budget.threshold) return new ReachedState();
  return new NormalState();
}

function stateFromName(name) {
  const map = {
    BINH_THUONG: () => new NormalState(),
    DAT_NGUONG: () => new ReachedState(),
    VUOT_HAN_MUC: () => new OverState(),
    DA_DONG: () => new ClosedState(),
  };
  return map[name]();
}

// ---------- 21. STRATEGY ----------
// Áp dụng: cách xác định kỳ ngân sách (tháng, tuần)
class PeriodStrategy {
  range() {
    throw new Error('Phải cài đặt ở lớp con');
  }
}

class MonthlyPeriod extends PeriodStrategy {
  range(date) {
    const y = date.getFullYear();
    const m = date.getMonth();
    return [new Date(y, m, 1), new Date(y, m + 1, 0)];
  }
}

class WeeklyPeriod extends PeriodStrategy {
  range(date) {
    const offset = (date.getDay() + 6) % 7; // tuần bắt đầu từ thứ Hai
    const start = new Date(date);
    start.setDate(date.getDate() - offset);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return [start, end];
  }
}

class PeriodContext {
  constructor(strategy) {
    this.strategy = strategy;
  }
  range(date) {
    return this.strategy.range(date);
  }
}

// ---------- 22. TEMPLATE METHOD ----------
// Áp dụng: khung sinh báo cáo (FR-13); lớp con định nghĩa bước tổng hợp
class ReportTemplate {
  async generate(repo, userId, from, to) {
    const rows = await this.fetch(repo, userId, from, to);
    return this.format(this.aggregate(rows));
  }
  async fetch(repo, userId, from, to) {
    return repo.findTransactions(userId, from, to);
  }
  aggregate() {
    throw new Error('Lớp con phải định nghĩa');
  }
  format(result) {
    return JSON.stringify(result, null, 2);
  }
}

class SpendByCategoryReport extends ReportTemplate {
  aggregate(rows) {
    const result = {};
    for (const r of rows) {
      if (r.tx_type === 'EXPENSE') {
        result[r.category_id] = (result[r.category_id] || 0) + Number(r.amount);
      }
    }
    return result;
  }
}

class IncomeExpenseByMonthReport extends ReportTemplate {
  aggregate(rows) {
    const result = {};
    for (const r of rows) {
      const key = String(r.tx_date).slice(0, 7);
      result[key] = result[key] || { income: 0, expense: 0 };
      if (r.tx_type === 'INCOME') result[key].income += Number(r.amount);
      if (r.tx_type === 'EXPENSE') result[key].expense += Number(r.amount);
    }
    return result;
  }
}

// ---------- 23. VISITOR ----------
// Áp dụng: duyệt cây danh mục để tính tổng chi (kết hợp với Composite)
class TotalVisitor {
  constructor() {
    this.sum = 0;
  }
  visit(node) {
    this.sum += node.ownAmount;
  }
}

module.exports = {
  buildValidationChain,
  Command,
  UpdateTransactionAmountCommand,
  Expr,
  Compare,
  And,
  parseFilter,
  paginate,
  WalletMemento,
  WalletOriginator,
  Subject,
  BudgetAlertObserver,
  BudgetState,
  NormalState,
  ReachedState,
  OverState,
  ClosedState,
  stateFromName,
  PeriodStrategy,
  MonthlyPeriod,
  WeeklyPeriod,
  PeriodContext,
  ReportTemplate,
  SpendByCategoryReport,
  IncomeExpenseByMonthReport,
  TotalVisitor,
};
