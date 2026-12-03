// Pro Football JSON -> Coach Hub `Drill` jadvaliga import (v2).
//
// Oldin `export-pf.mjs` ni ishga tushiring (data/*.json chiqadi), keyin:
//   node scripts/pf-migration/import-pf-drills.mjs
//
// v2 farqlari:
//   • Sahna ASLIDAY saqlanadi (animation = {format:'pf', scene}) — waypoint'lar,
//     to'p treklari, maydon itemlari yo'qolmaydi. Frontend PF dvigateli bilan chizadi.
//   • Meta data/pf-catalog.json dan olinadi (haqiqiy nom, kategoriya, daqiqa,
//     o'yinchilar soni, yosh yorlig'i, jihozlar) — pf-source LIBRARY dan chiqarilgan.
//
// sourceId (PF id) bo'yicha upsert qiladi — qayta ishga tushsa dublikat bo'lmaydi.
// FAQAT `Drill` jadvaliga yozadi; eski jadvallarga tegmaydi.

import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PrismaClient } from '@prisma/client';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, 'data');
const prisma = new PrismaClient();

// ── Matn mapping ──────────────────────────────────────────────────────────
const TAG_UZ = { drib: "olib yurish", agil: "epchillik", coord: "koordinatsiya", team: "jamoaviy o'yin", decide: "qaror qabul qilish", pass: "uzatma", shoot: "zarba", duel: "yakkama-yakka", endur: "chidamlilik", head: "bosh bilan o'yin", power: "kuch", cross: "chetdan uzatma", support: "qo'llab-quvvatlash", gk: "darvozabon", press: "pressing", position: "pozitsiya", trans: "o'tish fazasi", react: "reaksiya", speed: "tezlik", focus: "diqqat", touch: "to'pga teginish", vision: "o'yinni ko'rish", defend: "himoya", comm: "muloqot", joy: "zavq", core: "markaziy mushaklar", injury: "jarohat profilaktikasi", flex: "egiluvchanlik" };
const TAG_RU = { drib: "ведение", agil: "ловкость", coord: "координация", team: "командная игра", decide: "принятие решений", pass: "пас", shoot: "удар", duel: "единоборства", endur: "выносливость", head: "игра головой", power: "сила", cross: "навес", support: "поддержка", gk: "вратарь", press: "прессинг", position: "позиция", trans: "переход", react: "реакция", speed: "скорость", focus: "концентрация", touch: "касание мяча", vision: "видение игры", defend: "оборона", comm: "общение", joy: "радость", core: "кор", injury: "профилактика травм", flex: "гибкость" };

const joinPoints = (points, lang) =>
  Array.isArray(points)
    ? points
        .map((p) => {
          if (!p) return '';
          if (Array.isArray(p)) return p[lang === 'uz' ? 0 : 1] || '';
          return p[lang] || '';
        })
        .filter(Boolean)
        .map((s) => `• ${s}`)
        .join('\n') || null
    : null;

// "U6", "U6–U8", "13–17", "U15+", "Pro" -> [lo, hi] yosh oralig'i
function ageRange(label) {
  if (!label) return null;
  const s = String(label).trim();
  if (/^pro$/i.test(s)) return [18, 99];
  const range = s.match(/U?(\d{1,2})\s*[–—-]\s*U?(\d{1,2})/);
  if (range) return [Number(range[1]), Number(range[2])];
  const plus = s.match(/^U?(\d{1,2})\s*\+$/);
  if (plus) return [Number(plus[1]), 99];
  const one = s.match(/^U?(\d{1,2})$/);
  if (one) return [Number(one[1]) - 2, Number(one[1])]; // U10 = 8–10 yosh
  return null;
}

