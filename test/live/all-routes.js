// Every route of the API at least once with good data, as its rightful user; at the end nothing in /docs-json may be left out.
// Then every route with bad data: no access without rights and never an answer 500.
// Started by run.js, never by hand: it needs the test database and the API next to it.
const crypto = require('crypto');
if (!process.env.DATABASE_URL.includes('/football_live_test?')) throw 'wrong db';
const { PrismaClient } = require('@prisma/client');
const { PDFDocument, StandardFonts } = require('pdf-lib');

const db = new PrismaClient();
const HOST = 'http://localhost:4999';
const seen = new Set();
let bad = 0;
const ok = (name, yes, got) => {
  if (!yes) bad++;
  console.log(yes ? 'OK  ' : 'XATO', name, yes ? '' : JSON.stringify(got)?.slice(0, 500));
};
let ip = 0;
const send = async (method, path, body, token) => {
  const form = body instanceof FormData;
  ip++;
  const r = await fetch(`${HOST}/v1${path}`, {
    method,
    headers: {
      ...(body !== undefined && !form && { 'content-type': 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
      'x-forwarded-for': `10.${(ip >> 16) & 255}.${(ip >> 8) & 255}.${ip & 255}`,
    },
    body: body === undefined || form ? body : JSON.stringify(body),
  });
  const raw = Buffer.from(await r.arrayBuffer());
  let j = null;
  try {
    j = JSON.parse(raw.toString());
  } catch {}
  return { s: r.status, d: j?.data ?? j, meta: j?.meta, raw, type: r.headers.get('content-type') ?? '' };
};
/** A call that must work. `route` as in the docs; `ids` fill its {holes}; `query` goes behind. */
const T = async (token, method, route, { ids = [], query = '', body, want = 0, check } = {}) => {
  seen.add(`${method} ${route}`);
  let i = 0;
  const r = await send(method, route.replace(/\{\w+\}/g, () => ids[i++]) + query, body, token);
  const good = want ? r.s === want : r.s >= 200 && r.s < 300;
  let fits = good;
  try {
    fits = good && (!check || (await check(r.d, r)));
  } catch (e) {
    fits = false;
    r.d = { error: e.message, d: r.d };
  }
  ok(`${method} ${route}${query}${want ? ` -> ${want}` : ''}`, !!fits, [r.s, r.d]);
  return r.d;
};
const outbox = async (to) => (await (await fetch('http://127.0.0.1:4997/outbox')).json()).filter((m) => m.to === to);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const file = (name, data, type, extra = {}) => {
  const f = new FormData();
  f.append(name, new Blob([data], { type }), extra.name ?? 'a.png');
  for (const [k, v] of Object.entries(extra.fields ?? {})) f.append(k, v);
  return f;
};
const google = (p) => `x.${Buffer.from(JSON.stringify(p)).toString('base64url')}.y`;
const telegram = (user, token = process.env.TELEGRAM_BOT_TOKEN, age = 0) => {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000) - age), user: JSON.stringify(user) });
  const text = [...p]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  p.set('hash', crypto.createHmac('sha256', key).update(text).digest('hex'));
  return p.toString();
};
const register = async (name) => {
  const email = `${name}-${crypto.randomUUID()}@test.uz`;
  const d = await T(null, 'POST', '/auth/email/register', {
    body: { email, password: 'Parol123!', firstName: name, lastName: 'T' },
  });
  return { t: d.accessToken, id: d.user.id, email, refresh: d.refreshToken };
};

// Click: adds a card, charges it, forgets it
const run = String(Date.now()).slice(-7); // the file runs twice on one database
const click = require('http')
  .createServer((q, r) => {
    let raw = '';
    q.on('data', (c) => (raw += c)).on('end', () => {
      const b = raw ? JSON.parse(raw) : {};
      const say = (o) => r.end(JSON.stringify({ error_code: 0, error_note: '', ...o }));
      if (q.url.endsWith('/card_token/request'))
        return say({ card_token: 'new-token', phone_number: '99890*****12', temporary: 0 });
      if (q.url.endsWith('/card_token/verify'))
        return b.sms_code === 12345 || b.sms_code === '12345'
          ? say({ card_token: 'good-token', card_number: '8600********1234' })
          : say({ error_code: -314, error_note: 'wrong code' });
      if (q.url.endsWith('/card_token/payment'))
        return say({ payment_id: 7000 + Number(b.transaction_parameter), payment_status: 1 });
      say({});
    });
  })
  .listen(4998);

