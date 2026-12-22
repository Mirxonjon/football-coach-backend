// Links between tables, legal documents, encryption on and off, the admin log, clean-up.
// Started by run.js, never by hand: it needs the test database and the API next to it.
if (!/football_live_test/.test(process.env.DATABASE_URL) || !process.env.CLICK_BASE_URL.includes('localhost')) throw 'env';
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient(),
  ON = !!process.env.DATA_ENCRYPTION_KEY;
const B = 'http://localhost:4999/v1',
  H = require('http');
let bad = 0,
  n = 0;
const ok = (t, y, x) => {
  n++;
  if (!y) bad++;
  console.log(y ? 'OK  ' : 'XATO', t, y ? '' : JSON.stringify(x)?.slice(0, 500));
};
const J = async (m, p, t, b) => {
  const r = await fetch(B + p, {
    method: m,
    headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) },
    body: b && JSON.stringify(b),
  });
  const j = await r.json().catch(() => null);
  return { s: r.status, d: j?.data, meta: j?.meta, e: j?.error?.message };
};
const seen = [];
const srv = H.createServer((q, r) => {
  let b = '';
  q.on('data', (c) => (b += c)).on('end', () => {
    const d = b ? JSON.parse(b) : {};
    seen.push([q.method, q.url, d.card_token]);
    r.end(
      JSON.stringify(
        q.url.endsWith('/request')
          ? { error_code: 0, card_token: 'TMP-1', phone_number: '998' }
          : q.url.endsWith('/verify')
            ? { error_code: 0, card_token: 'PERM-1', card_number: '8600********1234' }
            : { error_code: 0, payment_id: 7 }
      )
    );
  });
}).listen(4998);
(async () => {
  const adm = await db.user.findFirst({ where: { role: { name: 'ADMIN' }, email: { not: null } } });
  await db.user.update({ where: { id: adm.id }, data: { password: await require('bcryptjs').hash('Admin123!', 10) } });
  const login = async (e, p) => (await J('POST', '/auth/email/login', null, { email: e, password: p })).d;
  const A = (await login(adm.email, 'Admin123!')).accessToken;
  const u = (
      await J('POST', '/auth/email/register', null, {
        email: 'j6' + Date.now() + '@test.uz',
        password: 'Parol123!',
        firstName: 'J',
        lastName: '6',
      })
    ).d,
    U = u.accessToken,
    uid = u.user.id;
  let r;
  // karta, J6
  r = await J('POST', '/cards/init', U, { cardNumber: '8600000000001234', expireDate: '1228' });
  if (r.s === 404) r = await J('POST', '/cards', U, { cardNumber: '8600000000001234', expireDate: '1228' });
  const cid = r.d?.cardId;
  r = await J('POST', '/cards/verify', U, { cardId: cid, smsCode: '12345' });
  const raw = (await db.card.findUnique({ where: { id: cid } })).token;
  ok('X18: karta ' + (ON ? 'shifrlangan' : 'ochiq'), raw.startsWith('enc:v1:') === ON && (ON || raw === 'PERM-1'), [r, raw]);
  ok('X18: Click ochiq tokenni oladi (tasdiq)', seen.find((x) => x[1].endsWith('/verify'))?.[2] === 'TMP-1', seen);
  const plan = await db.subscriptionPlan.create({
    data: { titleUz: 'p6', titleRu: 'p', descriptionUz: '', descriptionRu: '', durationDays: 30, basePrice: 5000 },
  });
  r = await J('POST', '/subscriptions/me', U, { planId: plan.id, cardId: cid, autoPay: true });
  ok("X18: to'lov ochiq token bilan ketadi", r.s === 201 && seen.find((x) => x[1].endsWith('/payment'))?.[2] === 'PERM-1', [
    r,
    seen,
  ]);
  ok('karta javobida token yoq', !JSON.stringify((await J('GET', '/cards', U)).d).includes('token'));
  r = await J('DELETE', '/cards/' + cid, U);
  const s = await db.subscription.findFirst({ where: { userId: uid } });
  ok("J6: karta o'chdi, obuna qoldi, avto-to'lov o'chdi", r.s === 204 && s.isActive && !s.autoPay && s.cardId === null, [r, s]);
  ok("J6: to'lov tarixi qoldi", (await db.walletTransaction.findFirst({ where: { userId: uid } }))?.cardLast4 === '1234');
  ok(
    "X18: o'chirishda ochiq token",
    seen.some((x) => x[0] === 'DELETE' && x[1].endsWith('/PERM-1')),
    seen
  );
  ok(
    "J6: yo'q karta yozilmaydi",
    await db.subscription.update({ where: { id: s.id }, data: { cardId: 999999 } }).then(
      () => false,
      (e) => e.code === 'P2003'
    )
  );
  // tibbiy
  const med = 'Astma, аллергия';
  r = await J('POST', '/me/teams', U, { name: 'T6' });
  const tid = r.d?.id;
  r = await J('POST', `/me/teams/${tid}/players`, U, { name: 'P', medical: med });
  const pid = r.d?.id;
  ok('X18: oyinchi javobi ochiq', r.d?.medical === med, r);
  const dbm = async () => (await db.player.findUnique({ where: { id: pid } })).medical;
  ok('X18: bazada ' + (ON ? 'shifrlangan' : 'ochiq'), (await dbm()).startsWith('enc:v1:') === ON);
  ok('X18: guruh ochiladi', (await J('GET', '/me/teams/' + tid, U)).d?.players[0].medical === med);
  const P = [`/me/teams/players/${pid}`, `/me/players/${pid}`, `/me/teams/${tid}/players/${pid}`];
  for (const p of P) {
    r = await J('PATCH', p, U, { medical: med + '!' });
    if (r.s !== 404) break;
  }
  ok("X18: o'zgartirish", r.d?.medical === med + '!', r);
  r = await J('PATCH', '/me/teams/' + tid, U, { name: 'T7' });
  ok('X18: guruh nomi javobi', r.d?.players?.[0].medical === med + '!', r);
  const { MurabbiySyncService } = require('../../dist/src/modules/murabbiy-sync/murabbiy-sync.service');
  const snap = await new MurabbiySyncService(db).snapshot(uid);
  ok('X18: Murabbiy sinxroni ochiq oladi', snap.find((x) => x.kind === 'players')?.data.medical === med + '!', snap);
  // J7 J8
  const T = 'OFFER_AGREEMENT',
    mk = (x = {}) =>
      J('POST', '/admin/legal/documents', A, { type: T, titleUz: 'u', titleRu: 'r', contentUz: 'c', contentRu: 'c', ...x });
  const act = () => db.legalDocument.findMany({ where: { type: T, isActive: true } });
  const v1 = (await act())[0];
  await mk({ isActive: false });
  const v3 = (await mk()).d;
  ok('J8: qoralamadan keyin ham bitta faol', (await act()).map((d) => d.id).join() === String(v3?.id), await act());
  r = await Promise.all([mk(), mk(), mk()]);
  ok(
    'J8: 3 parallel, bitta faol, 500 yoq',
    (await act()).length === 1 && r.every((x) => [201, 409].includes(x.s)),
    r.map((x) => [x.s, x.e])
  );
  const cur = (await act())[0];
  r = await J('PATCH', '/admin/legal/documents/' + v1.id, A, { isActive: true });
  ok('J8: eskisini faollashtirish', r.s === 200 && (await act())[0].id === v1.id, r);
  r = await J('POST', '/legal/consents', U, { documentIds: [v1.id] });
  if (r.s === 404) r = await J('POST', '/me/consents', U, { documentIds: [v1.id] });
  ok('rozilik berildi', (await db.userConsent.count({ where: { documentId: v1.id, userId: uid } })) === 1, r);
  await mk();
  r = await J('DELETE', '/admin/legal/documents/' + v1.id, A);
  ok(
    'J7: 409: ' + r.e,
    r.s === 409 && /rozilig/.test(r.e) && (await db.userConsent.count({ where: { documentId: v1.id } })) >= 1,
    r
  );
  ok("J7: roziligi yo'q hujjat o'chadi", (await J('DELETE', '/admin/legal/documents/' + cur.id, A)).s === 200);
  // J9
  const { BookRagService } = require('../../dist/src/modules/book-rag/book-rag.service');
  const bk = await db.book.findFirst();
  const svc = Object.create(BookRagService.prototype);
  svc.prisma = db;
  const c = await Promise.all(Array.from({ length: 8 }, () => svc.getOrCreateChat(uid, bk.id)));
  ok(
    'J9: 8 parallel, bitta chat',
    new Set(c.map((x) => x.id)).size === 1 && (await db.aiBookChat.count({ where: { userId: uid } })) === 1,
    c
  );
  // J11
  await db.auditLog.deleteMany();
  r = await J('POST', '/admin/masterclass-categories', A, {
    titleUz: 'AU',
    titleRu: 'AU',
    descriptionUz: 'maxfiy qiymat',
    descriptionRu: 'd',
  });
  const mid = r.d.id;
  await J('PATCH', '/admin/masterclass-categories/' + mid, A, { titleUz: 'AU2' });
  await J('PATCH', '/admin/masterclass-categories/999999', A, { titleUz: 'x' });
  await J('PATCH', '/admin/masterclass-categories/' + mid, U, { titleUz: 'x' });
  await J('PATCH', '/me/teams/' + tid, U, { name: 'T8' });
  await J('GET', '/admin/users', A);
  await J('PATCH', '/admin/users/' + uid, A, { firstName: 'Z' });
  await J('DELETE', '/admin/masterclass-categories/' + mid, A);
  r = await J('GET', '/admin/audit-logs?limit=50', A);
  const g = r.d?.map((x) => [x.method, x.route, x.target, x.fields.join()]).reverse();
  ok(
    'J11: faqat muvaffaqiyatli admin amallari',
    JSON.stringify(g) ===
      JSON.stringify([
        ['POST', '/admin/masterclass-categories', String(mid), 'titleUz,titleRu,descriptionUz,descriptionRu'],
        ['PATCH', '/admin/masterclass-categories/:id', String(mid), 'titleUz'],
        ['PATCH', '/admin/users/:id', String(uid), 'firstName'],
        ['DELETE', '/admin/masterclass-categories/:id', String(mid), ''],
      ]) && r.meta.total === 4,
    g ?? r
  );
  ok('J11: kim, qiymatsiz', r.d[0].user.id === adm.id && !JSON.stringify(r.d).includes('maxfiy') && !('password' in r.d[0].user));
  ok('J11: oddiy foydalanuvchiga 403', (await J('GET', '/admin/audit-logs', U)).s === 403);
  // J12
  await db.otpCode.deleteMany({ where: { phone: 'j12' } });
  const { AuthCleanupCron } = require('../../dist/src/modules/auth/auth-cleanup.cron');
  const h = (x) => new Date(Date.now() + x * 36e5);
  await db.session.createMany({ data: [-25, -23, 5].map((x, i) => ({ userId: uid, refreshToken: 'z' + i, expiresAt: h(x) })) });
  await db.otpCode.createMany({ data: [-25, -23, 1].map((x, i) => ({ phone: 'j12', code: 'z' + i, expiresAt: h(x) })) });
  await new AuthCleanupCron(db).run();
  ok(
    'J12: faqat eskisi ketdi',
    (await db.session.findMany({ where: { userId: uid, refreshToken: { startsWith: 'z' } } }))
      .map((x) => x.refreshToken)
      .sort()
      .join() === 'z1,z2' &&
      (await db.otpCode.findMany({ where: { phone: 'j12' } }))
        .map((x) => x.code)
        .sort()
        .join() === 'z1,z2'
  );
  r = await J('POST', '/auth/refresh', null, { refreshToken: u.refreshToken });
  ok('J12: tirik sessiya ishlaydi', [200, 201].includes(r.s), r);
  console.log('jami', n, 'XATO', bad);
  srv.close();
  await db.$disconnect();
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
