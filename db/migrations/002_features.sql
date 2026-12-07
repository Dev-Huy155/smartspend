-- ============================================================
-- Nâng cấp CSDL đã tạo từ schema.sql phiên bản 1 lên phiên bản 2.
-- Chỉ dùng khi KHÔNG muốn xóa dữ liệu. Với CSDL mới, chạy schema.sql là đủ.
-- Chạy một lần: psql "$DATABASE_URL" -f db/migrations/002_features.sql
-- ============================================================

BEGIN;

-- Đa tiền tệ cho ví
ALTER TABLE wallets
    ADD COLUMN IF NOT EXISTS currency CHAR(3) NOT NULL DEFAULT 'VND';
ALTER TABLE wallets
    DROP CONSTRAINT IF EXISTS wallets_currency_check;
ALTER TABLE wallets
    ADD CONSTRAINT wallets_currency_check CHECK (currency IN ('VND', 'USD', 'EUR'));

-- Chống trùng khi nhập sao kê
ALTER TABLE transactions
    ADD COLUMN IF NOT EXISTS import_key VARCHAR(64);
ALTER TABLE transactions
    DROP CONSTRAINT IF EXISTS uq_transaction_import;
ALTER TABLE transactions
    ADD CONSTRAINT uq_transaction_import UNIQUE (user_id, import_key);

-- Ngân sách theo loại tiền
ALTER TABLE budgets
    ADD COLUMN IF NOT EXISTS currency CHAR(3) NOT NULL DEFAULT 'VND';
ALTER TABLE budgets
    DROP CONSTRAINT IF EXISTS budgets_currency_check;
ALTER TABLE budgets
    ADD CONSTRAINT budgets_currency_check CHECK (currency IN ('VND', 'USD', 'EUR'));

-- Đặt lại mật khẩu qua email
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    token_hash  CHAR(64) PRIMARY KEY,
    user_id     INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    expires_at  TIMESTAMP NOT NULL,
    used        BOOLEAN NOT NULL DEFAULT FALSE
);

COMMIT;
