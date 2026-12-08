// SmartSpend - ứng dụng phía trình duyệt (không cần thư viện, không cần bước build)
(() => {
  'use strict';

  // ---------- Nhãn hiển thị ----------
  const LABEL = {
    wallet: { CASH: 'Tiền mặt', BANK: 'Ngân hàng', EWALLET: 'Ví điện tử', CREDIT: 'Thẻ tín dụng' },
    tx: { INCOME: 'Thu nhập', EXPENSE: 'Chi tiêu', TRANSFER: 'Chuyển ví' },
    txSymbol: { INCOME: '▲', EXPENSE: '▼', TRANSFER: '⇄' },
    txClass: { INCOME: 'income', EXPENSE: 'expense', TRANSFER: 'transfer' },
    state: { BINH_THUONG: 'Bình thường', DAT_NGUONG: 'Đạt ngưỡng', VUOT_HAN_MUC: 'Vượt hạn mức', DA_DONG: 'Đã đóng' },
    freq: { DAILY: 'Hằng ngày', WEEKLY: 'Hằng tuần', MONTHLY: 'Hằng tháng', YEARLY: 'Hằng năm' },
  };

  const state = {
    token: localStorage.getItem('ss_token'),
    user: null,
    refs: null,        // ví và danh mục đang dùng cho biểu mẫu
    txFilters: {},
    txPage: 1,
    txById: {},
    rep: null,
  };
  if (localStorage.getItem('ss_theme') === 'dark') document.body.classList.add('dark');

  // ---------- Tiện ích ----------
  const $ = (sel) => document.querySelector(sel);
  const icon = (name) => {
    const paths = {
      grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
      wallet: '<path d="M3 7.5h15a2 2 0 0 1 2 2v8H5a2 2 0 0 1-2-2z"/><path d="M3 7.5V6a2 2 0 0 1 2-2h11v3.5"/><circle cx="16" cy="13" r="1"/>',
      tx: '<path d="M7 7h11l-3-3M18 7l-3 3"/><path d="M17 17H6l3 3M6 17l3-3"/>',
      budget: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 3v4M21 12h-4"/>',
      repeat: '<path d="M20 7h-9a4 4 0 0 0-4 4v1"/><path d="m20 7-3-3M20 7l-3 3"/><path d="M4 17h9a4 4 0 0 0 4-4v-1"/><path d="m4 17 3 3M4 17l3-3"/>',
      chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
      bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 20h4"/>',
      gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2H12v-.2a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1-1.8-1.8.1-.1A1.7 1.7 0 0 0 7.5 15a1.7 1.7 0 0 0-1.6-1H5.7v-2.6h.2a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L7.1 8l1.8-1.8.1.1A1.7 1.7 0 0 0 11 6a1.7 1.7 0 0 0 1-1.6v-.2h2.6v.2A1.7 1.7 0 0 0 15.6 6a1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2V13H20a1.7 1.7 0 0 0-.6 2z"/>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      moon: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5z"/>',
      trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    };
    return `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;
  };
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Đa tiền tệ: số tiền hiển thị theo đúng loại tiền của ví hoặc ngân sách
  const SYMBOL = { VND: '₫', USD: '$', EUR: '€' };
  const money = (n, cur = 'VND') => Number(n || 0).toLocaleString('vi-VN') + ' ' + (SYMBOL[cur] || cur);
  const vnd = (n) => money(n, 'VND');
  // Tổng số dư theo từng loại tiền, không cộng lẫn
  const totalsText = (totals) => {
    const entries = Object.entries(totals || {});
    return entries.length ? entries.map(([c, v]) => money(v, c)).join(' · ') : vnd(0);
  };
  const dmy = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
  const todayVN = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  const pad = (n) => String(n).padStart(2, '0');
  function monthBounds(dateStr) {
    const [y, m] = dateStr.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return [`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(last)}`];
  }
  const qs = (obj) => {
    const p = new URLSearchParams();
    Object.entries(obj || {}).forEach(([k, v]) => {
      if (v !== '' && v !== undefined && v !== null) p.set(k, v);
    });
    return p.toString();
  };
  const field = (label, name, type = 'text', hint = '', attrs = '') =>
    `<div class="field"><label for="f-${name}">${esc(label)}</label>
       <input id="f-${name}" name="${name}" type="${type}" ${attrs}>
       ${hint ? `<div class="muted">${esc(hint)}</div>` : ''}</div>`;
  const select = (name, options, selected = '') =>
    `<select name="${name}">${options
      .map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(selected ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`)
      .join('')}</select>`;
  const stat = (label, value) => `<div class="card stat" style="margin:0"><div class="label">${esc(label)}</div><div class="value">${value}</div></div>`;

  let toastTimer;
  function toast(msg, kind = '') {
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'toast ' + kind;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  async function api(method, path, body) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    const res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    const data = isJson ? await res.json() : null;
    if (res.status === 401 && state.token && !path.startsWith('/api/auth/')) {
      logout();
      toast('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.', 'error');
      throw new Error('expired');
    }
    if (!res.ok) throw new Error((data && data.error) || 'Có lỗi xảy ra, vui lòng thử lại.');
    return data;
  }

  // Bắt lỗi cho mọi thao tác giao diện
  async function guard(fn) {
    try {
      await fn();
    } catch (e) {
      if (e.message !== 'expired') toast(e.message, 'error');
    }
  }

  // Hộp thoại dùng chung. onSubmit nhận FormData; ném lỗi thì hiển thị trong hộp thoại.
  function openModal(title, bodyHtml, onSubmit, { submitText = 'Lưu', afterRender } = {}) {
    const root = $('#modal-root');
    root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true">
          <div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="btn-small" data-close>✕</button></div>
          <form id="modal-form">
            ${bodyHtml}
            <div class="form-error" id="form-error"></div>
            <div class="modal-actions">
              <button type="button" data-close>Hủy</button>
              <button type="submit" class="btn-primary">${esc(submitText)}</button>
            </div>
          </form>
        </div>
      </div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelectorAll('[data-close]').forEach((b) => (b.onclick = close));
    root.querySelector('.modal-backdrop').addEventListener('click', (e) => {
      if (e.target.classList.contains('modal-backdrop')) close();
    });
    const form = $('#modal-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        await onSubmit(new FormData(form), form);
        close();
      } catch (err) {
        if (err.message === 'expired') return close();
        $('#form-error').textContent = err.message;
        btn.disabled = false;
      }
    });
    if (afterRender) afterRender(form);
    return close;
  }

  // ---------- Phiên đăng nhập ----------
  function setSession(token, user) {
    state.token = token;
    state.user = user;
    state.refs = null;
    localStorage.setItem('ss_token', token);
  }

  function logout() {
    state.token = null;
    state.user = null;
    state.refs = null;
    localStorage.removeItem('ss_token');
    if (location.hash) history.replaceState(null, '', '#/dashboard');
    render();
  }

  // Ví và danh mục dùng cho các biểu mẫu
  async function refs(force = false) {
    if (!state.refs || force) {
      const [w, c] = await Promise.all([api('GET', '/api/wallets'), api('GET', '/api/categories')]);
      state.refs = { wallets: w.wallets, totals: w.totals, categories: c };
    }
    return state.refs;
  }

  // ---------- Đăng nhập / đăng ký ----------
  function renderAuth(mode = 'login') {
    $('#app').innerHTML = `
      <div class="auth-wrap">
        <section class="auth-visual">
          <div class="auth-brand"><span class="brand-mark">S</span> SmartSpend</div>
          <div>
            <h2>Quản lý tiền của bạn, <span>kiểm soát tương lai.</span></h2>
            <div class="auth-benefits">
              <div class="auth-benefit"><i>✓</i><span>Theo dõi thu chi và số dư theo thời gian thực</span></div>
              <div class="auth-benefit"><i>✓</i><span>Ngân sách thông minh cho từng danh mục</span></div>
              <div class="auth-benefit"><i>✓</i><span>Tiết kiệm đều đặn theo mục tiêu cá nhân</span></div>
            </div>
          </div>
        </section>
        <main class="auth-panel">
          <div class="auth-card">
            <div class="brand-lockup"><span class="brand-mark">S</span> SmartSpend</div>
            <div class="sub">${mode === 'login' ? 'Chào mừng trở lại! Hãy tiếp tục hành trình tài chính.' : 'Tạo tài khoản để bắt đầu quản lý tài chính thông minh.'}</div>
            <div class="tabs">
              <button data-tab="login" class="${mode === 'login' ? 'active' : ''}">Đăng nhập</button>
              <button data-tab="register" class="${mode === 'register' ? 'active' : ''}">Đăng ký</button>
            </div>
            <form id="auth-form">
              ${mode === 'register' ? field('Họ và tên', 'fullName', 'text', '', 'required') : ''}
              ${field('Email', 'email', 'email', '', 'required')}
              ${field('Mật khẩu', 'password', 'password',
                mode === 'register' ? 'Tối thiểu 8 ký tự, có chữ hoa, chữ thường và chữ số' : '', 'required')}
              ${mode === 'login' ? '<div style="text-align:right;margin:-4px 0 12px"><a href="#" id="forgot-link">Quên mật khẩu?</a></div>' : ''}
              <div class="form-error" id="auth-error"></div>
              <button type="submit" class="btn-primary" style="width:100%;height:46px">${mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</button>
            </form>
            <div style="display:flex;align-items:center;gap:10px;margin:16px 0;color:var(--muted);font-size:12px"><span style="height:1px;background:var(--border);flex:1"></span>hoặc<span style="height:1px;background:var(--border);flex:1"></span></div>
            <button type="button" id="google-login" style="width:100%;height:46px;background:#fff;color:#334155">
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.26-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.71-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.46.35 2.84.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.34l2.58-2.58A8.65 8.65 0 0 0 9 0 9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>
              Tiếp tục với Google
            </button>
          </div>
        </main>
      </div>`;

    $('#app').querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => renderAuth(b.dataset.tab)));
    const forgotLink = $('#forgot-link');
    if (forgotLink) forgotLink.onclick = (e) => { e.preventDefault(); renderForgot(); };
    $('#google-login').onclick = () => { location.href = '/api/auth/google'; };
    const passwordInput = $('#f-password');
    if (passwordInput) {
      passwordInput.style.paddingRight = '46px';
      const wrap = passwordInput.parentElement;
      wrap.style.position = 'relative';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'password-toggle';
      toggle.textContent = 'Hiện';
      toggle.setAttribute('aria-label', 'Hiện hoặc ẩn mật khẩu');
      toggle.onclick = () => {
        const show = passwordInput.type === 'password';
        passwordInput.type = show ? 'text' : 'password';
        toggle.textContent = show ? 'Ẩn' : 'Hiện';
      };
      wrap.appendChild(toggle);
    }
    $('#auth-form').onsubmit = async (e) => {
      e.preventDefault();
      const submit = e.target.querySelector('[type=submit]');
      submit.disabled = true;
      submit.textContent = 'Đang xử lý...';
      const body = Object.fromEntries(new FormData(e.target));
      try {
        const data = await api('POST', mode === 'login' ? '/api/auth/login' : '/api/auth/register', body);
        setSession(data.token, data.user);
        go('#/dashboard');
      } catch (err) {
        $('#auth-error').textContent = err.message;
        submit.disabled = false;
        submit.textContent = mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản';
      }
    };
  }

  // ---------- Nhập sao kê CSV: chọn file, xem trước, rồi ghi ----------
  async function importModal() {
    const r = await refs();
    const expenseCats = r.categories.filter((c) => c.cat_type === 'EXPENSE' && !c.is_archived);
    const incomeCats = r.categories.filter((c) => c.cat_type === 'INCOME' && !c.is_archived);
    const walletOpts = r.wallets.map((w) => ({ value: w.wallet_id, label: `${w.wallet_name} (${w.currency})` }));
    openModal(
      'Nhập sao kê CSV',
      `
        <p class="muted" style="margin-top:0">File cần có tiêu đề: <b>Ngày, Mô tả, Số tiền</b>. Ngày dạng dd/mm/yyyy hoặc yyyy-mm-dd. Số âm là chi tiêu, số dương là thu nhập. Dòng đã nhập trước đó sẽ bị bỏ qua.</p>
        <div class="field"><label>Ví nhận giao dịch</label>${select('walletId', walletOpts)}</div>
        <div class="field"><label>Danh mục cho khoản chi</label>${select('expenseCategoryId', expenseCats.map((c) => ({ value: c.category_id, label: c.category_name })))}</div>
        <div class="field"><label>Danh mục cho khoản thu</label>${select('incomeCategoryId', incomeCats.map((c) => ({ value: c.category_id, label: c.category_name })))}</div>
        <div class="field"><label>File CSV</label><input type="file" id="imp-file" accept=".csv,text/csv"></div>
        <div id="imp-out"></div>
        <div class="form-error" id="imp-error"></div>
      `,
      async () => {
        if (!lastCsv) lastCsv = await readText();
        const result = await api('POST', '/api/transactions/import', importPayload());
        toast(`Đã nhập ${result.inserted} dòng, bỏ qua ${result.skipped} dòng.`, 'success');
        state.refs = null;
        render();
      },
      { submitText: 'Nhập vào ví' }
    );

    const readText = () => new Promise((resolve, reject) => {
      const file = $('#imp-file').files[0];
      if (!file) return reject(new Error('Vui lòng chọn file CSV.'));
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(new Error('Không đọc được file.'));
      fr.readAsText(file, 'utf-8');
    });
    let lastCsv = null;
    // Chỉ đọc các ô trong hộp thoại, không đọc nhầm form lọc của trang Giao dịch
    const modalValue = (name) => $('#modal-root').querySelector(`[name=${name}]`).value;
    const importPayload = () => ({
      csv: lastCsv,
      walletId: Number(modalValue('walletId')),
      expenseCategoryId: modalValue('expenseCategoryId') || null,
      incomeCategoryId: modalValue('incomeCategoryId') || null,
    });

    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.textContent = 'Xem trước';
    previewBtn.className = 'btn-small';
    $('#imp-file').closest('.field').after(previewBtn);
    previewBtn.onclick = async () => {
      $('#imp-error').textContent = '';
      try {
        lastCsv = await readText();
        const p = await api('POST', '/api/transactions/import/preview', importPayload());
        const rowsHtml = p.rows.map((x) => `
          <tr>
            <td>${x.line}</td><td style="white-space:nowrap">${esc(x.date)}</td><td>${esc(x.description)}</td>
            <td>${x.type === 'INCOME' ? '▲ Thu' : x.type === 'EXPENSE' ? '▼ Chi' : '—'}</td>
            <td class="num">${typeof x.amount === 'number' ? money(x.amount) : esc(x.amount)}</td>
            <td>${x.status === 'OK' ? 'Sẽ nhập' : x.status === 'TRUNG' ? 'Đã có, bỏ qua' : '⚠ ' + esc(x.error)}</td>
          </tr>`).join('');
        $('#imp-out').innerHTML = `
          <p><b>Sẽ nhập: ${p.counts.ok}</b> · Trùng: ${p.counts.duplicate} · Lỗi: ${p.counts.error}</p>
          <div style="overflow-x:auto;max-height:260px"><table>
            <thead><tr><th>Dòng</th><th>Ngày</th><th>Mô tả</th><th>Loại</th><th class="num">Số tiền</th><th>Trạng thái</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table></div>`;
      } catch (err) {
        $('#imp-error').textContent = err.message;
      }
    };
  }

  // Quên mật khẩu: người dùng nhập email, hệ thống gửi liên kết đặt lại
  function renderForgot() {
    $('#app').innerHTML = `
      <div class="auth-wrap"><div class="auth-card">
        <div class="brand">SmartSpend</div>
        <div class="sub">Đặt lại mật khẩu</div>
        <form id="forgot-form">
          ${field('Email', 'email', 'email', 'Nhập email đã đăng ký để nhận liên kết', 'required')}
          <div class="form-error" id="auth-error"></div>
          <button type="submit" class="btn-primary">Gửi liên kết</button>
        </form>
        <div class="muted" id="auth-ok" style="margin-top:14px"></div>
        <p style="margin-top:14px"><a href="#" id="back-login">← Quay lại đăng nhập</a></p>
      </div></div>`;
    $('#back-login').onclick = (e) => { e.preventDefault(); renderAuth(); };
    $('#forgot-form').onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target));
      try {
        const data = await api('POST', '/api/auth/forgot', body);
        $('#auth-error').textContent = '';
        $('#auth-ok').textContent = data.message;
      } catch (err) {
        $('#auth-error').textContent = err.message;
      }
    };
  }

  // Mở liên kết trong email (#reset=...): nhập mật khẩu mới
  function renderReset(token) {
    $('#app').innerHTML = `
      <div class="auth-wrap"><div class="auth-card">
        <div class="brand">SmartSpend</div>
        <div class="sub">Đặt mật khẩu mới</div>
        <form id="reset-form">
          ${field('Mật khẩu mới', 'password', 'password', 'Tối thiểu 8 ký tự, có chữ hoa, chữ thường và chữ số', 'required')}
          <div class="form-error" id="auth-error"></div>
          <button type="submit" class="btn-primary">Đặt lại mật khẩu</button>
        </form>
      </div></div>`;
    $('#reset-form').onsubmit = async (e) => {
      e.preventDefault();
      const password = new FormData(e.target).get('password');
      try {
        await api('POST', '/api/auth/reset', { token, password });
        history.replaceState(null, '', '#/');
        renderAuth();
        $('#auth-error').className = 'muted';
        $('#auth-error').textContent = 'Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.';
      } catch (err) {
        $('#auth-error').textContent = err.message;
      }
    };
  }

  // ---------- Khung ứng dụng và điều hướng ----------
  const NAV = [
    ['#/dashboard', 'Tổng quan', 'grid'],
    ['#/transactions', 'Giao dịch', 'tx'],
    ['#/wallets', 'Ví & danh mục', 'wallet'],
    ['#/budgets', 'Ngân sách', 'budget'],
    ['#/planning', 'Định kỳ & tiết kiệm', 'repeat'],
    ['#/reports', 'Báo cáo', 'chart'],
    ['#/notifications', 'Thông báo', 'bell'],
    ['#/settings', 'Cài đặt', 'gear'],
  ];

  function renderShell(active) {
    const items = [...NAV];
    if (state.user.role === 'ADMIN') items.push(['#/admin', 'Quản trị', 'shield']);
    const initials = String(state.user.fullName || state.user.email || 'S').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
    $('#app').innerHTML = `
      <div class="shell">
        <aside class="sidebar">
          <div class="brand"><span class="brand-mark">S</span><span>SmartSpend</span></div>
          <div class="nav-label">Không gian làm việc</div>
          ${items.map(([h, t, i]) => `
            <a href="${h}" class="nav-link ${h === active ? 'active' : ''}">
              ${icon(i)}
              <span>${t}</span>
              ${h === '#/notifications' ? '<span class="badge" id="nav-badge" hidden>0</span>' : ''}
            </a>`).join('')}
          <div class="spacer"></div>
          <div class="me"><strong>${esc(state.user.fullName)}</strong>${esc(state.user.email)}</div>
          <a href="#" id="logout" class="nav-link"><span class="nav-icon">↪</span><span>Đăng xuất</span></a>
        </aside>
        <div class="app-area">
          <header class="topbar">
            <div class="global-search">${icon('search')}<input id="global-search" type="search" placeholder="Tìm kiếm giao dịch, ví, danh mục..." aria-label="Tìm kiếm toàn hệ thống"><span class="search-key">⌘K</span></div>
            <div class="topbar-actions">
              <button class="icon-btn" id="theme-toggle" title="Chuyển giao diện sáng/tối" aria-label="Chuyển giao diện sáng/tối">${icon('moon')}</button>
              <button class="icon-btn" id="top-notifications" title="Thông báo" aria-label="Thông báo">${icon('bell')}</button>
              <button class="btn-primary" id="quick-add">${icon('plus')}<span class="quick-label">Nạp nhanh</span></button>
              <div class="avatar" title="${esc(state.user.fullName)}">${esc(initials)}</div>
            </div>
          </header>
          <main class="main" id="view"></main>
        </div>
      </div>`;
    $('#logout').onclick = (e) => { e.preventDefault(); logout(); };
    $('#theme-toggle').onclick = () => {
      document.body.classList.toggle('dark');
      localStorage.setItem('ss_theme', document.body.classList.contains('dark') ? 'dark' : 'light');
    };
    $('#top-notifications').onclick = () => go('#/notifications');
    $('#quick-add').onclick = () => guard(txModal);
    const search = $('#global-search');
    search.onkeydown = (e) => {
      if (e.key !== 'Enter') return;
      state.txFilters = { q: search.value.trim() };
      state.txPage = 1;
      go('#/transactions');
    };
  }

  function updateBadge(n) {
    const b = $('#nav-badge');
    if (!b) return;
    b.textContent = n;
    b.hidden = !n;
  }

  function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  const VIEWS = {};

  // Các lần vẽ lại được xếp hàng để một màn hình đang tải không ghi đè màn hình mới hơn
  let renderQueue = Promise.resolve();
  function render() {
    renderQueue = renderQueue.then(draw, draw);
    return renderQueue;
  }

  async function draw() {
    const googleLogin = location.hash.match(/^#google=(.+)$/);
    if (googleLogin) {
      try {
        const token = decodeURIComponent(googleLogin[1]);
        const temp = state.token;
        state.token = token;
        const user = await api('GET', '/api/auth/me');
        setSession(token, user);
        history.replaceState(null, '', '#/dashboard');
        state.token = token;
      } catch (err) {
        state.token = null;
        localStorage.removeItem('ss_token');
        history.replaceState(null, '', '#/');
        renderAuth();
        toast('Không thể đăng nhập bằng Google. Vui lòng thử lại.', 'error');
        return;
      }
    }
    if (!state.token) {
      const reset = location.hash.match(/^#reset=([A-Za-z0-9_-]+)$/);
      return reset ? renderReset(reset[1]) : renderAuth();
    }
    if (!state.user) {
      try {
        state.user = await api('GET', '/api/auth/me');
      } catch (e) {
        if (e.message !== 'expired') logout();
        return;
      }
    }
    const hash = location.hash && VIEWS[location.hash] ? location.hash : '#/dashboard';
    renderShell(hash);
    await guard(() => VIEWS[hash]());
  }

  window.addEventListener('hashchange', render);

  // ---------- Thành phần dùng chung ----------
  const txBadge = (type) => `<span class="${LABEL.txClass[type]}">${LABEL.txSymbol[type]} ${LABEL.tx[type]}</span>`;
  const amountText = (t) => {
    const sign = t.tx_type === 'INCOME' ? '+' : t.tx_type === 'EXPENSE' ? '−' : '⇄ ';
    return sign + money(t.amount, t.wallet_currency);
  };

  function txTable(rows, { compact = false, actions = false } = {}) {
    if (!rows.length) return '<div class="empty">Chưa có giao dịch nào.</div>';
    return `
      <div style="overflow-x:auto"><table>
        <thead><tr>
          <th>Ngày</th><th>Loại</th><th>Danh mục</th>
          ${compact ? '' : '<th class="hide-sm">Ví</th>'}
          <th>Ghi chú</th><th class="num">Số tiền</th>
          ${actions ? '<th></th>' : ''}
        </tr></thead>
        <tbody>
          ${rows.map((t) => `
            <tr>
              <td>${dmy(t.tx_date)}</td>
              <td>${txBadge(t.tx_type)}</td>
              <td>${esc(t.category_name || '—')}</td>
              ${compact ? '' : `<td class="hide-sm">${esc(t.wallet_name)}</td>`}
              <td class="muted">${esc(t.note || '')}</td>
              <td class="num ${LABEL.txClass[t.tx_type]}">${amountText(t)}</td>
              ${actions ? `<td class="num">
                <button class="btn-small" data-edit="${t.transaction_id}">Sửa</button>
                <button class="btn-small btn-danger" data-del="${t.transaction_id}">Xóa</button></td>` : ''}
            </tr>`).join('')}
        </tbody>
      </table></div>`;
  }

  function budgetItem(b) {
    const pct = Math.min(100, b.percent);
    const cls = b.state === 'VUOT_HAN_MUC' ? 'over' : b.state === 'DAT_NGUONG' ? 'warn' : '';
    return `
      <div>
        <div class="toolbar" style="margin:0">
          <strong>${esc(b.name)}</strong>
          <span class="tag state-${b.state}">${LABEL.state[b.state]}</span>
        </div>
        <div class="progress"><div class="${cls}" style="width:${pct}%"></div></div>
        <div class="muted">${money(b.spent, b.currency)} / ${money(b.limit, b.currency)} · ${b.percent}% · ${dmy(b.startDate)} – ${dmy(b.endDate)}</div>
      </div>`;
  }

  async function exportCsv(filters) {
    const res = await fetch('/api/transactions/export?' + qs(filters), {
      headers: { Authorization: 'Bearer ' + state.token },
    });
    if (!res.ok) throw new Error('Không xuất được file CSV.');
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = 'giao-dich.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---------- Tổng quan ----------
  VIEWS['#/dashboard'] = async () => {
    // Tự sinh giao dịch định kỳ đến hạn khi mở ứng dụng (FR-10)
    const run = await api('POST', '/api/recurring/run');
    if (run.created > 0) toast(`Đã tự động tạo ${run.created} giao dịch định kỳ đến hạn.`, 'success');

    const d = await api('GET', '/api/dashboard');
    updateBadge(d.unreadNotifications);
    $('#view').innerHTML = `
      <div class="page-head">
        <div>
          <h1>Chào buổi sáng, ${esc((state.user.fullName || '').split(' ').slice(-1)[0] || 'bạn')} 👋</h1>
          <p class="page-subtitle">Chúc bạn một ngày quản lý tài chính hiệu quả.</p>
        </div>
        <button class="btn-primary" id="dash-add">+ Thêm giao dịch</button>
      </div>
      <div class="grid-cards">
        <div class="card stat">
          <div class="stat-top"><div class="stat-icon">${icon('wallet')}</div><span class="delta">Tất cả ví</span></div>
          <div><div class="label">Tổng số dư</div><div class="value">${totalsText(d.totals)}</div></div>
        </div>
        <div class="card stat">
          <div class="stat-top"><div class="stat-icon income">${icon('trend')}</div><span class="delta">Tháng này</span></div>
          <div><div class="label">Thu nhập</div><div class="value income">+ ${vnd(d.month.income)}</div></div>
        </div>
        <div class="card stat">
          <div class="stat-top"><div class="stat-icon expense">${icon('tx')}</div><span class="delta" style="background:var(--expense-soft);color:var(--expense)">Tháng này</span></div>
          <div><div class="label">Chi tiêu</div><div class="value expense">− ${vnd(d.month.expense)}</div></div>
        </div>
        <div class="card stat">
          <div class="stat-top"><div class="stat-icon warning">${icon('budget')}</div><span class="delta" style="background:var(--warning-soft);color:var(--warning)">Khả dụng</span></div>
          <div><div class="label">Còn lại</div><div class="value">${vnd(d.month.net)}</div></div>
        </div>
      </div>
      <div class="two-col">
        <div class="card">
          <div class="toolbar"><h2>Tiến độ ngân sách</h2><a class="view-link" href="#/budgets">Quản lý →</a></div>
          ${d.budgets.length
            ? d.budgets.map((b) => `<div class="budget-row">${budgetItem(b)}</div>`).join('')
            : '<div class="empty">Chưa có ngân sách. <a href="#/budgets">Đặt ngân sách</a></div>'}
        </div>
        <div class="card">
          <div class="toolbar"><h2>Số dư theo ví</h2><a class="view-link" href="#/wallets">Quản lý →</a></div>
          <table><tbody>
            ${d.wallets.map((w) => `<tr><td><strong>${esc(w.wallet_name)}</strong><div class="muted">${LABEL.wallet[w.wallet_type]}</div></td><td class="num"><strong>${money(w.balance, w.currency)}</strong></td></tr>`).join('')}
          </tbody></table>
        </div>
      </div>
      <div class="card">
        <div class="toolbar"><h2>Giao dịch gần đây</h2><a class="view-link" href="#/transactions">Xem tất cả →</a></div>
        ${txTable(d.recent, { compact: true })}
      </div>`;
    $('#dash-add').onclick = () => guard(txModal);
  };

  // ---------- Giao dịch ----------
  VIEWS['#/transactions'] = async () => {
    const r = await refs();
    const f = state.txFilters;
    $('#view').innerHTML = `
      <div class="toolbar">
        <h1>Giao dịch</h1>
        <div class="right">
          <button id="btn-import">Nhập sao kê CSV</button>
          <button id="btn-export">Xuất CSV</button>
          <button class="btn-primary" id="btn-add-tx">+ Thêm giao dịch</button>
        </div>
      </div>
      <form class="card filter-card" id="filter-form">
        <div class="form-row">
          <div class="field"><label>Từ ngày</label><input type="date" name="from" value="${esc(f.from || '')}"></div>
          <div class="field"><label>Đến ngày</label><input type="date" name="to" value="${esc(f.to || '')}"></div>
          <div class="field"><label>Loại</label>${select('type', [
            { value: '', label: 'Tất cả' },
            { value: 'INCOME', label: 'Thu nhập' },
            { value: 'EXPENSE', label: 'Chi tiêu' },
            { value: 'TRANSFER', label: 'Chuyển ví' },
          ], f.type || '')}</div>
          <div class="field"><label>Ví</label>${select('walletId', [
            { value: '', label: 'Tất cả ví' },
            ...r.wallets.map((w) => ({ value: w.wallet_id, label: w.wallet_name })),
          ], f.walletId || '')}</div>
          <div class="field"><label>Danh mục</label>${select('categoryId', [
            { value: '', label: 'Tất cả danh mục' },
            ...r.categories.map((c) => ({ value: c.category_id, label: c.category_name })),
          ], f.categoryId || '')}</div>
          <div class="field"><label>Từ khóa ghi chú</label><input name="q" value="${esc(f.q || '')}"></div>
          <div class="field"><label>Số tiền từ</label><input type="number" name="minAmount" min="0" value="${esc(f.minAmount || '')}"></div>
          <div class="field"><label>Số tiền đến</label><input type="number" name="maxAmount" min="0" value="${esc(f.maxAmount || '')}"></div>
        </div>
        <div class="modal-actions" style="margin-top:0">
          <button type="button" id="btn-clear">Xóa bộ lọc</button>
          <button class="btn-primary" type="submit">Lọc</button>
        </div>
      </form>
      <div class="card table-card" id="tx-list"><div class="empty">Đang tải...</div></div>`;

    $('#btn-add-tx').onclick = () => txModal();
    $('#btn-export').onclick = () => guard(() => exportCsv(state.txFilters));
    $('#btn-import').onclick = () => guard(() => importModal());
    $('#filter-form').onsubmit = (e) => {
      e.preventDefault();
      state.txFilters = Object.fromEntries(new FormData(e.target));
      state.txPage = 1;
      guard(loadTxList);
    };
    $('#btn-clear').onclick = () => { state.txFilters = {}; state.txPage = 1; render(); };
    await loadTxList();
  };

  async function loadTxList() {
    const data = await api('GET', '/api/transactions?' + qs({ ...state.txFilters, page: state.txPage, size: 15 }));
    const pages = Math.max(1, Math.ceil(data.total / data.size));
    state.txById = Object.fromEntries(data.items.map((t) => [t.transaction_id, t]));
    $('#tx-list').innerHTML = `
      ${txTable(data.items, { actions: true })}
      <div class="pager">
        <span class="muted">Trang ${data.page}/${pages} · ${data.total} giao dịch</span>
        <button class="btn-small" id="prev" ${data.page <= 1 ? 'disabled' : ''}>← Trước</button>
        <button class="btn-small" id="next" ${data.page >= pages ? 'disabled' : ''}>Sau →</button>
      </div>`;
    $('#prev').onclick = () => { state.txPage--; guard(loadTxList); };
    $('#next').onclick = () => { state.txPage++; guard(loadTxList); };
    $('#tx-list').querySelectorAll('[data-edit]').forEach((b) =>
      (b.onclick = () => guard(() => txModal(state.txById[b.dataset.edit]))));
    $('#tx-list').querySelectorAll('[data-del]').forEach((b) =>
      (b.onclick = () => guard(() => deleteTx(b.dataset.del))));
  }

  async function deleteTx(id) {
    if (!confirm('Xóa giao dịch này? Số dư ví sẽ được hoàn lại.')) return;
    await api('DELETE', `/api/transactions/${id}`);
    toast('Đã xóa giao dịch.', 'success');
    render();
  }

  async function txModal(tx = null) {
    const r = await refs(true);
    const walletOpts = r.wallets.map((w) => ({ value: w.wallet_id, label: w.wallet_name }));
    const type = tx ? tx.tx_type : 'EXPENSE';
    openModal(
      tx ? 'Sửa giao dịch' : 'Thêm giao dịch',
      `
        <div class="field"><label>Loại giao dịch</label>${select('type', [
          { value: 'EXPENSE', label: '▼ Chi tiêu' },
          { value: 'INCOME', label: '▲ Thu nhập' },
          { value: 'TRANSFER', label: '⇄ Chuyển ví' },
        ], type)}</div>
        <div class="form-row">
          <div class="field"><label>Số tiền (VND)</label>
            <input type="number" name="amount" min="1" step="1" required value="${tx ? tx.amount : ''}"></div>
          <div class="field"><label>Ngày</label>
            <input type="date" name="date" max="${todayVN()}" required value="${tx ? dmy(tx.tx_date).split('/').reverse().join('-') : todayVN()}"></div>
        </div>
        <div class="form-row">
          <div class="field"><label id="lbl-wallet">Ví</label>${select('walletId', walletOpts, tx ? tx.wallet_id : '')}</div>
          <div class="field" id="wrap-to"><label>Ví nhận</label>${select('toWalletId', walletOpts, tx ? tx.to_wallet_id : '')}</div>
        </div>
        <div class="field" id="wrap-cat"><label>Danh mục</label><select name="categoryId" id="cat-select"></select></div>
        <div class="field"><label>Ghi chú</label><input name="note" maxlength="255" value="${esc(tx ? tx.note || '' : '')}"></div>
      `,
      async (fd) => {
        const t = fd.get('type');
        const body = {
          type: t,
          walletId: Number(fd.get('walletId')),
          toWalletId: t === 'TRANSFER' ? Number(fd.get('toWalletId')) : null,
          categoryId: t === 'TRANSFER' ? null : Number(fd.get('categoryId')),
          amount: Number(fd.get('amount')),
          date: fd.get('date'),
          note: fd.get('note') || null,
        };
        if (tx) await api('PUT', `/api/transactions/${tx.transaction_id}`, body);
        else await api('POST', '/api/transactions', body);
        toast(tx ? 'Đã cập nhật giao dịch.' : 'Đã lưu giao dịch.', 'success');
        render();
      },
      {
        afterRender: (form) => {
          const sync = () => {
            const t = form.elements.type.value;
            form.querySelector('#wrap-to').style.display = t === 'TRANSFER' ? '' : 'none';
            form.querySelector('#wrap-cat').style.display = t === 'TRANSFER' ? 'none' : '';
            form.querySelector('#lbl-wallet').textContent = t === 'TRANSFER' ? 'Ví chuyển đi' : 'Ví';
            const sel = form.querySelector('#cat-select');
            const current = sel.value || (tx && tx.category_id) || '';
            sel.innerHTML = '<option value="">— Chọn danh mục —</option>' + r.categories
              .filter((c) => c.cat_type === t)
              .map((c) => `<option value="${c.category_id}" ${String(c.category_id) === String(current) ? 'selected' : ''}>${esc(c.category_name)}</option>`)
              .join('');
          };
          form.elements.type.onchange = sync;
          sync();
        },
      }
    );
  }

  // ---------- Ví & danh mục ----------
  function catList(cats, type) {
    const list = cats.filter((c) => c.cat_type === type);
    if (!list.length) return '<div class="empty">Chưa có danh mục.</div>';
    return `<table><tbody>${list.map((c) => `
      <tr>
        <td>${esc(c.category_name)}</td>
        <td>${c.is_default ? '<span class="tag default">Mặc định</span>' : '<span class="tag">Của bạn</span>'}</td>
        <td class="num">${c.is_default ? '' : `<div style="display:flex;justify-content:flex-end;gap:6px"><button class="btn-small" data-cat-edit="${c.category_id}" data-cat-name="${esc(c.category_name)}">Sửa</button><button class="btn-small btn-danger" data-cat-archive="${c.category_id}">Lưu trữ</button></div>`}</td>
      </tr>`).join('')}</tbody></table>`;
  }

  VIEWS['#/wallets'] = async () => {
    const r = await refs(true);
    const all = await api('GET', '/api/wallets?includeArchived=true');
    const tab = state.walletTab || 'ACTIVE';
    const visibleWallets = all.wallets.filter((w) => tab === 'ARCHIVED' ? w.is_archived : tab === 'ALL' ? true : !w.is_archived);
    $('#view').innerHTML = `
      <div class="toolbar">
        <h1>Ví & danh mục</h1>
        <div class="right">
          <button class="btn-primary" id="btn-add-wallet">+ Thêm ví</button>
          <button id="btn-add-cat">+ Thêm danh mục</button>
        </div>
      </div>
      <div class="tabs wallet-tabs">
        <button data-wallet-tab="ACTIVE" class="${tab === 'ACTIVE' ? 'active' : ''}">Đang dùng</button>
        <button data-wallet-tab="ALL" class="${tab === 'ALL' ? 'active' : ''}">Tất cả</button>
        <button data-wallet-tab="ARCHIVED" class="${tab === 'ARCHIVED' ? 'active' : ''}">Đã lưu trữ</button>
      </div>
      <div class="wallet-grid">
        ${visibleWallets.length ? visibleWallets.map((w) => `
          <article class="wallet-card ${w.is_archived ? 'archived' : ''}">
            <div class="wallet-card-top">
              <div class="wallet-logo" style="background:${esc(w.wallet_color || '#2563EB')}22;color:${esc(w.wallet_color || '#2563EB')}">${esc(w.provider ? w.provider[0] : 'S')}</div>
              <span class="tag ${w.is_archived ? 'archived' : 'default'}">${w.is_archived ? 'Đã lưu trữ' : 'Đang hoạt động'}</span>
            </div>
            <div class="wallet-type">${esc(w.provider || LABEL.wallet[w.wallet_type])}${w.account_last4 ? ' •••• ' + esc(w.account_last4) : ''}</div>
            <h3>${esc(w.wallet_name)}</h3>
            <div class="wallet-balance">${money(w.balance, w.currency)}</div>
            <div class="wallet-meta"><span>${LABEL.wallet[w.wallet_type]}</span><span>${esc(w.currency)}</span></div>
            <div class="wallet-actions">
              ${w.is_archived
                ? `<button class="btn-small" data-wallet-restore="${w.wallet_id}">Kích hoạt lại</button>`
                : `<button class="btn-small" data-wallet-edit="${w.wallet_id}">Chỉnh sửa</button>
                   <button class="btn-small btn-danger" data-archive="${w.wallet_id}">Lưu trữ</button>`}
            </div>
          </article>`).join('') : '<div class="card empty" style="grid-column:1/-1">Chưa có ví trong nhóm này.</div>'}
      </div>
      <div class="two-col">
        <div class="card"><h2>Danh mục thu nhập</h2>${catList(r.categories, 'INCOME')}</div>
        <div class="card"><h2>Danh mục chi tiêu</h2>${catList(r.categories, 'EXPENSE')}</div>
      </div>
      <p class="muted">Ví và danh mục đã có giao dịch không bị xóa; chỉ được lưu trữ (BR-06).</p>`;

    $('#btn-add-wallet').onclick = () => walletModal();
    $('#btn-add-cat').onclick = () => categoryModal();
    $('#view').querySelectorAll('[data-wallet-tab]').forEach((b) =>
      (b.onclick = () => { state.walletTab = b.dataset.walletTab; render(); }));
    $('#view').querySelectorAll('[data-wallet-edit]').forEach((b) =>
      (b.onclick = () => {
        const wallet = all.wallets.find((w) => String(w.wallet_id) === b.dataset.walletEdit);
        if (wallet) walletModal(wallet);
      }));
    $('#view').querySelectorAll('[data-wallet-restore]').forEach((b) =>
      (b.onclick = () => guard(async () => {
        await api('POST', `/api/wallets/${b.dataset.walletRestore}/restore`);
        toast('Đã kích hoạt lại ví.', 'success');
        render();
      })));
    $('#view').querySelectorAll('[data-archive]').forEach((b) =>
      (b.onclick = () => guard(async () => {
        if (!confirm('Lưu trữ ví này? Ví sẽ không còn hiển thị khi tạo giao dịch mới.')) return;
        await api('POST', `/api/wallets/${b.dataset.archive}/archive`);
        toast('Đã lưu trữ ví.', 'success');
        render();
      })));
    $('#view').querySelectorAll('[data-cat-archive]').forEach((b) =>
      (b.onclick = () => guard(async () => {
        await api('POST', `/api/categories/${b.dataset.catArchive}/archive`);
        toast('Đã lưu trữ danh mục.', 'success');
        render();
      })));
    $('#view').querySelectorAll('[data-cat-edit]').forEach((b) =>
      (b.onclick = () => categoryModal(b.dataset.catEdit, b.dataset.catName)));
  };

  function walletModal(wallet = null) {
    openModal(
      wallet ? 'Chỉnh sửa ví' : 'Thêm ví',
      wallet
        ? `${field('Tên ví', 'name', 'text', '', `required maxlength="100" value="${esc(wallet.wallet_name)}"`)}
           <div class="form-row">
             <div class="field"><label>Tên ngân hàng / ví điện tử</label><input name="provider" maxlength="50" value="${esc(wallet.provider || '')}" placeholder="Ví dụ: Vietcombank"></div>
             <div class="field"><label>4 số cuối tài khoản</label><input name="accountLast4" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" value="${esc(wallet.account_last4 || '')}" placeholder="1234"></div>
           </div>
           <div class="form-row">
             <div class="field"><label>Biểu tượng</label>${select('icon', [
               { value: 'wallet', label: 'Ví' }, { value: 'bank', label: 'Ngân hàng' },
               { value: 'card', label: 'Thẻ' }, { value: 'cash', label: 'Tiền mặt' },
             ], wallet.wallet_icon || 'wallet')}</div>
             <div class="field"><label>Màu nhận diện</label><input type="color" name="color" value="${esc(wallet.wallet_color || '#2563EB')}"></div>
           </div>`
        : `${field('Tên ví', 'name', 'text', '', 'required maxlength="100"')}
           <div class="field"><label>Loại ví</label>${select('type', [
             { value: 'CASH', label: 'Tiền mặt' },
             { value: 'BANK', label: 'Ngân hàng' },
             { value: 'EWALLET', label: 'Ví điện tử' },
             { value: 'CREDIT', label: 'Thẻ tín dụng' },
           ])}</div>
           <div class="field" id="wallet-provider-field"><label>Tài khoản / ngân hàng</label><select id="wallet-provider" name="provider">
             <option value="">Tùy chỉnh</option>
             <option value="Vietcombank">Vietcombank</option>
             <option value="Techcombank">Techcombank</option>
             <option value="MB Bank">MB Bank</option>
             <option value="TPBank">TPBank</option>
             <option value="BIDV">BIDV</option>
             <option value="MoMo">MoMo</option>
             <option value="ZaloPay">ZaloPay</option>
             <option value="VNPay">VNPay</option>
           </select></div>
           <div class="form-row">
             <div class="field"><label>Loại tiền</label>${select('currency', [
               { value: 'VND', label: 'VND - Đồng' }, { value: 'USD', label: 'USD - Đô la Mỹ' }, { value: 'EUR', label: 'EUR - Euro' },
             ])}</div>
             <div class="field" id="initial-balance-field"><label>Số dư ban đầu</label><input type="number" name="initialBalance" min="0" step="1" value="0"></div>
           </div>
           <div class="form-row">
             <div class="field"><label>Biểu tượng</label>${select('icon', [
               { value: 'wallet', label: 'Ví' }, { value: 'bank', label: 'Ngân hàng' },
               { value: 'card', label: 'Thẻ' }, { value: 'cash', label: 'Tiền mặt' },
             ])}</div>
             <div class="field"><label>Màu nhận diện</label><input type="color" name="color" value="#2563EB"></div>
           </div>
           <div class="field"><label>4 số cuối tài khoản (tùy chọn)</label><input name="accountLast4" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="1234"></div>`,
      async (fd) => {
        const body = {
          name: fd.get('name'),
          provider: fd.get('provider') || null,
          accountLast4: fd.get('accountLast4') || null,
          icon: fd.get('icon') || 'wallet',
          color: fd.get('color') || '#2563EB',
        };
        if (wallet) await api('PUT', `/api/wallets/${wallet.wallet_id}`, body);
        else await api('POST', '/api/wallets', {
          ...body,
          type: fd.get('type'),
          currency: fd.get('currency'),
          initialBalance: Number(fd.get('initialBalance') || 0),
        });
        toast(wallet ? 'Đã cập nhật ví.' : 'Đã thêm ví.', 'success');
        render();
      },
      {
        afterRender: (form) => {
          if (wallet) return;
          const type = form.elements.type;
          const provider = form.querySelector('#wallet-provider');
          const name = form.elements.name;
          const providerField = form.querySelector('#wallet-provider-field');
          const initialField = form.querySelector('#initial-balance-field');
          const sync = () => {
            const isPreset = type.value === 'BANK' || type.value === 'EWALLET';
            providerField.style.display = isPreset ? '' : 'none';
            if (initialField) initialField.style.display = type.value === 'CREDIT' ? 'none' : '';
            provider.innerHTML = type.value === 'BANK'
              ? '<option value="">Tùy chỉnh</option><option>Vietcombank</option><option>Techcombank</option><option>MB Bank</option><option>TPBank</option><option>BIDV</option>'
              : type.value === 'EWALLET'
                ? '<option value="">Tùy chỉnh</option><option>MoMo</option><option>ZaloPay</option><option>VNPay</option>'
                : '<option value="">Tùy chỉnh</option>';
          };
          type.onchange = sync;
          provider.onchange = () => { if (provider.value) name.value = provider.value; };
          sync();
        },
      }
    );
  }

  function categoryModal(id = null, currentName = '') {
    openModal(
      id ? 'Sửa danh mục' : 'Thêm danh mục',
      `${field('Tên danh mục', 'name', 'text', '', `required maxlength="100" value="${esc(currentName)}"`)}
       ${id ? '' : `<div class="field"><label>Loại</label>${select('type', [
         { value: 'EXPENSE', label: 'Chi tiêu' },
         { value: 'INCOME', label: 'Thu nhập' },
       ])}</div>
       <div class="field"><label>Danh mục cha (tùy chọn)</label><select name="parentId" id="parent-select"></select></div>`}`,
      async (fd) => {
        if (id) {
          await api('PUT', `/api/categories/${id}`, { name: fd.get('name') });
          toast('Đã cập nhật danh mục.', 'success');
          render();
          return;
        }
        const parent = fd.get('parentId');
        await api('POST', '/api/categories', {
          name: fd.get('name'),
          type: fd.get('type'),
          parentId: parent ? Number(parent) : null,
        });
        toast('Đã thêm danh mục.', 'success');
        render();
      },
      {
        afterRender: (form) => {
          if (id) return;
          const sync = async () => {
            const r = await refs();
            const t = form.elements.type.value;
            form.querySelector('#parent-select').innerHTML =
              '<option value="">Không có</option>' +
              r.categories
                .filter((c) => c.cat_type === t)
                .map((c) => `<option value="${c.category_id}">${esc(c.category_name)}</option>`)
                .join('');
          };
          form.elements.type.onchange = () => guard(sync);
          guard(sync);
        },
      }
    );
  }

  // ---------- Ngân sách ----------
  VIEWS['#/budgets'] = async () => {
    const [list] = await Promise.all([api('GET', '/api/budgets'), refs()]);
    $('#view').innerHTML = `
      <div class="toolbar">
        <h1>Ngân sách</h1>
        <button class="btn-primary" id="btn-add-bud">+ Đặt ngân sách</button>
      </div>
      <div class="card">
        ${list.length
          ? list.map((b) => `
            <div style="padding:12px 0;border-bottom:1px solid var(--border)">
              ${budgetItem(b)}
              <div style="text-align:right;margin-top:6px"><button class="btn-small btn-danger" data-bud-del="${b.id}">Xóa ngân sách</button></div>
            </div>`).join('')
          : '<div class="empty">Chưa có ngân sách nào.</div>'}
      </div>
      <p class="muted">Hệ thống thông báo khi chi tiêu đạt ngưỡng (mặc định 80%) hoặc vượt hạn mức. Mỗi mức chỉ thông báo một lần trong kỳ.</p>`;

    $('#btn-add-bud').onclick = () => budgetModal();
    $('#view').querySelectorAll('[data-bud-del]').forEach((b) =>
      (b.onclick = () => guard(async () => {
        if (!confirm('Xóa ngân sách này?')) return;
        await api('DELETE', `/api/budgets/${b.dataset.budDel}`);
        toast('Đã xóa ngân sách.', 'success');
        render();
      })));
  };

  async function budgetModal() {
    const r = await refs();
    const [start, end] = monthBounds(todayVN());
    openModal(
      'Đặt ngân sách',
      `
        <div class="field"><label>Phạm vi</label>${select('categoryId', [
          { value: '', label: 'Tổng chi (mọi danh mục)' },
          ...r.categories.filter((c) => c.cat_type === 'EXPENSE').map((c) => ({ value: c.category_id, label: c.category_name })),
        ])}</div>
        <div class="field"><label>Loại tiền</label>${select('currency', [
          { value: 'VND', label: 'VND - Đồng' },
          { value: 'USD', label: 'USD - Đô la Mỹ' },
          { value: 'EUR', label: 'EUR - Euro' },
        ])}</div>
        <div class="field"><label>Hạn mức</label><input type="number" name="limit" min="1" step="1" required></div>
        <div class="form-row">
          <div class="field"><label>Từ ngày</label><input type="date" name="startDate" value="${start}" required></div>
          <div class="field"><label>Đến ngày</label><input type="date" name="endDate" value="${end}" required></div>
        </div>
        <div class="field"><label>Ngưỡng cảnh báo (%)</label><input type="number" name="threshold" min="1" max="100" value="80"></div>
      `,
      async (fd) => {
        await api('POST', '/api/budgets', {
          categoryId: fd.get('categoryId') || null,
          limit: Number(fd.get('limit')),
          startDate: fd.get('startDate'),
          endDate: fd.get('endDate'),
          threshold: Number(fd.get('threshold')) / 100,
          currency: fd.get('currency'),
        });
        toast('Đã đặt ngân sách.', 'success');
        render();
      }
    );
  }

  // ---------- Định kỳ & tiết kiệm ----------
  VIEWS['#/planning'] = async () => {
    const [rec, goals] = await Promise.all([api('GET', '/api/recurring'), api('GET', '/api/goals')]);
    state.recurringById = Object.fromEntries(rec.map((x) => [x.recurring_id, x]));
    $('#view').innerHTML = `
      <div class="toolbar">
        <h1>Định kỳ & tiết kiệm</h1>
        <div class="right">
          <button id="btn-run">Chạy giao dịch đến hạn</button>
          <button class="btn-primary" id="btn-add-rec">+ Thêm định kỳ</button>
          <button id="btn-add-goal">+ Mục tiêu</button>
        </div>
      </div>
      <div class="card">
        <h2>Giao dịch định kỳ</h2>
        ${rec.length ? `<div style="overflow-x:auto"><table>
          <thead><tr><th>Ghi chú</th><th>Loại</th><th class="num">Số tiền</th><th>Tần suất</th><th>Kỳ kế tiếp</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>${rec.map((x) => `
            <tr>
              <td>${esc(x.note || '—')}<div class="muted">${esc(x.wallet_name)} · ${esc(x.category_name)}</div></td>
              <td>${txBadge(x.tx_type)}</td>
              <td class="num">${money(x.amount, x.wallet_currency)}</td>
              <td>${LABEL.freq[x.frequency]}</td>
              <td>${dmy(x.next_run_date)}</td>
              <td><button class="btn-small" data-rec-toggle="${x.recurring_id}">${x.is_active ? 'Đang chạy' : 'Tạm dừng'}</button></td>
              <td class="num"><div style="display:flex;justify-content:flex-end;gap:6px"><button class="btn-small" data-rec-edit="${x.recurring_id}">Sửa</button><button class="btn-small btn-danger" data-rec-del="${x.recurring_id}">Xóa</button></div></td>
            </tr>`).join('')}</tbody></table></div>`
          : '<div class="empty">Chưa có giao dịch định kỳ.</div>'}
      </div>
      <div class="card">
        <h2>Mục tiêu tiết kiệm</h2>
        ${goals.length ? `<div class="grid-cards">${goals.map((g) => `
          <div class="card" style="margin:0">
            <div class="toolbar" style="margin:0"><strong>${esc(g.goal_name)}</strong>
              <span class="tag ${g.status === 'COMPLETED' ? 'default' : ''}">${g.status === 'COMPLETED' ? 'Hoàn thành' : 'Đang thực hiện'}</span></div>
            <div class="progress"><div class="${g.status === 'COMPLETED' ? 'done' : ''}" style="width:${g.percent}%"></div></div>
            <div class="muted">${vnd(g.current_amount)} / ${vnd(g.target_amount)} · ${g.percent}%${g.deadline ? ' · hạn ' + dmy(g.deadline) : ''}</div>
            <div style="margin-top:10px;display:flex;gap:6px">
              ${g.status === 'ACTIVE' ? `<button class="btn-small btn-primary" data-goal-add="${g.goal_id}">Góp tiền</button>` : ''}
              <button class="btn-small" data-goal-edit="${g.goal_id}" data-goal-name="${esc(g.goal_name)}" data-goal-target="${g.target_amount}" data-goal-deadline="${g.deadline ? dmy(g.deadline).split('/').reverse().join('-') : ''}">Sửa</button>
              <button class="btn-small btn-danger" data-goal-del="${g.goal_id}">Xóa</button>
            </div>
          </div>`).join('')}</div>`
          : '<div class="empty">Chưa có mục tiêu tiết kiệm.</div>'}
      </div>`;

    $('#btn-run').onclick = () => guard(async () => {
      const r = await api('POST', '/api/recurring/run');
      toast(r.created ? `Đã tạo ${r.created} giao dịch.` : 'Không có giao dịch nào đến hạn.', 'success');
      render();
    });
    $('#btn-add-rec').onclick = () => guard(recurringModal);
    $('#btn-add-goal').onclick = () => goalModal();
    $('#view').querySelectorAll('[data-rec-toggle]').forEach((b) =>
      (b.onclick = () => guard(async () => { await api('POST', `/api/recurring/${b.dataset.recToggle}/toggle`); render(); })));
    $('#view').querySelectorAll('[data-rec-edit]').forEach((b) =>
      (b.onclick = () => guard(() => recurringModal(state.recurringById[b.dataset.recEdit]))));
    $('#view').querySelectorAll('[data-rec-del]').forEach((b) =>
      (b.onclick = () => guard(async () => {
        if (!confirm('Xóa giao dịch định kỳ này? Các giao dịch đã sinh ra vẫn được giữ.')) return;
        await api('DELETE', `/api/recurring/${b.dataset.recDel}`);
        render();
      })));
    $('#view').querySelectorAll('[data-goal-add]').forEach((b) =>
      (b.onclick = () => goalContributeModal(b.dataset.goalAdd)));
    $('#view').querySelectorAll('[data-goal-edit]').forEach((b) =>
      (b.onclick = () => goalModal({
        id: b.dataset.goalEdit,
        name: b.dataset.goalName,
        target: b.dataset.goalTarget,
        deadline: b.dataset.goalDeadline,
      })));
    $('#view').querySelectorAll('[data-goal-del]').forEach((b) =>
      (b.onclick = () => guard(async () => {
        if (!confirm('Xóa mục tiêu này?')) return;
        await api('DELETE', `/api/goals/${b.dataset.goalDel}`);
        render();
      })));
  };

  async function recurringModal(item = null) {
    const r = await refs();
    const walletOpts = r.wallets.map((w) => ({ value: w.wallet_id, label: w.wallet_name }));
    openModal(
      item ? 'Sửa giao dịch định kỳ' : 'Thêm giao dịch định kỳ',
      `
        <div class="field"><label>Loại</label>${select('type', [
          { value: 'EXPENSE', label: '▼ Chi tiêu' },
          { value: 'INCOME', label: '▲ Thu nhập' },
          ], item ? item.tx_type : 'EXPENSE')}</div>
        <div class="form-row">
          <div class="field"><label>Số tiền (VND)</label><input type="number" name="amount" min="1" required value="${item ? esc(item.amount) : ''}"></div>
          <div class="field"><label>Tần suất</label>${select('frequency', Object.entries(LABEL.freq).map(([v, l]) => ({ value: v, label: l })), item ? item.frequency : 'MONTHLY')}</div>
        </div>
        <div class="form-row">
          <div class="field"><label>Ví</label>${select('walletId', walletOpts, item ? item.wallet_id : '')}</div>
          <div class="field"><label>Danh mục</label><select name="categoryId" id="rec-cat"></select></div>
        </div>
        <div class="form-row">
          <div class="field"><label>Bắt đầu từ ngày</label><input type="date" name="startDate" value="${item ? dmy(item.next_run_date).split('/').reverse().join('-') : todayVN()}" required></div>
          <div class="field"><label>Ghi chú</label><input name="note" maxlength="255" value="${esc(item ? item.note || '' : '')}"></div>
        </div>`,
      async (fd) => {
        const body = {
          type: fd.get('type'),
          amount: Number(fd.get('amount')),
          frequency: fd.get('frequency'),
          walletId: Number(fd.get('walletId')),
          categoryId: Number(fd.get('categoryId')),
          startDate: fd.get('startDate'),
          note: fd.get('note') || null,
        };
        if (item) await api('PUT', `/api/recurring/${item.recurring_id}`, body);
        else await api('POST', '/api/recurring', body);
        toast(item ? 'Đã cập nhật giao dịch định kỳ.' : 'Đã thêm giao dịch định kỳ.', 'success');
        render();
      },
      {
        afterRender: (form) => {
          const sync = () => {
            const t = form.elements.type.value;
            form.querySelector('#rec-cat').innerHTML = r.categories
              .filter((c) => c.cat_type === t)
              .map((c) => `<option value="${c.category_id}" ${item && String(c.category_id) === String(item.category_id) ? 'selected' : ''}>${esc(c.category_name)}</option>`)
              .join('');
          };
          form.elements.type.onchange = sync;
          sync();
        },
      }
    );
  }

  function goalModal(goal = null) {
    openModal(
      goal ? 'Sửa mục tiêu tiết kiệm' : 'Thêm mục tiêu tiết kiệm',
      `${field('Tên mục tiêu', 'name', 'text', '', `required maxlength="100" value="${esc(goal ? goal.name : '')}"`)}
       ${field('Số tiền mục tiêu (VND)', 'target', 'number', '', `required min="1" step="1" value="${goal ? esc(goal.target) : ''}"`)}
       ${field('Hạn chót (tùy chọn)', 'deadline', 'date', '', `value="${goal ? esc(goal.deadline || '') : ''}"`)}`,
      async (fd) => {
        const body = {
          name: fd.get('name'),
          target: Number(fd.get('target')),
          deadline: fd.get('deadline') || null,
        };
        if (goal) await api('PUT', `/api/goals/${goal.id}`, body);
        else await api('POST', '/api/goals', body);
        toast(goal ? 'Đã cập nhật mục tiêu.' : 'Đã thêm mục tiêu.', 'success');
        render();
      }
    );
  }

  function goalContributeModal(id) {
    openModal(
      'Góp tiền vào mục tiêu',
      field('Số tiền góp (VND)', 'amount', 'number', 'Khoản góp được ghi nhận để theo dõi tiến độ.', 'required min="1" step="1"'),
      async (fd) => {
        await api('POST', `/api/goals/${id}/contribute`, { amount: Number(fd.get('amount')) });
        toast('Đã ghi nhận khoản góp.', 'success');
        render();
      },
      { submitText: 'Góp tiền' }
    );
  }

  // ---------- Báo cáo ----------
  VIEWS['#/reports'] = async () => {
    const from = state.rep?.from || monthBounds(todayVN())[0];
    const to = state.rep?.to || todayVN();
    $('#view').innerHTML = `
      <h1>Báo cáo thống kê</h1>
      <form class="card" id="rep-form">
        <div class="form-row">
          <div class="field"><label>Từ ngày</label><input type="date" name="from" value="${from}"></div>
          <div class="field"><label>Đến ngày</label><input type="date" name="to" value="${to}"></div>
          <div class="field"><label>Loại tiền</label>${select('currency', [
            { value: 'VND', label: 'VND' }, { value: 'USD', label: 'USD' }, { value: 'EUR', label: 'EUR' },
          ], state.rep?.currency || 'VND')}</div>
          <div class="field" style="align-self:end"><button class="btn-primary" type="submit" style="width:100%">Xem báo cáo</button></div>
        </div>
      </form>
      <div id="rep-out"></div>`;
    $('#rep-form').onsubmit = (e) => {
      e.preventDefault();
      state.rep = Object.fromEntries(new FormData(e.target));
      guard(loadReport);
    };
    await loadReport();
  };

  // Biểu đồ tròn SVG cho chi theo danh mục, kèm chú thích bằng chữ (không chỉ dựa vào màu)
  const CHART_COLORS = ['#1d4ed8', '#15803d', '#b91c1c', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#4b5563'];
  function donutSvg(items, cur) {
    const total = items.reduce((sum, i) => sum + i.total, 0);
    if (!total) return '<div class="empty">Không có khoản chi trong kỳ.</div>';
    const r = 70;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    const arcs = items.map((it, i) => {
      const len = (it.total / total) * circ;
      const arc = `<circle r="${r}" cx="90" cy="90" fill="none" stroke="${CHART_COLORS[i % CHART_COLORS.length]}"
        stroke-width="28" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 90 90)"><title>${esc(it.name || 'Khác')}: ${money(it.total, cur)}</title></circle>`;
      offset += len;
      return arc;
    }).join('');
    const legend = items.map((it, i) => `
      <div class="legend-row">
        <span class="swatch" style="background:${CHART_COLORS[i % CHART_COLORS.length]}"></span>
        <span>${esc(it.name || 'Khác')}</span>
        <span class="num muted">${((it.total / total) * 100).toFixed(1)}% · ${money(it.total, cur)}</span>
      </div>`).join('');
    return `<div class="donut-wrap">
      <svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label="Biểu đồ tròn chi theo danh mục">${arcs}</svg>
      <div class="legend">${legend}</div></div>`;
  }

  // Biểu đồ cột thu và chi theo tháng
  function monthBarsSvg(months, cur) {
    const W = 600, H = 260, P = 40;
    const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expense]));
    const groupW = (W - 2 * P) / months.length;
    const bw = Math.min(22, groupW / 3);
    const y = (v) => H - P - (v / max) * (H - 2 * P);
    const bars = months.map((m, i) => {
      const x0 = P + i * groupW + groupW / 2;
      const inc = `<rect x="${(x0 - bw - 2).toFixed(1)}" y="${y(m.income).toFixed(1)}" width="${bw}" height="${(H - P - y(m.income)).toFixed(1)}" fill="#15803d"><title>Thu ${esc(m.month)}: ${money(m.income, cur)}</title></rect>`;
      const exp = `<rect x="${(x0 + 2).toFixed(1)}" y="${y(m.expense).toFixed(1)}" width="${bw}" height="${(H - P - y(m.expense)).toFixed(1)}" fill="#b91c1c"><title>Chi ${esc(m.month)}: ${money(m.expense, cur)}</title></rect>`;
      const label = `<text x="${x0.toFixed(1)}" y="${H - P + 16}" text-anchor="middle" font-size="14" fill="currentColor">${esc(m.month.slice(5))}</text>`;
      return inc + exp + label;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Biểu đồ cột thu và chi theo tháng">
      <line x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}" stroke="currentColor" opacity="0.3"/>
      ${bars}
      <text x="${P}" y="16" font-size="14" fill="#15803d">■ Thu</text>
      <text x="${P + 70}" y="16" font-size="14" fill="#b91c1c">■ Chi</text></svg>`;
  }

  async function loadReport() {
    const range = state.rep || { from: monthBounds(todayVN())[0], to: todayVN() };
    const d = await api('GET', '/api/reports/summary?' + qs(range));
    const cur = d.currency;
    $('#rep-out').innerHTML = `
      <div class="grid-cards">
        ${stat('Thu nhập', `<span class="income">▲ ${money(d.totals.income, cur)}</span>`)}
        ${stat('Chi tiêu', `<span class="expense">▼ ${money(d.totals.expense, cur)}</span>`)}
        ${stat('Chênh lệch', money(d.totals.net, cur))}
      </div>
      <div class="two-col">
        <div class="card">
          <h2>Chi theo danh mục</h2>
          ${donutSvg(d.byCategory, cur)}
        </div>
        <div class="card">
          <h2>Thu - chi theo tháng</h2>
          ${d.byMonth.length ? monthBarsSvg(d.byMonth, cur) : '<div class="empty">Không có dữ liệu.</div>'}
          ${d.byMonth.length
            ? `<table style="margin-top:12px"><thead><tr><th>Tháng</th><th class="num">Thu</th><th class="num">Chi</th></tr></thead><tbody>
                ${d.byMonth.map((m) => `<tr><td>${esc(m.month)}</td><td class="num income">${money(m.income, cur)}</td><td class="num expense">${money(m.expense, cur)}</td></tr>`).join('')}
               </tbody></table>`
            : ''}
        </div>
      </div>
      <div class="card"><button id="btn-rep-csv">Xuất giao dịch của kỳ này (CSV)</button></div>`;
    $('#btn-rep-csv').onclick = () => guard(() => exportCsv(range));
  }

  // ---------- Thông báo ----------
  VIEWS['#/notifications'] = async () => {
    const list = await api('GET', '/api/notifications');
    updateBadge(list.filter((n) => !n.isRead).length);
    $('#view').innerHTML = `
      <div class="toolbar">
        <h1>Thông báo</h1>
        <button id="btn-read-all">Đánh dấu tất cả đã đọc</button>
      </div>
      <div class="card" style="padding:0">
        ${list.length
          ? list.map((n) => `
            <div class="notif ${n.isRead ? '' : 'unread'} ${n.level}" data-notif="${n.id}" data-unread="${n.isRead ? 0 : 1}">
              <span class="dot"></span>
              <div style="flex:1">
                <div>${esc(n.message)}</div>
                <div class="muted">${new Date(n.createdAt).toLocaleString('vi-VN')}</div>
              </div>
              <button type="button" class="btn-small btn-danger" data-notif-delete="${n.id}" title="Xóa thông báo" aria-label="Xóa thông báo">×</button>
            </div>`).join('')
          : '<div class="empty">Không có thông báo.</div>'}
      </div>`;
    $('#btn-read-all').onclick = () => guard(async () => {
      await api('POST', '/api/notifications/read-all');
      render();
    });
    $('#view').querySelectorAll('[data-notif]').forEach((el) =>
      (el.onclick = () => guard(async () => {
        if (el.dataset.unread === '1') await api('POST', `/api/notifications/${el.dataset.notif}/read`);
        render();
      })));
    $('#view').querySelectorAll('[data-notif-delete]').forEach((b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        guard(async () => {
          if (!confirm('Xóa thông báo này?')) return;
          await api('DELETE', `/api/notifications/${b.dataset.notifDelete}`);
          toast('Đã xóa thông báo.', 'success');
          render();
        });
      }));
  };

  // ---------- Quản trị ----------
  VIEWS['#/admin'] = async () => {
    const [users, cats, audit] = await Promise.all([
      api('GET', '/api/admin/users'),
      api('GET', '/api/admin/categories'),
      api('GET', '/api/admin/audit?limit=50'),
    ]);
    $('#view').innerHTML = `
      <h1>Quản trị hệ thống</h1>
      <div class="card">
        <h2>Người dùng (${users.length})</h2>
        <div style="overflow-x:auto"><table>
          <thead><tr><th>Email</th><th>Họ tên</th><th>Vai trò</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>${users.map((u) => `
            <tr>
              <td>${esc(u.email)}</td>
              <td>${esc(u.fullName)}</td>
              <td>${u.role === 'ADMIN' ? 'Quản trị' : 'Sinh viên'}</td>
              <td>${u.status === 'ACTIVE' ? '<span class="tag default">Hoạt động</span>' : '<span class="tag archived">Đã khóa</span>'}</td>
              <td class="num">${u.role === 'ADMIN' ? '' : `<button class="btn-small" data-toggle-user="${u.id}" data-status="${u.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE'}">${u.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa'}</button>`}</td>
            </tr>`).join('')}</tbody>
        </table></div>
        <p class="muted">Quản trị viên không xem được số dư và giao dịch của người dùng.</p>
      </div>
      <div class="two-col">
        <div class="card">
          <div class="toolbar"><h2>Danh mục mặc định</h2><button class="btn-small btn-primary" id="btn-add-default">+ Thêm</button></div>
          <table><tbody>${cats.map((c) => `
            <tr>
              <td>${esc(c.name)}</td>
              <td>${c.type === 'INCOME' ? 'Thu' : 'Chi'}</td>
              <td class="num">${c.isArchived ? '<span class="tag archived">Đã lưu trữ</span>' : `<button class="btn-small" data-arch-default="${c.id}">Lưu trữ</button>`}</td>
            </tr>`).join('')}</tbody></table>
        </div>
        <div class="card">
          <h2>Nhật ký hệ thống</h2>
          <div style="max-height:420px;overflow:auto"><table><tbody>${audit.map((a) => `
            <tr>
              <td class="muted">${new Date(a.createdAt).toLocaleString('vi-VN')}</td>
              <td><span class="tag">${esc(a.action)}</span></td>
              <td>${esc(a.detail || '')}<div class="muted">${esc(a.email || '')}</div></td>
            </tr>`).join('')}</tbody></table></div>
        </div>
      </div>`;

    $('#view').querySelectorAll('[data-toggle-user]').forEach((b) =>
      (b.onclick = () => guard(async () => {
        const action = b.dataset.status === 'LOCKED' ? 'khóa' : 'mở khóa';
        if (!confirm(`Bạn có chắc muốn ${action} tài khoản này?`)) return;
        await api('POST', `/api/admin/users/${b.dataset.toggleUser}/status`, { status: b.dataset.status });
        toast('Đã cập nhật tài khoản.', 'success');
        render();
      })));
    $('#view').querySelectorAll('[data-arch-default]').forEach((b) =>
      (b.onclick = () => guard(async () => {
        await api('POST', `/api/admin/categories/${b.dataset.archDefault}/archive`);
        render();
      })));
    $('#btn-add-default').onclick = () => openModal(
      'Thêm danh mục mặc định',
      `${field('Tên danh mục', 'name', 'text', '', 'required maxlength="100"')}
       <div class="field"><label>Loại</label>${select('type', [
         { value: 'EXPENSE', label: 'Chi tiêu' },
         { value: 'INCOME', label: 'Thu nhập' },
       ])}</div>`,
      async (fd) => {
        await api('POST', '/api/admin/categories', { name: fd.get('name'), type: fd.get('type') });
        toast('Đã thêm danh mục mặc định.', 'success');
        render();
      }
    );
  };

  // ---------- Cài đặt ----------
  VIEWS['#/settings'] = async () => {
    const u = state.user;
    $('#view').innerHTML = `
      <div class="page-head"><div><h1>Cài đặt</h1><p class="page-subtitle">Quản lý hồ sơ, bảo mật và giao diện.</p></div></div>
      <div class="two-col">
      <div class="card">
        <h2>Thông tin tài khoản</h2>
        <p><strong>${esc(u.fullName)}</strong><br><span class="muted">${esc(u.email)}</span></p>
      </div>
      <div class="card">
        <h2>Giao diện</h2>
        <p class="muted">Chọn chế độ sáng hoặc tối cho trải nghiệm của bạn.</p>
        <button id="settings-theme">${document.body.classList.contains('dark') ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}</button>
      </div>
      </div>
      <div class="card">
        <h2>Đổi mật khẩu</h2>
        <form id="pw-form" style="max-width:420px">
          ${field('Mật khẩu hiện tại', 'oldPassword', 'password', '', 'required')}
          ${field('Mật khẩu mới', 'newPassword', 'password', 'Tối thiểu 8 ký tự, có chữ hoa, chữ thường và chữ số', 'required')}
          <div class="form-error" id="pw-error"></div>
          <button class="btn-primary" type="submit">Cập nhật mật khẩu</button>
        </form>
      </div>
      <div class="card">
        <h2>Đăng xuất</h2>
        <p class="muted">Phiên đăng nhập tự hết hạn sau 30 phút không hoạt động.</p>
        <button id="btn-logout">Đăng xuất</button>
      </div>`;

    $('#pw-form').onsubmit = async (e) => {
      e.preventDefault();
      $('#pw-error').textContent = '';
      try {
        await api('PUT', '/api/auth/password', Object.fromEntries(new FormData(e.target)));
        toast('Đã đổi mật khẩu.', 'success');
        e.target.reset();
      } catch (err) {
        if (err.message !== 'expired') $('#pw-error').textContent = err.message;
      }
    };
    $('#settings-theme').onclick = () => {
      document.body.classList.toggle('dark');
      const dark = document.body.classList.contains('dark');
      localStorage.setItem('ss_theme', dark ? 'dark' : 'light');
      $('#settings-theme').textContent = dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
    };
    $('#btn-logout').onclick = () => logout();
  };

  // ---------- Khởi động ----------
  render();
})();
