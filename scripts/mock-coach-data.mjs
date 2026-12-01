// Demo data for the Murabbiy module (admin user +998900000000):
// 2 teams w/ players, 5 sessions in PF style (DONE/PLANNED/DRAFT, real drills
// in phases, konspekt fields), attendance for past sessions and one test day.
// Guarded: aborts if the marker session already exists. Run:
//   node scripts/mock-coach-data.mjs
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const MARKER = "Oshirma pas";

const d = (offsetDays) => {
  const x = new Date();
  x.setDate(x.getDate() + offsetDays);
  return new Date(x.toISOString().slice(0, 10) + "T00:00:00.000Z");
};
const iso = (dt) => dt.toISOString().slice(0, 10);

/** Target user: `node scripts/mock-coach-data.mjs <id|phone|email>` (default: seed admin). */
const resolveUser = async () => {
  const arg = process.argv[2];
  const where = !arg
    ? { phone: "+998900000000" }
    : /^\d+$/.test(arg)
      ? { id: Number(arg) }
      : { OR: [{ phone: arg }, { email: arg }] };
  const user = await prisma.user.findFirst({ where });
  if (!user) throw new Error(`Foydalanuvchi topilmadi: ${arg ?? "+998900000000"}`);
  return user;
};

const main = async () => {
  const admin = await resolveUser();
  console.log("→ foydalanuvchi:", admin.id, admin.email ?? admin.phone);
  const uid = admin.id;

  const exists = await prisma.trainingSession.findFirst({
    where: { userId: uid, title: MARKER },
  });
  if (exists) {
    console.log("⚠ Mock data allaqachon bor (marker:", MARKER, ") — hech narsa qilinmadi.");
    return;
  }

  // ── Teams + players ────────────────────────────────────────────────────
  const mkTeam = async (name, players) => {
    let team = await prisma.team.findFirst({ where: { userId: uid, name } });
    if (!team) team = await prisma.team.create({ data: { userId: uid, name } });
    const have = await prisma.player.count({ where: { teamId: team.id } });
    if (have === 0) {
      for (const p of players) await prisma.player.create({ data: { teamId: team.id, ...p } });
    }
    return prisma.team.findFirst({ where: { id: team.id }, include: { players: true } });
  };

  const u10 = await mkTeam("U10", [
    { name: "Ali Valiyev", number: 10, position: "MF", born: 2016, foot: "R", parentName: "Valijon aka", parentPhone: "+998901112233" },
    { name: "Bek Karimov", number: 7, position: "FW", born: 2016, foot: "L" },
    { name: "Doston Ergashev", number: 1, position: "GK", born: 2017 },
    { name: "Eldor Toshev", number: 4, position: "DF", born: 2016, foot: "R" },
  ]);
  const u12 = await mkTeam("U12", [
    { name: "Farrux Olimov", number: 9, position: "FW", born: 2014, foot: "R" },
    { name: "G'ayrat Nazarov", number: 8, position: "MF", born: 2014, foot: "B" },
    { name: "Humoyun Rasulov", number: 5, position: "DF", born: 2015 },
    { name: "Islom Yusupov", number: 11, position: "MF", born: 2014, foot: "L" },
    { name: "Jasur Qodirov", number: 12, position: "GK", born: 2014 },
  ]);
  console.log("✓ jamoalar:", u10.name, `(${u10.players.length})`, "/", u12.name, `(${u12.players.length})`);

  // Real free drills for session items
  const drills = await prisma.drill.findMany({
    where: { isFree: true },
    take: 8,
    select: { id: true, titleUz: true },
  });
  const did = (i) => drills[i % drills.length]?.id ?? null;

  // ── Sessions (PF screenshot style) ─────────────────────────────────────
  const mkSession = (data, items) =>
    prisma.trainingSession.create({
      data: {
        userId: uid,
        ...data,
        items: {
          create: items.map((it, idx) => ({ sequenceOrder: idx, ...it })),
        },
      },
    });

  await mkSession(
    {
      title: MARKER, // "Oshirma pas"
      teamId: u12.id,
      scheduledDate: d(-8),
      scheduledTime: "16:00",
      status: "DONE",
      place: "2-maydon, sun'iy qoplama",
      equipment: "20 ta to'p, 30 ta fishka, 4 ta kichik darvoza",
      tasks: "1. Ta'limiy: oshirma pasni o'rgatish\n2. Rivojlantiruvchi: tezkorlik\n3. Tarbiyaviy: jamoaviylik",
    },
    [
      { phase: "WARMUP", titleUz: "Yengil yugurish va cho'zilish", titleRu: "Лёгкий бег и растяжка", durationMin: 10 },
      { phase: "WARMUP", drillId: did(0), durationMin: 10 },
      { phase: "MAIN", drillId: did(1), durationMin: 20 },
      { phase: "MAIN", drillId: did(2), durationMin: 20 },
      { phase: "COOLDOWN", titleUz: "Erkin o'yin va muhokama", titleRu: "Свободная игра и разбор", durationMin: 15 },
    ]
  );

  await mkSession(
    {
      title: "Uzoqdan zarba",
      teamId: u12.id,
      scheduledDate: d(-6),
      scheduledTime: "16:00",
      status: "DONE",
      notes: "Zarbadan oldin to'pni ko'tarib olishga e'tibor",
    },
    [
      { phase: "WARMUP", drillId: did(3), durationMin: 15 },
      { phase: "MAIN", drillId: did(4), durationMin: 25 },
      { phase: "MAIN", titleUz: "Jarima maydonidan zarbalar", titleRu: "Удары из штрафной", durationMin: 20 },
      { phase: "COOLDOWN", titleUz: "Cho'zilish", titleRu: "Растяжка", durationMin: 15 },
    ]
  );

  await mkSession(
    {
      title: "Dribling zonalarda",
      teamId: u12.id,
      scheduledDate: d(-2),
      scheduledTime: "17:00",
      status: "PLANNED",
      place: "1-maydon",
    },
    [
      { phase: "WARMUP", drillId: did(5), durationMin: 13 },
      { phase: "MAIN", drillId: did(6), durationMin: 30 },
      { phase: "MAIN", titleUz: "1x1 zonada", titleRu: "1х1 в зоне", durationMin: 15 },
      { phase: "COOLDOWN", titleUz: "Yakuniy o'yin 4x4", titleRu: "Игра 4х4", durationMin: 15 },
    ]
  );

  await mkSession(
    {
      title: "Dribling asoslari",
      teamId: u10.id,
      scheduledDate: d(1),
      scheduledTime: "10:00",
      status: "PLANNED",
      equipment: "Har bolaga 1 ta to'p, 12 ta fishka",
      tasks: "1. Ta'limiy: to'pni his qilish\n2. Rivojlantiruvchi: koordinatsiya\n3. Tarbiyaviy: navbatni kutish",
    },
    [
      { phase: "WARMUP", titleUz: "Quvlashmachoq to'p bilan", titleRu: "Догонялки с мячом", durationMin: 8 },
      { phase: "MAIN", drillId: did(7), durationMin: 25 },
      { phase: "MAIN", drillId: did(0), durationMin: 20 },
      { phase: "COOLDOWN", titleUz: "Erkin o'yin", titleRu: "Свободная игра", durationMin: 20 },
    ]
  );

  await mkSession(
    {
      title: "Pas kombinatsiyalari (g'oya)",
      teamId: null,
      scheduledDate: null,
      scheduledTime: null,
      status: "DRAFT",
      notes: "Keyingi haftaga g'oya — uchburchak pas mashqlari",
    },
    [{ phase: "MAIN", titleUz: "Uchburchakda pas almashish", titleRu: "Пас в треугольнике", durationMin: 20 }]
  );

  console.log("✓ 5 ta sessiya (2 DONE, 2 PLANNED, 1 DRAFT)");

  // ── Attendance for the two past sessions (U12) ────────────────────────
  const att = async (team, date, rows) => {
    for (const [i, p] of team.players.entries()) {
      const r = rows[i % rows.length];
      await prisma.attendance.upsert({
        where: { playerId_date: { playerId: p.id, date } },
        create: { teamId: team.id, playerId: p.id, date, present: r.present, why: r.why ?? null },
        update: { present: r.present, why: r.why ?? null },
      });
    }
  };
  await att(u12, d(-8), [
    { present: true },
    { present: true },
    { present: true, why: "late" },
    { present: false, why: "ill" },
    { present: true },
  ]);
  await att(u12, d(-6), [
    { present: true },
    { present: true },
    { present: true },
    { present: true },
    { present: false },
  ]);
  console.log("✓ davomat:", iso(d(-8)), "va", iso(d(-6)));

  // ── One test day + marks for U10 (Rivojlanish tab) ────────────────────
  const tests = [
    { h: 138.5, w: 32.1, s10: 2.52, juggle: 8, shot: 5 },
    { h: 141.0, w: 35.4, s10: 2.41, juggle: 14, shot: 6 },
    { h: 136.0, w: 30.8, s10: 2.68, juggle: 5, shot: 4 },
    { h: 139.5, w: 33.0, s10: 2.47, juggle: 10, shot: 7 },
  ];
  const marks = [
    { "tech.touch": 3, "tech.pass": 4, "tech.drib": 3, "tact.dec": 4, "phys.speed": 4, "psy.att": 5, "psy.team": 4 },
    { "tech.touch": 4, "tech.pass": 3, "tech.drib": 5, "tact.dec": 3, "phys.speed": 5, "psy.att": 4, "psy.team": 4 },
    { "tech.touch": 2, "tech.pass": 3, "tech.drib": 2, "tact.dec": 3, "phys.speed": 3, "psy.att": 4, "psy.team": 5 },
    { "tech.touch": 3, "tech.pass": 4, "tech.drib": 3, "tact.dec": 4, "phys.speed": 3, "psy.att": 3, "psy.team": 4 },
  ];
  for (const [i, p] of u10.players.entries()) {
    await prisma.playerEval.upsert({
      where: { playerId_date: { playerId: p.id, date: d(-7) } },
      create: { playerId: p.id, date: d(-7), tests: tests[i], marks: marks[i], note: i === 0 ? "Chap oyoqda yaxshilanish bor" : null },
      update: {},
    });
    // second test day → trend arrows
    const t2 = { ...tests[i], s10: +(tests[i].s10 - 0.06).toFixed(2), juggle: tests[i].juggle + 4 };
    await prisma.playerEval.upsert({
      where: { playerId_date: { playerId: p.id, date: d(-1) } },
      create: { playerId: p.id, date: d(-1), tests: t2 },
      update: {},
    });
  }
  console.log("✓ U10: 2 ta test kuni + baholar (trend ko'rinadi)");

  console.log("\n✅ MOCK DATA TAYYOR — /sessions va /teams sahifalarini yangilang.");
};

main()
  .catch((e) => {
    console.error("XATO:", e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
