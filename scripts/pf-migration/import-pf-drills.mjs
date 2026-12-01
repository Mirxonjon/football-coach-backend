// Pro Football JSON -> Coach Hub `Drill` jadvaliga import.
//
// Oldin `export-pf.mjs` ni ishga tushiring (data/*.json chiqadi), keyin:
//   node scripts/pf-migration/import-pf-drills.mjs
//
// sourceId (PF id) bo'yicha upsert qiladi — qayta ishga tushsa dublikat bo'lmaydi.
// FAQAT yangi `Drill` jadvaliga yozadi; eski jadvallarga tegmaydi.

import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PrismaClient } from '@prisma/client';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, 'data');
const prisma = new PrismaClient();

// ── Animatsiya geometriyasi ───────────────────────────────────────────────
const SUB = 5; // har PF qadami uchun sub-freym (egri yo'lni silliq ko'rsatish)

const isWaypoints = (e) => Array.isArray(e) && Array.isArray(e[0]);
const resolvePt = (e) => (isWaypoints(e) ? e[e.length - 1] : e);

function resample(pts, n) {
  // pts: [[x,y],...] poliliniya -> yoy uzunligi bo'yicha n ta teng nuqta
  if (!pts.length) return Array.from({ length: n }, () => [0, 0]);
  if (pts.length === 1) return Array.from({ length: n }, () => pts[0]);
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    total += d;
  }
  if (total === 0) return Array.from({ length: n }, () => pts[0]);
  const out = [];
  for (let k = 0; k < n; k++) {
    let target = (total * k) / (n - 1);
    let i = 0;
    while (i < seg.length && target > seg[i]) {
      target -= seg[i];
      i++;
    }
    if (i >= seg.length) {
      out.push(pts[pts.length - 1]);
    } else {
      const f = seg[i] ? target / seg[i] : 0;
      out.push([
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f,
      ]);
    }
  }
  return out;
}

const r2 = (p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];

function playerCanonicalPath(p, S) {
  const at = (k) => resolvePt(p[Math.min(k, p.length - 1)]);
  const path = [r2(at(0))];
  for (let k = 1; k < S; k++) {
    const entry = p[Math.min(k, p.length - 1)];
    const seg = isWaypoints(entry) ? [at(k - 1), ...entry] : [at(k - 1), resolvePt(entry)];
    const rs = resample(seg, SUB);
    for (let i = 1; i < rs.length; i++) path.push(r2(rs[i]));
  }
  return path; // uzunligi 1 + (S-1)*(SUB-1) — barcha o'yinchilar bir xil
}

const TEAM = { r: '#c0392b', w: '#e5e7eb', y: '#f1c40f', k: '#222222', c: '#16a085', b: '#2f80ed', o: '#e67e22', g: '#27ae60' };

function mapFieldType(t) {
  if (['pole', 'cone', 'cones', 'dummy', 'flag', 'traffic'].includes(t)) return 'cone';
  if (['mini', 'goal'].includes(t)) return 'minigoal';
  if (t === 'hurdle') return 'hurdle';
  if (t === 'ladder') return 'ladder';
  if (['ball', 'circle', 'hoop'].includes(t)) return 'mark';
  return null; // area/zone/pitch/line/text — v1 da o'tkazib yuboriladi
}

function convertScene(scene) {
  if (!scene || !Array.isArray(scene.players)) return null;
  const S = Math.max(2, scene.steps || 2);
  const L = 1 + (S - 1) * (SUB - 1);
  const framesPerStep = SUB - 1;

  const byId = {};
  const actors = scene.players.map((pl, idx) => {
    const id = pl.id || pl.l || `p${idx}`;
    const path = playerCanonicalPath(pl.p || [[100, 55]], S);
    byId[id] = path;
    return {
      id: String(id),
      kind: 'player',
      color: TEAM[pl.t] || '#1f6b4a',
      num: pl.l ?? undefined,
      path,
    };
  });

  // To'p(lar): har freymda egasining pozitsiyasida (qadam chegarasida pas)
  const balls = Array.isArray(scene.balls) ? scene.balls : [];
  const stepOf = (f) => (f === 0 ? 0 : Math.min(S - 1, Math.floor((f - 1) / framesPerStep) + 1));
  balls.forEach((owners, bi) => {
    if (!Array.isArray(owners) || !owners.length) return;
    const path = [];
    for (let f = 0; f < L; f++) {
      const owner = owners[Math.min(stepOf(f), owners.length - 1)];
      const op = byId[owner];
      path.push(op ? op[f] : (path[path.length - 1] || [100, 55]));
    }
    actors.push({ id: `ball${bi}`, kind: 'ball', path });
  });

  const field = (scene.field || [])
    .map((f) => {
      const type = mapFieldType(f[0]);
      return type ? { type, x: f[1], y: f[2] } : null;
    })
    .filter(Boolean);

  return { width: 200, height: 110, steps: L, speed: Math.min(6, (scene.speed || 1) * (L / S)), field, actors };
}

