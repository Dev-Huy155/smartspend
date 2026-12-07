// ============================================================
// MẪU CẤU TRÚC (Structural) - 7 mẫu
// ============================================================

// ---------- 6. ADAPTER ----------
// Áp dụng: đưa dịch vụ email bên thứ ba về giao diện nội bộ send(user, message)
class ThirdPartyMailClient {
  // Giả lập SDK bên thứ ba (SMTP)
  async sendMail({ to, subject }) {
    console.log(`[SMTP] -> ${to}: ${subject}`);
  }
}

class EmailChannelAdapter {
  constructor(client) {
    this.client = client;
  }
  async send(user, message) {
    return this.client.sendMail({
      to: user.email,
      subject: message.title,
      html: message.body,
    });
  }
}

// ---------- 7. BRIDGE ----------
// Áp dụng: tách "thông báo cảnh báo ngân sách" khỏi kênh gửi (in-app / email)
class Notification {
  constructor(channel) {
    this.channel = channel;
  }
  notify(user, message) {
    return this.channel.send(user, message);
  }
}

class BudgetWarning extends Notification {
  // level: 'DAT_NGUONG' (cảnh báo) hoặc 'VUOT_HAN_MUC' (nguy hiểm)
  warn(user, level, budgetName) {
    const isOver = level === 'VUOT_HAN_MUC';
    return this.notify(user, {
      title: isOver
        ? `Ngân sách ${budgetName} đã VƯỢT hạn mức`
        : `Ngân sách ${budgetName} đã đạt ngưỡng cảnh báo`,
      body: isOver
        ? 'Tổng chi trong kỳ đã vượt hạn mức bạn đặt.'
        : 'Tổng chi trong kỳ đã chạm ngưỡng cảnh báo bạn đặt.',
      level: isOver ? 'DANGER' : 'WARNING',
    });
  }
}

class InAppChannel {
  async send(user, message) {
    console.log(`[in-app] user ${user.id}: ${message.title}`);
  }
}

// ---------- 8. COMPOSITE ----------
// Áp dụng: cây danh mục cha - con; tổng chi của cha = chi riêng + tổng các con
class CategoryNode {
  constructor(id, name) {
    this.id = id;
    this.name = name;
    this.ownAmount = 0;
    this.children = [];
  }
  add(child) {
    this.children.push(child);
    return this;
  }
  total() {
    return this.ownAmount + this.children.reduce((s, c) => s + c.total(), 0);
  }
  accept(visitor) {
    visitor.visit(this);
    this.children.forEach((c) => c.accept(visitor));
  }
}

// ---------- 9. DECORATOR ----------
// Áp dụng: thêm ghi nhật ký (audit) cho repository giao dịch (BR-11)
class TransactionRepository {
  // Giả lập: trong dự án thật là truy vấn tới bảng transactions
  async save(tx) {
    return { ...tx, transaction_id: Date.now() };
  }
}

class AuditLogDecorator {
  constructor(repo, auditLog = []) {
    this.repo = repo;
    this.auditLog = auditLog;
  }
  async save(tx) {
    const saved = await this.repo.save(tx);
    this.auditLog.push({
      action: 'TRANSACTION_SAVED',
      id: saved.transaction_id,
      at: new Date().toISOString(),
    });
    return saved;
  }
}

// ---------- 10. FACADE ----------
// Áp dụng: một giao diện đơn giản cho màn hình Tổng quan và thao tác chi tiêu nhanh
class ExpenseFacade {
  constructor(transactionService, walletService) {
    this.transactionService = transactionService;
    this.walletService = walletService;
  }
  async recordExpense(userId, data) {
    return this.transactionService.createTransaction(userId, { ...data, type: 'EXPENSE' });
  }
  async overview(userId) {
    const { wallets, totals } = await this.walletService.listWallets(userId);
    return { totals, wallets };
  }
}

// ---------- 11. FLYWEIGHT ----------
// Áp dụng: danh mục mặc định dùng chung một bản, không nhân bản cho mọi người dùng
class CategoryFlyweightPool {
  constructor() {
    this.cache = new Map();
  }
  get(id, loadFn) {
    if (!this.cache.has(id)) {
      this.cache.set(id, Object.freeze(loadFn(id)));
    }
    return this.cache.get(id);
  }
}

// ---------- 12. PROXY ----------
// Áp dụng: kiểm tra quyền sở hữu ví trước khi truy cập (BR-12)
class WalletProxy {
  constructor(walletService, userId) {
    this.walletService = walletService;
    this.userId = userId;
  }
  async getWallet(walletId) {
    const { wallets } = await this.walletService.listWallets(this.userId);
    const w = wallets.find((x) => x.wallet_id === walletId);
    if (!w) throw new Error('403: ví không thuộc người dùng (BR-12)');
    return w;
  }
}

module.exports = {
  EmailChannelAdapter,
  ThirdPartyMailClient,
  Notification,
  BudgetWarning,
  InAppChannel,
  CategoryNode,
  TransactionRepository,
  AuditLogDecorator,
  ExpenseFacade,
  CategoryFlyweightPool,
  WalletProxy,
};
