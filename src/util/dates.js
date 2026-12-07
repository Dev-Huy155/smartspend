// Tiện ích ngày tháng. Mọi ngày dùng định dạng 'YYYY-MM-DD' (đúng kiểu DATE của PostgreSQL).
// Múi giờ nghiệp vụ: Asia/Ho_Chi_Minh (đặc tả mục 2.4).

const TZ = 'Asia/Ho_Chi_Minh';

// Ngày hôm nay theo múi giờ Việt Nam
function todayVN() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

// Kiểm tra chuỗi có đúng dạng YYYY-MM-DD và là ngày hợp lệ
function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// Cộng thêm một chu kỳ cho giao dịch định kỳ (FR-10)
function addFrequency(dateStr, frequency) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  switch (frequency) {
    case 'DAILY':
      d.setUTCDate(d.getUTCDate() + 1);
      break;
    case 'WEEKLY':
      d.setUTCDate(d.getUTCDate() + 7);
      break;
    case 'MONTHLY':
      d.setUTCMonth(d.getUTCMonth() + 1);
      break;
    case 'YEARLY':
      d.setUTCFullYear(d.getUTCFullYear() + 1);
      break;
    default:
      throw new Error(`Tần suất không hợp lệ: ${frequency}`);
  }
  return d.toISOString().slice(0, 10);
}

// Đầu và cuối tháng của một ngày, dùng cho báo cáo mặc định
function monthRange(dateStr) {
  const [y, m] = dateStr.split('-').map(Number);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return [first, last];
}

module.exports = { todayVN, isValidDate, addFrequency, monthRange };
