/*
 * Pro Football kontentini (mashqlar, bilim kartalari, yosh bosqichlari, tamoyillar, manbalar,
 * tayyor rejalar, mavsum dasturlari) Coach Hub bazasiga import qiladi — PF 1:1 porti uchun.
 *
 * Manba: PF repo (`pro-football-source/`) dagi kod ichidagi kontent + ixtiyoriy ravishda PF
 * Supabase'idagi admin tahrirlari (content_items, drill_details, free_items).
 *
 *   npx tsx scripts/pf-migration/import-pf-content.ts [--dry-run] [--overwrite]
 *
 * Env (.env yoki shell):
 *   PF_SOURCE_DIR        PF repo yo'li (default: ../pro-football-source)
 *   PF_SUPABASE_URL      ixtiyoriy — Supabase tahrirlarini qo'shish uchun
 *   PF_SERVICE_KEY       ixtiyoriy — service_role kaliti (faqat o'qiladi, hech qayerga yozilmaydi)
 *
 * Ma'lumot xavfsizligi:
 *   - default rejim: yo'q qatorlar yaratiladi, mavjud qatorlarda faqat BO'SH (null) maydonlar
 *     to'ldiriladi. Admin Coach Hub'da qilgan tahrirlar, isFree/isActive o'zgarmaydi.
 *   - --overwrite: PF qiymatlari bilan to'liq ustidan yozadi (faqat birinchi importda ishlating).
 *   - hech narsa o'chirilmaydi. Kalit: Drill.sourceId, qolganlari `key`.
 */
import 'dotenv/config';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';

// scripts/prisma.js bilan bir xil: DATABASE_URL DB_* dan quriladi
const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DATABASE } = process.env;
if (DB_HOST && DB_PORT && DB_USERNAME && DB_PASSWORD && DATABASE) {
  process.env.DATABASE_URL = `postgresql://${encodeURIComponent(DB_USERNAME)}:${encodeURIComponent(DB_PASSWORD)}@${DB_HOST}:${DB_PORT}/${DATABASE}?schema=public`;
} else if (!process.env.DATABASE_URL) {
  console.error('DB_* o\'zgaruvchilari .env da yo\'q');
  process.exit(1);
}

const DRY = process.argv.includes('--dry-run');
const OVERWRITE = process.argv.includes('--overwrite');
const PF = resolve(process.env.PF_SOURCE_DIR ?? join(__dirname, '../../../pro-football-source'));
const SB_URL = process.env.PF_SUPABASE_URL?.replace(/\/$/, '');
const SB_KEY = process.env.PF_SERVICE_KEY;

type Text = { uz: string; ru: string };
type Row = { kind: string; id: string; data: any; hidden: boolean; deleted: boolean };

const load = async (rel: string) => {
  const p = join(PF, 'src', rel);
  if (!existsSync(p)) throw new Error(`PF fayli topilmadi: ${p} (PF_SOURCE_DIR ni tekshiring)`);
  return import(pathToFileURL(p).href);
};

