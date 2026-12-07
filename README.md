# SmartSpend - Web quản lý chi tiêu cá nhân cho sinh viên

Ứng dụng web đầy đủ: giao diện tiếng Việt, máy chủ Node.js (Express), cơ sở dữ liệu PostgreSQL.

## 1. Chức năng

| Nhóm | Chức năng |
|---|---|
| Tài khoản | Đăng ký, đăng nhập (khóa 15 phút sau 5 lần sai), đổi mật khẩu, phiên hết hạn sau 30 phút |
| Quên mật khẩu | Gửi liên kết đặt lại qua email, liên kết hết hạn sau 30 phút và chỉ dùng một lần |
| Ví | Thêm, đổi tên, lưu trữ ví; mỗi ví có loại tiền VND, USD hoặc EUR; số dư tổng tách theo từng loại tiền |
| Danh mục | Danh mục mặc định và danh mục riêng; danh mục cha - con; lưu trữ |
| Giao dịch | Thêm, sửa, xóa thu nhập / chi tiêu / chuyển ví; tìm kiếm và lọc; phân trang; xuất CSV |
| Nhập sao kê | Nhập file CSV từ ngân hàng: xem trước, bỏ qua dòng đã nhập, không ghi nếu làm số dư âm |
| Ngân sách | Đặt hạn mức theo danh mục hoặc tổng chi, theo loại tiền; xem tiến độ; cảnh báo khi đạt ngưỡng hoặc vượt hạn mức |
| Định kỳ | Giao dịch lặp hằng ngày / tuần / tháng / năm; tự sinh khi mở ứng dụng; tạm dừng |
| Tiết kiệm | Mục tiêu tiết kiệm, góp tiền, tự hoàn thành khi đạt mục tiêu |
| Báo cáo | Biểu đồ tròn chi theo danh mục, biểu đồ cột thu - chi theo tháng, chọn loại tiền, xuất CSV |
| Thông báo | Trong ứng dụng, và qua email khi cấu hình SMTP: ngân sách đạt ngưỡng hoặc vượt hạn mức |
| Quản trị | Khóa / mở tài khoản sinh viên, quản lý danh mục mặc định, xem nhật ký hệ thống (không xem được số dư) |

**Chưa làm:** chuyển tiền giữa hai loại tiền khác nhau (cần tỷ giá, hiện bị từ chối); biểu đồ đường số dư theo thời gian; xác minh email khi đăng ký; xuất PDF/Excel (đã có CSV); nhận định dạng sao kê riêng của từng ngân hàng (chỉ nhận CSV theo cột chuẩn); ngày bắt đầu tháng tài chính tùy chỉnh.

**Lưu ý đa tiền tệ:** số tiền lưu theo đơn vị nguyên của loại tiền (không có số lẻ). Tổng quan hiển thị số dư theo từng loại tiền. Báo cáo tháng trên Tổng quan chỉ tính ví VND; muốn xem loại tiền khác, dùng màn hình Báo cáo.

## 2. Yêu cầu

- Node.js 18 trở lên (khuyến nghị 20).
- PostgreSQL 15 trở lên, chạy online hoặc offline (xem mục 3).
- Trình duyệt hiện đại (Chrome, Edge, Safari, Firefox).
- Tùy chọn: tài khoản SMTP để gửi email (Gmail, SendGrid, Brevo...). Không có SMTP thì email chỉ được ghi vào log.

## 3. Chuẩn bị cơ sở dữ liệu

Chọn một trong hai cách.

### Cách A: Online bằng Supabase

1. Tạo project tại https://supabase.com, đặt mật khẩu database và lưu lại.
2. Vào **Connect**, tab **Direct**, chọn **Session pooler**, sao chép chuỗi kết nối.
3. Mở **SQL Editor**, dán toàn bộ `db/schema.sql` và chạy, sau đó dán `db/seed.sql` và chạy.

Nếu mật khẩu có ký tự đặc biệt như `@`, mã hóa thành `%40` trong chuỗi kết nối. Ví dụ `bscs5@x` thành `bscs5%40x`.

### Cách B: Offline bằng Docker

```bash
docker run --name smartspend-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=smartspend -p 5432:5432 -d postgres:15
docker exec -i smartspend-pg psql -U postgres -d smartspend < db/schema.sql
docker exec -i smartspend-pg psql -U postgres -d smartspend < db/seed.sql
```

Chuỗi kết nối: `postgres://postgres:postgres@localhost:5432/smartspend`

### Nâng cấp CSDL đã có từ phiên bản trước

Không xóa dữ liệu: chạy `db/migrations/002_features.sql` một lần. File này thêm loại tiền cho ví và ngân sách, cột chống trùng khi nhập, và bảng mã đặt lại mật khẩu. Chạy lại nhiều lần vẫn an toàn.

## 4. Cài đặt và chạy

```bash
npm install
```

Đặt các biến môi trường. Xem đầy đủ trong `.env.example`.

