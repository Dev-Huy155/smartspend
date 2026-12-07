// Khôi phục CSDL từ file sao lưu. CẢNH BÁO: ghi đè dữ liệu hiện có.
// Dùng: npm run restore -- backups/smartspend-<thời-gian>.sql --confirm
const fs = require('fs');
const { spawnSync } = require('child_process');

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error('Thiếu hoặc sai đường dẫn file sao lưu.');
  process.exit(1);
}
if (!process.argv.includes('--confirm')) {
  console.error('Thao tác này ghi đè dữ liệu. Thêm --confirm để tiếp tục.');
  process.exit(1);
}
const u = new URL(process.env.DATABASE_URL || '');
if (process.env.DATABASE_SSL === 'true' && !u.searchParams.has('sslmode')) u.searchParams.set('sslmode', 'require');

const r = spawnSync('psql', ['--dbname', u.toString(), '-v', 'ON_ERROR_STOP=1', '-f', file], { stdio: 'inherit' });
process.exit(r.status ?? 1);
