// ============================================================
// Nhập sao kê ngân hàng từ CSV: xem trước, bỏ qua dòng trùng, ghi trong một transaction.
// Quy ước cột: ngày, mô tả, số tiền (số âm = chi tiêu, số dương = thu nhập).
// Ràng buộc: BR-01 (số tiền > 0), BR-02 (không ở tương lai), BR-03 (ví không âm), BR-12.
// ============================================================
const crypto = require('crypto');
const { getPool } = require('../db');
const { AppError, fromDatabaseError } = require('../util/errors');
const { isValidDate, todayVN } = require('../util/dates');

const MAX_ROWS = 500;

// Bỏ dấu tiếng Việt và viết thường để so khớp tên cột
function normalizeHeader(h) {
  return String(h || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .trim().toLowerCase();
}

// Phân tích CSV có hỗ trợ dấu nháy kép và xuống dòng trong ô
function parseCsv(text) {
  const src = String(text || '').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === ';') {
      row.push(cell); cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

// Chuyển "15/11/2026" hoặc "2026-11-15" thành "2026-11-15"
function parseDate(raw) {
  const s = String(raw || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

// Số tiền nguyên, có thể có dấu phân cách hàng nghìn: "-1.250.000", "1,250,000", "+500000"
function parseAmount(raw) {
  const s = String(raw || '').replace(/\s/g, '');
  if (!/^[+-]?(\d{1,3}([.,]\d{3})+|\d+)$/.test(s)) return null;
  return Number(s.replace(/[.,]/g, ''));
}

function keyOf(walletId, date, amount, description) {
  return crypto
    .createHash('sha256')
    .update(`${walletId}|${date}|${amount}|${description.trim().toLowerCase()}`)
    .digest('hex');
}

class ImportService {
  constructor(pool = getPool(), mediator = null) {
    this.pool = pool;
    this.mediator = mediator;
  }

  // Đọc và kiểm tra từng dòng, chưa ghi gì vào CSDL
  async #analyze(userId, { csv, walletId, expenseCategoryId, incomeCategoryId }) {
    const table = parseCsv(csv);
    if (table.length < 2) throw new AppError(400, 'File cần có dòng tiêu đề và ít nhất một dòng dữ liệu.');
    if (table.length - 1 > MAX_ROWS) throw new AppError(400, `Mỗi lần nhập tối đa ${MAX_ROWS} dòng.`);

    const header = table[0].map(normalizeHeader);
    const col = (names) => header.findIndex((h) => names.some((n) => h === n || h.includes(n)));
    const iDate = col(['ngay', 'date']);
    const iDesc = col(['mo ta', 'noi dung', 'dien giai', 'description']);
    const iAmount = col(['so tien', 'amount']);
    if (iDate < 0 || iDesc < 0 || iAmount < 0) {
      throw new AppError(400, 'Thiếu cột. File cần có tiêu đề: Ngày, Mô tả, Số tiền.');
    }

    const { rows: wRows } = await this.pool.query(
      'SELECT wallet_id, wallet_type, balance, currency FROM wallets WHERE user_id = $1 AND wallet_id = $2 AND is_archived = FALSE',
      [userId, walletId]
    );
    if (!wRows[0]) throw new AppError(400, 'Ví không tồn tại hoặc đã lưu trữ.');

    const catIds = [expenseCategoryId, incomeCategoryId].filter(Boolean).map(Number);
    const { rows: cats } = await this.pool.query(
      `SELECT category_id, cat_type FROM categories
        WHERE category_id = ANY($1::int[]) AND (is_default OR user_id = $2) AND is_archived = FALSE`,
      [catIds.length ? catIds : [0], userId]
    );
    const catType = Object.fromEntries(cats.map((c) => [c.category_id, c.cat_type]));

    const today = todayVN();
    const result = [];
    for (let i = 1; i < table.length; i++) {
      const r = table[i];
      const line = i + 1;
      const date = parseDate(r[iDate]);
      const description = String(r[iDesc] || '').trim().slice(0, 255) || 'Nhập từ sao kê';
      const amount = parseAmount(r[iAmount]);
      const base = { line, date: date || String(r[iDate] || ''), description, amount: amount ?? String(r[iAmount] || '') };

      let error = null;
      let type = null;
      let categoryId = null;
      if (!date || !isValidDate(date)) error = 'Ngày không đúng định dạng';
      else if (date > today) error = 'Ngày ở tương lai (BR-02)';
      else if (amount === null || amount === 0) error = 'Số tiền không hợp lệ';
      else if (amount < 0) {
        type = 'EXPENSE';
        categoryId = expenseCategoryId ? Number(expenseCategoryId) : null;
        if (!categoryId || catType[categoryId] !== 'EXPENSE') error = 'Chưa chọn danh mục chi tiêu hợp lệ';
      } else {
        type = 'INCOME';
        categoryId = incomeCategoryId ? Number(incomeCategoryId) : null;
        if (!categoryId || catType[categoryId] !== 'INCOME') error = 'Chưa chọn danh mục thu nhập hợp lệ';
      }

      const value = error ? null : Math.abs(amount);
      result.push({
        ...base,
        type,
        categoryId,
        amount: value ?? base.amount,
        error,
        key: error ? null : keyOf(walletId, date, amount, description),
      });
    }
    return { rows: result, wallet: wRows[0] };
  }

  async preview(userId, body) {
    const { rows } = await this.#analyze(userId, body);
    const keys = rows.filter((r) => r.key).map((r) => r.key);
    const { rows: existing } = await this.pool.query(
      'SELECT import_key FROM transactions WHERE user_id = $1 AND import_key = ANY($2::varchar[])',
      [userId, keys.length ? keys : ['']]
    );
    const seen = new Set(existing.map((e) => e.import_key));
    const seenInFile = new Set();
    const out = rows.map((r) => {
      let status = 'OK';
      if (r.error) status = 'LOI';
      else if (seen.has(r.key) || seenInFile.has(r.key)) status = 'TRUNG';
      else seenInFile.add(r.key);
      return { ...r, status, key: undefined };
    });
    return {
      rows: out,
      counts: {
        ok: out.filter((r) => r.status === 'OK').length,
        duplicate: out.filter((r) => r.status === 'TRUNG').length,
        error: out.filter((r) => r.status === 'LOI').length,
      },
    };
  }

  // Ghi các dòng hợp lệ trong một transaction. Dòng trùng bị bỏ qua, không ghi đè.
  async commit(userId, body) {
    const { rows, wallet } = await this.#analyze(userId, body);
    const client = await this.pool.connect();
    let inserted = 0;
    let skipped = 0;
    const touched = [];
    try {
      await client.query('BEGIN');
      const { rows: locked } = await client.query(
        'SELECT wallet_id, wallet_type, balance FROM wallets WHERE wallet_id = $1 FOR UPDATE',
        [wallet.wallet_id]
      );
      let balance = Number(locked[0].balance);

      for (const r of rows) {
        if (r.error) { skipped++; continue; }
        const signed = r.type === 'INCOME' ? r.amount : -r.amount;
        const { rows: ins } = await client.query(
          `INSERT INTO transactions
             (user_id, wallet_id, category_id, tx_type, amount, tx_date, note, import_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (user_id, import_key) DO NOTHING
           RETURNING transaction_id`,
          [userId, wallet.wallet_id, r.categoryId, r.type, r.amount, r.date, r.description, r.key]
        );
        if (!ins[0]) { skipped++; continue; }
        inserted++;
        balance += signed;
        if (r.type === 'EXPENSE') touched.push({ categoryId: r.categoryId, date: r.date });
      }

      // BR-03: ví không phải thẻ tín dụng không được âm, kiểm tra sau khi áp dụng toàn bộ
      if (balance < 0 && locked[0].wallet_type !== 'CREDIT') {
        throw new AppError(400, 'Nhập sao kê làm số dư ví âm (BR-03). Không ghi dòng nào.');
      }
      if (inserted > 0) {
        await client.query('UPDATE wallets SET balance = $1 WHERE wallet_id = $2', [balance, wallet.wallet_id]);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err instanceof AppError ? err : fromDatabaseError(err);
    } finally {
      client.release();
    }

    // Cập nhật cảnh báo ngân sách cho các khoản chi vừa nhập (Mediator)
    if (this.mediator) {
      for (const t of touched) {
        await this.mediator.refresh(userId, t.categoryId, t.date);
      }
    }
    return { inserted, skipped };
  }
}

module.exports = { ImportService, parseCsv, parseDate, parseAmount, MAX_ROWS };
