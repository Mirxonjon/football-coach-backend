// Pro Football (Supabase) -> JSON eksport skripti.
//
// Maqsad: pro-football.pages.dev ilovasining (SIZNING o'z ilovangiz) Supabase
// bazasidagi mashq/animatsiya ma'lumotini lokal JSON fayllarga chiqarish.
// Keyin import skripti (import-pf-drills.ts) uni Coach Hub Postgres bazasidagi
// yangi `Drill` jadvaliga ko'chiradi.
//
// Bu skript FAQAT O'QIYDI — hech narsani o'zgartirmaydi/o'chirmaydi.
//
// === 3 ta rejim (biror kalit topishga hojat yo'q — anon kalit bundle'dan oldindan yozilgan) ===
//
//  1) Anon (default — shunchaki ishga tushiring):
//        node scripts/pf-migration/export-pf.mjs
//     RLS ochiq bo'lsa hammasini, aks holda faqat bepul mashqlarni oladi.
//
//  2) Login (o'z email+parolingiz — BARCHA mashqlarni oladi):   ← tavsiya
//        PF_EMAIL="siz@email.com" PF_PASSWORD="parol" node scripts/pf-migration/export-pf.mjs
//
//  3) Service kalit (RLS'ni chetlab, hammasi):
//        PF_SERVICE_KEY="<service_role>" node scripts/pf-migration/export-pf.mjs
//
// Ixtiyoriy: PF_SUPABASE_URL, PF_ANON_KEY, PF_TABLES (vergul bilan).

import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, 'data');

// URL va anon kalit ilovaning ochiq bundle'idan — maxfiy emas.
const URL_BASE = (process.env.PF_SUPABASE_URL || 'https://zhuoztgebaytzkhbbgfm.supabase.co').replace(/\/+$/, '');
const ANON_KEY = process.env.PF_ANON_KEY || 'sb_publishable_YAuZ_azNQ3Xl2wQAKnx9vQ_yjxtMVux';
const SERVICE_KEY = process.env.PF_SERVICE_KEY || '';
const EMAIL = process.env.PF_EMAIL || '';
const PASSWORD = process.env.PF_PASSWORD || '';

// apikey har doim kerak (Supabase talabi). Bearer — login/service/anon.
const APIKEY = SERVICE_KEY || ANON_KEY;

const DEFAULT_TABLES = ['drill_details', 'free_items', 'media', 'content_items', 'academy_members'];
const TABLES = (process.env.PF_TABLES ? process.env.PF_TABLES.split(',') : DEFAULT_TABLES)
  .map((t) => t.trim())
  .filter(Boolean);

const PAGE = 1000;

// Email+parol bilan login qilib, hisob access tokenini olish.
async function login() {
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Login xato: HTTP ${res.status} :: ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  if (!data.access_token) throw new Error('Login javobida access_token yo\'q');
  return data.access_token;
}

async function resolveAuth() {
  if (SERVICE_KEY) return { token: SERVICE_KEY, mode: 'service_role (RLS chetlab)' };
  if (EMAIL && PASSWORD) {
    const token = await login();
    return { token, mode: `login (${EMAIL})` };
  }
  return { token: ANON_KEY, mode: 'anon (ommaviy kalit)' };
}

let BEARER = ANON_KEY;
function headers(extra = {}) {
  return { apikey: APIKEY, Authorization: `Bearer ${BEARER}`, ...extra };
}

async function fetchPage(table, offset, order) {
  const orderParam = order ? `&order=${order}.asc` : '';
  const url = `${URL_BASE}/rest/v1/${table}?select=*${orderParam}&limit=${PAGE}&offset=${offset}`;
  const res = await fetch(url, { headers: headers({ Prefer: 'count=exact' }) });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status} ${res.statusText} :: ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  const total = (() => {
    const cr = res.headers.get('content-range'); // "0-999/1234"
    const m = cr && cr.match(/\/(\d+)$/);
    return m ? Number(m[1]) : null;
  })();
  const rows = await res.json();
  return { rows, total };
}

async function exportTable(table) {
  const all = [];
  let offset = 0;
  let total = null;
  let order = 'id';
  for (;;) {
    let page;
    try {
      page = await fetchPage(table, offset, order);
    } catch (e) {
      if (order && /column .* does not exist|order/i.test(String(e.message))) {
        order = null;
        continue;
      }
      throw e;
    }
    if (total === null) total = page.total;
    all.push(...page.rows);
    if (page.rows.length < PAGE) break;
    offset += PAGE;
  }
  return { rows: all, reported: total };
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });

  const auth = await resolveAuth();
  BEARER = auth.token;

  console.log(`\n📦 Pro Football eksport`);
  console.log(`   URL:    ${URL_BASE}`);
  console.log(`   Rejim:  ${auth.mode}`);
  console.log(`   Chiqish: ${OUT_DIR}`);
  console.log(`   Jadvallar: ${TABLES.join(', ')}\n`);

  const summary = [];
  for (const table of TABLES) {
    process.stdout.write(`   • ${table} ... `);
    try {
      const { rows, reported } = await exportTable(table);
      const file = join(OUT_DIR, `${table}.json`);
      await writeFile(file, JSON.stringify(rows, null, 2), 'utf8');
      const note = reported !== null && reported !== rows.length ? ` (server hisobi: ${reported})` : '';
      console.log(`✅ ${rows.length} qator${note}`);
      summary.push({ table, rows: rows.length, reported });
    } catch (e) {
      console.log(`⚠️  xato: ${e.message}`);
      summary.push({ table, error: e.message });
    }
  }

  await writeFile(join(OUT_DIR, '_summary.json'),
    JSON.stringify({ exportedFrom: URL_BASE, mode: auth.mode, at: new Date().toISOString(), summary }, null, 2), 'utf8');

  const drills = summary.find((s) => s.table === 'drill_details');
  console.log(`\n✅ Tugadi. JSON fayllar: ${OUT_DIR}`);
  if (auth.mode.startsWith('anon') && drills && typeof drills.rows === 'number' && drills.rows < 50) {
    console.log(`\n⚠️  Faqat ${drills.rows} ta mashq keldi — RLS premiumlarni yashirgan bo'lishi mumkin.`);
    console.log(`   Hammasini olish uchun login bilan qayta ishga tushiring:`);
    console.log(`   PF_EMAIL="..." PF_PASSWORD="..." node scripts/pf-migration/export-pf.mjs\n`);
  } else {
    console.log(`   Keyingi qadam: menga fayllar borligini ayting — import skriptini yozaman.\n`);
  }
}

main().catch((e) => {
  console.error('\n❌ Eksport to\'xtadi:', e.message, '\n');
  process.exit(1);
});
