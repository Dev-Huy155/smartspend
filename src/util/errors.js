// Lỗi nghiệp vụ có mã HTTP. Các lỗi khác được coi là lỗi hệ thống (500).
class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Chuyển lỗi PostgreSQL thành thông báo tiếng Việt cho người dùng
function fromDatabaseError(err) {
  if (err instanceof AppError) return err;
  switch (err.code) {
    case '23505': // UNIQUE
      return new AppError(409, 'Dữ liệu đã tồn tại (trùng tên hoặc email).');
    case '23514': // CHECK
      return new AppError(400, 'Dữ liệu không thỏa quy tắc nghiệp vụ.');
    case '23P01': // EXCLUDE
      return new AppError(409, 'Ngân sách chồng lấn thời gian với ngân sách cùng danh mục (BR-07).');
    case '23503': // FOREIGN KEY
      return new AppError(400, 'Tham chiếu dữ liệu không tồn tại.');
    default:
      return err;
  }
}

module.exports = { AppError, fromDatabaseError };
