// Kiểm thử các tính năng bổ sung: email và quên mật khẩu, đa tiền tệ, nhập CSV, báo cáo theo tiền tệ,
// bảo mật HTTP. Chạy trên CSDL thật: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { getPool } = require('../src/db');
const { AuthService } = require('../src/services/authService');
const { WalletService } = require('../src/module1/walletCategory');
const { EmailChannelAdapter } = require('../src/patterns/structural');
const { parseCsv, parseDate, parseAmount } = require('../src/services/importService');

const pool = getPool();
let server;
let base;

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
  return { status: res.status, data, headers: res.headers };
}

// Mailer giả: ghi lại email thay vì gửi thật
function fakeMailer() {
  const sent = [];
  return { sent, async sendMail(msg) { sent.push(msg); return { sent: true }; } };
}

const uniq = Date.now();
const email = `feat${uniq}@student.edu.vn`;
const password = 'Password1';
const newPassword = 'Matkhau2026';
let token;
let categoryExpenseId;
let categoryIncomeId;
let vndWalletId;
let usdWalletId;

async function defaultCategory(name) {
  const { rows } = await pool.query('SELECT category_id FROM categories WHERE is_default AND category_name = $1', [name]);
  return rows[0].category_id;
}

before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
  categoryExpenseId = await defaultCategory('Ăn uống');
  categoryIncomeId = await defaultCategory('Trợ cấp gia đình');

  const reg = await api('POST', '/api/auth/register', {
    body: { email, password, fullName: 'Tính Năng Mới' },
  });
  assert.equal(reg.status, 201);
  token = reg.data.token;
  const wallets = await api('GET', '/api/wallets', { token });
  vndWalletId = wallets.data.wallets[0].wallet_id;
});

after(async () => {
  server.close();
  await pool.end();
});

// ---------- Email và quên mật khẩu ----------

test('quên mật khẩu: trả lời giống nhau với email có và không có tài khoản', async () => {
  const mailer = fakeMailer();
  const auth = new AuthService(pool, new WalletService(pool), mailer);
  const unknown = await auth.requestPasswordReset(`khongco${uniq}@student.edu.vn`);
  assert.equal(mailer.sent.length, 0, 'không gửi email cho địa chỉ không tồn tại');
  const known = await auth.requestPasswordReset(email);
  assert.deepEqual(unknown, known);
  assert.equal(mailer.sent.length, 1);
  assert.equal(mailer.sent[0].to, email);
});

