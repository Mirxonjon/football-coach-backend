// Payments against a fake Click: one charge, one product, lost answers, renewals.
// Started by run.js, never by hand: it needs the test database and the API next to it.
const http = require('http'),
  crypto = require('crypto');
if (!process.env.DATABASE_URL.includes('/football_live_test?') || !process.env.CLICK_BASE_URL.includes('localhost'))
  throw 'wrong env';
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
const B = 'http://localhost:4999/v1',
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const charges = [],
  deleted = [],
  status = {};
const cb = async (path, d) => {
  const act = path === 'prepare' ? 0 : 1;
  const s = `${d.t}5k${d.id}${act ? d.id : ''}${d.a}${act}T`;
  const b = new URLSearchParams({
    click_trans_id: d.t,
    service_id: 5,
    merchant_trans_id: d.id,
    merchant_prepare_id: d.id,
    amount: d.a,
    action: act,
    error: d.e ?? 0,
    sign_time: 'T',
    sign_string: crypto.createHash('md5').update(s).digest('hex'),
  });
  return (await (await fetch(B + '/click/' + path, { method: 'POST', body: b })).json()).error;
};
http
  .createServer((q, r) => {
    let b = '';
    q.on('data', (c) => (b += c)).on('end', async () => {
      const J = (o, c = 200) => {
        r.statusCode = c;
        r.end(typeof o === 'string' ? o : JSON.stringify(o));
      };
      let m;
      if (q.method === 'DELETE') {
        deleted.push(q.url);
        return J({ error_code: 0 });
      }
      if ((m = q.url.match(/status_by_mti\/5\/(\d+)\/(\d{4}-\d\d-\d\d)$/)))
        return status[m[1]] !== undefined
          ? J({ error_code: 0, payment_id: 5000 + +m[1] })
          : J({ error_code: -1, error_note: 'none' });
      if ((m = q.url.match(/payment\/status\/5\/(\d+)$/)))
        return J({ error_code: 0, payment_id: +m[1], payment_status: status[m[1] - 5000] });
      if (q.url.endsWith('/card_token/payment')) {
        const d = JSON.parse(b),
          id = d.transaction_parameter,
          k = d.card_token;
        charges.push({ id, k, a: d.amount });
        await sleep(300);
        if (k === 'cut') return q.socket.destroy();
        if (k === 'empty') return J('');
        if (k === '502') return J('<html>', 502);
        if (k === 'poor') return J({ error_code: -5017, error_note: 'no money' });
        if (k === 'cbcut') {
          const p = await cb('prepare', { t: 900, id, a: d.amount }),
            c = await cb('complete', { t: 900, id, a: d.amount });
          if (p || c) console.log('cb', p, c);
          return q.socket.destroy();
        }
        if (k === 'cbok') {
          await cb('prepare', { t: 901, id, a: d.amount });
          await cb('complete', { t: 901, id, a: d.amount });
        }
        return J({ error_code: 0, error_note: 'Success', payment_id: 7000 + +id, payment_status: 1 });
      }
      J({ error_code: -1 }, 404);
    });
  })
  .listen(4998);
