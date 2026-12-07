# ĐẶC TẢ VÀ CÀI ĐẶT PHẦN MỀM
## Đề tài: Web quản lý chi tiêu cá nhân của sinh viên (SmartSpend)

**Sinh viên thực hiện:** [Họ và tên] - **MSSV:** [MSSV] - **Lớp:** [Tên lớp]
**Giảng viên hướng dẫn:** [Học hàm, họ và tên]

---

## 1. Giới thiệu

### 1.1. Mục đích
Tài liệu đặc tả và cài đặt web SmartSpend, giúp sinh viên ghi nhận thu - chi hằng ngày, quản lý nhiều ví, đặt ngân sách theo danh mục và nhận cảnh báo khi chi tiêu chạm ngưỡng.

### 1.2. Phạm vi
- **Trong phạm vi:** đăng ký, đăng nhập; quản lý ví và danh mục; ghi nhận, sửa, xóa giao dịch thu/chi/chuyển ví; ngân sách và cảnh báo; báo cáo tổng hợp theo tháng.
- **Ngoài phạm vi:** đồng bộ ngân hàng, đầu tư, chia hóa đơn nhóm, OCR hóa đơn, ứng dụng di động, ngoại tuyến.

### 1.3. Công nghệ
| Thành phần | Công nghệ |
|---|---|
| Giao diện | HTML/CSS/JavaScript (responsive) |
| Máy chủ | Node.js, REST API JSON |
| Cơ sở dữ liệu | PostgreSQL 15 |
| Thư viện truy cập CSDL | pg (node-postgres) |

### 1.4. Quy ước
FR-xx: yêu cầu chức năng; NFR-xx: yêu cầu phi chức năng; UCxx: use case; BR-xx: quy tắc nghiệp vụ; TC-xx: ca kiểm thử.

---

## 2. Đặc tả yêu cầu

### 2.1. Vai trò
| Vai trò | Mô tả | Quyền chính |
|---|---|---|
| Sinh viên | Người dùng chính, quản lý thu chi cá nhân | Toàn quyền trên dữ liệu của mình |
| Quản trị viên | Vận hành hệ thống | Quản lý danh mục mặc định, khóa/mở tài khoản; không xem số tiền của người dùng |

### 2.2. Yêu cầu chức năng
| Mã | Yêu cầu | Use case | Ưu tiên |
|---|---|---|---|
| FR-01 | Đăng ký bằng email và mật khẩu; email duy nhất | UC01 | M |
| FR-02 | Đăng nhập, đăng xuất; khóa 15 phút sau 5 lần sai | UC02 | M |
| FR-04 | Tạo, sửa, lưu trữ ví; xem số dư từng ví và tổng số dư | UC04 | M |
| FR-05 | Quản lý danh mục thu/chi, có danh mục mặc định | UC05 | M |
| FR-06 | Ghi nhận giao dịch thu/chi; tự cập nhật số dư ví | UC06 | M |
| FR-07 | Sửa, xóa giao dịch; điều chỉnh lại số dư | UC07 | M |
| FR-08 | Tìm kiếm, lọc giao dịch theo ngày, danh mục, ví, số tiền | UC08 | S |
| FR-09 | Chuyển tiền giữa hai ví của cùng người dùng | UC09 | S |
| FR-11 | Đặt ngân sách theo danh mục hoặc tổng chi, kèm ngưỡng cảnh báo (mặc định 80%) | UC11 | M |
| FR-13 | Báo cáo: chi theo danh mục, thu - chi theo tháng, so sánh ngân sách | UC13 | M |
| FR-15 | Cảnh báo trong ứng dụng khi chạm ngưỡng hoặc vượt hạn mức | UC15 | M |
| FR-17 | Quản trị viên khóa/mở tài khoản | UC17 | S |

### 2.3. Yêu cầu phi chức năng
| Mã | Nhóm | Phát biểu và tiêu chí đo |
|---|---|---|
| NFR-01 | Hiệu năng | Lưu giao dịch ≤ 1 giây (phân vị 95) với 10.000 giao dịch |
| NFR-03 | Bảo mật | Mật khẩu băm bcrypt (cost ≥ 10); TLS 1.2 trở lên; phiên hết hạn sau 30 phút không hoạt động; chống SQL injection và XSS |
| NFR-06 | Toàn vẹn | Thao tác thay đổi số dư chạy trong một transaction ACID; số dư luôn khớp tổng sổ giao dịch |
| NFR-07 | Khả dụng | Thêm giao dịch tối đa 3 bước; giao diện tiếng Việt; tương phản đạt WCAG AA |
| NFR-08 | Tương thích | Hai phiên bản mới nhất của Chrome, Edge, Safari; hiển thị tốt từ 360 px |
| NFR-09 | Bảo trì | Kiến trúc ba lớp; độ phủ kiểm thử đơn vị ≥ 70% lớp nghiệp vụ |

