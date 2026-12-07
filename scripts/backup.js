// Sao lưu CSDL bằng pg_dump. Giữ tối đa KEEP bản gần nhất trong thư mục backups/.
// Dùng: npm run backup   (cần DATABASE_URL, và pg_dump cùng phiên bản hoặc mới hơn máy chủ)
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const KEEP = Number(process.env.BACKUP_KEEP || 14);
const dir = path.join(__dirname, '..', 'backups');

function dbUrl() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('Thiếu DATABASE_URL.');
  const u = new URL(raw);
  // Supabase và Neon yêu cầu SSL
  if (process.env.DATABASE_SSL === 'true' && !u.searchParams.has('sslmode')) {
    u.searchParams.set('sslmode', 'require');
  }
  return u.toString();
}

function main() {
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `smartspend-${stamp}.sql`);
  const r = spawnSync('pg_dump', [
    '--dbname', dbUrl(),
    '--no-owner', '--no-privileges',
    '--clean', '--if-exists',
    '--file', file,
  ], { stdio: 'inherit' });
  if (r.status !== 0) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    throw new Error('pg_dump thất bại. Kiểm tra DATABASE_URL và pg_dump đã được cài.');
  }

  // Xoay vòng: chỉ giữ KEEP bản mới nhất
  const files = fs.readdirSync(dir).filter((f) => /^smartspend-.*\.sql$/.test(f)).sort();
  files.slice(0, Math.max(0, files.length - KEEP)).forEach((f) => fs.unlinkSync(path.join(dir, f)));
  console.log(`Đã sao lưu: ${file} (giữ ${Math.min(files.length, KEEP)} bản)`);
}

try {
  main();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
