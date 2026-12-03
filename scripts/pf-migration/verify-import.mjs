// Import v2 natijasini tekshirish: meta ustunlar + sahna asliday saqlanganmi.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

if (!process.env.DATABASE_URL) {
  const u = encodeURIComponent(process.env.DB_USERNAME ?? '');
  const p = encodeURIComponent(process.env.DB_PASSWORD ?? '');
  process.env.DATABASE_URL = `postgresql://${u}:${p}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '5432'}/${process.env.DATABASE}`;
}

const db = new PrismaClient();
const d = await db.drill.findFirst({ where: { sourceId: 'e6-1' } });
console.log('title:', d.titleUz, '|', d.titleRu);
console.log('meta:', d.category, d.ageLabel, d.durationMin + ' daq', 'players:', d.players);
console.log('equip:', (d.equipmentUz || '').slice(0, 60));
console.log('anim format:', d.animation.format, '| steps:', d.animation.scene.steps, '| players:', d.animation.scene.players.length, '| balls:', (d.animation.scene.balls || []).length);
const wp = d.animation.scene.players.some((pl) => pl.p.some((st) => Array.isArray(st[0])));
console.log('waypoints saqlangan:', wp);
console.log('meta bilan jami:', await db.drill.count({ where: { category: { not: null } } }));
await db.$disconnect();
