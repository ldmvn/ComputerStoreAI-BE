// Tạo cơ sở dữ liệu thử riêng (<tên db>_kiemthu) cho kiểm thử chức năng.
// Chép dữ liệu danh mục/sản phẩm/cấu hình từ db đang dùng, KHÔNG chép khách hàng hay đơn hàng.
// Db đang dùng chỉ được đọc.
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const BE = fileURLToPath(new URL('..', import.meta.url));
const env = dotenv.parse(readFileSync(BE + '.env'));
const url = new URL(env.DATABASE_URL);
const nguon = url.pathname.slice(1);
const thu = `${nguon}_kiemthu`;
url.pathname = '/' + thu;
export const DB_THU_URL = url.toString();

const KHONG_CHEP = /^(_prisma|user$|address|order|payment|voucher|activitylog|support|productreview|review|wishlist|passwordreset|return|inventorylog|pcbuild(item)?$)/i;

export async function chuanBiDb() {
  const goc = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    await goc.$executeRawUnsafe(`DROP DATABASE IF EXISTS \`${thu}\``);
    await goc.$executeRawUnsafe(`CREATE DATABASE \`${thu}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    execSync('npx prisma db push --skip-generate', { cwd: BE, env: { ...process.env, DATABASE_URL: DB_THU_URL }, stdio: 'pipe' });

    const bang = await goc.$queryRawUnsafe(
      `SELECT TABLE_NAME AS t, GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION) AS c
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '${thu}' GROUP BY TABLE_NAME`);
    const cotNguon = await goc.$queryRawUnsafe(
      `SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME) AS k FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '${nguon}'`);
    const coTrongNguon = new Set(cotNguon.map(r => String(r.k).toLowerCase()));

    await goc.$transaction(async tx => {
      await tx.$executeRawUnsafe('SET SESSION group_concat_max_len = 100000');
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
      for (const { t, c } of bang) {
        const ten = String(t);
        if (KHONG_CHEP.test(ten)) continue;
        const cot = String(c).split(',').filter(x => coTrongNguon.has(`${ten}.${x}`.toLowerCase()));
        if (!cot.length) continue;
        const ds = cot.map(x => `\`${x}\``).join(',');
        await tx.$executeRawUnsafe(`INSERT INTO \`${thu}\`.\`${ten}\` (${ds}) SELECT ${ds} FROM \`${nguon}\`.\`${ten}\``);
      }
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
    }, { timeout: 180000 });
  } finally {
    await goc.$disconnect();
  }

  const db = new PrismaClient({ datasources: { db: { url: DB_THU_URL } } });
  const matKhau = 'KiemThu@123';
  const passwordHash = await bcrypt.hash(matKhau, 10);
  await db.user.create({ data: { fullName: 'Khach Kiem Thu', email: 'khach@kiemthu.test', phone: '0912345601', passwordHash } });
  await db.user.create({ data: { fullName: 'Quan Tri Kiem Thu', email: 'admin@kiemthu.test', phone: '0912345602', passwordHash, role: 'ADMIN' } });
  await db.voucher.create({ data: { code: 'KIEMTHU10', name: 'Ma kiem thu', type: 'FIXED', value: 10000 } });
  // Không để chế độ bảo trì làm hỏng kết quả kiểm thử.
  await db.storeSetting.deleteMany({ where: { key: { contains: 'maintenance' } } });
  const sanPham = await db.product.findFirst({
    where: { isActive: true, isDeleted: false, stockQuantity: { gte: 5 } },
    orderBy: { id: 'asc' },
  });
  return { db, matKhau, sanPhamId: sanPham.id };
}
