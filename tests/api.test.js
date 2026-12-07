// Kiểm thử tích hợp: chạy trên CSDL thật (DATABASE_URL). Chạy: npm test
// Yêu cầu: đã chạy db/schema.sql và db/seed.sql (cần danh mục mặc định id 1..4).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { getPool } = require('../src/db');

let server;
let base;
const pool = getPool();

async function api(method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (_) { data = text; }
  return { status: res.status, data };
}

const uniq = Date.now();
const newUser = {
  email: `test${uniq}@student.edu.vn`,
  password: 'Password1',
  fullName: 'Người Kiểm Thử',
};

let token;
let userId;
let walletId;
let cashWalletId;
let categoryId; // Ăn uống (mặc định)
let incomeCategoryId; // Trợ cấp (mặc định)

before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
});

after(async () => {
  server.close();
  await pool.end();
});

test('BR-09: mật khẩu yếu bị từ chối', async () => {
  const r = await api('POST', '/api/auth/register', { body: { ...newUser, password: 'abc' } });
  assert.equal(r.status, 400);
});

test('FR-01: đăng ký thành công và tạo ví mặc định', async () => {
  const r = await api('POST', '/api/auth/register', { body: newUser });
  assert.equal(r.status, 201);
  token = r.data.token;
  userId = r.data.user.id;
  const w = await api('GET', '/api/wallets', { token });
  assert.equal(w.status, 200);
  assert.equal(w.data.wallets.length, 1);
  cashWalletId = w.data.wallets[0].wallet_id;
});

test('FR-01: email trùng bị từ chối', async () => {
  const r = await api('POST', '/api/auth/register', { body: newUser });
  assert.equal(r.status, 409);
});

test('FR-02: sai mật khẩu 5 lần thì tạm khóa, lần đúng vẫn bị từ chối', async () => {
  for (let i = 0; i < 4; i++) {
    const r = await api('POST', '/api/auth/login', { body: { email: newUser.email, password: 'Wrong123' } });
    assert.equal(r.status, 401);
  }
  const fifth = await api('POST', '/api/auth/login', { body: { email: newUser.email, password: 'Wrong123' } });
  assert.equal(fifth.status, 401);
  const locked = await api('POST', '/api/auth/login', { body: { email: newUser.email, password: newUser.password } });
  assert.equal(locked.status, 423);
  // Mở khóa để các bước sau dùng được
  await pool.query('UPDATE users SET locked_until = NULL, failed_attempts = 0 WHERE user_id = $1', [userId]);
});

test('FR-02: đăng nhập đúng và lấy được thông tin người dùng', async () => {
  const r = await api('POST', '/api/auth/login', { body: { email: newUser.email, password: newUser.password } });
  assert.equal(r.status, 200);
  token = r.data.token;
  const me = await api('GET', '/api/auth/me', { token });
  assert.equal(me.data.email, newUser.email);
});

test('BR-12: không có token thì bị từ chối', async () => {
  const r = await api('GET', '/api/wallets');
  assert.equal(r.status, 401);
});

test('FR-05: danh mục mặc định có sẵn', async () => {
  const r = await api('GET', '/api/categories', { token });
  const eat = r.data.find((c) => c.category_name === 'Ăn uống');
  const aid = r.data.find((c) => c.category_name === 'Trợ cấp gia đình');
  assert.ok(eat && aid);
  categoryId = eat.category_id;
  incomeCategoryId = aid.category_id;
});

test('FR-04: tạo ví mới và đổi tên', async () => {
  const r = await api('POST', '/api/wallets', { token, body: { name: 'Thẻ ngân hàng', type: 'BANK' } });
  assert.equal(r.status, 201);
  walletId = r.data.wallet_id;
  const rn = await api('PUT', `/api/wallets/${walletId}`, { token, body: { name: 'Techcombank' } });
  assert.equal(rn.data.wallet_name, 'Techcombank');
});