async function goodCalls() {
  const day = new Date().toISOString().slice(0, 10);
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 3; i++)
    doc
      .addPage([400, 560])
      .drawText(`Sahifa ${i}. Futbol mashgulotlari haqida kitob, pas va zarba.`, { x: 20, y: 300, size: 10, font });
  const PDF = Buffer.from(await doc.save());

  // ── sign-in ──
  const u = await register('Asosiy');
  const other = await register('Begona');
  const admin = (await T(null, 'POST', '/admin/login', { body: { email: 'admin@football-coach.uz', password: 'Admin123!' } }))
    .accessToken;
  await T(null, 'POST', '/admin/login', { body: { email: u.email, password: 'Parol123!' }, want: 401 });
  await T(null, 'POST', '/auth/email/login', {
    body: { email: u.email, password: 'Parol123!' },
    check: (d) => d.user.id === u.id && !d.user.password,
  });
  const phone = `+99893${run}`;
  await T(null, 'POST', '/auth/phone/request-otp', { body: { phone }, check: (d) => d.ttlSec > 0 });
  const code = (await outbox('sms')).at(-1)?.text.match(/\d{5,6}/)?.[0];
  ok('the SMS carries a code', !!code, await outbox('sms'));
  await T(null, 'POST', '/auth/phone/verify-otp', {
    body: { phone, code },
    check: (d) => d.accessToken && d.user.phone === phone,
  });
  await T(null, 'POST', '/auth/phone/verify-otp', { body: { phone, code }, want: 401 });

  const g = { sub: `g1-${run}`, aud: 'web', email: `g1-${run}@test.uz`, email_verified: true, given_name: 'G' };
  await T(null, 'POST', '/auth/google', { body: { idToken: google(g) }, check: (d) => d.user.email === g.email });
  await T(null, 'POST', '/auth/google', { body: { idToken: google({ ...g, aud: 'adm' }) }, want: 401 });
  await T(null, 'POST', '/admin/google', { body: { idToken: google({ ...g, aud: 'adm' }) }, want: 403 });
  await T(null, 'POST', '/admin/google', {
    body: { idToken: google({ sub: 'ga', aud: 'adm', email: 'admin@football-coach.uz', email_verified: true }) },
    check: (d) => d.accessToken,
  });
  const linked = await register('Google');
  await pause(1100); // tokens carry whole seconds
  await T(null, 'POST', '/auth/google', {
    body: { idToken: google({ ...g, sub: `g2-${run}`, email: linked.email }) },
    check: (d) => d.user.id === linked.id,
  });
  await T(null, 'POST', '/auth/email/login', { body: { email: linked.email, password: 'Parol123!' }, want: 401 });
  await T(linked.t, 'GET', '/users/me', { want: 401 });

  const tg1 = Number(`71${run}`),
    tg2 = Number(`72${run}`);
  const tg = { id: tg1, first_name: 'Tg' };
  await T(null, 'POST', '/auth/telegram', { body: { initData: telegram(tg) }, want: 404 });
  await T(null, 'POST', '/auth/telegram', {
    body: { initData: telegram(tg), create: true },
    check: (d) => d.user.firstName === 'Tg',
  });
  await T(null, 'POST', '/auth/telegram', { body: { initData: telegram(tg, '2:other') }, want: 401 });
  await T(null, 'POST', '/auth/telegram', { body: { initData: telegram(tg, undefined, 90000) }, want: 401 });
  await T(u.t, 'POST', '/auth/telegram/link', {
    body: { initData: telegram({ id: tg2, first_name: 'U' }) },
    check: (d) => d.id === u.id,
  });
  await T(other.t, 'POST', '/auth/telegram/link', { body: { initData: telegram({ id: tg2, first_name: 'U' }) }, want: 409 });
  await T(null, 'POST', '/auth/telegram', {
    body: { initData: telegram({ id: tg2, first_name: 'U' }) },
    check: (d) => d.user.id === u.id,
  });
  await T(null, 'POST', '/auth/refresh', {
    body: { refreshToken: u.refresh },
    check: (d) => d.accessToken && d.refreshToken !== u.refresh,
  });
  await T(null, 'POST', '/auth/password/forgot', { body: { email: u.email }, want: 400 });
  await T(null, 'POST', '/auth/password/reset', { body: { token: 'x'.repeat(20), newPassword: 'Yangi123!' }, want: 400 });

  // ── profile, users ──
  await T(u.t, 'PATCH', '/users/me', {
    body: { firstName: 'Yangi', language: 'RU' },
    check: (d) => d.firstName === 'Yangi' && d.language === 'RU',
  });
  await T(u.t, 'POST', '/users/me/avatar', { body: file('file', PNG, 'image/png') });
  const me = await T(u.t, 'GET', '/users/me', { check: (d) => d.id === u.id && d.avatarUrl && !d.password });
  ok('the avatar opens', (await fetch(me.avatarUrl)).ok, me.avatarUrl);
  await T(u.t, 'DELETE', '/users/me/avatar');
  await T(u.t, 'GET', '/users/me', { check: (d) => !d.avatarUrl });
  await T(admin, 'GET', '/admin/users', {
    query: '?search=Yangi&page=1&limit=5&isActive=true',
    check: (_, r) => JSON.stringify(r.d).includes(u.email),
  });
  await T(admin, 'GET', '/admin/users/{id}', { ids: [u.id], check: (d) => d.id === u.id && !('password' in d) });
  const gone = await register('Ketadi');
  await T(admin, 'PATCH', '/admin/users/{id}', { ids: [gone.id], body: { isActive: false }, check: (d) => d.isActive === false });
  await T(gone.t, 'GET', '/users/me', { want: 401 });
  await T(admin, 'DELETE', '/admin/users/{id}', { ids: [gone.id] });

  // ── uploads ──
  await T(admin, 'POST', '/admin/uploads/file', {
    query: '?folder=books',
    body: file('file', PDF, 'application/pdf', { name: 'kitob.pdf' }),
  }).then((d) => (goodCalls.pdf = d));
  await T(admin, 'POST', '/admin/uploads/file', { query: '?folder=boshqa', body: file('file', PNG, 'image/png'), want: 400 });
  const pdf = goodCalls.pdf;
  const pre = await T(admin, 'POST', '/admin/uploads/presign', {
    body: { folder: 'images', originalName: 'r.png', contentType: 'image/png' },
  });
  ok(
    'a presigned address takes the file',
    (await fetch(pre.uploadUrl, { method: 'PUT', body: PNG, headers: pre.headers })).ok && (await fetch(pre.publicUrl)).ok,
    pre
  );
  await T(admin, 'DELETE', '/admin/uploads/object', { query: `?key=${encodeURIComponent(pre.key)}` });
  ok('a deleted file is gone', (await fetch(pre.publicUrl)).status === 404);

  // ── books ──
  const cat = await T(admin, 'POST', '/admin/book-categories', { body: { titleUz: 'K', titleRu: 'К', categoryType: 'BOOK' } });
  await T(admin, 'PATCH', '/admin/book-categories/{id}', {
    ids: [cat.id],
    body: { titleUz: 'K2' },
    check: (d) => d.titleUz === 'K2',
  });
  await T(null, 'GET', '/book-categories', {
    query: '?categoryType=BOOK&search=K2',
    check: (d) => JSON.stringify(d).includes('K2'),
  });
  const bookBody = {
    bookCategoryId: cat.id,
    titleUz: 'Kitob',
    titleRu: 'Книга',
    fileUrl: pdf.url,
    basePrice: 0,
    descriptionUz: 'd',
    descriptionRu: 'd',
    fileLang: 'uz',
    totalPages: 3,
  };
  const book = await T(admin, 'POST', '/admin/books', { body: bookBody });
  await T(admin, 'POST', '/admin/books', { body: { ...bookBody, bookCategoryId: 99999999 }, want: 404 });
  await T(admin, 'PATCH', '/admin/books/{id}', {
    ids: [book.id],
    body: { author: 'Muallif' },
    check: (d) => d.author === 'Muallif',
  });
  await T(admin, 'GET', '/admin/books/{id}', { ids: [book.id], check: (d) => d.fileUrl });
  await T(admin, 'GET', '/admin/books', {
    query: '?page=1&limit=5&search=Kitob&sortBy=createdAt&sortOrder=desc&isFree=true',
    check: (d) => JSON.stringify(d).includes('Muallif'),
  });
  await T(admin, 'GET', '/admin/uploads/usage', {
    query: `?key=${encodeURIComponent(pdf.key)}`,
    check: (d) => JSON.stringify(d).includes('Kitob'),
  });
  await T(null, 'GET', '/books', {
    query: `?categoryId=${cat.id}`,
    check: (d) => JSON.stringify(d).includes('Muallif') && !JSON.stringify(d).includes('.pdf'),
  });
  await T(null, 'GET', '/books/{id}', { ids: [book.id], check: (d) => d.id === book.id && !JSON.stringify(d).includes('.pdf') });
  await T(other.t, 'GET', '/me/books/{bookId}/read', { ids: [book.id], want: 404 });
  await T(u.t, 'POST', '/me/books/{bookId}/purchase', { ids: [book.id], body: {} });
  await T(u.t, 'POST', '/me/books/{bookId}/purchase', { ids: [book.id], body: {}, want: 409 });
  await T(other.t, 'POST', '/me/books/{bookId}/dev-grant', { ids: [book.id] });
  await T(u.t, 'GET', '/me/books', { check: (d) => JSON.stringify(d).includes('Muallif') });
  await T(u.t, 'GET', '/me/books/{bookId}/read', { ids: [book.id], check: (d) => !JSON.stringify(d).includes('.pdf') });
  await T(u.t, 'GET', '/me/books/{bookId}/pages/{page}', {
    ids: [book.id, 2],
    check: (_, r) => r.type.includes('image/jpeg') && r.raw.length > 5000,
  });
  await T(u.t, 'GET', '/me/books/{bookId}/pages/{page}', { ids: [book.id, 99], want: 404 });
  const link = await T(u.t, 'GET', '/me/books/{bookId}/download', {
    ids: [book.id],
    check: (d) => d.url.includes('/books/file/'),
  });
  await T(null, 'GET', '/books/file/{token}', {
    ids: [link.url.split('/books/file/')[1]],
    check: (_, r) => r.raw.subarray(0, 4).toString() === '%PDF',
  });
  await T(u.t, 'PATCH', '/me/books/{bookId}/progress', { ids: [book.id], body: { lastPageRead: 2 } });
  await T(u.t, 'GET', '/me/books/{bookId}/progress', { ids: [book.id], check: (d) => d.lastPageRead === 2 });

  // ── chat with a book ──
  await T(admin, 'GET', '/admin/book-rag/weaviate/ping', { check: (d) => d.ok });
  await T(admin, 'POST', '/admin/books/{bookId}/embed', { ids: [book.id], check: (d) => d.chunks > 0 && d.pages === 3 });
  await T(admin, 'GET', '/admin/books/{bookId}/embed/status', { ids: [book.id], check: (d) => d.total > 0 });
  await T(u.t, 'GET', '/me/books/{bookId}/chunks', {
    ids: [book.id],
    query: '?offset=0&limit=5',
    check: (d) => JSON.stringify(d).includes('Sahifa 1'),
  });
  await T(u.t, 'POST', '/me/books/{bookId}/ai-chat/messages', {
    ids: [book.id],
    body: { message: 'Pas haqida nima deyilgan?' },
    check: (d) => JSON.stringify(d).includes('Javob'),
  });
  await T(u.t, 'POST', '/me/books/{bookId}/ai-chat/messages/stream', {
    ids: [book.id],
    body: { message: 'Zarba-chi?' },
    check: (_, r) => /event: token/.test(r.raw) && /event: done/.test(r.raw) && !/event: error/.test(r.raw),
  });
  await T(u.t, 'GET', '/me/books/{bookId}/ai-chat', { ids: [book.id], check: (d) => d.messages.length === 4 });
  await T(u.t, 'DELETE', '/me/books/{bookId}/ai-chat', { ids: [book.id] });
  await T(u.t, 'GET', '/me/books/{bookId}/ai-chat', { ids: [book.id], check: (d) => !d?.messages?.length });
  await T(admin, 'DELETE', '/admin/books/{bookId}/embed', { ids: [book.id], check: (d) => d.deleted > 0 });

  // ── lessons ──
  const age = await T(admin, 'POST', '/admin/age-categories', { body: { titleUz: 'Y', titleRu: 'Y', minAge: 7, maxAge: 9 } });
  await T(admin, 'PATCH', '/admin/age-categories/{id}', { ids: [age.id], body: { maxAge: 10 }, check: (d) => d.maxAge === 10 });
  await T(null, 'GET', '/age-categories', { check: (d) => d.some((x) => x.id === age.id) });
  await T(null, 'GET', '/age-categories/{id}', { ids: [age.id], check: (d) => d.id === age.id });
  const tc = await T(admin, 'POST', '/admin/training-categories', {
    body: { titleUz: 'M', titleRu: 'M', ageCategoriesId: age.id, descriptionUz: 'd', descriptionRu: 'd' },
  });
  await T(admin, 'PATCH', '/admin/training-categories/{id}', {
    ids: [tc.id],
    body: { titleUz: 'M2' },
    check: (d) => d.titleUz === 'M2',
  });
  await T(null, 'GET', '/training-categories', {
    query: `?ageCategoryId=${age.id}&includeCount=true`,
    check: (d) => JSON.stringify(d).includes('M2'),
  });
  await T(null, 'GET', '/training-categories/{id}', { ids: [tc.id], check: (d) => d.id === tc.id });
  const lesson = await T(admin, 'POST', '/admin/lessons', {
    body: { trainingCategoryId: tc.id, titleUz: 'Dars', titleRu: 'Урок', isFree: true },
  });
  const paid = await T(admin, 'POST', '/admin/lessons', {
    body: { trainingCategoryId: tc.id, titleUz: 'Pullik dars', titleRu: 'Урок', isFree: false },
  });
  await T(admin, 'POST', '/admin/lessons/{id}/blocks', {
    ids: [paid.id],
    body: { blockType: 'TEXT', contentUz: 'MAXFIY', contentRu: 'MAXFIY', sequenceOrder: 1 },
  });
  await T(admin, 'PATCH', '/admin/lessons/{id}', {
    ids: [lesson.id],
    body: { titleUz: 'Dars2' },
    check: (d) => d.titleUz === 'Dars2',
  });
  const bl = [];
  for (const n of [1, 2])
    bl.push(
      await T(admin, 'POST', '/admin/lessons/{id}/blocks', {
        ids: [lesson.id],
        body: { blockType: 'TEXT', contentUz: `b${n}`, contentRu: 'b', sequenceOrder: n },
      })
    );
  await T(admin, 'PATCH', '/admin/lessons/{id}/blocks/order', { ids: [lesson.id], body: { ids: [bl[1].id, bl[0].id] } });
  await T(admin, 'PATCH', '/admin/blocks/{id}', {
    ids: [bl[0].id],
    body: { contentUz: 'b1x' },
    check: (d) => d.contentUz === 'b1x',
  });
  await T(u.t, 'GET', '/lessons', {
    query: `?trainingCategoryId=${tc.id}&page=1&limit=10`,
    check: (d) => JSON.stringify(d).includes('Dars2') && !JSON.stringify(d).includes('MAXFIY'),
  });
  await T(u.t, 'GET', '/lessons/{id}', { ids: [lesson.id], check: (d) => /b2.*b1x/s.test(JSON.stringify(d)) });
  const closed = await send('GET', `/lessons/${paid.id}`, undefined, u.t);
  ok('a paid lesson keeps its content to itself', !closed.raw.includes('MAXFIY'), closed.d);
  await T(u.t, 'GET', '/me/lessons/progress', { want: 403 });

  // ── drills, boards, sessions, teams ──
  const drill = await T(admin, 'POST', '/admin/drills', {
    body: {
      titleUz: 'Mashq',
      titleRu: 'Упр',
      mediaType: 'VIDEO',
      videoUrl: 'https://v.invalid/MAXFIY.mp4',
      isFree: true,
      ageCategoryIds: [age.id],
      sourceId: `d-${run}`,
    },
  });
  await T(admin, 'PATCH', '/admin/drills/{id}', {
    ids: [drill.id],
    body: { titleUz: 'Mashq2' },
    check: (d) => d.titleUz === 'Mashq2',
  });
  await T(admin, 'GET', '/admin/drills', { query: '?search=Mashq2', check: (d) => JSON.stringify(d).includes('Mashq2') });
  await T(admin, 'GET', '/admin/drills/{id}', { ids: [drill.id], check: (d) => d.id === drill.id });
  await T(null, 'GET', '/drills', { query: `?ageCategoryId=${age.id}`, check: (d) => JSON.stringify(d).includes('Mashq2') });
  await T(null, 'GET', '/drills/{id}', { ids: [drill.id], check: (d) => d.id === drill.id });
  await T(u.t, 'POST', '/me/drills/{id}/favorite', { ids: [drill.id] });
  await T(u.t, 'GET', '/me/drills/favorites', { check: (d) => JSON.stringify(d).includes('Mashq2') });
  await T(u.t, 'DELETE', '/me/drills/{id}/favorite', { ids: [drill.id] });
  // each thing of a coach: made, listed, read, changed, closed to another coach, deleted
  const own = async (route, body, change, extra) => {
    const x = await T(u.t, 'POST', route, { body });
    await T(u.t, 'GET', route, { check: (d) => JSON.stringify(d).includes(`"id":${x.id}`) });
    await T(other.t, 'GET', route, { check: (d) => !JSON.stringify(d).includes(`"id":${x.id},`) });
    await T(u.t, 'GET', `${route}/{id}`, { ids: [x.id], check: (d) => d.id === x.id });
    await T(u.t, 'PATCH', `${route}/{id}`, {
      ids: [x.id],
      body: change,
      check: (d) => Object.entries(change).every(([k, v]) => d[k] === v),
    });
    for (const m of ['GET', 'PATCH', 'DELETE'])
      await T(other.t, m, `${route}/{id}`, { ids: [x.id], body: m === 'PATCH' ? change : undefined, want: 404 });
    if (extra) await extra(x);
    await T(u.t, 'DELETE', `${route}/{id}`, { ids: [x.id] });
    await T(u.t, 'GET', `${route}/{id}`, { ids: [x.id], want: 404 });
  };
  await own('/me/tactic-boards', { title: 'D', data: { players: [], steps: 1 } }, { title: 'D2' });
  await own(
    '/me/sessions',
    {
      title: 'S',
      scheduledDate: day,
      status: 'PLANNED',
      items: [{ phase: 'MAIN', drillId: drill.id, durationMin: 10, sequenceOrder: 1 }],
    },
    { title: 'S2' }
  );
  await T(u.t, 'GET', '/me/sessions', { query: `?status=PLANNED&from=${day}&to=${day}` });
  await own(
    '/me/season-plans',
    { title: 'P', startDate: day, blocks: [{ kind: 'PREP', weeks: 4, sequenceOrder: 1 }] },
    { title: 'P2' }
  );

  const plan = await T(admin, 'POST', '/admin/plans', {
    body: {
      titleUz: 'T',
      titleRu: 'T',
      descriptionUz: 'd',
      descriptionRu: 'd',
      durationDays: 30,
      discountType: 'NONE',
      basePrice: 1000,
    },
  });
  await T(u.t, 'POST', '/subscriptions/me/dev-activate/{planId}', { ids: [plan.id] });
  await T(u.t, 'GET', '/subscriptions/me', { check: (d) => JSON.stringify(d).includes(`"subscriptionsPlansId":${plan.id}`) });
  await T(u.t, 'GET', '/lessons/{id}', { ids: [paid.id], check: (d) => JSON.stringify(d).includes('MAXFIY') });
  await T(u.t, 'PATCH', '/me/lessons/{lessonId}/progress', { ids: [lesson.id], body: { lastBlockSequence: 1 } });
  await T(u.t, 'GET', '/me/lessons/{lessonId}/progress', { ids: [lesson.id], check: (d) => JSON.stringify(d).includes('1') });
  await T(u.t, 'GET', '/me/lessons/progress', { check: (d) => JSON.stringify(d).includes(String(lesson.id)) });

  await own('/me/teams', { name: 'J', players: [{ name: 'A', number: 1 }] }, { name: 'J2' }, async (team) => {
    const p = await T(u.t, 'POST', '/me/teams/{teamId}/players', {
      ids: [team.id],
      body: { name: 'Bola', number: 9, parentPhone: '+998901112233' },
    });
    await T(other.t, 'POST', '/me/teams/{teamId}/players', { ids: [team.id], body: { name: 'X' }, want: 404 });
    await T(u.t, 'PATCH', '/me/players/{id}', { ids: [p.id], body: { number: 10 }, check: (d) => d.number === 10 });
    await T(other.t, 'PATCH', '/me/players/{id}', { ids: [p.id], body: { number: 11 }, want: 404 });
    await T(u.t, 'PUT', '/me/teams/{teamId}/attendance', {
      ids: [team.id],
      body: { date: day, records: [{ playerId: p.id, present: false, why: 'ill' }] },
    });
    await T(u.t, 'GET', '/me/teams/{teamId}/attendance', {
      ids: [team.id],
      query: `?date=${day}`,
      check: (d) => JSON.stringify(d).includes('false'),
    });
    await T(u.t, 'GET', '/me/teams/{teamId}/attendance-log', { ids: [team.id], check: (d) => d[0].excused === 1 });
    await T(u.t, 'GET', '/me/players/{id}/attendance-summary', { ids: [p.id] });
    await T(u.t, 'PUT', '/me/players/{id}/evals', { ids: [p.id], body: { date: day, tests: {}, marks: {}, note: 'yaxshi' } });
    await T(u.t, 'GET', '/me/players/{id}/evals', { ids: [p.id], check: (d) => JSON.stringify(d).includes('yaxshi') });
    await T(u.t, 'GET', '/me/teams/{teamId}/evals', { ids: [team.id], check: (d) => JSON.stringify(d).includes('yaxshi') });
    for (const r of ['/me/players/{id}/evals', '/me/players/{id}/attendance-summary'])
      await T(other.t, 'GET', r, { ids: [p.id], want: 404 });
    await T(other.t, 'GET', '/me/teams/{teamId}/attendance-log', { ids: [team.id], want: 404 });

    // ── parents in Telegram ──
    const key = p.pfKey ?? `db-${p.id}`;
    const inv = await T(u.t, 'POST', '/me/parents/invite', { body: { player: key }, check: (d) => d.code });
    await T(other.t, 'POST', '/me/parents/invite', { body: { player: key }, want: 403 });
    const mother = { id: Number(`81${run}`), first_name: 'Ona' };
    await T(null, 'POST', '/parent/page', {
      body: { initData: telegram(mother), code: inv.code },
      check: (d) => d.invite.child === 'Bola',
    });
    await T(null, 'POST', '/parent/accept', {
      body: { initData: telegram(mother), code: inv.code, lang: 'uz' },
      check: (d) => d.canWrite,
    });
    await T(null, 'POST', '/parent/accept', {
      body: { initData: telegram({ id: 888403, first_name: 'Ota' }), code: inv.code, lang: 'ru' },
      check: (d) => !d.canWrite,
    });
    await T(null, 'POST', '/parent/accept', {
      body: { initData: telegram({ id: 888003, first_name: 'Uchinchi' }), code: inv.code, lang: 'uz' },
      want: 409,
    });
    const msg = { type: 'fee', ref: day.slice(0, 7), items: [{ player: key, sum: 50000 }] };
    await T(u.t, 'POST', '/me/parents/send', { body: { ...msg, dry: true }, check: (d) => d[0].parents === 2 && d[0].text });
    await T(u.t, 'POST', '/me/parents/send', { body: msg, check: (d) => d.sent === 1 && d.blocked === 1 });
    ok(
      'the parent got the text',
      (await outbox('telegram')).some((m) => m.chat === String(mother.id) && m.text.includes('Bola'))
    );
    const parents = await T(u.t, 'GET', '/me/parents', { check: (d) => d[0].parents.length === 2 });
    const [a, b] = parents[0].parents;
    await T(null, 'POST', '/parent/leave', { body: { initData: telegram({ id: 1, first_name: 'X' }), id: a.id }, want: 404 });
    await T(null, 'POST', '/parent/leave', { body: { initData: telegram(mother), id: a.id } });
    await T(other.t, 'DELETE', '/me/parents/{id}', { ids: [b.id], want: 404 });
    await T(u.t, 'DELETE', '/me/parents/{id}', { ids: [b.id] });
    await T(u.t, 'DELETE', '/me/players/{id}', { ids: [p.id] });
  });
  await T(u.t, 'POST', '/me/telegram/send-file', {
    body: file('file', PDF, 'application/pdf', { name: 'k.pdf', fields: { caption: 'Reja' } }),
    check: (d) => d.sent,
  });
  ok(
    'the file went to the coach',
    (await outbox('telegram')).some((m) => m.chat === String(tg2) && m.file === 'k.pdf')
  );
  await T(other.t, 'POST', '/me/telegram/send-file', { body: file('file', PDF, 'application/pdf'), want: 409 });

  // ── Murabbiy ──
  await T(u.t, 'POST', '/me/murabbiy/push', {
    body: {
      rows: [
        { kind: 'groups', id: 'U12', deleted: false, data: { id: 'U12' } },
        { kind: 'players', id: 'pl1', deleted: false, data: { id: 'pl1', name: 'Sinov', group: 'U12' } },
      ],
    },
  });
  await T(u.t, 'GET', '/me/murabbiy/snapshot', { check: (d) => JSON.stringify(d).includes('Sinov') });
  await T(other.t, 'GET', '/me/murabbiy/snapshot', { check: (d) => !JSON.stringify(d).includes('Sinov') });
  await T(u.t, 'GET', '/me/murabbiy/summary');
  await T(u.t, 'GET', '/me/academy/status');
  const academy = await send('GET', '/me/academy/members', undefined, u.t);
  await T(u.t, 'GET', '/me/academy/members', { want: academy.s });
  await T(u.t, 'PUT', '/me/academy/members', { body: { emails: [other.email] }, want: academy.s < 300 ? 200 : academy.s });
  ok('academy answers, or says the plan has none', [200, 403].includes(academy.s), academy);

  // ── Bilim, ready plans ──
  const both = (...k) =>
    Object.fromEntries(
      k.flatMap((x) => [
        [`${x}Uz`, x],
        [`${x}Ru`, x],
      ])
    );
  const parts = {
    sources: [{ key: `src-${run}`, title: 'S', author: 'A' }, { title: 'S2' }],
    tips: [{ category: 'game', sourceKey: `src-${run}`, ...both('title', 'body') }, { titleUz: 'T2' }],
    stages: [{ ages: 'U9', data: {}, ...both('title', 'goal') }, { titleUz: 'T2' }],
    principles: [{ ...both('title', 'idea') }, { titleUz: 'T2' }],
  };
  const made = {};
  for (const [k, [body, change]] of Object.entries(parts)) {
    made[k] = await T(admin, 'POST', `/admin/bilim/${k}`, { body });
    await T(admin, 'PATCH', `/admin/bilim/${k}/{id}`, { ids: [made[k].id], body: change });
  }
  await T(admin, 'GET', '/admin/bilim', { check: (d) => JSON.stringify(d).includes('T2') });
  await T(null, 'GET', '/bilim', { check: (d) => JSON.stringify(d).includes('T2') });
  for (const k of ['tips', 'stages', 'principles', 'sources'])
    await T(admin, 'DELETE', `/admin/bilim/${k}/{id}`, { ids: [made[k].id] });
  for (const kind of ['plan-templates', 'season-programs']) {
    const title = { uz: 'T', ru: 'T' };
    const data =
      kind === 'plan-templates'
        ? { title, phases: { warm: [], main: [`d-${run}`], cool: [] } }
        : { title, startMonth: 8, units: [{ id: 'a', kind: 'prep', title, weeks: 4 }] };
    const x = await T(admin, 'POST', '/admin/{type}', {
      ids: [kind],
      body: { key: `k-${kind}`, ages: 'U9', data, isFree: true },
    });
    await T(admin, 'PATCH', '/admin/{type}/{id}', { ids: [kind, x.id], body: { ages: 'U10' }, check: (d) => d.ages === 'U10' });
    await T(admin, 'GET', '/admin/{type}', { ids: [kind], check: (d) => d.some((y) => y.id === x.id) });
    await T(null, 'GET', `/${kind}`, { check: (d) => JSON.stringify(d).includes(`k-${kind}`) });
    await T(admin, 'DELETE', '/admin/{type}/{id}', { ids: [kind, x.id] });
  }

  // ── AI chat ──
  const chat = await T(u.t, 'POST', '/ai/chats', { body: { title: 'Suhbat' } });
  await T(u.t, 'GET', '/ai/chats', { query: '?page=1&limit=5', check: (d) => JSON.stringify(d).includes('Suhbat') });
  await T(u.t, 'POST', '/ai/chats/{id}/messages', {
    ids: [chat.id],
    body: file('images', PNG, 'image/png', { fields: { text: 'Salom' } }),
    check: (d) => d.assistantMessage.messageText === 'Murabbiy javobi',
  });
  await T(u.t, 'GET', '/ai/chats/{id}', {
    ids: [chat.id],
    check: (d) => d.messages.length === 2 && d.messages[0].images.length === 1,
  });
  await T(other.t, 'GET', '/ai/chats/{id}', { ids: [chat.id], want: 404 });
  await T(other.t, 'DELETE', '/ai/chats/{id}', { ids: [chat.id], want: 404 });
  await T(u.t, 'DELETE', '/ai/chats/{id}', { ids: [chat.id] });

  // ── notifications and push ──
  const device = await T(u.t, 'POST', '/devices', { body: { fcmToken: 'live-token', deviceType: 'ANDROID' } });
  await T(u.t, 'POST', '/devices', { body: { fcmToken: 'dead-token', deviceType: 'IOS' } });
  const note = { ...both('title', 'message'), type: 'SYSTEM' };
  await T(admin, 'POST', '/admin/notifications/send-user', { body: { ...note, userId: u.id } });
  await T(admin, 'POST', '/admin/notifications/send-many', { body: { ...note, userIds: [u.id, other.id] } });
  await T(admin, 'POST', '/admin/notifications/broadcast', { body: note });
  await pause(1500);
  ok(
    'the push reached the phone',
    (await outbox('push')).some((m) => m.tokens.includes('live-token')),
    await outbox('push')
  );
  const left = await db.userDevice.findMany({ where: { userId: u.id } });
  ok('a dead device is forgotten, a live one stays', left.length === 1 && left[0].fcmToken === 'live-token', left);
  const list = await T(u.t, 'GET', '/notifications', {
    query: '?page=1&limit=10&isRead=false',
    check: (d) => JSON.stringify(d).match(/"id"/g).length >= 3,
  });
  const first = (Array.isArray(list) ? list : (list.items ?? list.data))[0];
  await T(other.t, 'PATCH', '/notifications/{id}/read', { ids: [first.id], want: 404 });
  await T(u.t, 'PATCH', '/notifications/{id}/read', { ids: [first.id] });
  await T(u.t, 'PATCH', '/notifications/read-all');
  ok('all read', (await db.notification.count({ where: { userId: u.id, isRead: false } })) === 0);
  await T(other.t, 'DELETE', '/devices/{id}', { ids: [device.id], want: 404 });
  await T(u.t, 'DELETE', '/devices/{id}', { ids: [device.id] });

  // ── plans, cards, payments (charging itself is in payments.js) ──
  await T(admin, 'PATCH', '/admin/plans/{id}', {
    ids: [plan.id],
    body: { titleUz: 'Tarif2' },
    check: (d) => d.titleUz === 'Tarif2',
  });
  await T(admin, 'GET', '/admin/plans', { check: (d) => JSON.stringify(d).includes('Tarif2') });
  await T(null, 'GET', '/plans', { check: (d) => JSON.stringify(d).includes('Tarif2') });
  await T(null, 'GET', '/plans/{id}', { ids: [plan.id], check: (d) => d.id === plan.id });
  const card = await T(other.t, 'POST', '/cards/init', { body: { cardNumber: '8600123412341234', expireDate: '1230' } });
  const cardId = card.cardId ?? card.id;
  await T(other.t, 'POST', '/cards/verify', { body: { cardId, smsCode: '00000' }, want: 400 });
  await T(u.t, 'POST', '/cards/verify', { body: { cardId, smsCode: '12345' }, want: 403 });
  await T(other.t, 'POST', '/cards/verify', { body: { cardId, smsCode: '12345' } });
  await T(other.t, 'GET', '/cards', {
    check: (d) => d.length === 1 && !JSON.stringify(d).includes('token') && !JSON.stringify(d).includes('12341234'),
  });
  await T(other.t, 'POST', '/subscriptions/me', { body: { planId: plan.id, cardId, autoPay: true } });
  await T(other.t, 'PATCH', '/subscriptions/me/auto-pay', { body: { enabled: false }, check: (d) => d.autoPay === false });
  await T(other.t, 'GET', '/wallet/transactions', {
    query: '?page=1&limit=5',
    check: (d) => JSON.stringify(d).includes('SUCCESS'),
  });
  const paidBy = await T(other.t, 'GET', '/wallet/transactions');
  await T(u.t, 'GET', '/wallet/transactions', { check: (d) => !d.some((x) => paidBy.some((y) => y.id === x.id)) });
  const wait = await db.walletTransaction.create({ data: { userId: other.id, amount: 1000, status: 'PENDING' } });
  await T(other.t, 'POST', '/wallet/transactions/{id}/confirm', { ids: [wait.id], body: { status: 'SUCCESS' }, want: 403 });
  await T(admin, 'POST', '/wallet/transactions/{id}/confirm', {
    ids: [wait.id],
    body: { status: 'FAILED', errorMessage: 'sinov' },
  });
  ok('the admin closed the payment', (await db.walletTransaction.findUnique({ where: { id: wait.id } })).status === 'FAILED');
  await T(u.t, 'DELETE', '/cards/{id}', { ids: [cardId], want: 403 });
  await T(other.t, 'DELETE', '/cards/{id}', { ids: [cardId] });

  // ── masterclasses ──
  const mc = await T(admin, 'POST', '/admin/masterclass-categories', { body: { ...both('title', 'description') } });
  await T(admin, 'PATCH', '/admin/masterclass-categories/{id}', {
    ids: [mc.id],
    body: { titleUz: 'MK2' },
    check: (d) => d.titleUz === 'MK2',
  });
  await T(null, 'GET', '/masterclass-categories', {
    query: '?search=MK2&includeCount=true',
    check: (d) => JSON.stringify(d).includes('MK2'),
  });
  await T(null, 'GET', '/masterclass-categories/{id}', { ids: [mc.id], check: (d) => d.id === mc.id });
  const m = await T(admin, 'POST', '/admin/masterclasses', {
    body: { masterclassCategoryId: mc.id, titleUz: 'M', titleRu: 'M' },
  });
  await T(admin, 'PATCH', '/admin/masterclasses/{id}', {
    ids: [m.id],
    body: { titleUz: 'MM2' },
    check: (d) => d.titleUz === 'MM2',
  });
  const mb = [];
  for (const n of [1, 2])
    mb.push(
      await T(admin, 'POST', '/admin/masterclasses/{id}/blocks', {
        ids: [m.id],
        body: { blockType: 'TEXT', contentUz: `m${n}`, contentRu: 'm', sequenceOrder: n },
      })
    );
  await T(admin, 'PATCH', '/admin/masterclasses/{id}/blocks/order', { ids: [m.id], body: { ids: [mb[1].id, mb[0].id] } });
  await T(admin, 'PATCH', '/admin/masterclass-blocks/{id}', {
    ids: [mb[0].id],
    body: { contentUz: 'm1x' },
    check: (d) => d.contentUz === 'm1x',
  });
  await T(null, 'GET', '/masterclasses', {
    query: `?masterclassCategoryId=${mc.id}`,
    check: (d) => JSON.stringify(d).includes('MM2'),
  });
  await T(null, 'GET', '/masterclasses/{id}', { ids: [m.id], check: (d) => /m2.*m1x/s.test(JSON.stringify(d)) });

  // ── legal ──
  const law = await T(admin, 'POST', '/admin/legal/documents', {
    body: { type: 'REQUISITES', ...both('title', 'content'), isActive: true },
  });
  await T(admin, 'PATCH', '/admin/legal/documents/{id}', {
    ids: [law.id],
    body: { titleUz: 'Hujjat2' },
    check: (d) => d.titleUz === 'Hujjat2',
  });
  await T(admin, 'GET', '/admin/legal/documents', {
    query: '?type=REQUISITES&page=1&limit=5',
    check: (d) => JSON.stringify(d).includes('Hujjat2'),
  });
  await T(null, 'GET', '/legal/documents', { check: (d) => JSON.stringify(d).includes('Hujjat2') });
  await T(null, 'GET', '/legal/documents/{type}', { ids: ['REQUISITES'], check: (d) => d.id === law.id });
  await T(u.t, 'GET', '/me/consents/pending');
  await T(u.t, 'POST', '/me/consents', { body: { documentIds: [law.id] } });
  await T(u.t, 'GET', '/me/consents', { check: (d) => JSON.stringify(d).includes(String(law.id)) });
  const draft = await T(admin, 'POST', '/admin/legal/documents', {
    body: { type: 'REQUISITES', ...both('title', 'content'), isActive: false },
  });
  await T(admin, 'DELETE', '/admin/legal/documents/{id}', { ids: [draft.id] });

  // ── numbers, log, health ──
  for (const r of ['overview', 'subscriptions-by-plan', 'notifications-summary']) await T(admin, 'GET', `/admin/stats/${r}`);
  for (const r of ['revenue', 'users-growth'])
    await T(admin, 'GET', `/admin/stats/${r}`, { query: `?from=${day}&to=${day}`, check: (d) => d.length === 1 });
  for (const r of ['top-lessons', 'top-books'])
    await T(admin, 'GET', `/admin/stats/${r}`, { query: '?limit=3', check: (d) => d.length > 0 && d.length <= 3 });
  await T(admin, 'GET', '/admin/audit-logs', { query: '?page=1&limit=5', check: (d) => JSON.stringify(d).includes('/admin/') });
  await T(null, 'GET', '/health');

  // ── deleting, in use and not ──
  await T(admin, 'DELETE', '/admin/training-categories/{id}', { ids: [tc.id], want: 409 });
  await T(admin, 'DELETE', '/admin/blocks/{id}', { ids: [bl[0].id] });
  for (const x of [lesson, paid]) await T(admin, 'DELETE', '/admin/lessons/{id}', { ids: [x.id] });
  await T(admin, 'DELETE', '/admin/drills/{id}', { ids: [drill.id] });
  await T(admin, 'DELETE', '/admin/training-categories/{id}', { ids: [tc.id] });
  await T(admin, 'DELETE', '/admin/age-categories/{id}', { ids: [age.id] });
  await T(admin, 'DELETE', '/admin/masterclass-blocks/{id}', { ids: [mb[0].id] });
  await T(admin, 'DELETE', '/admin/masterclasses/{id}', { ids: [m.id] });
  await T(admin, 'DELETE', '/admin/masterclass-categories/{id}', { ids: [mc.id] });
  await T(admin, 'DELETE', '/admin/book-categories/{id}', { ids: [cat.id], want: 409 });
  await T(admin, 'DELETE', '/admin/books/{id}', { ids: [book.id], want: 409 }); // bought: archived instead
  ok('a bought book is archived', (await db.book.findUnique({ where: { id: book.id } })).isActive === false);
  const unsold = await T(admin, 'POST', '/admin/books', { body: bookBody });
  await T(admin, 'DELETE', '/admin/books/{id}', { ids: [unsold.id] });
  await T(u.t, 'GET', '/me/books/{bookId}/read', { ids: [book.id] }); // still open for its owner
  const empty = await T(admin, 'POST', '/admin/book-categories', {
    body: { titleUz: 'B', titleRu: 'B', categoryType: 'KONSPEKT' },
  });
  await T(admin, 'DELETE', '/admin/book-categories/{id}', { ids: [empty.id] });
  const spare = await T(admin, 'POST', '/admin/plans', {
    body: {
      titleUz: 'T',
      titleRu: 'T',
      descriptionUz: 'd',
      descriptionRu: 'd',
      durationDays: 3,
      discountType: 'NONE',
      basePrice: 5,
    },
  });
  await T(admin, 'DELETE', '/admin/plans/{id}', { ids: [spare.id] });
  await T(u.t, 'POST', '/auth/logout');
  return { user: other.t, admin };
}

