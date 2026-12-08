-- ============================================================
-- SmartSpend - Web quản lý chi tiêu cá nhân của sinh viên
-- CSDL vật lý: PostgreSQL 15 trở lên
-- ============================================================

DROP TABLE IF EXISTS password_reset_tokens, audit_logs, notifications, savings_goals,
                     recurring_transactions, budgets, transactions, categories, wallets, users CASCADE;

-- Cần cho ràng buộc EXCLUDE trên khoảng ngày (BR-07)
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------- 1. users ----------
CREATE TABLE users (
    user_id          SERIAL PRIMARY KEY,
    email            VARCHAR(150) NOT NULL UNIQUE,
    password_hash    VARCHAR(255),
    full_name        VARCHAR(100) NOT NULL,
    auth_provider    VARCHAR(20) NOT NULL DEFAULT 'LOCAL',
    google_subject   VARCHAR(255) UNIQUE,
    role             VARCHAR(10)  NOT NULL DEFAULT 'SINHVIEN'
                     CHECK (role IN ('SINHVIEN', 'ADMIN')),
    status           VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE'
                     CHECK (status IN ('ACTIVE', 'LOCKED')),
    failed_attempts  INT NOT NULL DEFAULT 0,          -- FR-02: đếm số lần nhập sai
    locked_until     TIMESTAMP,                        -- FR-02: khóa tạm 15 phút
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_users_email CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')   -- BR-09
);

-- Mã đặt lại mật khẩu: chỉ lưu bản băm SHA-256 của mã, hết hạn sau 30 phút
CREATE TABLE password_reset_tokens (
    token_hash  CHAR(64) PRIMARY KEY,
    user_id     INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    expires_at  TIMESTAMP NOT NULL,
    used        BOOLEAN NOT NULL DEFAULT FALSE
);

-- ---------- 2. wallets ----------
-- Đa tiền tệ: mỗi ví có một loại tiền. Số tiền lưu theo đơn vị nguyên của loại tiền đó.
CREATE TABLE wallets (
    wallet_id    SERIAL PRIMARY KEY,
    user_id      INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    wallet_name  VARCHAR(100) NOT NULL,
    wallet_type  VARCHAR(10)  NOT NULL CHECK (wallet_type IN ('CASH', 'BANK', 'EWALLET', 'CREDIT')),
    currency     CHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency IN ('VND', 'USD', 'EUR')),
    balance      NUMERIC(15,0) NOT NULL DEFAULT 0,
    is_archived  BOOLEAN NOT NULL DEFAULT FALSE,
    provider     VARCHAR(50),
    account_last4 VARCHAR(4),
    wallet_icon  VARCHAR(30) NOT NULL DEFAULT 'wallet',
    wallet_color VARCHAR(7) NOT NULL DEFAULT '#2563EB',
    CONSTRAINT uq_wallet_name UNIQUE (user_id, wallet_name),
    CONSTRAINT ck_balance_nonnegative CHECK (wallet_type = 'CREDIT' OR balance >= 0)  -- BR-03
);

-- ---------- 3. categories ----------
-- user_id = NULL  => danh mục mặc định do hệ thống cấp
CREATE TABLE categories (
    category_id    SERIAL PRIMARY KEY,
    user_id        INT REFERENCES users(user_id) ON DELETE CASCADE,
    parent_id      INT REFERENCES categories(category_id),
    category_name  VARCHAR(100) NOT NULL,
    cat_type       VARCHAR(10)  NOT NULL CHECK (cat_type IN ('INCOME', 'EXPENSE')),
    is_default     BOOLEAN NOT NULL DEFAULT FALSE,
    is_archived    BOOLEAN NOT NULL DEFAULT FALSE,   -- BR-06: không xóa, chỉ lưu trữ
    CONSTRAINT ck_default_owner CHECK (
        (is_default AND user_id IS NULL) OR (NOT is_default AND user_id IS NOT NULL)),
    CONSTRAINT uq_category_per_user UNIQUE (user_id, category_name)
);
CREATE UNIQUE INDEX uq_default_category_name ON categories(category_name) WHERE is_default;

