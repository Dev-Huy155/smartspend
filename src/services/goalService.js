// Mục tiêu tiết kiệm (FR-12). Ràng buộc BR-10: trạng thái COMPLETED khi số tiền đạt mục tiêu.
const { getPool } = require('../db');
const { AppError } = require('../util/errors');

class GoalService {
  constructor(notificationService, pool = getPool()) {
    this.pool = pool;
    this.notifications = notificationService;
  }

  async list(userId) {
    const { rows } = await this.pool.query(
      `SELECT *, ROUND(current_amount * 100.0 / target_amount) AS percent
         FROM savings_goals WHERE user_id = $1 ORDER BY goal_id`,
      [userId]
    );
    return rows.map((g) => ({ ...g, percent: Math.min(100, Number(g.percent)) }));
  }

  async create(userId, { name, target, deadline }) {
    const amount = Number(target);
    if (!name || !String(name).trim()) throw new AppError(400, 'Vui lòng nhập tên mục tiêu.');
    if (!Number.isInteger(amount) || amount <= 0) throw new AppError(400, 'Số tiền mục tiêu phải lớn hơn 0.');
    const { rows } = await this.pool.query(
      `INSERT INTO savings_goals (user_id, goal_name, target_amount, deadline)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [userId, String(name).trim().slice(0, 100), amount, deadline || null]
    );
    return rows[0];
  }

  // Đóng góp vào mục tiêu. Khoản đóng góp được ghi nhận để theo dõi tiến độ (không trừ từ ví).
  async contribute(userId, goalId, amount) {
    const value = Number(amount);
    if (!Number.isInteger(value) || value <= 0) throw new AppError(400, 'Số tiền đóng góp phải lớn hơn 0.');

    const client = await this.pool.connect();
    let goal;
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        'SELECT * FROM savings_goals WHERE goal_id = $1 AND user_id = $2 FOR UPDATE',
        [goalId, userId]
      );
      if (!rows[0]) throw new AppError(404, 'Không tìm thấy mục tiêu.');
      if (rows[0].status === 'COMPLETED') throw new AppError(400, 'Mục tiêu này đã hoàn thành.');

      const newAmount = Number(rows[0].current_amount) + value;
      const status = newAmount >= Number(rows[0].target_amount) ? 'COMPLETED' : 'ACTIVE';
      const updated = await client.query(
        'UPDATE savings_goals SET current_amount = $1, status = $2 WHERE goal_id = $3 RETURNING *',
        [newAmount, status, goalId]
      );
      await client.query('COMMIT');
      goal = updated.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    if (goal.status === 'COMPLETED') {
      await this.notifications.notify(userId, `Bạn đã hoàn thành mục tiêu "${goal.goal_name}"`, '', 'INFO');
    }
    return goal;
  }

  async update(userId, goalId, { name, target, deadline }) {
    const amount = Number(target);
    if (!name || !String(name).trim()) throw new AppError(400, 'Vui lòng nhập tên mục tiêu.');
    if (!Number.isInteger(amount) || amount <= 0) throw new AppError(400, 'Số tiền mục tiêu phải lớn hơn 0.');
    const { rows } = await this.pool.query(
      `UPDATE savings_goals
        SET goal_name = $1, target_amount = $2, deadline = $3,
            status = CASE WHEN current_amount >= $2 THEN 'COMPLETED' ELSE 'ACTIVE' END
        WHERE goal_id = $4 AND user_id = $5
        RETURNING *`,
      [String(name).trim().slice(0, 100), amount, deadline || null, goalId, userId]
    );
    if (!rows[0]) throw new AppError(404, 'Không tìm thấy mục tiêu.');
    return rows[0];
  }

  async remove(userId, goalId) {
    const { rowCount } = await this.pool.query(
      'DELETE FROM savings_goals WHERE goal_id = $1 AND user_id = $2',
      [goalId, userId]
    );
    if (rowCount !== 1) throw new AppError(404, 'Không tìm thấy mục tiêu.');
    return { deleted: true };
  }
}

module.exports = { GoalService };