// ── Matn mapping ──────────────────────────────────────────────────────────
const TAG_UZ = { drib: "olib yurish", agil: "epchillik", coord: "koordinatsiya", team: "jamoaviy o'yin", decide: "qaror qabul qilish", pass: "uzatma", shoot: "zarba", duel: "yakkama-yakka", endur: "chidamlilik", head: "bosh bilan o'yin", power: "kuch", cross: "chetdan uzatma", support: "qo'llab-quvvatlash", gk: "darvozabon", press: "pressing", position: "pozitsiya", trans: "o'tish fazasi", react: "reaksiya", speed: "tezlik", focus: "diqqat", touch: "to'pga teginish", vision: "o'yinni ko'rish", defend: "himoya", comm: "muloqot", joy: "zavq", core: "markaziy mushaklar", injury: "jarohat profilaktikasi", flex: "egiluvchanlik" };
const TAG_RU = { drib: "ведение", agil: "ловкость", coord: "координация", team: "командная игра", decide: "принятие решений", pass: "пас", shoot: "удар", duel: "единоборства", endur: "выносливость", head: "игра головой", power: "сила", cross: "навес", support: "поддержка", gk: "вратарь", press: "прессинг", position: "позиция", trans: "переход", react: "реакция", speed: "скорость", focus: "концентрация", touch: "касание мяча", vision: "видение игры", defend: "оборона", comm: "общение", joy: "радость", core: "кор", injury: "профилактика травм", flex: "гибкость" };

function shortTitle(s, fallback) {
  if (!s) return fallback;
  let txt = String(s).split(/[—.;:]/)[0].trim();
  if (!txt) txt = String(s).trim();
  if (txt.length > 70) txt = txt.slice(0, 67).trim() + '…';
  return txt || fallback;
}

const joinPoints = (points, lang) =>
  Array.isArray(points)
    ? points.map((p) => (p && p[lang] ? `• ${p[lang]}` : '')).filter(Boolean).join('\n') || null
    : null;

// id -> yosh (faqat a*/e* prefikslar, 5..20)
function ageFromId(id) {
  const m = String(id).match(/^[ae](\d{1,2})(?:-|$)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 5 && n <= 20 ? n : null;
}

async function main() {
  const drillRows = JSON.parse(await readFile(join(DATA, 'drill_details.json'), 'utf8'));
  let freeIds = new Set();
  try {
    const free = JSON.parse(await readFile(join(DATA, 'free_items.json'), 'utf8'));
    freeIds = new Set(free.filter((f) => f.kind === 'drill').map((f) => String(f.id)));
  } catch {
    /* free_items yo'q — hammasi premium */
  }

  const ageCats = await prisma.ageCategory.findMany();
  const ageToCat = (age) => ageCats.find((c) => age >= c.minAge && age <= c.maxAge)?.id ?? null;

  console.log(`\n📥 Import: ${drillRows.length} ta mashq · ${freeIds.size} bepul · ${ageCats.length} yosh toifasi\n`);

  let ok = 0, skipped = 0, failed = 0;
  for (const row of drillRows) {
    const d = row.data || {};
    const animation = convertScene(d.scene);
    if (!animation || !animation.actors.length) {
      skipped++;
      continue;
    }
    const benefit = Array.isArray(d.benefit) ? d.benefit : [];
    const tags = Array.isArray(benefit[0]) ? benefit[0] : [];
    const desc = d.desc || {};
    const sourceId = String(row.id);
    const age = ageFromId(row.id);
    const catId = age ? ageToCat(age) : null;

    const base = {
      titleUz: shortTitle(benefit[1] || desc.uz, 'Mashq'),
      titleRu: shortTitle(benefit[2] || desc.ru, 'Упражнение'),
      descriptionUz: desc.uz || null,
      descriptionRu: desc.ru || null,
      developsUz: tags.length ? tags.map((t) => TAG_UZ[t] || t).join(', ') : null,
      developsRu: tags.length ? tags.map((t) => TAG_RU[t] || t).join(', ') : null,
      tipsUz: joinPoints(d.points, 'uz'),
      tipsRu: joinPoints(d.points, 'ru'),
      mediaType: 'ANIMATION',
      animation,
      isFree: freeIds.has(sourceId),
    };

    try {
      await prisma.drill.upsert({
        where: { sourceId },
        create: {
          ...base,
          sourceId,
          ageCategories: catId ? { connect: { id: catId } } : undefined,
        },
        update: {
          ...base,
          ageCategories: catId ? { set: [{ id: catId }] } : { set: [] },
        },
      });
      ok++;
    } catch (e) {
      failed++;
      if (failed <= 5) console.log(`   ⚠️  ${sourceId}: ${e.message.slice(0, 120)}`);
    }
  }

  console.log(`\n✅ Import tugadi: ${ok} yozildi · ${skipped} o'tkazib yuborildi (animatsiyasiz) · ${failed} xato`);
  const total = await prisma.drill.count();
  console.log(`   Bazada jami Drill: ${total}\n`);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('\n❌ Import xato:', e);
  await prisma.$disconnect();
  process.exit(1);
});
