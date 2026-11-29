# Triển khai DUCMANH PC bằng Docker

4 container: **nginx** (cổng 80/443) → **frontend** (Next.js) và **backend** (Express) → **mysql**.
Hai thư mục `ComputerStoreAI-BE` và `ComputerStoreAI-FE` phải nằm cạnh nhau. Mọi lệnh dưới đây chạy trong `ComputerStoreAI-BE/deploy`.

## A. Chạy thử trên máy cá nhân

`deploy/.env` cần: `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `DOMAIN=localhost`, `PUBLIC_URL=http://localhost:8080`, `NGINX_MODE=http`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`.

File `docker-compose.local.yml` tắt email, Telegram, R2 và AI. **Luôn thêm file này khi chạy ở máy.**

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build    # bật
docker compose -f docker-compose.yml -f docker-compose.local.yml ps               # trạng thái
docker compose -f docker-compose.yml -f docker-compose.local.yml logs -f backend  # xem log
docker compose -f docker-compose.yml -f docker-compose.local.yml down             # tắt, GIỮ dữ liệu
```

Mở http://localhost:8080. Lệnh `down -v` sẽ **xóa luôn** cơ sở dữ liệu, ảnh tải lên và chỉ mục tra cứu trong Docker.

## B. Đưa lên VPS (Ubuntu 24.04, khuyến nghị từ 4 GB RAM)

### 1. Chuẩn bị VPS
Cài Docker theo hướng dẫn chính thức (https://docs.docker.com/engine/install/ubuntu/), rồi mở cổng:

```bash
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable
```

Chỉ mở 3 cổng này. Không thêm `ports` cho MySQL.

### 2. Tên miền
Tạo bản ghi **A** cho `ten-mien` và `www.ten-mien` trỏ về IP của VPS.

### 3. Lấy mã nguồn
```bash
mkdir -p /opt/ducmanh && cd /opt/ducmanh
git clone <repo backend>  ComputerStoreAI-BE
git clone <repo frontend> ComputerStoreAI-FE
```
(Cần commit và push các file Docker trước.)

### 4. File khóa bí mật của backend
Chép `.env` từ máy cá nhân thẳng sang VPS (chạy ở máy cá nhân), **không đưa lên GitHub**:

```bash
scp F:/ComputerStoreAI-BE/.env root@IP_VPS:/opt/ducmanh/ComputerStoreAI-BE/.env
```

Trên VPS, cho tài khoản trong container (uid 1000) đọc được file. **Thiếu bước này backend sẽ không đọc được khóa nào:**

```bash
chown 1000:1000 /opt/ducmanh/ComputerStoreAI-BE/.env
chmod 600 /opt/ducmanh/ComputerStoreAI-BE/.env
```

Sửa các giá trị còn trỏ về `localhost` hoặc địa chỉ cũ trong file đó:
`GOOGLE_CALLBACK_URL`, `GMAIL_REDIRECT_URI`, `VNPAY_RETURN_URL`, `VNPAY_IPN_URL`, `MOMO_REDIRECT_URL`, `MOMO_IPN_URL`.
Kiểm tra `STORAGE_DRIVER=r2` (nếu ảnh mới lưu trên R2) và `JWT_SECRET` là chuỗi dài, ngẫu nhiên.
(`DATABASE_URL`, `NODE_ENV`, `FRONTEND_URL`, `CORS_ORIGIN`, `TRUST_PROXY` đã được compose đặt lại.)
Cập nhật cùng địa chỉ đó trong tài khoản Google, VNPay, MoMo và SePay (webhook SePay: `https://ten-mien/api/payments/sepay/webhook`).

### 5. Cấu hình compose
```bash
cd /opt/ducmanh/ComputerStoreAI-BE/deploy
cp .env.example .env && nano .env
```
Điền `DB_PASSWORD`, `DB_ROOT_PASSWORD` (mật khẩu MỚI, chỉ chữ và số, từ 20 ký tự), `DOMAIN=ten-mien`, `PUBLIC_URL=https://ten-mien`, `NGINX_MODE=http`.