async function supabase<T>(table: string, select: string): Promise<T[]> {
  if (!SB_URL || !SB_KEY) return [];
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${SB_URL}/rest/v1/${table}?select=${select}&order=id&offset=${from}&limit=1000`, {
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
    });
    if (!res.ok) throw new Error(`Supabase ${table}: ${res.status} ${await res.text()}`);
    const page = (await res.json()) as T[];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

/** "U6", "U6–U8", "13–17", "U15+", "Pro" -> [lo, hi] yosh oralig'i (import v2 bilan bir xil). */
function ageRange(label?: string): [number, number] | null {
  if (!label) return null;
  const s = String(label).trim();
  if (/^pro$/i.test(s)) return [18, 99];
  const range = s.match(/U?(\d{1,2})\s*[–—-]\s*U?(\d{1,2})/);
  if (range) return [Number(range[1]), Number(range[2])];
  const plus = s.match(/^U?(\d{1,2})\s*\+$/);
  if (plus) return [Number(plus[1]), 99];
  const one = s.match(/^U?(\d{1,2})$/);
  if (one) return [Number(one[1]) - 2, Number(one[1])];
  return null;
}

const pair = (p: any): Text => (Array.isArray(p) ? { uz: p[0], ru: p[1] } : p);
const pairs = (a: any[] | undefined): Text[] => (a ?? []).map(pair);
const bullets = (pts: Text[] | undefined, l: 'uz' | 'ru') =>
  pts?.length ? pts.map((p) => `• ${p[l]}`).join('\n') : null;

const stats: Record<string, { created: number; updated: number; same: number }> = {};
const tick = (k: string, what: 'created' | 'updated' | 'same') => {
  stats[k] ??= { created: 0, updated: 0, same: 0 };
  stats[k][what]++;
};

/** Mavjud qatorda faqat null maydonlarni to'ldiradi (default) yoki hammasini yozadi (--overwrite). */
function patchFor(existing: Record<string, any>, next: Record<string, any>, keepAlways: string[]) {
  if (OVERWRITE) return next;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(next)) {
    if (keepAlways.includes(k)) continue;
    if (existing[k] === null || existing[k] === undefined) if (v !== null && v !== undefined) out[k] = v;
  }
  return out;
}

async function main() {
  const prisma = new PrismaClient();
  console.log(`\nPF manbasi: ${PF}`);
  console.log(`Rejim: ${DRY ? 'DRY-RUN (bazaga yozilmaydi)' : OVERWRITE ? "OVERWRITE (to'liq yozish)" : "xavfsiz (yangi + bo'sh maydonlar)"}`);
  console.log(`Supabase tahrirlari: ${SB_URL && SB_KEY ? 'HA' : "yo'q (faqat repo kontenti)"}\n`);

  const [{ LIBRARY }, { BOOK_SCENES }, { BENEFITS }, { TEMPLATES }, { SEASON_PROGRAMS }, { KNOWLEDGE }, dev, { SOURCES }, defaults, ftc, { SKILLS }] =
    await Promise.all([
      load('library.ts'), load('book/index.ts'), load('benefits.ts'), load('templates.ts'), load('season.ts'),
      load('knowledge.ts'), load('development.ts'), load('sources.ts'), load('premium/defaults.ts'),
      load('library-ftc.ts'), load('skills.ts'),
    ]);

  // ── Supabase tahrirlari ────────────────────────────────────────────────
  const rows = await supabase<Row>('content_items', 'kind,id,data,hidden,deleted');
  const details = new Map((await supabase<{ id: string; data: any }>('drill_details', 'id,data')).map((r) => [r.id, r.data]));
  const freeRows = await supabase<{ kind: string; id: string }>('free_items', 'kind,id');
  const rowOf = new Map(rows.filter((r) => !r.deleted).map((r) => [`${r.kind}:${r.id}`, r]));
  console.log(`Supabase: ${rows.length} tahrir, ${details.size} mashq tafsiloti, ${freeRows.length} bepul belgi`);

  /** PF content.ts `entries()` mantiqi: admin qo'shganlari + o'rnatilganlar (tahrir bo'lsa tahrir). */
  function merged<T extends { id: string }>(kind: string, builtin: T[], valid: (d: any) => boolean) {
    const ids = new Set(builtin.map((b) => b.id));
    const added = rows
      .filter((r) => r.kind === kind && !r.deleted && !ids.has(r.id) && valid(r.data))
      .map((r) => ({ item: { ...r.data, id: r.id } as T, hidden: r.hidden, changed: true }));
    const base = builtin.map((b) => {
      const r = rowOf.get(`${kind}:${b.id}`);
      const ok = !!r && r.data != null && valid(r.data);
      return { item: ok ? ({ ...r!.data, id: b.id } as T) : b, hidden: !!r?.hidden, changed: ok };
    });
    return [...added, ...base];
  }
  const isText = (x: any) => !!x && typeof x.uz === 'string';
  const isPair = (x: any) => Array.isArray(x) && typeof x[0] === 'string';

  // ── Bepul ro'yxat (PF: free_items, bo'lmasa default) ──────────────────
  const free: Record<string, Set<string>> = { drill: new Set(), plan: new Set(), season: new Set() };
  if (freeRows.length) for (const f of freeRows) free[f.kind]?.add(f.id);
  else {
    defaults.defaultFreeDrills(LIBRARY, (id: string) => !!BOOK_SCENES[id]).forEach((id: string) => free.drill.add(id));
    defaults.defaultFreePlans(TEMPLATES).forEach((id: string) => free.plan.add(id));
    defaults.firstPerAge(SEASON_PROGRAMS).forEach((id: string) => free.season.add(id));
  }
  // FIFA Training Centre mashqlari va rejalari PF'da hammaga ochiq
  ftc.OPEN_DRILLS.forEach((id: string) => free.drill.add(id));

  // ── Mashqlar ──────────────────────────────────────────────────────────
  const ageCats = await prisma.ageCategory.findMany();
  const catsFor = (label?: string) => {
    const r = ageRange(label);
    return r ? ageCats.filter((c) => c.minAge <= r[1] && c.maxAge >= r[0]).map((c) => ({ id: c.id })) : [];
  };
  const drills = merged<any>('drill', LIBRARY, (d) => isText(d?.name) && isText(d?.desc) && typeof d?.cat === 'string' && typeof d?.age === 'string');
  let order = 0;
  for (const { item: d, hidden, changed } of drills) {
    const srv = changed ? undefined : details.get(d.id);
    const scene = d.scene ?? srv?.scene ?? BOOK_SCENES[d.id];
    const benefit = (changed ? d.benefit : srv?.benefit) ?? BENEFITS[d.id] ?? null;
    const desc: Text = (!changed && srv?.desc) || d.desc;
    const points: Text[] | undefined = (!changed && srv?.points) || d.points;
    const video: string | undefined = (!changed && srv?.video) || d.video;
    const tags: string[] = Array.isArray(benefit?.[0]) ? benefit[0] : [];
    const next = {
      titleUz: String(d.name.uz).slice(0, 200),
      titleRu: String(d.name.ru).slice(0, 200),
      descriptionUz: desc?.uz ?? null,
      descriptionRu: desc?.ru ?? null,
      developsUz: tags.length ? tags.map((t) => SKILLS[t]?.[0] ?? t).join(', ') : null,
      developsRu: tags.length ? tags.map((t) => SKILLS[t]?.[1] ?? t).join(', ') : null,
      tipsUz: bullets(points, 'uz'),
      tipsRu: bullets(points, 'ru'),
      mediaType: (scene && video ? 'BOTH' : video ? 'VIDEO' : 'ANIMATION') as any,
      animation: scene ? { format: 'pf', width: 200, height: 110, dia: d.dia ?? null, source: d.source ?? null, scene } : null,
      videoUrl: video ?? null,
      durationMin: d.min ?? null,
      players: d.players ? String(d.players).slice(0, 40) : null,
      category: d.cat ?? null,
      ageLabel: d.age ? String(d.age).slice(0, 24) : null,
      equipmentUz: d.equip?.uz || null,
      equipmentRu: d.equip?.ru || null,
      diagram: d.dia ?? null,
      bookKey: d.source ?? null,
      points: points?.length ? points : null,
      benefit,
      isFree: free.drill.has(d.id),
      isActive: !hidden,
      sortOrder: order++,
    };
    const existing = await prisma.drill.findUnique({ where: { sourceId: d.id }, include: { ageCategories: { select: { id: true } } } });
    const ages = catsFor(d.age);
    const json = (v: any) => (v === null ? Prisma.DbNull : v);
    if (!existing) {
      tick('drill', 'created');
      if (!DRY)
        await prisma.drill.create({
          data: { ...next, sourceId: d.id, animation: json(next.animation), points: json(next.points), benefit: json(next.benefit), ageCategories: ages.length ? { connect: ages } : undefined },
        });
      continue;
    }
    const patch = patchFor(existing, next, ['isFree', 'isActive', 'sortOrder']);
    const setAges = (OVERWRITE || !existing.ageCategories.length) && ages.length;
    if (!Object.keys(patch).length && !setAges) { tick('drill', 'same'); continue; }
    tick('drill', 'updated');
    if (!DRY)
      await prisma.drill.update({
        where: { id: existing.id },
        data: {
          ...patch,
          ...('animation' in patch ? { animation: json(patch.animation) } : {}),
          ...('points' in patch ? { points: json(patch.points) } : {}),
          ...('benefit' in patch ? { benefit: json(patch.benefit) } : {}),
          ...(setAges ? { ageCategories: { set: ages } } : {}),
        },
      });
  }

  // ── Umumiy kalitli upsert (bilim, rejalar, mavsum) ────────────────────
  async function upsertKeyed(model: any, label: string, key: string, next: Record<string, any>, keep: string[]) {
    const existing = await model.findUnique({ where: { key } });
    if (!existing) {
      tick(label, 'created');
      if (!DRY) await model.create({ data: { key, ...next } });
      return;
    }
    const patch = patchFor(existing, next, keep);
    if (!Object.keys(patch).length) return tick(label, 'same');
    tick(label, 'updated');
    if (!DRY) await model.update({ where: { key }, data: patch });
  }
  const KEEP = ['isActive', 'isFree', 'sortOrder'];

  // Manbalar (PF: kind 'source')
  const sources = merged<any>('source', Object.entries(SOURCES).map(([id, s]: any) => ({ id, ...s })), (d) => typeof d?.title === 'string');
  let i = 0;
  for (const { item: s } of sources)
    await upsertKeyed(prisma.bilimSource, 'source', s.id, { title: String(s.title).slice(0, 300), author: String(s.author ?? '').slice(0, 200), sortOrder: i++ }, ['sortOrder']);

  // Bilim kartalari (PF: kind 'card')
  const cards = merged<any>('card', KNOWLEDGE, (d) => isText(d?.title) && isText(d?.idea) && Array.isArray(d?.tips));
  i = 0;
  for (const { item: c, hidden } of cards)
    await upsertKeyed(prisma.coachingTip, 'card', c.id, {
      category: c.topic, sourceKey: c.source ?? null,
      titleUz: String(c.title.uz).slice(0, 300), titleRu: String(c.title.ru).slice(0, 300),
      bodyUz: c.idea.uz, bodyRu: c.idea.ru, cues: pairs(c.tips), isActive: !hidden, sortOrder: i++,
    }, KEEP);

  // Yosh bosqichlari (PF: kind 'stage')
  const stages = merged<any>('stage', dev.DEV_STAGES, (d) => isPair(d?.title) && !!d?.focus && Array.isArray(d?.profile));
  i = 0;
  for (const { item: st, hidden } of stages) {
    const t = pair(st.title), g = pair(st.goal);
    await upsertKeyed(prisma.bilimStage, 'stage', st.id, {
      ages: st.ages, titleUz: t.uz, titleRu: t.ru, goalUz: g.uz, goalRu: g.ru,
      data: {
        profile: pairs(st.profile),
        focus: { technical: pairs(st.focus.technical), tactical: pairs(st.focus.tactical), physical: pairs(st.focus.physical), mental: pairs(st.focus.mental) },
        formats: pairs(st.formats), session: pair(st.session), coachDo: pairs(st.coachDo), coachAvoid: pairs(st.coachAvoid),
        heading: pair(st.heading), sources: st.sources ?? [],
      },
      isActive: !hidden, sortOrder: i++,
    }, KEEP);
  }

  // Tamoyillar (PF: kind 'principle')
  const principles = merged<any>('principle', dev.DEV_PRINCIPLES, (d) => isPair(d?.title) && Array.isArray(d?.tips));
  i = 0;
  for (const { item: p, hidden } of principles) {
    const t = pair(p.title), idea = pair(p.idea);
    await upsertKeyed(prisma.bilimPrinciple, 'principle', p.id, {
      titleUz: t.uz, titleRu: t.ru, ideaUz: idea.uz, ideaRu: idea.ru, tips: pairs(p.tips), sources: p.sources ?? [],
      isActive: !hidden, sortOrder: i++,
    }, KEEP);
  }

  // Tayyor rejalar (PF: kind 'plan'); ftc* rejalari hammaga ochiq
  const plans = merged<any>('plan', TEMPLATES, (d) => isText(d?.title) && !!d?.phases && typeof d?.ages === 'string');
  i = 0;
  for (const { item: p, hidden } of plans)
    await upsertKeyed(prisma.planTemplate, 'plan', p.id, {
      ages: String(p.ages).slice(0, 16), data: p, isFree: free.plan.has(p.id) || ftc.isOpenPlan(p.id), isActive: !hidden, sortOrder: i++,
    }, KEEP);

  // Mavsum dasturlari (PF'da admin tahriri yo'q — faqat repo)
  i = 0;
  for (const s of SEASON_PROGRAMS)
    await upsertKeyed(prisma.seasonProgram, 'season', s.id, {
      ages: String(s.ages).slice(0, 16), data: s, isFree: free.season.has(s.id), sortOrder: i++,
    }, KEEP);

  console.log('\nNatija (yaratildi / yangilandi / o\'zgarishsiz):');
  for (const [k, v] of Object.entries(stats)) console.log(`  ${k.padEnd(10)} ${v.created} / ${v.updated} / ${v.same}`);
  console.log(`\nBepul: ${free.drill.size} mashq, ${free.plan.size} reja, ${free.season.size} mavsum dasturi`);
  if (DRY) console.log('\nDRY-RUN: bazaga hech narsa yozilmadi.');
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('XATO:', e);
  process.exit(1);
});
