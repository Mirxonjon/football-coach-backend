// Session plans translated from the Coaches' Voice Academy PDFs: same parts, order and rules;
// explanations and coaching points are shortened at the owner's request.
// The site owner confirmed they hold the permission. Minutes are ours where the source gives none.
// Adds what is missing; rows the admin already edited stay as they are. `--overwrite` writes ours again.
// Run: node scripts/seed-cv-plans.mjs [--overwrite]    (locally or inside the container)
import 'dotenv/config';
import { pathToFileURL } from 'url';
import { PrismaClient } from '@prisma/client';
import * as batch1 from './cv-plans/batch-1.mjs';
import * as batch2u8 from './cv-plans/batch-2-u8.mjs';
import * as batch2u12 from './cv-plans/batch-2-u12.mjs';
import * as batch2u17 from './cv-plans/batch-2-u17.mjs';

const batches = [batch1, batch2u8, batch2u12, batch2u17];
export const DRILLS = batches.flatMap((b) => b.DRILLS);
export const PLANS = batches.flatMap((b) => b.PLANS);

/** A drawing with an unknown ball owner or a plan with an unknown drill must never reach the database. */
for (const { id, scene: s } of DRILLS)
  for (const b of (s.balls ?? []).flat())
    if (typeof b === 'string' && !s.players.some((x) => x.id === b)) throw new Error(`${id}: no player ${b}`);
for (const { id, phases } of PLANS)
  for (const d of Object.values(phases).flat()) if (!DRILLS.some((x) => x.id === d)) throw new Error(`${id}: no drill ${d}`);

async function main() {
  if (!process.env.DATABASE_URL) {
    const { DB_USERNAME = '', DB_PASSWORD = '', DB_HOST = 'localhost', DB_PORT = '5432', DATABASE } = process.env;
    process.env.DATABASE_URL = `postgresql://${encodeURIComponent(DB_USERNAME)}:${encodeURIComponent(DB_PASSWORD)}@${DB_HOST}:${DB_PORT}/${DATABASE}`;
  }
  const overwrite = process.argv.includes('--overwrite');
  const db = new PrismaClient();
  const count = { created: 0, updated: 0, kept: 0 };
  const put = async (model, where, data) => {
    const old = await model.findUnique({ where });
    if (old && !overwrite) return void count.kept++;
    if (old) await model.update({ where, data });
    else await model.create({ data: { ...data, ...where } });
    count[old ? 'updated' : 'created']++;
  };
  try {
    const cats = await db.ageCategory.findMany();
    const last = async (model, where) => (await model.aggregate({ where, _max: { sortOrder: true } }))._max.sortOrder ?? 0;
    const base = (await last(db.drill, { NOT: { sourceId: { startsWith: 'cv-' } } })) + 1;
    for (const [i, d] of DRILLS.entries()) {
      const [lo, hi = 99] = d.age.match(/\d+/g).map(Number);
      const ages = cats.filter((c) => c.minAge <= hi && c.maxAge >= lo).map((c) => ({ id: c.id }));
      const old = await db.drill.findUnique({ where: { sourceId: d.id } });
      const bullets = (l) => d.points.map((x) => `• ${x[l]}`).join('\n');
      await put(db.drill, { sourceId: d.id }, {
        titleUz: d.name.uz, titleRu: d.name.ru, descriptionUz: d.desc.uz, descriptionRu: d.desc.ru,
        tipsUz: bullets('uz'), tipsRu: bullets('ru'), mediaType: 'ANIMATION',
        animation: { format: 'pf', width: 200, height: 110, dia: d.dia, source: null, scene: d.scene },
        durationMin: d.min, players: d.players, category: d.cat, ageLabel: d.age, equipmentUz: d.equip.uz, equipmentRu: d.equip.ru,
        diagram: d.dia, points: d.points, benefit: d.benefit, sortOrder: base + i,
        ageCategories: old ? { set: ages } : { connect: ages },
      });
    }
    for (const p of PLANS) {
      await put(db.planTemplate, { key: p.id }, { ages: p.ages, data: p, sortOrder: (await last(db.planTemplate, { ages: p.ages, NOT: { key: { startsWith: 'cv-' } } })) + 1 });
    }
    console.log(`cv plans: ${count.created} created, ${count.updated} updated, ${count.kept} kept`);
  } finally {
    await db.$disconnect();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