```powershell
# Windows PowerShell
$env:DATABASE_URL="postgres://postgres.<project-ref>:<mat-khau-da-ma-hoa>@aws-0-<region>.pooler.supabase.com:5432/postgres"
$env:DATABASE_SSL="true"          # bắt buộc với Supabase, Neon
$env:JWT_SECRET="chuoi-dai-ngau-nhien-cua-ban"
npm start
```

```bash
# macOS / Linux
export DATABASE_URL="postgres://postgres:postgres@localhost:5432/smartspend"
export JWT_SECRET="chuoi-dai-ngau-nhien-cua-ban"
npm start
```

Mở trình duyệt tại **http://localhost:3000**.

### Gửi email (tùy chọn)

| Biến | Ý nghĩa | Ví dụ |
|---|---|---|
| `SMTP_HOST` | Máy chủ SMTP. Để trống thì email chỉ ghi log | `smtp.gmail.com` |
| `SMTP_PORT` | Cổng (587 hoặc 465) | `587` |
| `SMTP_USER` | Tài khoản SMTP | `ban@gmail.com` |
| `SMTP_PASS` | Mật khẩu ứng dụng (không phải mật khẩu đăng nhập) | |
| `MAIL_FROM` | Tên và địa chỉ người gửi | `SmartSpend <no-reply@...>` |
| `APP_URL` | Địa chỉ công khai của ứng dụng, dùng trong liên kết đặt lại mật khẩu | `https://smartspend.onrender.com` |

### Tài khoản mẫu

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Sinh viên | an.nguyen@student.edu.vn | Password1 |
| Sinh viên | binh.tran@student.edu.vn | Password1 |
| Quản trị | admin@smartspend.vn | Password1 |

Hãy đổi mật khẩu sau khi đăng nhập lần đầu (mục Cài đặt).

## 5. Kiểm thử

Bộ kiểm thử tích hợp chạy trên CSDL thật, gồm 41 ca: 24 ca cho các quy tắc BR-01 đến BR-12 và chức năng cốt lõi, 17 ca cho email, đa tiền tệ, nhập CSV, báo cáo theo loại tiền và header bảo mật.

```bash
npm test
```

Yêu cầu: đã chạy `schema.sql` và `seed.sql` (kiểm thử cần các danh mục mặc định).

## 6. Triển khai công khai (HTTPS)

Repo có sẵn `Dockerfile` và `render.yaml`. Cách đơn giản nhất là Render:

1. Đưa mã nguồn lên GitHub (repo nên để **Private** vì có file sao lưu dữ liệu).
2. Trên https://render.com chọn **New → Blueprint**, chọn repo. Render đọc `render.yaml`.
3. Điền các biến còn trống: `DATABASE_URL`, `APP_URL`, và các biến `SMTP_*` nếu cần gửi email.
4. Render cấp HTTPS tự động. `FORCE_HTTPS=true` sẽ chuyển HTTP sang HTTPS.
5. Kiểm tra `https://<tên-app>.onrender.com/api/health` trả về `{"ok":true}`.

Ứng dụng đã cấu hình header bảo mật qua Helmet và tin tưởng header `X-Forwarded-Proto` của nền tảng. Gói miễn phí của Render có thể ngủ sau một thời gian không dùng, lần đầu truy cập sẽ chậm.

## 7. Sao lưu và khôi phục

**Sao lưu thủ công** (cần `pg_dump` 16 trở lên):

```bash
npm run backup
```

File được lưu trong `backups/`, chỉ giữ 14 bản gần nhất.

**Sao lưu tự động hằng ngày:** workflow `.github/workflows/backup.yml` chạy lúc 00:00 giờ Việt Nam. Thêm secret `SMARTSPEND_DATABASE_URL` trong GitHub (Settings → Secrets and variables → Actions). File sao lưu được lưu làm artifact, giữ 14 ngày.

**Khôi phục** (ghi đè dữ liệu hiện có, cần xác nhận rõ ràng):

```bash
npm run restore -- backups/smartspend-<thời-gian>.sql --confirm
```

Đã kiểm thử: sao lưu một CSDL rồi khôi phục vào CSDL khác cho kết quả đúng số người dùng và giao dịch.

## 8. Cấu trúc thư mục

```
quanly-chitieu-sinhvien/
├── README.md
├── package.json
├── Dockerfile, render.yaml, .env.example
├── docs/BaoCao_SmartSpend.md      báo cáo đặc tả, thiết kế, kiểm thử
├── db/
│   ├── schema.sql                 cài mới: bảng, khóa, ràng buộc CHECK / UNIQUE / EXCLUDE
│   ├── seed.sql                   5 bản ghi mỗi bảng, số dư khớp sổ giao dịch
│   └── migrations/002_features.sql  nâng cấp CSDL cũ
├── public/                        giao diện web (HTML, CSS, JavaScript thuần, biểu đồ SVG)
├── scripts/
│   ├── backup.js                  sao lưu bằng pg_dump, giữ 14 bản
│   └── restore.js                 khôi phục từ file sao lưu
├── .github/workflows/backup.yml   sao lưu tự động hằng ngày
├── src/
│   ├── server.js                  điểm khởi động
│   ├── app.js                     định tuyến REST API, Helmet, phục vụ giao diện
│   ├── db.js                      kết nối PostgreSQL (Singleton)
│   ├── module1/walletCategory.js  Module 1: ví và danh mục
│   ├── module2/transactionService.js  Module 2: giao dịch, ngân sách, cảnh báo
│   ├── services/                  xác thực, email, nhập CSV, thông báo, định kỳ, mục tiêu, báo cáo
│   ├── middleware/auth.js         JWT, phân quyền, xử lý lỗi
│   ├── patterns/                  23 mẫu thiết kế (creational, structural, behavioral)
│   └── util/                      ngày tháng (múi giờ Việt Nam), loại tiền, lỗi nghiệp vụ
└── tests/
    ├── api.test.js                24 ca: nghiệp vụ cốt lõi
    └── features.test.js           17 ca: email, đa tiền tệ, nhập CSV, bảo mật
```

