// Singleton: chỉ có một connection pool dùng chung cho toàn ứng dụng
const { Pool, types } = require('pg');

// NUMERIC (1700) trả về chuỗi mặc định; chuyển sang số để tính toán.
// DATE (1082) giữ dạng 'YYYY-MM-DD' để tránh lệch múi giờ.
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(1082, (v) => v);

let instance = null;

function getPool() {
  if (!instance) {
    instance = new Pool({
      connectionString:
        process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/smartspend',
      // Supabase và Neon yêu cầu SSL. Đặt DATABASE_SSL=true khi dùng CSDL online.
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    });
  }
  return instance;
}

module.exports = { getPool };
