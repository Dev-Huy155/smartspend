-- ============================================================
-- Dữ liệu mẫu: 5 bản ghi cho mỗi bảng
-- Mật khẩu của mọi tài khoản mẫu: Password1  (hãy đổi sau khi đăng nhập)
-- Số dư ví khớp với sổ giao dịch (NFR-06)
-- ============================================================

-- ---------- users (5) ----------
INSERT INTO users (user_id, email, password_hash, full_name, role, status) VALUES
(6, 'admin@smartspend.vn',      '$2a$10$NG.dVFeCRu8xG2tx0XLJGuEi0MKR3q.VxFVQzPfjjQ522IPxaAa/u', 'Quản trị viên',  'ADMIN',    'ACTIVE'),
(2, 'an.nguyen@student.edu.vn', '$2a$10$NG.dVFeCRu8xG2tx0XLJGuEi0MKR3q.VxFVQzPfjjQ522IPxaAa/u', 'Nguyễn Văn An',  'SINHVIEN', 'ACTIVE'),
(3, 'binh.tran@student.edu.vn', '$2a$10$NG.dVFeCRu8xG2tx0XLJGuEi0MKR3q.VxFVQzPfjjQ522IPxaAa/u', 'Trần Thị Bình',  'SINHVIEN', 'ACTIVE'),
(4, 'chi.le@student.edu.vn',    '$2a$10$NG.dVFeCRu8xG2tx0XLJGuEi0MKR3q.VxFVQzPfjjQ522IPxaAa/u', 'Lê Minh Chi',    'SINHVIEN', 'ACTIVE'),
(5, 'dung.pham@student.edu.vn', '$2a$10$NG.dVFeCRu8xG2tx0XLJGuEi0MKR3q.VxFVQzPfjjQ522IPxaAa/u', 'Phạm Quốc Dũng', 'SINHVIEN', 'LOCKED');

-- ---------- categories (5) ----------
INSERT INTO categories (category_id, user_id, parent_id, category_name, cat_type, is_default) VALUES
(1, NULL, NULL, 'Ăn uống',            'EXPENSE', TRUE),
(2, NULL, NULL, 'Đi lại',             'EXPENSE', TRUE),
(3, NULL, NULL, 'Học phí',            'EXPENSE', TRUE),
(4, NULL, NULL, 'Trợ cấp gia đình',   'INCOME',  TRUE),
(5, 2,    NULL, 'Làm thêm',           'INCOME',  FALSE);

-- ---------- wallets (5) ----------
INSERT INTO wallets (wallet_id, user_id, wallet_name, wallet_type, balance) VALUES
(1, 2, 'Tiền mặt',     'CASH',    1000000),
(2, 2, 'Vietcombank',  'BANK',    2850000),
(3, 3, 'Tiền mặt',     'CASH',     800000),
(4, 3, 'MoMo',         'EWALLET',       0),
(5, 4, 'Thẻ tín dụng', 'CREDIT',        0);

-- ---------- transactions (5) ----------
INSERT INTO transactions (transaction_id, user_id, wallet_id, to_wallet_id, category_id, tx_type, amount, tx_date, note) VALUES
(1, 2, 2,    NULL, 4,    'INCOME',   4000000, '2026-11-01', 'Trợ cấp tháng 11'),
(2, 2, 2,    NULL, 1,    'EXPENSE',   150000, '2026-11-03', 'Cơm trưa tuần đầu'),
(3, 2, 2,    1,    NULL, 'TRANSFER', 1000000, '2026-11-05', 'Rút tiền mặt'),
(4, 3, 3,    NULL, 4,    'INCOME',  1500000, '2026-11-02', 'Gia đình chuyển khoản'),
(5, 3, 3,    NULL, 1,    'EXPENSE',  700000, '2026-11-10', 'Đi chợ, ăn uống');

-- ---------- budgets (5) ----------
INSERT INTO budgets (budget_id, user_id, category_id, limit_amount, start_date, end_date, alert_threshold, last_alert_level) VALUES
(1, 2, 1,    1000000,  '2026-11-01', '2026-11-30', 0.80, 'BINH_THUONG'),
(2, 2, NULL, 5000000,  '2026-11-01', '2026-11-30', 0.80, 'BINH_THUONG'),
(3, 3, 1,     800000,  '2026-11-01', '2026-11-30', 0.80, 'DAT_NGUONG'),
(4, 3, 2,     300000,  '2026-11-01', '2026-11-30', 0.80, 'BINH_THUONG'),
(5, 4, 3,   10000000,  '2026-11-01', '2026-11-30', 0.80, 'BINH_THUONG');