### 6. Chuyển cơ sở dữ liệu
**Trước khi xuất:** sửa giá hoặc ẩn sản phẩm đang để giá thử (PC Gaming 3050 giá 10.000đ), xóa tài khoản và đơn thử, đổi mật khẩu yếu của tài khoản quản trị.

Xuất ở máy cá nhân (PowerShell), rồi chép sang VPS:

```bash
& "F:\MySQL\Server\bin\mysqldump.exe" -u root -p --single-transaction --set-gtid-purged=OFF --default-character-set=utf8mb4 --result-file=ducmanhpc.sql ducmanhpc
scp ducmanhpc.sql root@IP_VPS:/root/ducmanhpc.sql
```

Dùng `--result-file` (không dùng dấu `>` của PowerShell, vì sẽ hỏng tiếng Việt). Trên VPS, bật riêng MySQL rồi nạp:

```bash
docker compose up -d --wait mysql
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql --default-character-set=utf8mb4 -u"$MYSQL_USER" "$MYSQL_DATABASE"' < /root/ducmanhpc.sql
rm /root/ducmanhpc.sql   # file này chứa dữ liệu người dùng
```

### 7. Build và bật
```bash
docker compose up -d --build --wait
docker compose logs backend | tail -40
```
**Không** thêm `docker-compose.local.yml` trên VPS.

Chỉ mục tra cứu tài liệu của chatbot: chép từ máy cá nhân `data/rag/vector-index.json`, `bm25-corpus.json`, `ingest-checkpoint.json` lên VPS (ví dụ vào `/root/rag/`), rồi:

```bash
docker compose cp /root/rag/. backend:/app/data/rag/
docker compose exec -u root backend chown -R node:node /app/data
docker compose restart backend
```
Nếu còn ảnh lưu trên máy (không nằm trên R2), làm tương tự với thư mục `uploads` vào `backend:/app/uploads/`.

### 8. Bật HTTPS
Khi tên miền đã trỏ đúng và http://ten-mien mở được (đăng nhập chỉ hoạt động sau khi có HTTPS):

```bash
docker compose run --rm certbot certonly --webroot -w /var/www/certbot -d ten-mien -d www.ten-mien -m email-cua-ban --agree-tos --no-eff-email
sed -i 's/^NGINX_MODE=.*/NGINX_MODE=https/' .env
docker compose up -d --force-recreate nginx
```
Lệnh cấp chứng chỉ có `--agree-tos`: bạn đang đồng ý điều khoản của Let's Encrypt.

Gia hạn tự động (`crontab -e`):

```
0 3 * * * cd /opt/ducmanh/ComputerStoreAI-BE/deploy && docker compose run --rm certbot renew --quiet && docker compose exec -T nginx nginx -s reload
```

## C. Vận hành

Cập nhật mã nguồn:
```bash
cd /opt/ducmanh/ComputerStoreAI-BE && git pull && cd ../ComputerStoreAI-FE && git pull
cd ../ComputerStoreAI-BE/deploy && docker compose up -d --build --wait
```

Sao lưu cơ sở dữ liệu:
```bash
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --set-gtid-purged=OFF "$MYSQL_DATABASE"' > backup-$(date +%F).sql
```

## Lỗi hay gặp
| Hiện tượng | Nguyên nhân thường gặp |
|---|---|
| `Table ... doesn't exist` | MySQL được tạo khi thiếu `--lower-case-table-names=1` (phải tạo lại volume) |
| Backend báo thiếu khóa, thiếu `JWT_SECRET` | `.env` backend không cho uid 1000 đọc (bước 4) |
| Đăng nhập xong vẫn bị coi là khách | Đang vào bằng `http://` trên tên miền; cần HTTPS |
| `npm ci` báo lệch file khóa | Dockerfile cố định npm 11.6.2 theo máy tạo `package-lock.json` |
| Sửa `NEXT_PUBLIC_*` hoặc tên miền không có tác dụng | Phải build lại frontend: `docker compose up -d --build frontend` |
