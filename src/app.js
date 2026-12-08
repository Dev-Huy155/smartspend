// Ứng dụng Express: định tuyến REST API và phục vụ giao diện web (thư mục public/)
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const { getPool } = require('./db');
const { AppError } = require('./util/errors');
const { requireAuth, requireAdmin, wrap, errorHandler } = require('./middleware/auth');
const { AuthService } = require('./services/authService');
const { audit } = require('./services/auditService');
const { NotificationService } = require('./services/notificationService');
const { RecurringService } = require('./services/recurringService');
const { GoalService } = require('./services/goalService');
const { ReportService } = require('./services/reportService');
const { WalletService, CategoryService, WALLET_TYPES } = require('./module1/walletCategory');
const {
  TransactionService,
  BudgetMediator,
  listBudgets,
  createBudget,
  deleteBudget,
} = require('./module2/transactionService');
const { BudgetAlertObserver, } = require('./patterns/behavioral');
const { BudgetWarning, EmailChannelAdapter } = require('./patterns/structural');
const { DbNotificationChannel } = require('./services/notificationService');
const { SmtpMailClient } = require('./services/mailer');
const { ImportService } = require('./services/importService');
const { todayVN } = require('./util/dates');

// Lắp ráp các thành phần (Dependency Injection đơn giản)
function buildServices(pool = getPool()) {
  const notifications = new NotificationService(pool);
  const walletService = new WalletService(pool);
  const categoryService = new CategoryService(pool);
  const mailer = new SmtpMailClient();
  const observers = [
    // Bridge: cùng một cảnh báo, hai kênh gửi (trong ứng dụng và email qua SMTP)
    new BudgetAlertObserver(new BudgetWarning(new DbNotificationChannel(pool))),
    new BudgetAlertObserver(new BudgetWarning(new EmailChannelAdapter(mailer))),
  ];
  const mediator = new BudgetMediator(pool, observers);
  const transactions = new TransactionService(pool, mediator);
  return {
    pool,
    auth: new AuthService(pool, walletService, mailer),
    notifications,
    walletService,
    categoryService,
    transactions,
    importer: new ImportService(pool, mediator),
    recurring: new RecurringService(transactions, notifications, pool),
    goals: new GoalService(notifications, pool),
    reports: new ReportService(pool),
  };
}