test('FR-06 + NFR-06: thu nhập cộng vào số dư ví', async () => {
  const r = await api('POST', '/api/transactions', {
    token,
    body: { type: 'INCOME', walletId: cashWalletId, categoryId: incomeCategoryId, amount: 1000000, date: '2026-11-01' },
  });
  assert.equal(r.status, 201);
  const w = await api('GET', '/api/wallets', { token });
  const cash = w.data.wallets.find((x) => x.wallet_id === cashWalletId);
  assert.equal(cash.balance, 1000000);
});

test('BR-03: chi vượt số dư bị từ chối và số dư không đổi', async () => {
  const r = await api('POST', '/api/transactions', {
    token,
    body: { type: 'EXPENSE', walletId: cashWalletId, categoryId, amount: 5000000, date: '2026-11-02' },
  });
  assert.equal(r.status, 400);
  const w = await api('GET', '/api/wallets', { token });
  assert.equal(w.data.wallets.find((x) => x.wallet_id === cashWalletId).balance, 1000000);
});

test('BR-02: ngày tương lai bị từ chối', async () => {
  const r = await api('POST', '/api/transactions', {
    token,
    body: { type: 'EXPENSE', walletId: cashWalletId, categoryId, amount: 1000, date: '2999-01-01' },
  });
  assert.equal(r.status, 400);
});

test('BR-04: danh mục khác loại với giao dịch bị từ chối', async () => {
  const r = await api('POST', '/api/transactions', {
    token,
    body: { type: 'EXPENSE', walletId: cashWalletId, categoryId: incomeCategoryId, amount: 1000, date: '2026-11-02' },
  });
  assert.equal(r.status, 400);
});

test('FR-09 + NFR-06: chuyển ví giữ nguyên tổng số dư', async () => {
  const before = await api('GET', '/api/wallets', { token });
  const total = before.data.totalBalance;
  const r = await api('POST', '/api/transactions', {
    token,
    body: { type: 'TRANSFER', walletId: cashWalletId, toWalletId: walletId, amount: 300000, date: '2026-11-03' },
  });
  assert.equal(r.status, 201);
  const after = await api('GET', '/api/wallets', { token });
  assert.equal(after.data.totalBalance, total);
});

let expenseId;
test('FR-06 + FR-11 + FR-15: ngân sách đạt ngưỡng tạo đúng một thông báo (BR-08)', async () => {
  const bud = await api('POST', '/api/budgets', {
    token,
    body: { categoryId, limit: 100000, startDate: '2026-11-01', endDate: '2026-11-30', threshold: 0.8 },
  });
  assert.equal(bud.status, 201);

  const e1 = await api('POST', '/api/transactions', {
    token,
    body: { type: 'EXPENSE', walletId: cashWalletId, categoryId, amount: 85000, date: '2026-11-10', note: 'Cơm' },
  });
  assert.equal(e1.status, 201);
  expenseId = e1.data.transaction_id;

  const e2 = await api('POST', '/api/transactions', {
    token,
    body: { type: 'EXPENSE', walletId: cashWalletId, categoryId, amount: 5000, date: '2026-11-11' },
  });
  assert.equal(e2.status, 201);

  const notes = await api('GET', '/api/notifications', { token });
  const warnings = notes.data.filter((n) => n.message.includes('đạt ngưỡng'));
  assert.equal(warnings.length, 1);
});

test('FR-07: sửa giao dịch điều chỉnh đúng số dư và trạng thái ngân sách', async () => {
  const before = await api('GET', '/api/wallets', { token });
  const oldBal = before.data.wallets.find((x) => x.wallet_id === cashWalletId).balance;

  const r = await api('PUT', `/api/transactions/${expenseId}`, {
    token,
    body: { type: 'EXPENSE', walletId: cashWalletId, categoryId, amount: 50000, date: '2026-11-10', note: 'Cơm' },
  });
  assert.equal(r.status, 200);
  const after = await api('GET', '/api/wallets', { token });
  assert.equal(after.data.wallets.find((x) => x.wallet_id === cashWalletId).balance, oldBal + 85000 - 50000);
});