## 9. Danh sách API chính

Mọi API (trừ đăng ký, đăng nhập, quên và đặt lại mật khẩu, kiểm tra sức khỏe) yêu cầu header `Authorization: Bearer <token>`.

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | /api/health | Kiểm tra sức khỏe, không cần đăng nhập |
| POST | /api/auth/register | Đăng ký |
| POST | /api/auth/login | Đăng nhập |
| POST | /api/auth/forgot | Gửi liên kết đặt lại mật khẩu |
| POST | /api/auth/reset | Đặt mật khẩu mới bằng liên kết |
| GET | /api/dashboard | Dữ liệu màn hình tổng quan (số dư theo loại tiền) |
| GET / POST | /api/wallets | Danh sách ví và tổng theo loại tiền / thêm ví (có `currency`) |
| PUT | /api/wallets/:id | Đổi tên ví |
| POST | /api/wallets/:id/archive | Lưu trữ ví |
| GET / POST | /api/categories | Danh mục / thêm danh mục |
| GET | /api/transactions | Tìm kiếm, lọc, phân trang |
| POST | /api/transactions | Thêm giao dịch (chuyển tiền giữa hai loại tiền bị từ chối) |
| PUT / DELETE | /api/transactions/:id | Sửa / xóa giao dịch |
| GET | /api/transactions/export | Xuất CSV |
| POST | /api/transactions/import/preview | Xem trước file sao kê CSV |
| POST | /api/transactions/import | Ghi các dòng hợp lệ từ file sao kê CSV |
| GET / POST | /api/budgets | Ngân sách (có `currency`) |
| GET | /api/reports/summary?currency=VND | Báo cáo theo khoảng thời gian và loại tiền |
| GET / POST | /api/recurring | Giao dịch định kỳ |
| POST | /api/recurring/run | Sinh giao dịch đến hạn |
| GET / POST | /api/goals | Mục tiêu tiết kiệm |
| POST | /api/goals/:id/contribute | Góp tiền vào mục tiêu |
| GET | /api/notifications | Thông báo |
| GET | /api/admin/users | (Quản trị) danh sách người dùng |
| GET | /api/admin/audit | (Quản trị) nhật ký hệ thống |

## 10. Xử lý sự cố

| Lỗi | Cách sửa |
|---|---|
| `Lỗi hệ thống` khi đăng nhập | Xem dòng lỗi đỏ trong terminal đang chạy `npm start`. Thường do sai `DATABASE_URL` hoặc thiếu `DATABASE_SSL=true`. |
| `Invalid URL` khi khởi động | Chuỗi `DATABASE_URL` còn chỗ giữ `<project-ref>` hoặc `<region>`, hoặc mật khẩu có `@` chưa mã hóa thành `%40`. |
| `extension "btree_gist" does not exist` | Dùng PostgreSQL 15 trở lên. Supabase và Neon có sẵn extension này. |
| `relation "users" does not exist` | Chưa chạy `schema.sql` trước `seed.sql`. |
| Email không đến | Kiểm tra các biến `SMTP_*`. Không có `SMTP_HOST` thì email chỉ được ghi log trên terminal. |
| Nhập CSV báo thiếu cột | File cần tiêu đề đúng: Ngày, Mô tả, Số tiền. |
| Cổng 3000 đã bị dùng | Đặt `PORT=3001` trước khi chạy `npm start`. |
| Đăng nhập báo "tạm khóa" | Chờ 15 phút, hoặc quản trị viên mở khóa tài khoản. |

## 11. Ghi chú bảo mật

- Đổi `JWT_SECRET` trước khi đưa lên mạng. Giá trị mặc định chỉ dùng để thử nghiệm.
- Mật khẩu được băm bcrypt. Mã đặt lại mật khẩu chỉ lưu dạng băm SHA-256, hết hạn sau 30 phút.
- Mọi truy vấn dữ liệu đều lọc theo người dùng đang đăng nhập (BR-12).
- Header bảo mật: Content-Security-Policy, X-Content-Type-Options và các header khác qua Helmet. Giao diện cho phép style nội tuyến vì đang dùng thuộc tính `style`.
- Thư mục `backups/` và file sao lưu chứa toàn bộ dữ liệu. Không đưa lên repo công khai.
