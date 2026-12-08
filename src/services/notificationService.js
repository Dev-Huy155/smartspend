// Thông báo trong ứng dụng (FR-15) và kênh email (Adapter)
const { getPool } = require('../db');
const { AppError } = require('../util/errors');

// Kênh "trong ứng dụng" (Bridge - implementation): ghi vào bảng notifications
class DbNotificationChannel {
  constructor(pool = getPool()) {
    this.pool = pool;
  }
  async send(user, message) {
    const text = `${message.title}. ${message.body || ''}`.trim().slice(0, 255);
    await this.pool.query(
      'INSERT INTO notifications (user_id, message, level) VALUES ($1, $2, $3)',
      [user.id, text, message.level || 'INFO']
    );
  }
}

class NotificationService {
  constructor(pool = getPool()) {
    this.pool = pool;
    this.channel = new DbNotificationChannel(pool);
  }

  // Thông báo ngay (ví dụ: giao dịch định kỳ không tạo được, mục tiêu hoàn thành)
  async notify(userId, title, body = '', level = 'INFO') {
    await this.channel.send({ id: userId }, { title, body, level });
  }

  async list(userId) {
    const { rows } = await this.pool.query(
      `SELECT notification_id AS id, message, level, is_read AS "isRead", created_at AS "createdAt"
         FROM notifications WHERE user_id = $1
        ORDER BY is_read ASC, created_at DESC LIMIT 100`,
      [userId]
    );
    return rows;
  }

  async markRead(userId, id) {
    const { rowCount } = await this.pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE notification_id = $1 AND user_id = $2',
      [id, userId]
    );
    if (rowCount !== 1) throw new AppError(404, 'Không tìm thấy thông báo.');
    return { read: true };
  }

  async markAllRead(userId) {
    await this.pool.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1', [userId]);
    return { read: true };
  }

  async remove(userId, id) {
    const { rowCount } = await this.pool.query(
      'DELETE FROM notifications WHERE notification_id = $1 AND user_id = $2',
      [id, userId]
    );
    if (rowCount !== 1) throw new AppError(404, 'Không tìm thấy thông báo.');
    return { deleted: true };
  }
}

module.exports = { NotificationService, DbNotificationChannel };