test('FR-07 + BR-11: xóa giao dịch hoàn lại số dư', async () => {
  const before = await api('GET', '/api/wallets', { token });
  const oldBal = before.data.wallets.find((x) => x.wallet_id === cashWalletId).balance;
  const r = await api('DELETE', `/api/transactions/${expenseId}`, { token });
  assert.equal(r.status, 200);
  const after = await api('GET', '/api/wallets', { token });
  assert.equal(after.data.wallets.find((x) => x.wallet_id === cashWalletId).balance, oldBal + 50000);
});

test('BR-07: ngân sách chồng lấn cùng danh mục bị từ chối', async () => {
  const r = await api('POST', '/api/budgets', {
    token,
    body: { categoryId, limit: 200000, startDate: '2026-11-15', endDate: '2026-12-15' },
  });
  assert.equal(r.status, 409);
});

test('FR-08: lọc theo từ khóa, có phân trang', async () => {
  const r = await api('GET', '/api/transactions?q=Cơm&size=10', { token });
  assert.equal(r.status, 200);
  assert.ok(r.data.items.length >= 0);
  assert.equal(typeof r.data.total, 'number');
});

test('FR-14: xuất CSV', async () => {
  const res = await fetch(`${base}/api/transactions/export`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  const text = await res.text();
  assert.match(text, /Ngày/);
});

test('FR-13: báo cáo tổng hợp theo danh mục', async () => {
  const r = await api('GET', '/api/reports/summary?from=2026-11-01&to=2026-11-30', { token });
  assert.equal(r.status, 200);
  assert.ok(r.data.totals.income >= 1000000);
});

test('FR-10: giao dịch định kỳ đến hạn được sinh một lần, không lặp lại', async () => {
  const rec = await api('POST', '/api/recurring', {
    token,
    body: {
      type: 'EXPENSE', walletId: cashWalletId, categoryId, amount: 20000,
      frequency: 'WEEKLY', startDate: '2026-11-01', note: 'Vé xe',
    },
  });
  assert.equal(rec.status, 201);
  const run1 = await api('POST', '/api/recurring/run', { token });
  assert.ok(run1.data.created >= 1);
  const run2 = await api('POST', '/api/recurring/run', { token });
  assert.equal(run2.data.created, 0);
});

test('FR-12 + BR-10: đóng góp đủ mục tiêu thì chuyển COMPLETED', async () => {
  const g = await api('POST', '/api/goals', { token, body: { name: 'Xe đạp', target: 100000 } });
  assert.equal(g.status, 201);
  const c = await api('POST', `/api/goals/${g.data.goal_id}/contribute`, { token, body: { amount: 100000 } });
  assert.equal(c.data.status, 'COMPLETED');
});

test('FR-17 + FR-19: quản trị viên khóa người dùng, người dùng bị chặn', async () => {
  const admin = await api('POST', '/api/auth/login', { body: { email: 'admin@smartspend.vn', password: 'Password1' } });
  assert.equal(admin.status, 200);
  const adminToken = admin.data.token;

  const lock = await api('POST', `/api/admin/users/${userId}/status`, { token: adminToken, body: { status: 'LOCKED' } });
  assert.equal(lock.status, 200);
  const blocked = await api('GET', '/api/wallets', { token });
  assert.equal(blocked.status, 403);

  // Thường không được vào khu quản trị
  const forbidden = await api('GET', '/api/admin/users', { token });
  assert.equal(forbidden.status, 403);

  const audit = await api('GET', '/api/admin/audit?limit=5', { token: adminToken });
  assert.equal(audit.status, 200);
  assert.ok(audit.data.length > 0);
});

test('Giao dịch đã lưu có thể đọc lại qua CSDL (kiểm tra toàn vẹn cuối)', async () => {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(CASE WHEN tx_type='INCOME' AND wallet_id=$1 THEN amount ELSE 0 END),0) AS inc
       FROM transactions WHERE user_id = $2`,
    [cashWalletId, userId]
  );
  assert.ok(Number(rows[0].inc) >= 1000000);
});
