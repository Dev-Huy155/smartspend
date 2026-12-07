// ============================================================
// Gửi email qua SMTP. Đây là "SDK bên thứ ba" thật cho EmailChannelAdapter.
// Cấu hình bằng biến môi trường: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM.
// Nếu chưa cấu hình SMTP_HOST, email chỉ được ghi log, không gửi thật.
// ============================================================
const nodemailer = require('nodemailer');

class SmtpMailClient {
  constructor(env = process.env) {
    this.from = env.MAIL_FROM || 'SmartSpend <no-reply@smartspend.local>';
    this.transport = env.SMTP_HOST
      ? nodemailer.createTransport({
          host: env.SMTP_HOST,
          port: Number(env.SMTP_PORT || 587),
          secure: Number(env.SMTP_PORT || 587) === 465,
          auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
        })
      : null;
  }

  get enabled() {
    return this.transport !== null;
  }

  async sendMail({ to, subject, html }) {
    if (!this.transport) {
      console.log(`[MAIL chưa cấu hình SMTP] -> ${to}: ${subject}`);
      return { sent: false };
    }
    await this.transport.sendMail({ from: this.from, to, subject, html });
    return { sent: true };
  }
}

module.exports = { SmtpMailClient };
