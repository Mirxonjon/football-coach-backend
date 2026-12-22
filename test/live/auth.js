// Sessions, sign-in limits, SMS codes, size limits.
// Started by run.js, never by hand: it needs the test database and the API next to it.
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
if (!/football_live_test/.test(process.env.DATABASE_URL)) throw 'db';
const jwt = require('jsonwebtoken'),
  bcrypt = require('bcryptjs');
const B = 'http://localhost:4999/v1';
let bad = 0,
  n = 0;
const ok = (t, y, x) => {
  n++;
  if (!y) bad++;
  console.log(y ? 'OK  ' : 'XATO', t, y ? '' : JSON.stringify(x));
};
const q = async (m, p, b, h = {}) => {
  const f = b instanceof FormData;
  const r = await fetch(B + p, {
    method: m,
    headers: { ...(f ? {} : { 'content-type': 'application/json' }), ...h },
    body: f ? b : b && (typeof b === 'string' ? b : JSON.stringify(b)),
  });
  return { s: r.status, d: await r.json().catch(() => null) };
};
const au = (t) => ({ authorization: 'Bearer ' + t }),
  ref = (t) => q('POST', '/auth/refresh', { refreshToken: t });
const SECRET = process.env.JWT_SECRET;
(async () => {
  const li = async (e, ip, pw = 'User123!') =>
    q('POST', '/auth/email/login', { email: e, password: pw }, ip ? { 'x-forwarded-for': ip } : {});
  const a = (await li('sardor@test.uz')).d.data,
    uid = a.user.id;
  // X2
  let r = await ref(a.refreshToken);
  ok('X2: yangilash ishlaydi', r.s === 200, r);
  const b = r.d.data;
  r = await ref(a.refreshToken);
  ok("X2: 2 daqiqa ichida eskisi ham o'tadi", r.s === 200, r);
  await db.session.updateMany({
    where: { userId: uid, replacedAt: { not: null } },
    data: { replacedAt: new Date(Date.now() - 121e3) },
  });
  r = await ref(a.refreshToken);
  ok('X2: keyin eskisi rad etiladi', r.s === 401, r);
  r = await ref(b.refreshToken);
  ok('X2: yangisi ishlaydi', r.s === 200, r);
  r = await ref(a.refreshToken);
  ok("X2: qator o'chgach ham eskisi rad", r.s === 401, r);
  const par = await Promise.all(
    [
      'x',
      jwt.sign({ sub: uid, type: 'refresh', jti: 'z' }, SECRET, { expiresIn: '1d' }),
      jwt.sign({ sub: uid }, SECRET, { expiresIn: '1d' }),
    ].map(ref)
  );
  ok(
    'X2: soxta token rad',
    par.every((x) => x.s === 401 || x.s === 400),
    par.map((x) => x.s)
  );
  // legacy
  await db.session.deleteMany({ where: { userId: uid } });
  const old = (i) =>
    jwt.sign({ sub: uid, type: 'refresh', iat: Math.floor(Date.now() / 1000) - 1000 - i }, SECRET, { expiresIn: '10d' });
  const o1 = old(1),
    o2 = old(2);
  for (const o of [o1, o2])
    await db.session.create({
      data: { userId: uid, refreshToken: await bcrypt.hash(o, 10), expiresAt: new Date(Date.now() + 864e6) },
    });
  r = await ref(o1);
  ok('eski sessiya chiqib ketmaydi (1-qurilma)', r.s === 200, r);
  const n1 = r.d.data;
  r = await ref(o2);
  ok('eski sessiya chiqib ketmaydi (2-qurilma)', r.s === 200, r);
  await db.session.updateMany({
    where: { userId: uid, replacedAt: { not: null } },
    data: { replacedAt: new Date(Date.now() - 121e3) },
  });
  r = await ref(n1.refreshToken);
  ok('eskidan yangiga utgan token ishlaydi', r.s === 200, r);
  r = await ref(o1);
  ok('almashtirilgan eski token qayta ishlamaydi', r.s === 401, r);
  r = await ref(o2);
  ok('ikkinchisi ham', r.s === 401, r);
  await db.session.deleteMany({ where: { userId: uid } });
  const o3 = old(3);
  await db.session.create({
    data: { userId: uid, refreshToken: await bcrypt.hash(o3, 10), expiresAt: new Date(Date.now() + 864e6) },
  });
  const p5 = await Promise.all(Array.from({ length: 5 }, () => ref(o3)));
  ok(
    'eski token 5 marta birdan: hammasi 200',
    p5.every((x) => x.s === 200),
    p5.map((x) => x.s)
  );
  // X1 login
  let c = [];
  for (let i = 0; i < 11; i++) c.push((await li('aziz@test.uz', '5.5.5.5', 'xato')).s);
  ok('X1: 10 xato -> 401, 11-chisi 429', c.slice(0, 10).every((x) => x === 401) && c[10] === 429, c);
  ok("X1: to'g'ri parol ham kutadi", (await li('aziz@test.uz', '5.5.5.5')).s === 429);
  ok('X1: boshqa manzildan kiradi', (await li('aziz@test.uz', '6.6.6.6')).s < 300);
  ok('X1: shu manzildan boshqa akkaunt kiradi', (await li('javohir@test.uz', '5.5.5.5')).s < 300);
  c = await Promise.all(Array.from({ length: 30 }, () => li('otabek@test.uz', '7.7.7.7', 'xato')));
  ok(
    'X1: 30 parallel: faqat 10 tasi tekshirildi',
    c.filter((x) => x.s === 401).length === 10,
    c.map((x) => x.s)
  );
  for (let i = 0; i < 9; i++) await li('javohir@test.uz', '8.8.8.8', 'xato');
  await li('javohir@test.uz', '8.8.8.8');
  c = [];
  for (let i = 0; i < 10; i++) c.push((await li('javohir@test.uz', '8.8.8.8', 'xato')).s);
  ok(
    "X1: to'g'ri kirish hisobni tozalaydi",
    c.every((x) => x === 401),
    c
  );
  c = [];
  for (let i = 0; i < 11; i++) c.push((await q('POST', '/admin/login', { email: 'yoq@test.uz', password: 'xatoparol1' })).s);
  ok('X1: admin kirishi ham', c[9] === 401 && c[10] === 429, c);
  // OTP
  const ph = '+998901112233';
  await db.otpCode.deleteMany({ where: { phone: ph } });
  await db.otpCode.create({ data: { phone: ph, code: await bcrypt.hash('54321', 10), expiresAt: new Date(Date.now() + 3e5) } });
  c = await Promise.all(Array.from({ length: 12 }, () => q('POST', '/auth/phone/verify-otp', { phone: ph, code: '11111' })));
  ok(
    'SMS: 12 parallel xato',
    c.every((x) => x.s === 401),
    c.map((x) => x.s)
  );
  ok('SMS: hisob 5 da toxtadi', (await db.otpCode.findFirst({ where: { phone: ph } })).attempts === 5);
  r = await q('POST', '/auth/phone/verify-otp', { phone: ph, code: '54321' });
  ok("SMS: 5 xatodan keyin to'g'ri kod ham o'tmaydi", r.s === 401, r);
  await db.otpCode.create({ data: { phone: ph, code: await bcrypt.hash('65432', 10), expiresAt: new Date(Date.now() + 3e5) } });
  r = await q('POST', '/auth/phone/verify-otp', { phone: ph, code: '65432' });
  ok('SMS: yangi kod ishlaydi', r.s === 200, r);
  // X13 X8 X12
  const t = (await li('sardor@test.uz')).d.data.accessToken;
  const f = (k, mb) => {
    const x = new FormData();
    x.append(k, new Blob([Buffer.alloc(mb * 1048576)], { type: 'image/png' }), 'a.png');
    return x;
  };
  r = await q('POST', '/users/me/avatar', f('file', 6), au(t));
  ok('X13: 6 MB rasm rad', r.s === 413, r);
  r = await q('POST', '/ai/chats', { title: 't' }, au(t));
  const id = r.d.data.id;
  let g = f('images', 6);
  g.append('text', 'a');
  r = await q('POST', `/ai/chats/${id}/messages`, g, au(t));
  ok('X8: chat rasmi 6 MB rad', r.s === 413, r);
  g = new FormData();
  g.append('text', 'a'.repeat(4001));
  r = await q('POST', `/ai/chats/${id}/messages`, g, au(t));
  ok('X8: 4001 belgi rad', r.s === 400 || r.s === 422, r);
  c = [];
  for (let i = 0; i < 31; i++)
    c.push(
      (await q('POST', '/me/books/999999/ai-chat/messages', { message: 'savol' }, { ...au(t), 'x-forwarded-for': '9.9.9.' + i }))
        .s
    );
  ok('X8: kitob chati 30 tadan keyin 429', c[29] !== 429 && c[30] === 429, c);
  r = await q('POST', '/me/books/999999/ai-chat/messages/stream', { message: 'savol' }, au(t));
  ok('X8: stream ham 429', r.s === 429, r);
  r = await q('POST', '/auth/email/login', JSON.stringify({ email: 'a@a.uz', password: 'x'.repeat(11 * 1048576) }));
  ok('X12: katta sorov 413', r.s === 413, r);
  console.log('JAMI', n, 'XATO', bad);
  await db.$disconnect();
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