test('quên mật khẩu: liên kết đặt lại đổi được mật khẩu, dùng lại được là bị từ chối', async () => {
  const mailer = fakeMailer();
  const auth = new AuthService(pool, new WalletService(pool), mailer);
  await auth.requestPasswordReset(email);
  const link = mailer.sent[0].html.match(/#reset=([A-Za-z0-9_-]+)/)[1];

  const ok = await api('POST', '/api/auth/reset', { body: { token: link, password: newPassword } });
  assert.equal(ok.status, 200);

  const oldLogin = await api('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(oldLogin.status, 401, 'mật khẩu cũ không còn dùng được');
  const newLogin = await api('POST', '/api/auth/login', { body: { email, password: newPassword } });
  assert.equal(newLogin.status, 200);

  const reuse = await api('POST', '/api/auth/reset', { body: { token: link, password: 'Khacnua2026' } });
  assert.equal(reuse.status, 400, 'liên kết chỉ dùng một lần');
});

test('quên mật khẩu: liên kết hết hạn bị từ chối', async () => {
  const mailer = fakeMailer();
  const auth = new AuthService(pool, new WalletService(pool), mailer);
  await auth.requestPasswordReset(email);
  const link = mailer.sent[0].html.match(/#reset=([A-Za-z0-9_-]+)/)[1];
  await pool.query(
    `UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute'
      WHERE user_id = (SELECT user_id FROM users WHERE email = $1) AND used = FALSE`,
    [email]
  );
  const res = await api('POST', '/api/auth/reset', { body: { token: link, password: 'Hethan2026' } });
  assert.equal(res.status, 400);
});

test('mật khẩu mới phải đủ mạnh (BR-09)', async () => {
  const res = await api('POST', '/api/auth/reset', { body: { token: 'abc', password: 'yeu' } });
  assert.equal(res.status, 400);
});

test('nhắc ngân sách qua email: adapter gửi đúng tiêu đề và người nhận', async () => {
  const mailer = fakeMailer();
  const adapter = new EmailChannelAdapter(mailer);
  await adapter.send({ email: 'sv@student.edu.vn' }, { title: 'Ngân sách Ăn uống đã VƯỢT hạn mức', body: 'x' });
  assert.equal(mailer.sent[0].to, 'sv@student.edu.vn');
  assert.match(mailer.sent[0].subject, /VƯỢT/);
});

// ---------- Đa tiền tệ ----------

test('ví mới mặc định VND; tạo ví USD được; loại tiền lạ bị từ chối', async () => {
  const usd = await api('POST', '/api/wallets', { token, body: { name: 'Thẻ USD', type: 'BANK', currency: 'USD' } });
  assert.equal(usd.status, 201);
  assert.equal(usd.data.currency, 'USD');
  usdWalletId = usd.data.wallet_id;

  const bad = await api('POST', '/api/wallets', { token, body: { name: 'Vàng', type: 'CASH', currency: 'XAU' } });
  assert.equal(bad.status, 400);

  const wallets = await api('GET', '/api/wallets', { token });
  assert.equal(wallets.data.wallets.find((w) => w.wallet_id === vndWalletId).currency, 'VND');
});

test('số dư tổng được tách theo từng loại tiền, không cộng lẫn', async () => {
  await api('POST', '/api/transactions', {
    token,
    body: { walletId: vndWalletId, type: 'INCOME', amount: 1000000, date: '2026-01-02', categoryId: categoryIncomeId },
  });
  await api('POST', '/api/transactions', {
    token,
    body: { walletId: usdWalletId, type: 'INCOME', amount: 500, date: '2026-01-02', categoryId: categoryIncomeId },
  });
  const wallets = await api('GET', '/api/wallets', { token });
  assert.equal(wallets.data.totals.VND, 1000000);
  assert.equal(wallets.data.totals.USD, 500);
  assert.equal(wallets.data.totalBalance, undefined, 'không còn gộp một con số');
});

test('chuyển tiền giữa VND và USD bị từ chối', async () => {
  const res = await api('POST', '/api/transactions', {
    token,
    body: { walletId: vndWalletId, toWalletId: usdWalletId, type: 'TRANSFER', amount: 100000, date: '2026-01-03' },
  });
  assert.equal(res.status, 400);
  assert.match(res.data.error, /tỷ giá/);
});

test('báo cáo chỉ tổng hợp giao dịch đúng loại tiền được chọn', async () => {
  await api('POST', '/api/transactions', {
    token,
    body: { walletId: usdWalletId, type: 'EXPENSE', amount: 20, date: '2026-01-05', categoryId: categoryExpenseId },
  });
  const usd = await api('GET', '/api/reports/summary?from=2026-01-01&to=2026-01-31&currency=USD', { token });
  assert.equal(usd.data.currency, 'USD');
  assert.equal(usd.data.totals.expense, 20);
  const vnd = await api('GET', '/api/reports/summary?from=2026-01-01&to=2026-01-31&currency=VND', { token });
  assert.equal(vnd.data.totals.expense, 0, 'khoản chi USD không lọt vào báo cáo VND');
});

test('ngân sách USD chỉ đếm chi tiêu trong ví USD', async () => {
  const bud = await api('POST', '/api/budgets', {
    token,
    body: { categoryId: categoryExpenseId, limit: 1000, startDate: '2026-02-01', endDate: '2026-02-28', threshold: 0.8, currency: 'USD' },
  });
  assert.equal(bud.status, 201);
  await api('POST', '/api/transactions', {
    token,
    body: { walletId: vndWalletId, type: 'EXPENSE', amount: 50000, date: '2026-02-10', categoryId: categoryExpenseId },
  });
  await api('POST', '/api/transactions', {
    token,
    body: { walletId: usdWalletId, type: 'EXPENSE', amount: 300, date: '2026-02-10', categoryId: categoryExpenseId },
  });
  const list = await api('GET', '/api/budgets', { token });
  const mine = list.data.find((b) => b.budget_id === bud.data.budget_id || b.id === bud.data.budget_id || b.start_date.startsWith('2026-02'));
  assert.ok(mine, 'tìm thấy ngân sách');
  assert.equal(Number(mine.spent), 300, 'chỉ tính khoản 300 USD, không tính 50.000 VND');
});

// ---------- Nhập sao kê CSV ----------

test('phân tích CSV: ô có dấu phẩy, xuống dòng và BOM', () => {
  const rows = parseCsv('﻿Ngày,Mô tả,Số tiền\r\n15/11/2026,"Cơm, trưa",-150.000\r\n');
  assert.deepEqual(rows[1], ['15/11/2026', 'Cơm, trưa', '-150.000']);
  assert.equal(parseDate('15/11/2026'), '2026-11-15');
  assert.equal(parseDate('2026-11-15'), '2026-11-15');
  assert.equal(parseDate('31-12-2026'), null);
  assert.equal(parseAmount('-1.250.000'), -1250000);
  assert.equal(parseAmount('1,250,000'), 1250000);
  assert.equal(parseAmount('12.5'), null, 'số thập phân không được chấp nhận cho VND');
});

const csv = [
  'Ngày,Mô tả,Số tiền',
  '02/01/2026,Lương tháng 1,8000000',
  '03/01/2026,Ăn trưa,-45000',
  '04/01/2026,Dòng lỗi,abc',
  '05/01/2099,Tương lai,-1000',
].join('\n');

test('nhập CSV: xem trước đúng số dòng hợp lệ, trùng và lỗi', async () => {
  const res = await api('POST', '/api/transactions/import/preview', {
    token,
    body: { csv, walletId: vndWalletId, expenseCategoryId: categoryExpenseId, incomeCategoryId: categoryIncomeId },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.counts, { ok: 2, duplicate: 0, error: 2 });
});

test('nhập CSV: ghi dòng hợp lệ, lần nhập lại bỏ qua dòng trùng', async () => {
  const body = { csv, walletId: vndWalletId, expenseCategoryId: categoryExpenseId, incomeCategoryId: categoryIncomeId };
  const first = await api('POST', '/api/transactions/import', { token, body });
  assert.equal(first.status, 201);
  assert.deepEqual(first.data, { inserted: 2, skipped: 2 });

  const again = await api('POST', '/api/transactions/import', { token, body });
  assert.deepEqual(again.data, { inserted: 0, skipped: 4 });

  const preview = await api('POST', '/api/transactions/import/preview', { token, body });
  assert.equal(preview.data.counts.duplicate, 2);
  assert.equal(preview.data.counts.ok, 0);
});

test('nhập CSV: số dư ví được cập nhật đúng theo các dòng đã ghi', async () => {
  // Ví VND: +1.000.000 (thu), +8.000.000 và -45.000 (nhập CSV), -50.000 (chi trong ca ngân sách)
  const wallets = await api('GET', '/api/wallets', { token });
  const vnd = wallets.data.wallets.find((w) => w.wallet_id === vndWalletId);
  assert.equal(Number(vnd.balance), 1000000 + 8000000 - 45000 - 50000);
});

test('nhập CSV: thiếu cột bị từ chối và không ghi gì', async () => {
  const res = await api('POST', '/api/transactions/import', {
    token,
    body: { csv: 'Ngày,Số tiền\n02/01/2026,100', walletId: vndWalletId, expenseCategoryId: categoryExpenseId, incomeCategoryId: categoryIncomeId },
  });
  assert.equal(res.status, 400);
});

test('nhập CSV: làm số dư âm thì không ghi dòng nào (BR-03)', async () => {
  const bigSpend = 'Ngày,Mô tả,Số tiền\n06/01/2026,Mua lớn,-999999999';
  const before = await api('GET', '/api/wallets', { token });
  const balanceBefore = before.data.wallets.find((w) => w.wallet_id === vndWalletId).balance;
  const res = await api('POST', '/api/transactions/import', {
    token,
    body: { csv: bigSpend, walletId: vndWalletId, expenseCategoryId: categoryExpenseId, incomeCategoryId: categoryIncomeId },
  });
  assert.equal(res.status, 400);
  const after = await api('GET', '/api/wallets', { token });
  assert.equal(after.data.wallets.find((w) => w.wallet_id === vndWalletId).balance, balanceBefore);
});

// ---------- Bảo mật HTTP và triển khai ----------

test('có header bảo mật và endpoint kiểm tra sức khỏe', async () => {
  const res = await api('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.ok(res.headers.get('content-security-policy'), 'có Content-Security-Policy');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});
