// Khởi động máy chủ: node src/server.js  (mở http://localhost:3000)
const { createApp } = require('./app');

const port = Number(process.env.PORT) || 3000;
const app = createApp();

app.listen(port, () => {
  console.log(`SmartSpend đang chạy tại http://localhost:${port}`);
});
