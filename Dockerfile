# Ảnh chạy ứng dụng SmartSpend. CSDL chạy riêng (Supabase, Neon hoặc PostgreSQL khác).
FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

ENV NODE_ENV=production \
    PORT=3000

EXPOSE 3000

# Không chứa mật khẩu trong ảnh. Truyền DATABASE_URL, JWT_SECRET... khi chạy container.
CMD ["node", "src/server.js"]