### 2.4. Quy tắc nghiệp vụ
| Mã | Quy tắc |
|---|---|
| BR-01 | Số tiền giao dịch lớn hơn 0 |
| BR-02 | Ngày giao dịch không ở tương lai |
| BR-03 | Ví không phải thẻ tín dụng không được âm |
| BR-04 | Danh mục cùng loại với giao dịch; giao dịch chuyển ví không gắn danh mục |
| BR-05 | Ví nguồn và ví đích khác nhau và cùng thuộc một người dùng |
| BR-06 | Không xóa ví hoặc danh mục đã có giao dịch, chỉ lưu trữ |
| BR-07 | Hai ngân sách cùng người dùng, cùng danh mục không chồng lấn thời gian |
| BR-08 | Mỗi mức cảnh báo chỉ gửi tối đa một lần trong một kỳ |
| BR-11 | Sửa, xóa giao dịch phải điều chỉnh số dư và ghi nhật ký |
| BR-12 | Người dùng chỉ truy cập dữ liệu của chính mình |

### 2.5. Mô hình use case
Hệ thống có ba nhóm use case chính: **Quản lý tài khoản** (UC01, UC02, UC03); **Quản lý tài chính** (UC04 - UC09); **Ngân sách và báo cáo** (UC11 - UC15). Sinh viên tham gia phần lớn use case; quản trị viên tham gia UC17 - UC18.

### 2.6. Đặc tả use case UC06: Ghi nhận giao dịch
- **Tác nhân chính:** Sinh viên. **Tác nhân phụ:** Dịch vụ thông báo (qua UC15).
- **Tiền điều kiện:** đã đăng nhập; có ít nhất một ví đang hoạt động và một danh mục đúng loại.
- **Hậu điều kiện:** giao dịch được lưu; số dư ví thay đổi đúng số tiền; nếu chạm ngưỡng ngân sách thì tạo thông báo.
- **Luồng chính:** (1) chọn "Thêm giao dịch"; (2) nhập loại, số tiền, ví, danh mục, ngày, ghi chú; (3) hệ thống kiểm tra BR-01 đến BR-04; (4) lưu giao dịch và cập nhật số dư trong một transaction; (5) với khoản chi, kiểm tra ngân sách; (6) hiển thị số dư mới.
- **Ngoại lệ:** dữ liệu không hợp lệ thì báo lỗi cụ thể; lỗi CSDL thì hủy toàn bộ transaction, số dư không đổi.

---

## 3. Mô hình miền

Mô hình miền chia hệ thống thành bốn thành phần:

| Thành phần | Các khái niệm | Vai trò |
|---|---|---|
| **QLTK** - Quản lý tài khoản | NguoiDung, SinhVien, QuanTriVien | Định danh, đăng nhập, phân quyền |
| **QLVI** - Quản lý ví và danh mục | ViTien, DanhMuc | Nơi chứa tiền và cách phân loại |
| **QLGD** - Quản lý giao dịch | GiaoDich | Ghi nhận thu, chi, chuyển ví |
| **QLNS** - Ngân sách và báo cáo | NganSach, BaoCao | Hạn mức chi, cảnh báo, thống kê |

Quan hệ chính: một sinh viên có nhiều ví và nhiều ngân sách; một ví có nhiều giao dịch; một danh mục phân loại nhiều giao dịch và được áp dụng cho nhiều ngân sách.

---

## 4. Sơ đồ lớp

### 4.1. Sơ đồ

