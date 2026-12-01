// This-week mock sessions for the Taqvim week view (admin +998900000000).
// Mon..Sat filled (Wed has two sessions to show stacking), Sunday rest.
// Guarded by the marker title. Run: node scripts/mock-week-sessions.mjs
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const MARKER = "Pas va harakat";

const monday = () => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return new Date(d.toISOString().slice(0, 10) + "T00:00:00.000Z");
};
const day = (offset) => {
  const d = monday();
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
};

/** Target user: `node scripts/mock-week-sessions.mjs <id|phone|email>` (default: seed admin). */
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

  if (await prisma.trainingSession.findFirst({ where: { userId: uid, title: MARKER } })) {
    console.log("⚠ Haftalik mock allaqachon bor — hech narsa qilinmadi.");
    return;
  }

  const u10 = await prisma.team.findFirst({ where: { userId: uid, name: "U10" } });
  const u12 = await prisma.team.findFirst({ where: { userId: uid, name: "U12" } });
  if (!u10 || !u12) throw new Error("U10/U12 topilmadi — avval mock-coach-data.mjs ni ishga tushiring");

  const drills = await prisma.drill.findMany({
    where: { isFree: true },
    take: 10,
    select: { id: true },
  });
  const did = (i) => drills[i % drills.length]?.id ?? null;

  const mk = (data, items) =>
    prisma.trainingSession.create({
      data: {
        userId: uid,
        status: "PLANNED",
        ...data,
        items: { create: items.map((it, idx) => ({ sequenceOrder: idx, ...it })) },
      },
    });

  // Dushanba — U12
  await mk(
    { title: MARKER, teamId: u12.id, scheduledDate: day(0), scheduledTime: "16:00", place: "2-maydon" },
    [
      { phase: "WARMUP", titleUz: "Yengil yugurish + dinamik cho'zilish", titleRu: "Бег + динамическая растяжка", durationMin: 10 },
      { phase: "WARMUP", drillId: did(0), durationMin: 10 },
      { phase: "MAIN", drillId: did(1), durationMin: 20 },
      { phase: "MAIN", drillId: did(2), durationMin: 20 },
      { phase: "COOLDOWN", titleUz: "Erkin o'yin 6x6", titleRu: "Игра 6х6", durationMin: 15 },
    ]
  );

  // Chorshanba — ikkita sessiya (stacking ko'rinishi uchun)
  await mk(
    { title: "To'pni boshqarish", teamId: u10.id, scheduledDate: day(2), scheduledTime: "16:00" },
    [
      { phase: "WARMUP", titleUz: "Har bolaga to'p: erkin olib yurish", titleRu: "Свободное ведение", durationMin: 10 },
      { phase: "MAIN", drillId: did(3), durationMin: 20 },
      { phase: "MAIN", drillId: did(4), durationMin: 20 },
      { phase: "COOLDOWN", titleUz: "Kichik o'yin 3x3", titleRu: "Игра 3х3", durationMin: 15 },
    ]
  );
  await mk(
    { title: "Pressing asoslari", teamId: u12.id, scheduledDate: day(2), scheduledTime: "18:00" },
    [
      { phase: "WARMUP", drillId: did(5), durationMin: 12 },
      { phase: "MAIN", drillId: did(6), durationMin: 25 },
      { phase: "MAIN", titleUz: "5x5 pressing bilan", titleRu: "5х5 с прессингом", durationMin: 20 },
      { phase: "COOLDOWN", titleUz: "Cho'zilish va tahlil", titleRu: "Растяжка и разбор", durationMin: 10 },
    ]
  );

  // Payshanba — U12
  await mk(
    { title: "Kichik o'yinlar 4x4", teamId: u12.id, scheduledDate: day(3), scheduledTime: "17:00" },
    [
      { phase: "WARMUP", titleUz: "Rondo 4x1", titleRu: "Рондо 4х1", durationMin: 12 },
      { phase: "MAIN", drillId: did(7), durationMin: 22 },
      { phase: "MAIN", titleUz: "4x4 to'rt darvozaga", titleRu: "4х4 на четверо ворот", durationMin: 22 },
      { phase: "COOLDOWN", titleUz: "Yengil yugurish", titleRu: "Лёгкий бег", durationMin: 8 },
    ]
  );

  // Juma — U10
  await mk(
    { title: "Zarba mashqlari", teamId: u10.id, scheduledDate: day(4), scheduledTime: "16:00", equipment: "12 ta to'p, 2 ta kichik darvoza" },
    [
      { phase: "WARMUP", drillId: did(8), durationMin: 10 },
      { phase: "MAIN", drillId: did(9), durationMin: 20 },
      { phase: "MAIN", titleUz: "Yaqin masofadan zarbalar", titleRu: "Удары с близкой дистанции", durationMin: 18 },
      { phase: "COOLDOWN", titleUz: "Erkin o'yin", titleRu: "Свободная игра", durationMin: 15 },
    ]
  );

  // Shanba — o'rtoqlik o'yini
  await mk(
    { title: "O'rtoqlik o'yini", teamId: u12.id, scheduledDate: day(5), scheduledTime: "10:00", place: "Markaziy stadion", notes: "Forma: yashil. Yig'ilish 09:15" },
    [
      { phase: "WARMUP", titleUz: "O'yin oldi badan qizdirish", titleRu: "Предматчевая разминка", durationMin: 25 },
      { phase: "MAIN", titleUz: "O'yin 2x25 daqiqa", titleRu: "Игра 2х25 минут", durationMin: 50 },
      { phase: "COOLDOWN", titleUz: "Cho'zilish va tahlil", titleRu: "Заминка и разбор", durationMin: 10 },
    ]
  );

  console.log("✅ Haftalik reja qo'shildi: Du, Ch(x2), Pa, Ju, Sh — Yak dam olish.");
};

main()
  .catch((e) => {
    console.error("XATO:", e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