function createApp(services = buildServices()) {
  const app = express();
  const s = services;
  // Sau proxy của nền tảng triển khai (Render, Railway...), tin X-Forwarded-Proto để biết kết nối gốc là HTTPS
  app.set('trust proxy', 1);
  // NFR-03: bật chuyển hướng HTTP sang HTTPS khi triển khai công khai
  if (process.env.FORCE_HTTPS === 'true') {
    app.use((req, res, next) => {
      if (req.secure) return next();
      res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    });
  }
  // Header bảo mật. Giao diện dùng thuộc tính style nội tuyến nên cho phép style nội tuyến.
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Kiểm tra sức khỏe cho nền tảng triển khai (không cần đăng nhập)
  app.get('/api/health', wrap(async (req, res) => {
    await s.pool.query('SELECT 1');
    res.json({ ok: true });
  }));

  // ---------- Xác thực ----------
  app.post('/api/auth/register', wrap(async (req, res) => {
    res.status(201).json(await s.auth.register(req.body || {}));
  }));
  app.get('/api/auth/google', (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).send('Chưa cấu hình Google OAuth trên máy chủ.');
    const state = crypto.randomBytes(24).toString('base64url');
    res.cookie('google_oauth_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: 10 * 60 * 1000,
    });
    const redirectUri = `${process.env.APP_URL || 'http://localhost:3000'}/api/auth/google/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  });
  app.get('/api/auth/google/callback', wrap(async (req, res) => {
    const cookies = Object.fromEntries(String(req.headers.cookie || '').split(';').map((x) => {
      const i = x.indexOf('=');
      return i < 0 ? ['', ''] : [x.slice(0, i).trim(), decodeURIComponent(x.slice(i + 1).trim())];
    }).filter(([k]) => k));
    if (!req.query.state || req.query.state !== cookies.google_oauth_state) {
      throw new AppError(400, 'Phiên xác thực Google không hợp lệ.');
    }
    if (req.query.error) throw new AppError(400, 'Người dùng đã hủy đăng nhập Google.');
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) throw new AppError(503, 'Chưa cấu hình Google OAuth trên máy chủ.');
    const redirectUri = `${process.env.APP_URL || 'http://localhost:3000'}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(req.query.code || ''),
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) throw new AppError(400, 'Không thể xác thực tài khoản Google.');
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await profileRes.json();
    if (!profileRes.ok || !profile.id || !profile.email) throw new AppError(400, 'Không lấy được thông tin tài khoản Google.');
    const result = await s.auth.loginWithGoogle({
      sub: profile.id,
      email: profile.email,
      name: profile.name,
    });
    res.clearCookie('google_oauth_state');
    res.redirect(`${process.env.APP_URL || 'http://localhost:3000'}/#google=${encodeURIComponent(result.token)}`);
  }));
  app.post('/api/auth/login', wrap(async (req, res) => {
    res.json(await s.auth.login(req.body || {}));
  }));
  app.post('/api/auth/forgot', wrap(async (req, res) => {
    res.json(await s.auth.requestPasswordReset((req.body || {}).email));
  }));
  app.post('/api/auth/reset', wrap(async (req, res) => {
    const { token, password } = req.body || {};
    res.json(await s.auth.resetPassword(token, password));
  }));
  app.get('/api/auth/me', requireAuth, wrap(async (req, res) => {
    res.json(await s.auth.me(req.user.id));
  }));
  app.put('/api/auth/password', requireAuth, wrap(async (req, res) => {
    const { oldPassword, newPassword } = req.body || {};
    res.json(await s.auth.changePassword(req.user.id, oldPassword, newPassword));
  }));

  // Mọi API bên dưới yêu cầu đăng nhập
  app.use('/api', requireAuth);

  // ---------- Tổng quan ----------
  app.get('/api/dashboard', wrap(async (req, res) => {
    const uid = req.user.id;
    const today = todayVN();
    const monthStart = `${today.slice(0, 8)}01`;
    const [wallets, summary, budgets, recent, unread] = await Promise.all([
      s.walletService.listWallets(uid),
      s.reports.summary(uid, monthStart, today),
      listBudgets(s.pool, uid),
      s.transactions.listTransactions(uid, { size: 5 }),
      s.pool.query('SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND is_read = FALSE', [uid]),
    ]);
    res.json({
      totals: wallets.totals,
      wallets: wallets.wallets,
      month: summary.totals,
      budgets: budgets.slice(0, 4),
      recent: recent.items,
      unreadNotifications: unread.rows[0].n,
    });
  }));

  // ---------- Ví (Module 1) ----------
  app.get('/api/wallets', wrap(async (req, res) => {
    res.json(await s.walletService.listWallets(req.user.id, req.query.includeArchived === 'true'));
  }));
  app.post('/api/wallets', wrap(async (req, res) => {
    res.status(201).json(await s.walletService.createWallet(req.user.id, req.body || {}));
  }));
  app.put('/api/wallets/:id', wrap(async (req, res) => {
    res.json(await s.walletService.renameWallet(req.user.id, Number(req.params.id), req.body || {}));
  }));
  app.post('/api/wallets/:id/archive', wrap(async (req, res) => {
    res.json(await s.walletService.archiveWallet(req.user.id, Number(req.params.id)));
  }));
  app.post('/api/wallets/:id/restore', wrap(async (req, res) => {
    res.json(await s.walletService.restoreWallet(req.user.id, Number(req.params.id)));
  }));
  app.get('/api/wallet-types', (req, res) => res.json(WALLET_TYPES));

  // ---------- Danh mục (Module 1) ----------
  app.get('/api/categories', wrap(async (req, res) => {
    res.json(await s.categoryService.listForUser(req.user.id));
  }));
  app.post('/api/categories', wrap(async (req, res) => {
    res.status(201).json(await s.categoryService.createCategory(req.user.id, req.body || {}));
  }));
  app.post('/api/categories/:id/archive', wrap(async (req, res) => {
    res.json(await s.categoryService.archiveCategory(req.user.id, Number(req.params.id)));
  }));
  app.put('/api/categories/:id', wrap(async (req, res) => {
    res.json(await s.categoryService.updateCategory(req.user.id, Number(req.params.id), (req.body || {}).name));
  }));

  // ---------- Giao dịch (Module 2) ----------
  app.get('/api/transactions', wrap(async (req, res) => {
    res.json(await s.transactions.listTransactions(req.user.id, req.query));
  }));
  // Nhập sao kê CSV (xem trước rồi ghi). Tên cột: Ngày, Mô tả, Số tiền.
  app.post('/api/transactions/import/preview', wrap(async (req, res) => {
    res.json(await s.importer.preview(req.user.id, req.body || {}));
  }));
  app.post('/api/transactions/import', wrap(async (req, res) => {
    const result = await s.importer.commit(req.user.id, req.body || {});
    await audit(req.user.id, 'IMPORT_CSV', `Nhập sao kê: ${result.inserted} dòng, bỏ qua ${result.skipped}`, s.pool);
    res.status(201).json(result);
  }));
  app.get('/api/transactions/export', wrap(async (req, res) => {
    const csv = await s.transactions.exportCsv(req.user.id, req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="giao-dich.csv"');
    res.send(csv);
  }));
  app.post('/api/transactions', wrap(async (req, res) => {
    const tx = await s.transactions.createTransaction(req.user.id, req.body || {});
    await audit(req.user.id, 'TRANSACTION_CREATE', `Tạo giao dịch #${tx.transaction_id}`, s.pool);
    res.status(201).json(tx);
  }));
  app.put('/api/transactions/:id', wrap(async (req, res) => {
    const tx = await s.transactions.updateTransaction(req.user.id, Number(req.params.id), req.body || {});
    await audit(req.user.id, 'TRANSACTION_UPDATE', `Sửa giao dịch #${tx.transaction_id}`, s.pool);
    res.json(tx);
  }));
  app.delete('/api/transactions/:id', wrap(async (req, res) => {
    const id = Number(req.params.id);
    const result = await s.transactions.deleteTransaction(req.user.id, id);
    await audit(req.user.id, 'TRANSACTION_DELETE', `Xóa giao dịch #${id}`, s.pool);
    res.json(result);
  }));

  // ---------- Ngân sách (FR-11) ----------
  app.get('/api/budgets', wrap(async (req, res) => {
    res.json(await listBudgets(s.pool, req.user.id));
  }));
  app.post('/api/budgets', wrap(async (req, res) => {
    res.status(201).json(await createBudget(s.pool, req.user.id, req.body || {}));
  }));
  app.delete('/api/budgets/:id', wrap(async (req, res) => {
    res.json(await deleteBudget(s.pool, req.user.id, Number(req.params.id)));
  }));

  // ---------- Báo cáo (FR-13) ----------
  app.get('/api/reports/summary', wrap(async (req, res) => {
    res.json(await s.reports.summary(req.user.id, req.query.from, req.query.to, req.query.currency || 'VND'));
  }));

  // ---------- Giao dịch định kỳ (FR-10) ----------
  app.get('/api/recurring', wrap(async (req, res) => {
    res.json(await s.recurring.list(req.user.id));
  }));
  app.post('/api/recurring', wrap(async (req, res) => {
    res.status(201).json(await s.recurring.create(req.user.id, req.body || {}));
  }));
  app.post('/api/recurring/:id/toggle', wrap(async (req, res) => {
    res.json(await s.recurring.toggle(req.user.id, Number(req.params.id)));
  }));
  app.put('/api/recurring/:id', wrap(async (req, res) => {
    res.json(await s.recurring.update(req.user.id, Number(req.params.id), req.body || {}));
  }));
  app.delete('/api/recurring/:id', wrap(async (req, res) => {
    res.json(await s.recurring.remove(req.user.id, Number(req.params.id)));
  }));
  app.post('/api/recurring/run', wrap(async (req, res) => {
    res.json(await s.recurring.runDue(req.user.id));
  }));

  // ---------- Mục tiêu tiết kiệm (FR-12) ----------
  app.get('/api/goals', wrap(async (req, res) => {
    res.json(await s.goals.list(req.user.id));
  }));
  app.post('/api/goals', wrap(async (req, res) => {
    res.status(201).json(await s.goals.create(req.user.id, req.body || {}));
  }));
  app.post('/api/goals/:id/contribute', wrap(async (req, res) => {
    res.json(await s.goals.contribute(req.user.id, Number(req.params.id), (req.body || {}).amount));
  }));
  app.put('/api/goals/:id', wrap(async (req, res) => {
    res.json(await s.goals.update(req.user.id, Number(req.params.id), req.body || {}));
  }));
  app.delete('/api/goals/:id', wrap(async (req, res) => {
    res.json(await s.goals.remove(req.user.id, Number(req.params.id)));
  }));

  // ---------- Thông báo (FR-15) ----------
  app.get('/api/notifications', wrap(async (req, res) => {
    res.json(await s.notifications.list(req.user.id));
  }));
  app.post('/api/notifications/read-all', wrap(async (req, res) => {
    res.json(await s.notifications.markAllRead(req.user.id));
  }));
  app.post('/api/notifications/:id/read', wrap(async (req, res) => {
    res.json(await s.notifications.markRead(req.user.id, Number(req.params.id)));
  }));
  app.delete('/api/notifications/:id', wrap(async (req, res) => {
    res.json(await s.notifications.remove(req.user.id, Number(req.params.id)));
  }));

  // ---------- Quản trị (FR-17, FR-18, FR-19) ----------
  app.use('/api/admin', requireAdmin);
  app.get('/api/admin/users', wrap(async (req, res) => {
    // Quản trị viên không xem số dư của người dùng (đặc tả mục 2.3)
    const { rows } = await s.pool.query(
      `SELECT user_id AS id, email, full_name AS "fullName", role, status, created_at AS "createdAt"
         FROM users ORDER BY user_id`
    );
    res.json(rows);
  }));
  app.post('/api/admin/users/:id/status', wrap(async (req, res) => {
    const id = Number(req.params.id);
    const status = (req.body || {}).status;
    if (!['ACTIVE', 'LOCKED'].includes(status)) throw new AppError(400, 'Trạng thái không hợp lệ.');
    if (id === req.user.id) throw new AppError(400, 'Không thể khóa chính tài khoản của bạn.');
    const { rows } = await s.pool.query(
      'UPDATE users SET status = $1 WHERE user_id = $2 AND role = $3 RETURNING user_id, status',
      [status, id, 'SINHVIEN']
    );
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy người dùng.');
    await audit(req.user.id, status === 'LOCKED' ? 'USER_LOCKED' : 'USER_UNLOCKED', `Tài khoản user_id=${id}`, s.pool);
    res.json(rows[0]);
  }));
  app.get('/api/admin/categories', wrap(async (req, res) => {
    const { rows } = await s.pool.query(
      'SELECT category_id AS id, category_name AS name, cat_type AS type, is_archived AS "isArchived" FROM categories WHERE is_default ORDER BY category_name'
    );
    res.json(rows);
  }));
  app.post('/api/admin/categories', wrap(async (req, res) => {
    const { name, type } = req.body || {};
    if (!name || !String(name).trim()) throw new AppError(400, 'Tên danh mục không được để trống.');
    if (!['INCOME', 'EXPENSE'].includes(type)) throw new AppError(400, 'Loại danh mục không hợp lệ.');
    const { rows } = await s.pool.query(
      'INSERT INTO categories (user_id, category_name, cat_type, is_default) VALUES (NULL, $1, $2, TRUE) RETURNING *',
      [String(name).trim(), type]
    ).catch((err) => { throw err; });
    await audit(req.user.id, 'DEFAULT_CATEGORY_CREATE', `Thêm danh mục mặc định ${rows[0].category_name}`, s.pool);
    res.status(201).json(rows[0]);
  }));
  app.post('/api/admin/categories/:id/archive', wrap(async (req, res) => {
    const { rows } = await s.pool.query(
      'UPDATE categories SET is_archived = TRUE WHERE category_id = $1 AND is_default RETURNING *',
      [Number(req.params.id)]
    );
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy danh mục mặc định.');
    await audit(req.user.id, 'DEFAULT_CATEGORY_ARCHIVE', `Lưu trữ danh mục ${rows[0].category_name}`, s.pool);
    res.json(rows[0]);
  }));
  app.get('/api/admin/audit', wrap(async (req, res) => {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
    const { rows } = await s.pool.query(
      `SELECT l.log_id AS id, l.action, l.detail, l.created_at AS "createdAt", u.email
         FROM audit_logs l LEFT JOIN users u ON u.user_id = l.user_id
        ORDER BY l.created_at DESC, l.log_id DESC LIMIT $1`,
      [limit]
    );
    res.json(rows);
  }));

  // Đường dẫn không tồn tại trong API
  app.use('/api', (req, res) => res.status(404).json({ error: 'Không tìm thấy API này.' }));
  // Mọi đường dẫn khác trả về giao diện (SPA)
  app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

  app.use(errorHandler);
  return app;
}

module.exports = { createApp, buildServices };
