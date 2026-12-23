// Murabbiy sync: nothing is lost or doubled when several devices send at once.
// Started by run.js, never by hand: it needs the test database and the API next to it.
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
if (!/football_live_test/.test(process.env.DATABASE_URL)) throw 'db';
const B = 'http://localhost:4999/v1';
let bad = 0,
  n = 0;
const ok = (t, y, x) => {
  n++;
  if (!y) bad++;
  console.log(y ? 'OK  ' : 'XATO', t, y ? '' : JSON.stringify(x));
};
const login = async (e) => {
  const r = await (
    await fetch(B + '/auth/email/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: e, password: 'User123!' }),
    })
  ).json();
  return r.data;
};
(async () => {
  for (const m of ['team', 'trainingSession', 'tacticBoard']) await db[m].deleteMany();
  const a = await login('sardor@test.uz'),
    uid = a.user.id;
  const q = async (m, p, b, t = a.accessToken) => {
    const r = await fetch(B + p, {
      method: m,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t },
      body: b && JSON.stringify(b),
    });
    return { s: r.status, d: await r.json().catch(() => null) };
  };
  const push = async (...rows) =>
    await q('POST', '/me/murabbiy/push', {
      rows: rows.map(([kind, data, o]) => ({ kind, id: o?.id ?? data.id ?? data, data, deleted: false, ...o })),
    });
  const snap = async () => (await q('GET', '/me/murabbiy/snapshot')).d.data;
  const find = async (k, id) => (await snap()).find((r) => r.kind === k && r.id === id);
  const pl = (id, x = {}) => ({ id, name: 'O ' + id, num: 1, pos: 'MF', group: 'G1', ...x }),
    D = '2026-12-20';
  let r = await push();
  ok("bo'sh push server vaqtini beradi", r.s === 200 && Math.abs(r.d.data.at - Date.now()) < 3000, r);
  // M6
  const same = await Promise.all(Array.from({ length: 6 }, () => push(['players', pl('dup')])));
  ok(
    '6 ta bir vaqtdagi push: hammasi 200',
    same.every((x) => x.s === 200),
    same.map((x) => x.s)
  );
  ok(
    "M6: bitta o'yinchi, bitta guruh",
    (await db.player.count({ where: { pfKey: 'dup' } })) === 1 &&
      (await db.team.count({ where: { userId: uid, name: 'G1' } })) === 1
  );
  // M2
  const ses = (att, x = {}) => ({
    id: 's1',
    date: D,
    time: '10:00',
    group: 'G1',
    goal: 'g',
    phases: { warm: [], main: [], cool: [] },
    att,
    ...x,
  });
  await push(['players', pl('p1')], ['players', pl('p2')], ['sessions', ses({ p1: true, p2: false }, { attWhy: { p2: 'ill' } })]);
  await push(['sessions', ses({ p1: true })]);
  ok("eski ilova: yo'q belgi o'chirilmaydi", (await find('sessions', 's1')).data.att.p2 === false);
  await push(['sessions', { ...ses({}), id: 's2', time: '12:00' }]);
  ok("o'sha kunda ikkinchi mashg'ulot belgilarni o'chirmaydi", Object.keys((await find('sessions', 's1')).data.att).length === 2);
  await push(['sessions', ses({ p1: true }, { attDel: ['p2'] })]);
  const s1 = (await find('sessions', 's1')).data;
  ok('M2: olingan belgi qaytmaydi', s1.att.p1 === true && !('p2' in s1.att) && !('attDel' in s1), s1);
  // M16
  const e1 = (x) => ({ id: 'p1_' + D, pid: 'p1', date: D, ...x });
  await push(['evals', e1({ tests: { s10: 1.9 } }), { base: 0 }]);
  const v1 = (await find('evals', 'p1_' + D)).updated_at;
  await push(['evals', e1({ marks: { tech: 4 }, note: 'izoh' }), { base: 0 }]);
  let e = await find('evals', 'p1_' + D);
  ok('M16: ikki qurilmadagi baho birlashdi', e.data.tests.s10 === 1.9 && e.data.marks.tech === 4 && e.data.note === 'izoh', e);
  await push(['evals', e1({ marks: { tech: 5 } }), { base: e.updated_at }]);
  e = await find('evals', 'p1_' + D);
  ok("versiyani ko'rgan qurilma qiymatni o'chira oladi", !e.data.tests && e.data.marks.tech === 5, e);
  await push(['evals', e1({ tests: { s10: 2 } })]);
  e = await find('evals', 'p1_' + D);
  ok("eski ilova (base yo'q): avvalgidek almashtiradi", e.data.tests.s10 === 2 && !e.data.marks, e);
  // M7, M8
  r = await push(
    ['players', { ...pl('noname'), name: '' }],
    ['customDrills', { id: 'big', name: { uz: 'b', ru: 'b' }, x: 'y'.repeat(400001) }],
    ['players', pl('good')]
  );
  ok(
    'M7: rad etilganlar aytildi, qolgani saqlandi',
    r.d.data.rejected.map((x) => x.id).join() === 'noname,big' && !!(await find('players', 'good')),
    r.d
  );
  const L = 'N'.repeat(80);
  r = await push(['groups', L], ['players', pl('long', { group: L })]);
  ok(
    "M8: 80 harfli guruh sinxronni to'xtatmaydi",
    r.s === 200 && (await find('players', 'long')).data.group === L && !!(await find('groups', L)),
    r.d
  );
  r = await push(['groups', 'Z'.repeat(300)], ['players', pl('good2')]);
  ok(
    'juda uzun guruh faqat ozi rad etiladi',
    r.s === 200 && r.d.data.rejected.length === 1 && !!(await find('players', 'good2')),
    r.d
  );
  r = await push(['players', pl('num', { num: 9e12 })]);
  ok('katta raqam butun pushni yiqitmaydi', r.s === 200, r);
  // M14
  const P1 = await db.player.findFirst({ where: { pfKey: 'p1' } });
  await db.parentLink.create({ data: { playerId: P1.id, telegramId: '77', lang: 'uz' } });
  const before = (await q('GET', '/me/murabbiy/summary')).d.data.players;
  await push(['players', null, { id: 'p1', deleted: true }], ['evals', null, { id: 'p1_' + D, deleted: true }]);
  ok(
    "M14: o'yinchi ekrandan yo'qoldi",
    !(await find('players', 'p1')) &&
      !(await find('evals', 'p1_' + D)) &&
      !('p1' in (await find('sessions', 's1')).data.att) &&
      (await q('GET', '/me/murabbiy/summary')).d.data.players === before - 1
  );
  ok(
    'M14: davomat va baholar bazada',
    (await db.attendance.count({ where: { playerId: P1.id } })) === 1 &&
      (await db.playerEval.count({ where: { playerId: P1.id } })) === 1
  );
  ok("o'chirilgan o'yinchining ota-onasi uzildi", (await db.parentLink.count({ where: { playerId: P1.id } })) === 0);
  r = await push(['evals', e1({ tests: { s10: 3 } })]);
  ok("o'chirilgan o'yinchiga baho: xato emas", r.s === 200 && r.d.data.rejected.length === 0, r.d);
  await push(['players', pl('p1', { name: 'Qaytdi' })]);
  ok(
    'boshqa qurilmada tahrirlansa tarixi bilan qaytadi',
    (await find('players', 'p1')).data.name === 'Qaytdi' &&
      (await find('evals', 'p1_' + D))?.data.tests.s10 === 2 &&
      (await db.player.count({ where: { pfKey: 'p1' } })) === 1
  );
  // REST (mobil)
  const T = (await q('GET', '/me/teams')).d.data.find((t) => t.name === 'G1');
  const TT = (await q('GET', '/me/teams/' + T.id)).d.data;
  ok('REST: soni mos', T._count.players === TT.players.length && TT.players.length > 2, [T, TT.players.length]);
  const p2 = TT.players.find((p) => p.pfKey === 'p2');
  r = await q('DELETE', '/me/players/' + p2.id);
  ok("REST: o'yinchini o'chirish javobi avvalgidek", r.s === 204, r);
  r = await q('DELETE', '/me/players/' + p2.id);
  ok('ikkinchi marta 404', r.s === 404, r.s);
  const ts = (await q('GET', '/me/sessions')).d.data;
  const sid = ts.find?.((x) => x.team?.name === 'G1')?.id;
  r = await q('DELETE', '/me/teams/' + T.id);
  ok("REST: guruhni o'chirish", r.s === 204, r);
  ok(
    "guruh ro'yxatda yo'q, ochilmaydi",
    !(await q('GET', '/me/teams')).d.data.some((t) => t.id === T.id) &&
      (await q('GET', '/me/teams/' + T.id)).s === 404 &&
      !(await find('groups', 'G1')) &&
      !(await find('players', 'p1'))
  );
  ok('guruh davomati bazada', (await db.attendance.count({ where: { teamId: T.id } })) > 0);
  const x = (await q('GET', '/me/sessions/' + sid)).d.data;
  ok("mashg'ulot qoldi, guruhsiz", sid && x.team === null && x.teamId === null, [sid, x]);
  ok('snapshotda ham', (await find('sessions', 's1')).data.group === undefined);
  await push(['players', pl('new1')]);
  const T2 = (await q('GET', '/me/teams')).d.data.find((t) => t.name === 'G1');
  ok("shu nomli guruh yangidan ochiladi, eski o'yinchilarsiz", T2 && T2.id !== T.id && T2._count.players === 1, T2);
  const b = await login('javohir@test.uz');
  r = await q('POST', '/me/murabbiy/push', { rows: [{ kind: 'players', id: 'new1', deleted: true }] }, b.accessToken);
  ok("boshqa murabbiy o'chira olmaydi", !!(await find('players', 'new1')));
  // murabbiyning o'z testi
  const own = { id: 'ot1', name: '20 m', area: 'tech', unit: 's', better: 'low' };
  r = await push(['ownTests', { ...own, hack: 1 }], ['ownTests', { ...own, id: 'ot2', unit: 'kg' }]);
  ok("o'z testi saqlanadi, noto'g'risi qaytariladi", r.d.data.applied === 1 && r.d.data.rejected[0]?.id === 'ot2', r.d);
  ok("o'z testi snapshotda, ortiqcha maydonsiz", JSON.stringify(Object.entries((await find('ownTests', 'ot1')).data).sort()) === JSON.stringify(Object.entries(own).sort()));
  await push(['ownTests', { ...own, name: '30 m', hidden: true }]);
  ok("o'z testi o'zgaradi", (await db.coachTest.count()) === 1 && (await find('ownTests', 'ot1')).data.hidden === true);
  await q('POST', '/me/murabbiy/push', { rows: [{ kind: 'ownTests', id: 'ot1', deleted: true }, { kind: 'ownTests', id: 'ot1', data: { ...own, name: 'Begona' }, deleted: false }] }, b.accessToken);
  ok("boshqa murabbiy o'z testimga tega olmaydi", (await find('ownTests', 'ot1')).data.name === '30 m');
  await push(['ownTests', own, { deleted: true }]);
  ok("o'z testi o'chadi", !(await find('ownTests', 'ot1')));
  console.log(`JAMI ${n}, XATO ${bad}`);
  await db.$disconnect();
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