/** Wrong ids, bodies and queries on every route, without a token, as a user and as an admin. */
async function badCalls(docs, { user, admin }) {
  const schemas = docs.components.schemas;
  const wrong = [];
  let calls = 0;
  const hit = async (why, method, path, body, token, fits) => {
    calls++;
    const r = await send(method, path, body, token);
    if (r.s >= 500 || (fits && !fits(r.s))) wrong.push(`${why}: ${method} ${path.slice(0, 120)} -> ${r.s}`);
  };
  const jobs = Object.entries(docs.paths).flatMap(([full, ops]) =>
    Object.entries(ops).map(([m, op]) => async () => {
      const route = full.replace('/v1', '');
      const method = m.toUpperCase();
      const at = (id) => route.replace('{type}', 'plan-templates').replace(/\{\w+\}/g, id);
      const body = ['POST', 'PUT', 'PATCH'].includes(method) ? {} : undefined;
      const isAdmin = (route.startsWith('/admin/') && !/^\/admin\/(login|google)$/.test(route)) || route.endsWith('/confirm');
      const isOwn = /\/me(\/|$)|^\/(cards|wallet|notifications|devices|ai)(\/|$)/.test(route);
      if (isAdmin || isOwn) await hit('no token', method, at('99999999'), body, null, (s) => s === 401);
      if (isAdmin) await hit('not an admin', method, at('99999999'), body, user, (s) => s === 403);
      if (route === '/auth/logout' || route === '/users/me/avatar') return;
      const token = isAdmin ? admin : user;
      if (route.includes('{'))
        for (const id of ['99999999', 'abc', '-1', '0', '2147483648', '9'.repeat(20), '%27%3B--', '1.5', '%00'])
          await hit('id', method, at(id), body, token);
      const query = (op.parameters ?? []).filter((p) => p.in === 'query').map((p) => p.name);
      if (method === 'GET')
        for (const q of query)
          for (const v of [
            '=-1',
            '=0',
            '=abc',
            '=999999999999',
            '=%00',
            '=%27',
            '=2026-13-45',
            `=${'x'.repeat(300)}`,
            '[a]=1',
            `=1&${q}=2`,
          ])
            await hit('query', method, `${at('1')}?${q}${v}`, undefined, token);
      if (!body) return;
      const ref = op.requestBody?.content?.['application/json']?.schema?.$ref?.split('/').pop();
      const keys = Object.keys(schemas[ref]?.properties ?? {});
      for (const v of ['x', 1e15, null, { a: 1 }, [1], -1, 'я'.repeat(20000), 'a\u0000b'])
        await hit(`body ${String(v).slice(0, 5)}`, method, at('99999999'), Object.fromEntries(keys.map((k) => [k, v])), token);
      await hit('body []', method, at('99999999'), [1], token);
    })
  );
  let i = 0;
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      while (i < jobs.length) await jobs[i++]();
    })
  );
  ok(`${calls} bad calls: nothing opened, no answer 500`, !wrong.length, wrong.slice(0, 20));
}

(async () => {
  const tokens = await goodCalls();
  const docs = await (await fetch(`${HOST}/docs-json`)).json();
  const all = Object.entries(docs.paths).flatMap(([p, ops]) =>
    Object.keys(ops).map((m) => `${m.toUpperCase()} ${p.replace('/v1', '')}`)
  );
  const missed = all.filter((r) => !seen.has(r));
  ok(`all ${all.length} routes were called`, !missed.length, missed);
  await badCalls(docs, tokens);
  click.close();
  await db.$disconnect();
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