async function main() {
  const drillRows = JSON.parse(await readFile(join(DATA, 'drill_details.json'), 'utf8'));
  const catalog = JSON.parse(await readFile(join(DATA, 'pf-catalog.json'), 'utf8'));
  const catById = new Map(catalog.map((c) => [String(c.id), c]));

  let freeIds = new Set();
  try {
    const free = JSON.parse(await readFile(join(DATA, 'free_items.json'), 'utf8'));
    freeIds = new Set(free.filter((f) => f.kind === 'drill').map((f) => String(f.id)));
  } catch {
    /* free_items yo'q — hammasi premium */
  }

  const ageCats = await prisma.ageCategory.findMany();
  const catsFor = (label) => {
    const r = ageRange(label);
    if (!r) return [];
    return ageCats
      .filter((c) => c.minAge <= r[1] && c.maxAge >= r[0])
      .map((c) => ({ id: c.id }));
  };

  console.log(`\n📥 Import v2: ${drillRows.length} ta mashq · katalog ${catalog.length} · ${freeIds.size} bepul · ${ageCats.length} yosh toifasi\n`);

  let ok = 0, skipped = 0, failed = 0, noMeta = 0;
  for (let idx = 0; idx < drillRows.length; idx++) {
    const row = drillRows[idx];
    const d = row.data || {};
    const scene = d.scene;
    if (!scene || !Array.isArray(scene.players) || !scene.players.length) {
      skipped++;
      continue;
    }
    const sourceId = String(row.id);
    const cat = catById.get(sourceId);
    if (!cat) noMeta++;

    const benefit = Array.isArray(d.benefit) ? d.benefit : [];
    const tags = Array.isArray(benefit[0]) ? benefit[0] : [];
    const desc = d.desc || {};

    const titleUz = cat?.name?.uz || benefit[1] || 'Mashq';
    const titleRu = cat?.name?.ru || benefit[2] || 'Упражнение';

    const base = {
      titleUz: String(titleUz).slice(0, 200),
      titleRu: String(titleRu).slice(0, 200),
      descriptionUz: desc.uz || cat?.desc?.uz || null,
      descriptionRu: desc.ru || cat?.desc?.ru || null,
      developsUz: tags.length ? tags.map((t) => TAG_UZ[t] || t).join(', ') : null,
      developsRu: tags.length ? tags.map((t) => TAG_RU[t] || t).join(', ') : null,
      tipsUz: joinPoints(d.points, 'uz') || joinPoints(cat?.points, 'uz'),
      tipsRu: joinPoints(d.points, 'ru') || joinPoints(cat?.points, 'ru'),
      mediaType: 'ANIMATION',
      // Sahna asliday: PF dvigateli (frontend src/lib/pf) shu formatni o'qiydi.
      animation: {
        format: 'pf',
        width: 200,
        height: 110,
        dia: cat?.dia || null,
        source: cat?.source || null,
        scene,
      },
      durationMin: cat?.min ?? null,
      players: cat?.players ? String(cat.players).slice(0, 40) : null,
      category: cat?.cat || null,
      ageLabel: cat?.age ? String(cat.age).slice(0, 24) : null,
      equipmentUz: cat?.equip?.uz || null,
      equipmentRu: cat?.equip?.ru || null,
      isFree: freeIds.has(sourceId),
      sortOrder: cat ? catalog.indexOf(cat) : 1000 + idx,
    };

    const ageConnect = catsFor(cat?.age);

    try {
      await prisma.drill.upsert({
        where: { sourceId },
        create: {
          ...base,
          sourceId,
          ageCategories: ageConnect.length ? { connect: ageConnect } : undefined,
        },
        update: {
          ...base,
          ageCategories: { set: ageConnect },
        },
      });
      ok++;
    } catch (e) {
      failed++;
      if (failed <= 5) console.log(`   ⚠️  ${sourceId}: ${e.message.slice(0, 160)}`);
    }
  }

  console.log(`\n✅ Import tugadi: ${ok} yozildi · ${skipped} o'tkazib yuborildi (sahnasiz) · ${failed} xato · ${noMeta} metasiz`);
  const total = await prisma.drill.count();
  console.log(`   Bazada jami Drill: ${total}\n`);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('\n❌ Import xato:', e);
  await prisma.$disconnect();
  process.exit(1);
});
