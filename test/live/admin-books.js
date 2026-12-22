// Notifications, filters, marked book files, block order, categories in use, statistics.
// Started by run.js, never by hand: it needs the test database and the API next to it.
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
if (!/football_live_test/.test(process.env.DATABASE_URL)) throw 'db';
const B = 'http://localhost:4999/v1',
  H = require('http'),
  fs = require('fs');
let bad = 0,
  n = 0;
const ok = (t, y, x) => {
  n++;
  if (!y) bad++;
  console.log(y ? 'OK  ' : 'XATO', t, y ? '' : JSON.stringify(x)?.slice(0, 500));
};
const { PDFDocument, StandardFonts } = require('pdf-lib');
const J = async (m, p, t, b) => {
  const r = await fetch(B + p, {
    method: m,
    headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) },
    body: b && JSON.stringify(b),
  });
  const j = await r.json().catch(() => null);
  return { s: r.status, d: j?.data, meta: j?.meta, e: j?.error?.message, j };
};
const pdfText = async (buf) => {
  const { PDFParse } = require('pdf-parse');
  const p = new PDFParse({ data: new Uint8Array(buf) });
  const r = await p.getText();
  return r.pages.map((x) => x.text);
};
(async () => {
  const doc = await PDFDocument.create(),
    f = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 30; i++) doc.addPage([400, 560]).drawText('Sahifa ' + i, { x: 50, y: 300, size: 20, font: f });
  const PDF = Buffer.from(await doc.save());
  let hits = 0;
  const srv = H.createServer((q, r) => {
    hits++;
    r.end(q.url.includes('broken') ? 'nope' : PDF);
  }).listen(4997);
  const F = 'http://localhost:4997/' + Date.now();
  const adm = await db.user.findFirst({ where: { role: { name: 'ADMIN' }, email: { not: null } } });
  await db.user.update({ where: { id: adm.id }, data: { password: await require('bcryptjs').hash('Admin123!', 10) } });
  const A = (await J('POST', '/auth/email/login', null, { email: adm.email, password: 'Admin123!' })).d.accessToken;
  const l = (await J('POST', '/auth/email/login', null, { email: 'sardor@test.uz', password: 'User123!' })).d,
    U = l.accessToken,
    uid = l.user.id;
  let r;
  // A5
  await db.notification.deleteMany({ where: { userId: uid } });
  await db.notification.createMany({
    data: Array.from({ length: 45 }, (_, i) => ({
      userId: uid,
      type: 'SYSTEM',
      titleUz: 'n' + i,
      titleRu: 'n',
      messageUz: 'm',
      messageRu: 'm',
      isRead: i < 5,
    })),
  });
  const np = (q) => J('GET', '/notifications' + q, U);
  r = await np('?page=1&limit=20');
  const ids1 = r.d?.items?.map((x) => x.id);
  ok('A5: meta', r.d?.meta?.totalPages === 3 && r.d.meta.unreadCount === 40 && !!r.d.nextCursor, r.j);
  const r3 = await np('?page=3&limit=20');
  ok('A5: 3-sahifada 5 ta', r3.d?.items?.length === 5 && !r3.d.nextCursor && !r3.d.items.some((x) => ids1.includes(x.id)), r3.d);
  r = await np('?isRead=false&page=1&limit=20');
  ok('A5: isRead=false', r.d?.meta?.total === 40 && r.d.items.every((x) => !x.isRead), r.d?.meta);
  r = await np('?isRead=true&limit=20');
  ok('A5: isRead=true', r.d?.items?.length === 5, r.d?.meta);
  r = await np('?limit=20&cursor=' + (await np('?limit=20')).d.nextCursor);
  ok('A5: eski cursor ishlaydi', r.d?.items?.length === 20 && !r.d.items.some((x) => ids1.includes(x.id)));
  // A6
  const cat = await db.bookCategory.findFirst();
  const mk = (t, p, file = F + '.pdf') =>
    db.book.create({
      data: {
        bookCategoryId: cat.id,
        titleUz: t,
        titleRu: t,
        fileUrl: file,
        basePrice: p,
        descriptionRu: 'd',
        descriptionUz: 'd',
      },
    });
  const paid = await mk('P5 pullik', 10000),
    free = await mk('P5 bepul', 0),
    brk = await mk('P5 buzuq', 5000, F + 'broken.pdf');
  const bl = async (q) => (await J('GET', '/books?limit=100' + q)).d;
  const all = await bl(''),
    fr = await bl('&isFree=true'),
    nf = await bl('&isFree=false');
  ok(
    'A6: isFree=false faqat pullik',
    nf.length > 0 &&
      nf.every((b) => b.basePrice > 0) &&
      fr.every((b) => b.basePrice === 0 || b.discountPercent === 100 || b.fixedDiscountPrice === 0) &&
      fr.length + nf.length === all.length,
    [all.length, fr.length, nf.length]
  );
  ok(
    'A6: all=true, isFree=1',
    (await J('GET', '/training-categories?all=true')).s === 200 && (await bl('&isFree=1')).length === fr.length
  );
  // A8
  await db.userBook.createMany({ data: [paid, free, brk].map((b) => ({ userId: uid, bookId: b.id })) });
  const dl = async (id, t = U) => J('GET', `/me/books/${id}/download`, t);
  r = await dl(paid.id);
  ok('A8: havola', /^http:\/\/localhost:4999\/v1\/books\/file\//.test(r.d?.url) && r.d.expiresInSec === 600, r.j);
  let x = await fetch(r.d.url),
    buf = Buffer.from(await x.arrayBuffer()),
    tx = await pdfText(buf);
  ok('A8: PDF, tokensiz ochiladi', x.status === 200 && /pdf/.test(x.headers.get('content-type')), x.status);
  ok(
    'A8: 30 sahifaning hammasida email',
    tx.length === 30 && tx.every((t) => t.includes('sardor@test.uz') && t.includes('ID ' + uid)),
    tx.map((t) => t.includes('sardor'))
  );
  fs.writeFileSync(__dirname + '/marked.pdf', buf);
  r = await dl(free.id);
  buf = Buffer.from(await (await fetch(r.d.url)).arrayBuffer());
  ok('A8: bepul kitob belgisiz', buf.equals(PDF));
  r = await dl(brk.id);
  x = await fetch(r.d.url);
  ok('A8: belgilab bolmasa berilmaydi', x.status === 422, x.status);
  ok('A8: begona kitob', [403, 404].includes((await dl(paid.id, A)).s));
  const tk = (await dl(paid.id)).d.url.split('/').pop();
  ok('A8: havola tokeni API ga kirmaydi', (await J('GET', '/users/me', tk)).s === 401);
  ok('A8: login tokeni fayl ochmaydi', (await fetch(B + '/books/file/' + U)).status === 404);
  // A9
  const pg = async (id, p) => {
    const t = Date.now(),
      q = await fetch(`${B}/me/books/${id}/pages/${p}`, { headers: { authorization: 'Bearer ' + U } });
    const b = Buffer.from(await q.arrayBuffer());
    return { ms: Date.now() - t, s: q.status, b };
  };
  const a1 = await pg(paid.id, 1),
    a2 = await pg(paid.id, 2),
    a3 = await pg(paid.id, 2);
  ok(`A9: sahifalar ${a1.ms}/${a2.ms}/${a3.ms} ms`, a1.s === 200 && a3.s === 200 && a3.b.equals(a2.b) && !a1.b.equals(a2.b), [
    a1.s,
    a2.s,
  ]);
  const par = await Promise.all([3, 4, 5, 6].map((p) => pg(p % 2 ? paid.id : free.id, p)));
  ok(
    'A9: bir vaqtda ikki kitob',
    par.every((q) => q.s === 200),
    par.map((q) => q.s)
  );
  ok("A9: yo'q sahifa 404", (await pg(paid.id, 99)).s === 404);
  // A7
  const tc = await db.trainingCategory.findFirst();
  const ls = await db.trainingLesson.create({ data: { trainingCategoryId: tc.id, titleUz: 'P5', titleRu: 'P5', isFree: true } });
  const bs = [];
  for (const o of [1, 2, 5])
    bs.push(
      await db.lessonBlock.create({
        data: { lessonId: ls.id, blockType: 'TEXT', contentUz: 'u' + o, contentRu: 'r', sequenceOrder: o },
      })
    );
  const path = '/me/lessons/' + ls.id + '/progress';
  const pr = (b) => J('PATCH', path, U, b);
  const sp = await db.subscriptionPlan.findFirst();
  await db.subscription.create({
    data: { userId: uid, subscriptionsPlansId: sp.id, startDate: new Date(), endDate: new Date(Date.now() + 9e8) },
  });
  await pr({ lastBlockSequence: 5, isCompleted: true });
  r = await pr({ lastBlockSequence: 1, isCompleted: false });
  const lp = await db.lessonProgress.findFirst({ where: { userId: uid, lessonId: ls.id } });
  ok('A7: orqaga ketmaydi', lp?.lastBlockSequence === 5 && lp.isCompleted, [path, r, lp]);
  // D8
  const seq = async () =>
    (await db.lessonBlock.findMany({ where: { lessonId: ls.id }, orderBy: { sequenceOrder: 'asc' } })).map((b) => [
      b.id,
      b.sequenceOrder,
    ]);
  const want = [bs[2].id, bs[0].id, bs[1].id];
  r = await J('PATCH', `/admin/lessons/${ls.id}/blocks/order`, A, { ids: want });
  let q = await seq();
  ok(
    'D8: tartib, raqamlar saqlandi',
    r.s === 200 && q.map((z) => z[0]).join() === want.join() && q.map((z) => z[1]).join() === '1,2,5',
    [r, q]
  );
  r = await J('PATCH', `/admin/lessons/${ls.id}/blocks/order`, A, { ids: want.slice(1) });
  ok("D8: to'liq bo'lmasa 409, hech narsa o'zgarmaydi", r.s === 409 && JSON.stringify(await seq()) === JSON.stringify(q), r);
  ok('D8: oddiy foydalanuvchiga 403', (await J('PATCH', `/admin/lessons/${ls.id}/blocks/order`, U, { ids: want })).s === 403);
  const mc =
    (await db.masterclassCategory.findFirst()) ??
    (await db.masterclassCategory.create({ data: { titleUz: 'm', titleRu: 'm', descriptionUz: 'd', descriptionRu: 'd' } }));
  const ms = await db.masterclass.create({ data: { masterclassCategoryId: mc.id, titleUz: 'M', titleRu: 'M' } });
  const mb = [];
  for (const o of [1, 1])
    mb.push(
      await db.masterclassBlock.create({
        data: { masterclassId: ms.id, blockType: 'TEXT', contentUz: 'u', contentRu: 'r', sequenceOrder: o },
      })
    );
  r = await J('PATCH', `/admin/masterclasses/${ms.id}/blocks/order`, A, { ids: [mb[1].id, mb[0].id] });
  ok(
    'D8: masterklass',
    r.s === 200 && (await db.masterclassBlock.findUnique({ where: { id: mb[0].id } })).sequenceOrder === 2,
    r
  );
  // D1
  const pl = await db.subscriptionPlan.create({
    data: {
      titleUz: 'Nofaol',
      titleRu: 'N',
      descriptionUz: 'd',
      descriptionRu: 'd',
      durationDays: 3,
      basePrice: 1500,
      isActive: false,
    },
  });
  ok(
    'D1: admin nofaolni koradi, mijoz kormaydi',
    (await J('GET', '/admin/plans', A)).d.some((p) => p.id === pl.id) &&
      !(await J('GET', '/plans')).d.some((p) => p.id === pl.id) &&
      (await J('GET', '/admin/plans', U)).s === 403
  );
  // D11 D14
  r = await J('PATCH', '/admin/users/' + adm.id, A, { isActive: false });
  const r2 = await J('PATCH', '/admin/users/' + adm.id, A, { role: 'USER' }),
    r4 = await J('DELETE', '/admin/users/' + adm.id, A);
  ok(
    "D11: o'zini o'chira olmaydi",
    r.s === 409 && r2.s === 409 && r4.s === 409 && (await db.user.findUnique({ where: { id: adm.id } })).isActive,
    [r, r2.s, r4.s]
  );
  ok("D11: boshqani o'zgartira oladi", (await J('PATCH', '/admin/users/' + uid, A, { isActive: true })).s === 200);
  r = await J('GET', '/admin/users?search=SARDOR@test', A);
  ok(
    'D14: email qidiruv',
    r.d?.some((z) => z.id === uid),
    r.j
  );
  const ag =
    (await db.ageCategory.findFirst({ where: { trainingCategories: { some: {} } } }).catch(() => null)) ??
    (await db.ageCategory.findUnique({ where: { id: tc.ageCategoriesId } }));
  r = await J('GET', '/training-categories?all=true&ageCategoryId=' + ag.id);
  ok(
    'D14: yosh filtri',
    r.d.length > 0 && r.d.every((c) => c.ageCategoriesId === ag.id),
    r.d?.map((c) => c.ageCategoriesId)
  );
  // D16
  for (const [p, id] of [
    ['age-categories', ag.id],
    ['training-categories', tc.id],
    ['masterclass-categories', mc.id],
    ['book-categories', cat.id],
  ]) {
    r = await J('DELETE', `/admin/${p}/${id}`, A);
    if (r.s === 404 && p === 'book-categories') r = await J('DELETE', `/admin/books/categories/${id}`, A);
    ok('D16: ' + p + ' — ' + r.e, r.s === 409 && /ishlatilmoqda/.test(r.e), r);
  }
  const e0 = await db.masterclassCategory.create({
    data: { titleUz: 'b', titleRu: 'b', descriptionUz: 'd', descriptionRu: 'd' },
  });
  ok("D16: bo'sh kategoriya o'chadi", [200, 204].includes((await J('DELETE', '/admin/masterclass-categories/' + e0.id, A)).s));
  // D7
  r = await J('PATCH', '/admin/training-categories/' + tc.id, A, { imageUrl: 'https://x/y.png' });
  await J('PATCH', '/admin/training-categories/' + tc.id, A, { imageUrl: null });
  ok('D7: rasm olib tashlandi', (await db.trainingCategory.findUnique({ where: { id: tc.id } })).imageUrl === null);
  await J('PATCH', '/admin/age-categories/' + ag.id, A, { iconUrl: 'i' });
  r = await J('PATCH', '/admin/age-categories/' + ag.id, A, { iconUrl: null });
  ok('D7: ikonka', (await db.ageCategory.findUnique({ where: { id: ag.id } })).iconUrl === null, r);
  // D2
  await db.book.update({ where: { id: paid.id }, data: { coverImageUrl: 'https://cdn/images/abc-1.png' } });
  r = await J('GET', '/admin/uploads/usage?key=images/abc-1.png', A);
  ok('D2: ishlatilish', r.d?.used?.length >= 1 && r.d.used[0].title === 'P5 pullik', r);
  ok("D2: bo'sh", (await J('GET', '/admin/uploads/usage?key=images/none.png', A)).d?.used?.length === 0);
  // D13
  await db.walletTransaction.deleteMany({ where: { createdAt: { gte: new Date('2025-03-01'), lt: new Date('2025-03-20') } } });
  const wt = (at, amount) =>
    db.walletTransaction.create({ data: { userId: uid, amount, status: 'SUCCESS', createdAt: new Date(at) } });
  await wt('2025-03-09T18:59:00Z', 1);
  await wt('2025-03-09T19:01:00Z', 10);
  await wt('2025-03-12T18:59:00Z', 100);
  await wt('2025-03-12T19:01:00Z', 1000);
  r = await J('GET', '/admin/stats/revenue?from=2025-03-10&to=2025-03-12', A);
  ok(
    'D13: Toshkent kunlari, oxirgi kun ichida',
    JSON.stringify(r.d?.map((z) => [z.date, z.total])) === '[["2025-03-10",10],["2025-03-12",100]]',
    r.d ?? r
  );
  r = await J('GET', '/admin/stats/revenue?from=2025-03-09T19:00:30Z&to=2025-03-12T19:02:00Z', A);
  ok("D13: aniq vaqt o'zicha", r.d?.length === 3, r.d);
  ok(
    'D13: users, parametrsiz',
    (await J('GET', '/admin/stats/users-growth?from=2025-03-10&to=2026-12-31', A)).s === 200 &&
      (await J('GET', '/admin/stats/revenue', A)).s === 200
  );
  console.log('jami', n, 'XATO', bad);
  srv.close();
  await db.$disconnect();
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