```mermaid
classDiagram
  class NguoiDung {
    <<abstract>>
    +int maND
    +String email
    +String matKhauBam
    +dangNhap()
    +doiMatKhau()
  }
  class SinhVien {
    +String hoTen
    +taoVi()
    +ghiGiaoDich()
    +datNganSach()
    +xemBaoCao()
  }
  class QuanTriVien {
    +khoaTaiKhoan()
    +quanLyDanhMucMacDinh()
  }
  class ViTien {
    +int maVi
    +String tenVi
    +String loaiVi
    +BigDecimal soDu
    +nap(soTien)
    +rut(soTien)
  }
  class DanhMuc {
    +int maDM
    +String tenDM
    +String loai
    +boolean macDinh
  }
  class GiaoDich {
    +int maGD
    +String loai
    +BigDecimal soTien
    +Date ngay
    +String ghiChu
    +kiemTraHopLe()
  }
  class NganSach {
    +int maNS
    +BigDecimal hanMuc
    +Date tuNgay
    +Date denNgay
    +double nguongCanhBao
    +capNhatTrangThai()
  }
  NguoiDung <|-- SinhVien
  NguoiDung <|-- QuanTriVien
  SinhVien "1" --> "*" ViTien
  SinhVien "1" --> "*" NganSach
  SinhVien "1" --> "*" GiaoDich
  ViTien "1" --> "*" GiaoDich
  DanhMuc "1" --> "*" GiaoDich
  DanhMuc "0..1" --> "*" NganSach
```

### 4.2. Đặc tả từng lớp

| Lớp | Thuộc tính | Phương thức | Ràng buộc |
|---|---|---|---|
| NguoiDung (trừu tượng) | maND, email, matKhauBam, trangThai | dangNhap(), doiMatKhau() | email duy nhất (BR-09) |
| SinhVien | hoTen, truong | taoVi(), ghiGiaoDich(), datNganSach(), xemBaoCao() | chỉ truy cập dữ liệu của mình (BR-12) |
| QuanTriVien | - | khoaTaiKhoan(), quanLyDanhMucMacDinh() | không xem số dư của sinh viên |
| ViTien | maVi, tenVi, loaiVi, soDu | nap(soTien), rut(soTien) | soDu ≥ 0 trừ thẻ tín dụng (BR-03) |
| DanhMuc | maDM, tenDM, loai, macDinh | - | loai ∈ {Thu, Chi} |
| GiaoDich | maGD, loai, soTien, ngay, ghiChu | kiemTraHopLe() | soTien > 0; ngay không ở tương lai |
| NganSach | maNS, hanMuc, tuNgay, denNgay, nguongCanhBao | capNhatTrangThai() | 0 < nguong ≤ 1; không chồng lấn (BR-07) |

### 4.3. Đặc tả thao tác theo hợp đồng (Requires / Modifies / Effects)

**Thao tác `ViTien.rut(soTien)`**
- **Requires:** `soTien > 0` và (ví là thẻ tín dụng hoặc `soDu >= soTien`)
- **Modifies:** `self.soDu`
- **Effects:** `self.soDu = soDu@pre − soTien`

**Thao tác `SinhVien.ghiGiaoDich(giaoDich)`**
- **Requires:** `giaoDich.soTien > 0`; `giaoDich.ngay <= today`; danh mục cùng loại với giao dịch
- **Modifies:** `ViTien.soDu` của ví liên quan; tập `GiaoDich`
- **Effects:** giao dịch được lưu; số dư thay đổi đúng bằng số tiền; nếu chi và chạm ngưỡng, `NganSach` đổi trạng thái

---

## 5. Mô hình dữ liệu (ERD)

### 5.1. Sơ đồ

```mermaid
erDiagram
  USERS ||--o{ WALLETS : "sở hữu"
  USERS ||--o{ CATEGORIES : "tạo riêng"
  USERS ||--o{ TRANSACTIONS : "ghi"
  USERS ||--o{ BUDGETS : "đặt"
  WALLETS ||--o{ TRANSACTIONS : "wallet_id"
  WALLETS ||--o{ TRANSACTIONS : "to_wallet_id"
  CATEGORIES ||--o{ TRANSACTIONS : "phân loại"
  CATEGORIES ||--o{ BUDGETS : "áp dụng"
  CATEGORIES ||--o{ CATEGORIES : "cha - con"
```

### 5.2. Đặc tả thực thể

| Thực thể | Khóa | Thuộc tính chính | Ràng buộc |
|---|---|---|---|
| users | PK user_id; UNIQUE email | password_hash, full_name, role, status | email đúng định dạng; role ∈ {SINHVIEN, ADMIN} |
| wallets | PK wallet_id; UNIQUE (user_id, wallet_name) | wallet_type, balance, is_archived | balance ≥ 0 trừ CREDIT (BR-03) |
| categories | PK category_id; UNIQUE (user_id, category_name) | parent_id, cat_type, is_default | is_default ⇔ user_id IS NULL |
| transactions | PK transaction_id | tx_type, amount, tx_date, note | amount > 0; TRANSFER phải có to_wallet_id khác wallet_id và không có danh mục; các loại khác có danh mục và không có to_wallet_id |
| budgets | PK budget_id | limit_amount, start_date, end_date, alert_threshold, last_alert_level | limit > 0; end > start; threshold ∈ (0, 1]; không chồng lấn (EXCLUDE) |