-- ---------- 4. transactions ----------
CREATE TABLE transactions (
    transaction_id  SERIAL PRIMARY KEY,
    user_id         INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    wallet_id       INT NOT NULL REFERENCES wallets(wallet_id),
    to_wallet_id    INT REFERENCES wallets(wallet_id),
    category_id     INT REFERENCES categories(category_id),
    tx_type         VARCHAR(10)  NOT NULL CHECK (tx_type IN ('INCOME', 'EXPENSE', 'TRANSFER')),
    amount          NUMERIC(15,0) NOT NULL CHECK (amount > 0),                   -- BR-01
    tx_date         DATE NOT NULL,   -- BR-02 (không ở tương lai) kiểm tra ở tầng ứng dụng
    note            VARCHAR(255),
    recurring_id    INT,             -- liên kết tới giao dịch định kỳ đã sinh ra nó (nếu có)
    import_key      VARCHAR(64),     -- băm của dòng sao kê đã nhập, dùng để không nhập trùng
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_transaction_import UNIQUE (user_id, import_key),
    CONSTRAINT ck_transfer_wallets CHECK (
        tx_type <> 'TRANSFER'
        OR (to_wallet_id IS NOT NULL AND to_wallet_id <> wallet_id AND category_id IS NULL)),  -- BR-05
    CONSTRAINT ck_nontransfer CHECK (
        tx_type = 'TRANSFER'
        OR (to_wallet_id IS NULL AND category_id IS NOT NULL))                                   -- BR-04
);
CREATE INDEX ix_transactions_user_date ON transactions(user_id, tx_date);

-- ---------- 5. budgets ----------
-- category_id = NULL => ngân sách tổng chi
CREATE TABLE budgets (
    budget_id        SERIAL PRIMARY KEY,
    user_id          INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    category_id      INT REFERENCES categories(category_id),
    limit_amount     NUMERIC(15,0) NOT NULL CHECK (limit_amount > 0),
    start_date       DATE NOT NULL,
    end_date         DATE NOT NULL,
    alert_threshold  NUMERIC(3,2) NOT NULL DEFAULT 0.80
                     CHECK (alert_threshold > 0 AND alert_threshold <= 1),
    currency         CHAR(3) NOT NULL DEFAULT 'VND' CHECK (currency IN ('VND', 'USD', 'EUR')),
    last_alert_level VARCHAR(20) NOT NULL DEFAULT 'BINH_THUONG'
                     CHECK (last_alert_level IN ('BINH_THUONG', 'DAT_NGUONG', 'VUOT_HAN_MUC', 'DA_DONG')),
    CONSTRAINT ck_budget_period CHECK (end_date > start_date),
    -- BR-07: hai ngân sách cùng người dùng, cùng danh mục không được chồng lấn thời gian
    CONSTRAINT ex_budget_no_overlap EXCLUDE USING gist (
        user_id WITH =,
        (COALESCE(category_id, 0)) WITH =,
        daterange(start_date, end_date, '[]') WITH &&
    )
);

-- ---------- 6. recurring_transactions (FR-10) ----------
CREATE TABLE recurring_transactions (
    recurring_id   SERIAL PRIMARY KEY,
    user_id        INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    wallet_id      INT NOT NULL REFERENCES wallets(wallet_id),
    category_id    INT NOT NULL REFERENCES categories(category_id),
    tx_type        VARCHAR(10) NOT NULL CHECK (tx_type IN ('INCOME', 'EXPENSE')),
    amount         NUMERIC(15,0) NOT NULL CHECK (amount > 0),
    frequency      VARCHAR(10) NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY')),
    next_run_date  DATE NOT NULL,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    note           VARCHAR(255)
);

ALTER TABLE transactions
    ADD CONSTRAINT fk_transactions_recurring
    FOREIGN KEY (recurring_id) REFERENCES recurring_transactions(recurring_id);

-- ---------- 7. savings_goals (FR-12) ----------
CREATE TABLE savings_goals (
    goal_id         SERIAL PRIMARY KEY,
    user_id         INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    goal_name       VARCHAR(100) NOT NULL,
    target_amount   NUMERIC(15,0) NOT NULL CHECK (target_amount > 0),
    current_amount  NUMERIC(15,0) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
    deadline        DATE,
    status          VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED')),
    -- BR-10: trạng thái Completed khi và chỉ khi số tiền đạt mục tiêu
    CONSTRAINT ck_goal_completed CHECK (
        (current_amount >= target_amount) = (status = 'COMPLETED'))
);

-- ---------- 8. notifications (FR-15) ----------
CREATE TABLE notifications (
    notification_id  SERIAL PRIMARY KEY,
    user_id          INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    message          VARCHAR(255) NOT NULL,
    level            VARCHAR(10) NOT NULL DEFAULT 'INFO' CHECK (level IN ('INFO', 'WARNING', 'DANGER')),
    is_read          BOOLEAN NOT NULL DEFAULT FALSE,
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------- 9. audit_logs (FR-19, BR-11) ----------
CREATE TABLE audit_logs (
    log_id      SERIAL PRIMARY KEY,
    user_id     INT REFERENCES users(user_id) ON DELETE SET NULL,
    action      VARCHAR(40) NOT NULL,
    detail      VARCHAR(255),
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