-- ---------- recurring_transactions (5) ----------
INSERT INTO recurring_transactions (recurring_id, user_id, wallet_id, category_id, tx_type, amount, frequency, next_run_date, is_active, note) VALUES
(1, 2, 2, 5, 'INCOME',   500000, 'MONTHLY', '2026-12-05', TRUE,  'Thu nhập làm thêm hằng tháng'),
(2, 2, 1, 1, 'EXPENSE',  200000, 'WEEKLY',  '2026-12-07', TRUE,  'Tiền ăn hằng tuần'),
(3, 3, 3, 4, 'INCOME',  1500000, 'MONTHLY', '2026-12-02', TRUE,  'Gia đình gửi tiền hằng tháng'),
(4, 3, 4, 2, 'EXPENSE',  100000, 'WEEKLY',  '2026-12-09', TRUE,  'Vé xe buýt'),
(5, 4, 5, 3, 'EXPENSE', 2000000, 'MONTHLY', '2026-12-15', FALSE, 'Học phí (tạm dừng)');

-- ---------- savings_goals (5) ----------
INSERT INTO savings_goals (goal_id, user_id, goal_name, target_amount, current_amount, deadline, status) VALUES
(1, 2, 'Mua laptop',        15000000,  2000000, '2027-06-30', 'ACTIVE'),
(2, 2, 'Du lịch hè',         5000000,  5000000, '2027-05-01', 'COMPLETED'),
(3, 3, 'Mua xe đạp',         3000000,   500000, '2027-03-01', 'ACTIVE'),
(4, 3, 'Sách học kỳ',        1000000,  1000000, '2026-12-31', 'COMPLETED'),
(5, 4, 'Quỹ khẩn cấp',     10000000,        0, '2027-12-31', 'ACTIVE');

-- ---------- notifications (5) ----------
INSERT INTO notifications (notification_id, user_id, message, level, is_read, created_at) VALUES
(1, 3, 'Ngân sách Ăn uống đã đạt ngưỡng 80% (640.000 / 800.000 VND).', 'WARNING', FALSE, '2026-11-10 09:00:00'),
(2, 2, 'Ngân sách Tổng chi của bạn đã sử dụng 3% hạn mức.',           'INFO',    TRUE,  '2026-11-03 12:30:00'),
(3, 2, 'Bạn đã hoàn thành mục tiêu "Du lịch hè".',                    'INFO',    FALSE, '2026-11-20 08:15:00'),
(4, 4, 'Ngân sách Học phí chưa có khoản chi nào trong kỳ này.',      'INFO',    FALSE, '2026-11-25 19:00:00'),
(5, 3, 'Giao dịch định kỳ "Gia đình gửi tiền hằng tháng" sắp đến hạn.', 'INFO', FALSE, '2026-12-01 07:00:00');

-- ---------- audit_logs (5) ----------
INSERT INTO audit_logs (log_id, user_id, action, detail, created_at) VALUES
(1, 2, 'LOGIN',              'Đăng nhập thành công',                 '2026-11-01 08:00:00'),
(2, 2, 'TRANSACTION_CREATE', 'Tạo giao dịch #2 (chi 150.000)',      '2026-11-03 12:30:00'),
(3, 3, 'TRANSACTION_CREATE', 'Tạo giao dịch #5 (chi 700.000)',      '2026-11-10 18:45:00'),
(4, 1, 'USER_LOCKED',        'Khóa tài khoản user_id=5',            '2026-11-28 10:00:00'),
(5, 4, 'LOGIN_FAILED',       'Sai mật khẩu lần 1',                  '2026-11-29 21:10:00');

-- ---------- Đồng bộ bộ đếm SERIAL ----------
SELECT setval('users_user_id_seq',                    (SELECT MAX(user_id) FROM users));
SELECT setval('categories_category_id_seq',           (SELECT MAX(category_id) FROM categories));
SELECT setval('wallets_wallet_id_seq',                (SELECT MAX(wallet_id) FROM wallets));
SELECT setval('transactions_transaction_id_seq',      (SELECT MAX(transaction_id) FROM transactions));
SELECT setval('budgets_budget_id_seq',                (SELECT MAX(budget_id) FROM budgets));
SELECT setval('recurring_transactions_recurring_id_seq', (SELECT MAX(recurring_id) FROM recurring_transactions));
SELECT setval('savings_goals_goal_id_seq',            (SELECT MAX(goal_id) FROM savings_goals));
SELECT setval('notifications_notification_id_seq',    (SELECT MAX(notification_id) FROM notifications));
SELECT setval('audit_logs_log_id_seq',                (SELECT MAX(log_id) FROM audit_logs));

-- ---------- Kiểm tra NFR-06: cột balance phải bằng cột computed ----------
SELECT w.wallet_id,
       w.balance,
       COALESCE(SUM(CASE
           WHEN t.tx_type = 'INCOME'   AND t.wallet_id = w.wallet_id    THEN  t.amount
           WHEN t.tx_type = 'EXPENSE'  AND t.wallet_id = w.wallet_id    THEN -t.amount
           WHEN t.tx_type = 'TRANSFER' AND t.wallet_id = w.wallet_id    THEN -t.amount
           WHEN t.tx_type = 'TRANSFER' AND t.to_wallet_id = w.wallet_id THEN  t.amount
       END), 0) AS computed
FROM wallets w
LEFT JOIN transactions t ON t.wallet_id = w.wallet_id OR t.to_wallet_id = w.wallet_id
GROUP BY w.wallet_id, w.balance
ORDER BY w.wallet_id;