### 5.3. Quan hệ
- users 1 – n wallets, categories (riêng), transactions, budgets.
- wallets 1 – n transactions (nguồn) và 1 – n transactions (đích khi chuyển ví).
- categories 1 – n transactions và 1 – n budgets; categories tự quan hệ cha – con.

---

## 6. Cài đặt cơ sở dữ liệu vật lý

### 6.1. Tệp
- `db/schema.sql`: tạo 5 bảng, khóa, ràng buộc CHECK, UNIQUE, EXCLUDE, chỉ mục.
- `db/seed.sql`: chèn 5 bản ghi cho mỗi bảng và đồng bộ bộ đếm SERIAL; kèm truy vấn kiểm tra NFR-06.

### 6.2. Ghi chú kỹ thuật
- Ràng buộc "không ở tương lai" (BR-02) không đặt trong CHECK vì PostgreSQL yêu cầu biểu thức CHECK bất biến; ràng buộc này được kiểm tra ở tầng ứng dụng (`NotFutureHandler`).
- Ràng buộc không chồng lấn ngân sách (BR-07) dùng `EXCLUDE USING gist` trên `daterange`, cần extension `btree_gist`.

### 6.3. Dữ liệu mẫu (5 bản ghi mỗi bảng)

| Bảng | Nội dung tóm tắt |
|---|---|
| users | 1 quản trị viên, 4 sinh viên (An, Bình, Chi, Dũng) |
| categories | 4 danh mục mặc định (Ăn uống, Đi lại, Học phí, Trợ cấp gia đình) và 1 danh mục riêng (Làm thêm) |
| wallets | Tiền mặt, Vietcombank, MoMo, Thẻ tín dụng, Tiền mặt của sinh viên Bình |
| transactions | Trợ cấp 4.000.000; chi ăn uống 150.000; chuyển 1.000.000 từ ngân hàng sang tiền mặt; thu 1.500.000; chi 700.000 |
| budgets | Ngân sách ăn uống (1.000.000), tổng chi (5.000.000), ăn uống của Bình (800.000, đã đạt ngưỡng), đi lại (300.000), học phí (10.000.000) |

Số dư ví sau seed: ví tiền mặt của An 1.000.000; Vietcombank của An 2.850.000; tiền mặt của Bình 800.000. Truy vấn kiểm tra cuối `seed.sql` xác nhận cột `balance` khớp với tổng sổ giao dịch.

---

## 7. Cài đặt hai module

### 7.1. Module 1 (đơn giản): Quản lý ví và danh mục
- **Tệp:** `src/module1/walletCategory.js`
- **Lớp:** `WalletService` (tạo ví, xem danh sách và tổng số dư, lưu trữ ví), `CategoryService` (tạo danh mục, xem danh mục mặc định và riêng).
- **Ràng buộc:** FR-04, FR-05, BR-06 (lưu trữ thay vì xóa).

### 7.2. Module 2: Ghi nhận giao dịch và kiểm tra ngân sách
- **Tệp:** `src/module2/transactionService.js`
- **Lớp:** `TransactionService`, `BudgetMediator`, `Budget`.
- **Luồng:**
  1. Kiểm tra hợp lệ bằng chuỗi trách nhiệm (BR-01, BR-02, BR-04).
  2. Tạo đối tượng giao dịch bằng Factory Method.
  3. Mở một transaction CSDL, khóa các ví liên quan (`FOR UPDATE`), kiểm tra BR-03 và BR-05, cập nhật số dư, ghi giao dịch, rồi COMMIT. Nếu lỗi thì ROLLBACK.
  4. Với khoản chi, `BudgetMediator` tính tổng chi trong kỳ, cập nhật trạng thái ngân sách và gửi cảnh báo qua Observer, đúng một lần cho mỗi mức (BR-08).

### 7.3. Các kịch bản kiểm thử