let bad = 0;
const ok = (n, g, w) => {
  const y = JSON.stringify(g) === JSON.stringify(w);
  if (!y) bad++;
  console.log(y ? 'OK  ' : 'XATO', n, y ? '' : JSON.stringify(g) + ' != ' + JSON.stringify(w));
};
const call = async (m, p, b, t) => {
  const r = await fetch(B + p, {
    method: m,
    headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) },
    body: b && JSON.stringify(b),
  });
  const j = await r.json().catch(() => null);
  return { s: r.status, d: j?.data ?? j };
};
const user = async () => {
  const u = (
    await call('POST', '/auth/email/register', {
      email: `u${crypto.randomUUID()}@test.uz`,
      password: 'Parol123!',
      firstName: 'A',
      lastName: 'B',
    })
  ).d;
  return { id: u.user.id, T: u.accessToken };
};
const card = (u, k) => db.card.create({ data: { userId: u.id, token: k, last4: '1234', isVerified: true } });
const n = (k) => charges.filter((c) => c.k === k).length;
(async () => {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(B + '/health')).ok) break;
    } catch {}
    await sleep(700);
  }
  const A = (await call('POST', '/admin/login', { phone: '+998900000000', password: 'Admin123!' })).d.accessToken;
  const cat = await db.bookCategory.findFirst();
  const mk = (x = {}) =>
    db.book.create({
      data: {
        bookCategoryId: cat.id,
        titleUz: 't',
        titleRu: 't',
        fileUrl: 'x',
        basePrice: 1000,
        descriptionRu: '',
        descriptionUz: '',
        ...x,
      },
    });
  const bk = await mk(),
    arch = await mk({ isActive: false }),
    plan = await db.subscriptionPlan.create({
      data: { titleUz: 'p', titleRu: 'p', descriptionUz: '', descriptionRu: '', durationDays: 30, basePrice: 5000 },
    });
  const buy = (u, b = bk) => call('POST', `/me/books/${b.id}/purchase`, {}, u.T),
    own = (u) => db.userBook.count({ where: { userId: u.id } }),
    last = (u) => db.walletTransaction.findFirst({ where: { userId: u.id }, orderBy: { id: 'desc' } });
  const back = (id, min) => db.walletTransaction.update({ where: { id }, data: { createdAt: new Date(Date.now() - min * 6e4) } });
  const T = [];
  T.push(
    (async () => {
      const u = await user();
      await card(u, 'ok1');
      const r = await Promise.all(Array.from({ length: 8 }, () => buy(u)));
      ok(
        'kitob: 8 parallel, bitta yechish',
        [
          n('ok1'),
          await own(u),
          r.filter((x) => x.s === 201).length,
          [...new Set(r.map((x) => x.s))].sort().every((s) => [201, 409, 423].includes(s)),
        ],
        [1, 1, 1, true]
      );
      const w = r.find((x) => x.s === 201).d;
      ok(
        'kitob javobi eski shaklda',
        [Object.keys(w), w.transaction.status, w.transaction.amount, 'fileUrl' in w.userBook.book],
        [['userBook', 'transaction'], 'SUCCESS', 1000, false]
      );
      const t = await last(u);
      ok('tolovda kitob va karta', [t.bookId, t.cardLast4, t.externalId], [bk.id, '1234', String(7000 + t.id)]);
      ok('arxiv kitob', (await buy(u, arch)).s, 400);
      ok('qayta olish 409', (await buy(u)).s, 409);
    })()
  );
  T.push(
    (async () => {
      const u = await user();
      const c = await card(u, 'ok2');
      const r = await Promise.all(
        Array.from({ length: 6 }, () => call('POST', '/subscriptions/me', { planId: plan.id, cardId: c.id, autoPay: true }, u.T))
      );
      const s = await db.subscription.findMany({ where: { userId: u.id } });
      const g = r.find((x) => x.s === 201);
      ok(
        'obuna: 6 parallel, bitta yechish',
        [
          n('ok2'),
          s.length,
          s[0].autoPay,
          s[0].cardId,
          g.d.bonusDays,
          g.d.transaction.status,
          !!g.d.subscription.subscriptionsPlan,
        ],
        [1, 1, true, c.id, 7, 'SUCCESS', true]
      );
      ok(
        'karta ochirish manzili',
        [(await call('DELETE', '/cards/' + c.id, null, u.T)).s, deleted.includes('/card_token/5/ok2')],
        [204, true]
      );
    })()
  );
  T.push(
    (async () => {
      const u = await user();
      await card(u, 'cut');
      const a = await buy(u);
      let t = await last(u);
      ok('javob uzildi: 423, PENDING', [a.s, a.d.error.code, t.status], [423, 'PAYMENT_PENDING', 'PENDING']);
      ok('qayta bosish yechmaydi', [(await buy(u)).s, n('cut')], [423, 1]);
      await back(t.id, 3);
      status[t.id] = 2;
      const b = await buy(u);
      t = await last(u);
      ok(
        'Click tolangan desa kitob ochiladi',
        [b.s, n('cut'), await own(u), t.status, t.externalId],
        [409, 1, 1, 'SUCCESS', String(5000 + t.id)]
      );
    })()
  );
  T.push(
    (async () => {
      const u = await user();
      await card(u, 'empty');
      const a = await buy(u);
      const t = await last(u);
      await back(t.id, 3);
      status[t.id] = 1;
      const b = await buy(u);
      status[t.id] = -1;
      const c = await buy(u);
      ok(
        'bosh javob: 423; status 1: kutadi; manfiy: yangi tolov',
        [a.s, b.s, (await db.walletTransaction.findUnique({ where: { id: t.id } })).status, c.s, n('empty')],
        [423, 423, 'FAILED', 423, 2]
      );
    })()
  );
  T.push(
    (async () => {
      const u = await user();
      await card(u, 'poor');
      const a = await buy(u),
        t = await last(u);
      const b = await buy(u);
      ok(
        'mablag yetmadi: 402, qayta urinsa boladi',
        [a.s, a.d.error.code, a.d.error.message, t.status, t.errorCode, b.s, n('poor')],
        [402, 'PAYMENT_FAILED', "Kartada mablag' yetarli emas", 'FAILED', '-5017', 402, 2]
      );
      ok('karta faol qoldi', (await db.card.findFirst({ where: { userId: u.id } })).isActive, true);
    })()
  );
  for (const k of ['cbok', 'cbcut'])
    T.push(
      (async () => {
        const u = await user();
        await card(u, k);
        const a = await buy(u),
          t = await last(u);
        ok('Click xabari javobdan oldin: ' + k, [a.s, await own(u), t.status, n(k)], [201, 1, 'SUCCESS', 1]);
        ok('takroriy xabar ' + k, [await cb('complete', { t: 900, id: t.id, a: 1000 }), await own(u)], [-4, 1]);
      })()
    );
  T.push(
    (async () => {
      const u = await user();
      const c = await card(u, '502');
      const a = await call('POST', '/subscriptions/me', { planId: plan.id, cardId: c.id, autoPay: true }, u.T);
      const t = await last(u);
      const e = await Promise.all([1, 2, 3].map(() => cb('complete', { t: 55, id: t.id, a: 5000 })));
      const s = await db.subscription.findMany({ where: { userId: u.id } });
      ok(
        'obuna: 502, keyin 3 ta parallel COMPLETE',
        [
          a.s,
          e.filter((x) => x !== -4 && x !== 0).length,
          s.length,
          s[0].autoPay,
          Math.round((s[0].endDate - s[0].startDate) / 864e5),
        ],
        [423, 0, 1, true, 37]
      );
    })()
  );
  T.push(
    (async () => {
      const u = await user();
      const t = await db.walletTransaction.create({ data: { userId: u.id, amount: 1000, bookId: bk.id, provider: 'click' } });
      const r = await Promise.all(
        [1, 2, 3].map(() => call('POST', `/wallet/transactions/${t.id}/confirm`, { status: 'SUCCESS' }, A))
      );
      ok('admin tasdigi 3 marta: bitta kitob', [r.map((x) => x.s).sort(), await own(u)], [[201, 400, 400], 1]);
    })()
  );
  T.push(
    (async () => {
      const f = await db.subscriptionPlan.create({
        data: { titleUz: 'f', titleRu: 'f', descriptionUz: '', descriptionRu: '', durationDays: 7, basePrice: 0 },
      });
      const u = await user();
      const r = [];
      for (let i = 0; i < 2; i++) r.push((await call('POST', '/subscriptions/me', { planId: f.id }, u.T)).s);
      const c = await card(u, 'ok3');
      const p = await call('POST', '/subscriptions/me', { planId: plan.id, cardId: c.id }, u.T);
      ok(
        'bepul bir marta, pullik ornini oladi',
        [r, p.s, await db.subscription.count({ where: { userId: u.id, isActive: true } })],
        [[201, 409], 201, 1]
      );
    })()
  );
  T.push(
    (async () => {
      for (const [n1, x, w] of [
        ['manfiy chegirma narxi', { fixedDiscountPrice: -5 }, 400],
        ['101 foiz', { discountPercent: 101 }, 400],
        ['togri chegirma', { discountType: 'FIXED_PRICE', fixedDiscountPrice: 500 }, 200],
      ])
        ok(n1, (await call('PATCH', '/admin/books/' + arch.id, x, A)).s, w);
    })()
  );
  await Promise.all(T);
  // cron
  const { NestFactory } = require('@nestjs/core');
  const { SubscriptionCron } = require('../../dist/src/modules/subscription/subscription.cron');
  const { PaymentService } = require('../../dist/src/modules/payments/payment.service');
  const app = await NestFactory.createApplicationContext(require('../../dist/src/app.module').AppModule, { logger: false });
  const sub = async (k) => {
    const u = await user(),
      c = await card(u, k);
    return {
      u,
      s: await db.subscription.create({
        data: {
          userId: u.id,
          subscriptionsPlansId: plan.id,
          startDate: new Date(Date.now() - 29 * 864e5),
          endDate: new Date(Date.now() + 36e5 * 10),
          autoPay: true,
          cardId: c.id,
        },
      }),
    };
  };
  const x = await sub('r1'),
    y = await sub('r2');
  charges.length = 0;
  const orig = y.s.endDate;
  // r2: javob uzilishi
  await db.card.updateMany({ where: { userId: y.u.id }, data: { token: 'cut' } });
  const cr = app.get(SubscriptionCron);
  await Promise.all([cr.run(), cr.run()]);
  const after = async (z) =>
    Math.round(((await db.subscription.findUnique({ where: { id: z.s.id } })).endDate - z.s.endDate) / 864e5);
  ok('cron 2 marta parallel: bitta yechish, +30 kun', [n('r1'), await after(x)], [1, 30]);
  let t = await last(y.u);
  ok('cron: javob uzildi, muddat hali eski', [n('cut'), t.status, t.subscriptionId, await after(y)], [1, 'PENDING', y.s.id, 0]);
  await back(t.id, 3);
  status[t.id] = 2;
  await Promise.all([app.get(PaymentService).reconcile(), app.get(PaymentService).reconcile()]);
  ok('reconcile: bir marta +30 kun', [(await last(y.u)).status, await after(y)], ['SUCCESS', 30]);
  const leg = await db.walletTransaction.create({
    data: { userId: y.u.id, amount: 1000, provider: 'click', createdAt: new Date(Date.now() - 6e5) },
  });
  status[leg.id] = 2;
  await app.get(PaymentService).reconcile();
  ok(
    'eski (kitobi yozilmagan) tolovga tegilmaydi',
    (await db.walletTransaction.findUnique({ where: { id: leg.id } })).status,
    'PENDING'
  );
  console.log('XATOLAR:', bad);
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
