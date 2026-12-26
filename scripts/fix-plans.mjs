// Corrects the ready plans' drill order and topics and adds FIFA's sample sessions (see plan-fixes/plans.mjs).
// Safe to run again: only adds what is missing and only changes a plan whose drills are still as imported. Nothing is deleted.
// Run after the deploy: node scripts/fix-plans.mjs    (locally or inside the container)
import 'dotenv/config';
import { readFileSync } from 'fs';
import { pathToFileURL } from 'url';
import { PrismaClient } from '@prisma/client';
import { agesOf, drillData } from './cv-plans/kit.mjs';
import { NEW_DRILLS } from './plan-fixes/drills.mjs';
import { HIDE, NEW_PLANS, PLAN_FIXES, SOURCES } from './plan-fixes/plans.mjs';

export const DRILLS = [...JSON.parse(readFileSync(new URL('./plan-fixes/restored-drills.json', import.meta.url), 'utf8')), ...NEW_DRILLS];
const ids = (p) => ['warm', 'main', 'cool'].map((k) => (p?.[k] ?? []).join()).join('|');

/** A broken drawing must never reach the database. */
for (const { id, scene: s } of DRILLS) {
  for (const p of s.players) if (p.p.length > s.steps) throw new Error(`${id}: ${p.id} has too many steps`);
  for (const b of (s.balls ?? []).flat())
    if (typeof b === 'string' && !s.players.some((x) => x.id === b)) throw new Error(`${id}: no player ${b}`);
}

/** What to do with a stored plan: 'fix', 'done' (already corrected) or 'edited' (the admin changed it, leave it). */
export const verdict = (fix, data) => {
  const want = { ...data, ...(fix.title && { title: fix.title }), ...(fix.focus && { focus: fix.focus }) };
  const same = (a, b) => a?.uz === b?.uz && a?.ru === b?.ru;
  if (ids(data.phases) === ids(fix.to) && same(want.title, data.title) && same(want.focus, data.focus)) return 'done';
  return ids(data.phases) === ids(fix.from) ? 'fix' : 'edited';
};

async function main() {
  if (!process.env.DATABASE_URL) {
    const { DB_USERNAME = '', DB_PASSWORD = '', DB_HOST = 'localhost', DB_PORT = '5432', DATABASE } = process.env;
    process.env.DATABASE_URL = `postgresql://${encodeURIComponent(DB_USERNAME)}:${encodeURIComponent(DB_PASSWORD)}@${DB_HOST}:${DB_PORT}/${DATABASE}`;
  }
  const db = new PrismaClient();
  const log = { drills: 0, fixed: [], done: [], edited: [], added: [], hidden: [] };
  try {
    await db.$transaction(async (tx) => {
      const cats = await tx.ageCategory.findMany();
      for (const s of SOURCES) await tx.bilimSource.upsert({ where: { key: s.key }, update: {}, create: { ...s, sortOrder: 100 } });
      const lastDrill = (await tx.drill.aggregate({ _max: { sortOrder: true } }))._max.sortOrder ?? 0;
      for (const [i, d] of DRILLS.entries()) {
        if (await tx.drill.findUnique({ where: { sourceId: d.id } })) continue;
        const near = d.after && (await tx.drill.findUnique({ where: { sourceId: d.after } }));
        await tx.drill.create({ data: { ...drillData(d), sourceId: d.id, sortOrder: near?.sortOrder ?? lastDrill + 1 + i, ageCategories: { connect: agesOf(cats, d.age) } } });
        log.drills++;
      }
      // the closing 1×1 game of the "Ball" stage: the RFS book asks for at least 15 minutes of play at the end
      await tx.drill.updateMany({ where: { sourceId: 'r69-10', durationMin: 12 }, data: { durationMin: 15 } });

      const have = new Set((await tx.drill.findMany({ where: { isActive: true, sourceId: { not: null } }, select: { sourceId: true } })).map((d) => d.sourceId));
      const check = (key, phases) => {
        const list = Object.values(phases).flat();
        for (const d of list) if (!have.has(d)) throw new Error(`${key}: no drill ${d}`);
        if (new Set(list).size !== list.length) throw new Error(`${key}: a drill twice`);
      };
      for (const [key, fix] of Object.entries(PLAN_FIXES)) {
        check(key, fix.to);
        const row = await tx.planTemplate.findUnique({ where: { key } });
        if (!row) { log.edited.push(key); continue; }
        const v = verdict(fix, row.data);
        if (v !== 'fix') { log[v].push(key); continue; }
        await tx.planTemplate.update({ where: { key }, data: { data: { ...row.data, phases: fix.to, ...(fix.title && { title: fix.title }), ...(fix.focus && { focus: fix.focus }) } } });
        log.fixed.push(key);
      }
      for (const p of NEW_PLANS) {
        check(p.id, p.phases);
        if (await tx.planTemplate.findUnique({ where: { key: p.id } })) continue;
        const last = (await tx.planTemplate.aggregate({ where: { ages: p.ages }, _max: { sortOrder: true } }))._max.sortOrder ?? 0;
        await tx.planTemplate.create({ data: { key: p.id, ages: p.ages, data: p, sortOrder: last + 1 } });
        log.added.push(p.id);
        // hidden only together with FIFA's sessions arriving, so an admin who shows a plan again keeps it shown
        if (p.id === 'ftcw') for (const [key, phases] of Object.entries(HIDE)) {
          const row = await tx.planTemplate.findUnique({ where: { key } });
          if (!row?.isActive || ids(row.data.phases) !== ids(phases)) continue;
          await tx.planTemplate.update({ where: { key }, data: { isActive: false } });
          log.hidden.push(key);
        }
      }
    }, { timeout: 60000 });
    console.log(`drills added: ${log.drills}\nplans fixed: ${log.fixed.length} ${log.fixed.join(' ')}\nalready right: ${log.done.length}\nFIFA sessions added: ${log.added.join(' ') || 0}\nhidden: ${log.hidden.join(' ') || 0}\nchanged by the admin, left alone: ${log.edited.join(' ') || 0}`);
  } finally {
    await db.$disconnect();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