| Mã | Kịch bản | Kết quả mong đợi | Yêu cầu |
|---|---|---|---|
| TC-01 | Đăng ký email đã tồn tại | Báo email đã dùng | FR-01 |
| TC-02 | Chi 500.000 từ ví còn 300.000 | Từ chối; số dư không đổi | BR-03 |
| TC-03 | Ghi khoản chi 50.000 vào ví có 300.000 | Lưu; số dư còn 250.000 | FR-06 |
| TC-04 | Ghi giao dịch có ngày mai | Báo lỗi ngày không hợp lệ | BR-02 |
| TC-05 | Sửa 50.000 thành 80.000, rồi xóa | Số dư 220.000, rồi trở về 300.000 | FR-07, BR-11 |
| TC-06 | Chuyển 100.000 giữa hai ví | Ví nguồn giảm, ví đích tăng, tổng không đổi | FR-09 |
| TC-07 | Ngân sách 800.000, ngưỡng 80%, chi 640.000 rồi thêm 60.000 | Chỉ một cảnh báo ĐẠT NGƯỠNG | BR-08 |
| TC-08 | Hai ngân sách cùng danh mục chồng lấn | CSDL từ chối (EXCLUDE) | BR-07 |
| TC-09 | Người dùng A truy cập ví của B | Từ chối 403 | BR-12 |
| TC-10 | Lọc theo khoảng ngày và danh mục | Chỉ trả về giao dịch thỏa cả hai điều kiện | FR-08 |

---

## 8. Mẫu thiết kế

Bộ mẫu GoF gồm 23 mẫu. Mỗi mẫu có một đoạn mã khung trong thư mục `src/patterns/`, và được gắn với một lớp của bài toán.

| Nhóm | Mẫu | Áp dụng trong SmartSpend | Vị trí mã |
|---|---|---|---|
| Khởi tạo | 1. Singleton | Một connection pool PostgreSQL | `src/db.js` |
| Khởi tạo | 2. Factory Method | Tạo giao dịch Thu / Chi / Chuyển | `creational.js` |
| Khởi tạo | 3. Abstract Factory | Dữ liệu mặc định khi sinh viên đăng ký | `creational.js` |
| Khởi tạo | 4. Builder | Xây câu truy vấn lọc giao dịch (FR-08) | `creational.js` |
| Khởi tạo | 5. Prototype | Nhân bản ngân sách sang kỳ mới | `creational.js`, `module2` |
| Cấu trúc | 6. Adapter | Đưa dịch vụ email về giao diện nội bộ | `structural.js` |
| Cấu trúc | 7. Bridge | Thông báo tách khỏi kênh gửi | `structural.js` |
| Cấu trúc | 8. Composite | Cây danh mục cha - con | `structural.js` |
| Cấu trúc | 9. Decorator | Ghi nhật ký cho repository (BR-11) | `structural.js` |
| Cấu trúc | 10. Facade | Thao tác chi nhanh và màn hình tổng quan | `structural.js` |
| Cấu trúc | 11. Flyweight | Danh mục mặc định dùng chung | `structural.js` |
| Cấu trúc | 12. Proxy | Kiểm tra quyền sở hữu ví (BR-12) | `structural.js` |
| Hành vi | 13. Chain of Responsibility | Kiểm tra BR-01, BR-02, BR-04 | `behavioral.js` |
| Hành vi | 14. Command | Sửa giao dịch có thể hoàn tác | `behavioral.js` |
| Hành vi | 15. Interpreter | Biểu thức lọc "amount>100000 AND categoryId=1" | `behavioral.js` |
| Hành vi | 16. Iterator | Duyệt giao dịch theo trang | `behavioral.js` |
| Hành vi | 17. Mediator | Điều phối Budget, CSDL, Observer | `module2` |
| Hành vi | 18. Memento | Lưu trạng thái ví để khôi phục | `behavioral.js` |
| Hành vi | 19. Observer | Gửi cảnh báo khi ngân sách đổi mức | `behavioral.js`, `module2` |
| Hành vi | 20. State | Trạng thái ngân sách | `behavioral.js`, `module2` |
| Hành vi | 21. Strategy | Kỳ ngân sách theo tháng hoặc tuần | `behavioral.js` |
| Hành vi | 22. Template Method | Khung sinh báo cáo | `behavioral.js` |
| Hành vi | 23. Visitor | Duyệt cây danh mục để tính tổng | `behavioral.js` |

Mẫu Singleton được đặt trong `src/db.js` và các mẫu còn lại trong ba tệp `creational.js`, `structural.js`, `behavioral.js`.

---

