# Backend DUCMANH PC (Express + Prisma)
FROM node:24-bookworm-slim

# Prisma cần OpenSSL để chạy trên Linux.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
# Giữ cả gói "prisma" (devDependency) để chạy migration khi khởi động.
RUN npm install -g npm@11.6.2 && npm ci && npx prisma generate && npm cache clean --force

COPY server.js ./
COPY src ./src
COPY scripts ./scripts

ENV NODE_ENV=production
RUN mkdir -p uploads data/rag && chown -R node:node uploads data
USER node
EXPOSE 5000

# Áp dụng migration còn thiếu rồi mới chạy máy chủ.
CMD ["sh", "-c", "npx prisma migrate deploy && exec node server.js"]
