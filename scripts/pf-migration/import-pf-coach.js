/*
 * Bitta murabbiyning shaxsiy ma'lumotini (profil, jamoalar, o'yinchilar, mashg'ulotlar, davomat,
 * animatsiyalar, saqlanganlar, mavsumlar, baholar) eski Pro Football saytidan ko'chiradi.
 *
 *   node scripts/pf-migration/import-pf-coach.js --email siz@mail.com [--to yangi@mail.com] [--write]
 *
 * --write berilmasa faqat hisoblaydi, bazaga yozmaydi.
 * Eski saytdagi parol ekranda ko'rinmasdan so'raladi va hech qayerga yozilmaydi. Parolsiz:
 * PF_SERVICE_KEY (service_role) env'da berilsa, o'sha ishlatiladi.
 *
 * Xavfsizlik: eski bazadan faqat o'qiydi. Yangi saytda bor yozuvlarga tegmaydi, profilda faqat
 * bo'sh maydonlarni to'ldiradi, hech narsani o'chirmaydi. Qayta ishga tushirish xavfsiz.
 * Yozishni saytning o'z sinxronlash servisi bajaradi (dist kerak: npm run build).
 */
const path = require('path');
const readline = require('readline');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DATABASE } = process.env;
if (DB_HOST && DB_PORT && DB_USERNAME && DB_PASSWORD && DATABASE)
  process.env.DATABASE_URL = `postgresql://${encodeURIComponent(DB_USERNAME)}:${encodeURIComponent(DB_PASSWORD)}@${DB_HOST}:${DB_PORT}/${DATABASE}?schema=public`;

const { PrismaClient } = require('@prisma/client');
const { MurabbiySyncService } = require('../../dist/src/modules/murabbiy-sync/murabbiy-sync.service');

// URL va ochiq (publishable) kalit eski saytning ochiq kodida ham bor, maxfiy emas.
const PF_URL = (process.env.PF_SUPABASE_URL || 'https://zhuoztgebaytzkhbbgfm.supabase.co').replace(/\/+$/, '');
const ANON = process.env.PF_ANON_KEY || 'sb_publishable_YAuZ_azNQ3Xl2wQAKnx9vQ_yjxtMVux';
const SERVICE = process.env.PF_SERVICE_KEY;

// tartib muhim: o'yinchi jamoadan keyin, davomat va baho o'yinchidan keyin, saqlanganlar mashqdan keyin
const KINDS = {
  groups: 'Jamoalar', players: "O'yinchilar", customDrills: 'Animatsiya va mashqlar', sessions: "Mashg'ulotlar",
  evals: 'Baholar', seasons: 'Mavsumlar', favorites: 'Saqlanganlar', profile: 'Profil',
};
const ORDER = Object.keys(KINDS);

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1]?.trim() : undefined;
};
const stop = (text) => { throw Object.assign(new Error(text), { shown: true }); };

function askHidden(question) {
  if (!process.stdin.isTTY) stop("Parolni so'rab bo'lmadi: buyruqni oddiy terminalda ishga tushiring.");
  return new Promise((done) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); done(answer); });
    rl._writeToOutput = () => {}; // yozilgan belgilar ekranga chiqmaydi
  });
}

async function pf(url, options) {
  const res = await fetch(PF_URL + url, options);
  const body = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body };
}

/** Eski saytdagi hisob: so'rov sarlavhalari va foydalanuvchi id'si. */
async function signIn(email) {
  if (SERVICE) {
    const headers = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` };
    for (let page = 1; ; page++) {
      const r = await pf(`/auth/v1/admin/users?page=${page}&per_page=1000`, { headers });
      if (!r.ok) stop(`Supabase kaliti qabul qilinmadi (${r.status}).`);
      const hit = r.body.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
      if (hit) return { headers, id: hit.id };
      if (r.body.users.length < 1000) stop('Eski saytda bunday pochta topilmadi.');
    }
  }
  const password = await askHidden("Eski Pro Football saytidagi parolingiz (yozganingiz ko'rinmaydi): ");
  const r = await pf('/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!r.ok) stop(r.status === 400 ? "Eski saytdagi pochta yoki parol noto'g'ri." : `Eski saytga kirib bo'lmadi (${r.status}).`);
  return { headers: { apikey: ANON, Authorization: `Bearer ${r.body.access_token}` }, id: r.body.user.id };
}

async function readRows({ headers, id }) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const r = await pf(`/rest/v1/coach_items?select=kind,id,data,updated_at&user_id=eq.${id}&deleted=is.false&order=kind,id&offset=${from}&limit=1000`, { headers });
    if (!r.ok) stop(`Eski ma'lumotni o'qib bo'lmadi (${r.status}).`);
    rows.push(...r.body);
    if (r.body.length < 1000) return rows;
  }
}

const filled = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const key = (r) => `${r.kind}:${r.id}`;
const count = (rows, kind) => rows.filter((r) => r.kind === kind).length;

async function main() {
  const email = arg('--email');
  const to = arg('--to') ?? email;
  const write = process.argv.includes('--write');
  if (!email) stop("--email kerak: eski saytdagi pochtangiz.");

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findFirst({ where: { email: { equals: to, mode: 'insensitive' } }, select: { id: true } });
    if (!user) stop(`Yangi saytda ${to} pochtali hisob yo'q. Avval saytda shu pochta bilan ro'yxatdan o'ting.`);

    const old = (await readRows(await signIn(email))).filter((r) => KINDS[r.kind]);
    const sync = new MurabbiySyncService(prisma);
    const before = await sync.snapshot(user.id);
    // snapshot profilga hisobdagi ismni qo'shadi; bu yerda faqat murabbiyning o'zi yozgani kerak
    const own = (await prisma.coachProfile.findUnique({ where: { userId: user.id } }))?.data;
    const have = new Map(before.map((r) => [key(r), r]));

    const todo = old
      .filter((r) => r.kind === 'profile' || !have.has(key(r)))
      // yangi saytda to'ldirilgan profil maydonlari ustun
      .map((r) => (r.kind === 'profile' ? { ...r, data: { ...filled(r.data), ...filled(own) } } : r))
      .map((r) => ({ kind: r.kind, id: r.id, data: r.data, deleted: false, updated_at: Number(r.updated_at) }))
      .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));

    if (write) for (let i = 0; i < todo.length; i += 200) await sync.push(user.id, todo.slice(i, i + 200));
    const after = write ? await sync.snapshot(user.id) : before;
    const now = new Set(after.map(key));

    console.log(`\n${'Bo\'lim'.padEnd(24)}${'eski sayt'.padStart(10)}${"ko'chadi".padStart(10)}${'yangi sayt'.padStart(12)}`);
    for (const k of ORDER) console.log(`${KINDS[k].padEnd(24)}${String(count(old, k)).padStart(10)}${String(count(todo, k)).padStart(10)}${String(count(after, k)).padStart(12)}`);
    if (!old.length) console.log("\nEski saytda bu hisobda ma'lumot yo'q.");
    if (!write) return console.log("\nSINOV: bazaga hech narsa yozilmadi. Ko'chirish uchun oxiriga --write qo'shing.");
    const lost = old.filter((r) => !now.has(key(r)));
    console.log(lost.length ? `\nDIQQAT: ${lost.length} ta yozuv ko'chmadi: ${lost.map(key).join(', ')}` : "\nTAYYOR: hammasi ko'chdi.");
    if (lost.length) process.exitCode = 2;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(`\nXATO: ${e.shown ? e.message : e.stack}`); process.exit(1); });