## 9. Kết quả và đánh giá

- **Đã hoàn thành:** đặc tả yêu cầu, mô hình miền, sơ đồ lớp, ERD, cài đặt CSDL với 5 bản ghi mỗi bảng, hai module nghiệp vụ, khung của 23 mẫu thiết kế, và giao diện web tiếng Việt chạy trên máy chủ Express.
- **Chức năng đã cài:** đăng ký và đăng nhập có khóa tạm thời, quên mật khẩu qua email, ví và danh mục, thu / chi / chuyển ví với sửa và xóa, tìm kiếm và phân trang, nhập sao kê CSV, xuất CSV, ngân sách có cảnh báo, giao dịch định kỳ, mục tiêu tiết kiệm, báo cáo có biểu đồ tròn và biểu đồ cột, đa tiền tệ (VND, USD, EUR), thông báo trong ứng dụng và qua email (khi cấu hình SMTP), và màn hình quản trị.
- **Kiểm thử:** bộ kiểm thử tích hợp gồm 41 ca chạy trên CSDL thật (`npm test`), toàn bộ đạt: 24 ca nghiệp vụ cốt lõi và 17 ca cho các tính năng bổ sung. Kiểm thử giao diện bằng trình duyệt không đầu đã kiểm tra màn hình quên mật khẩu, biểu đồ báo cáo, hộp thoại nhập CSV và bố cục trên điện thoại 390px (không tràn ngang).
- **Triển khai:** có Dockerfile và cấu hình Render, HTTPS qua nền tảng, header bảo mật qua Helmet, và endpoint kiểm tra sức khỏe. Sao lưu bằng `pg_dump`, khôi phục đã được thử trên CSDL khác, và có workflow sao lưu tự động hằng ngày.
- **Tính toàn vẹn:** số dư được cập nhật trong một transaction, có khóa dòng và ROLLBACK khi lỗi; ràng buộc CSDL chặn số dư âm (ngoại trừ thẻ tín dụng), giao dịch sai cấu trúc, ngân sách chồng lấn và mục tiêu hoàn thành sai trạng thái.
- **Hạn chế đã biết:**
  - Góp tiền vào mục tiêu tiết kiệm không trừ số dư ví; đây là quyết định phạm vi, không phải lỗi.
  - Email chỉ gửi thật khi cấu hình SMTP; chưa có xác minh email khi đăng ký. Push chưa làm.
  - Chuyển tiền giữa hai loại tiền khác nhau bị từ chối vì cần tỷ giá; số tiền lưu theo đơn vị nguyên.
  - Nhập sao kê chỉ nhận CSV theo cột chuẩn (Ngày, Mô tả, Số tiền), chưa đọc định dạng riêng của từng ngân hàng.
  - Xuất PDF/Excel được thay bằng CSV. Chưa có biểu đồ đường số dư theo thời gian.
  - Các mẫu Visitor, Composite, Flyweight, Proxy và Decorator mới ở mức khung mã, chưa được gắn sâu vào luồng nghiệp vụ.
  - `JWT_SECRET` mặc định là giá trị phát triển, cần đổi khi triển khai.
  - Chưa đo NFR-01 bằng tải thực tế.
- **Hướng phát triển:** xác minh email khi đăng ký, push notification, chuyển tiền đa tiền tệ có tỷ giá, xuất PDF/Excel, liên kết góp tiền mục tiêu với ví.

---

## 10. Kết luận

SmartSpend đáp ứng các yêu cầu cốt lõi của một ứng dụng quản lý chi tiêu cá nhân. Thiết kế tách rõ bốn thành phần nghiệp vụ, mô hình dữ liệu có ràng buộc ở mức CSDL, và việc cập nhật số dư được bảo đảm bằng transaction. Các mẫu thiết kế được áp dụng để giải quyết các bài toán cụ thể như trạng thái ngân sách, cảnh báo và kiểm tra hợp lệ, thay vì chỉ tồn tại như lý thuyết.

---

## Tài liệu tham khảo
1. IEEE Std 830-1998, *Recommended Practice for Software Requirements Specifications*.
2. E. Gamma, R. Helm, R. Johnson, J. Vlissides, *Design Patterns: Elements of Reusable Object-Oriented Software*, Addison-Wesley, 1994.
3. Object Management Group, *Unified Modeling Language (UML) Specification*, v2.5.1, 2017.
4. PostgreSQL Global Development Group, *PostgreSQL 15 Documentation*.
