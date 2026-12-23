import { asDbId, day, ledgerData, matchData, numMap, ownTestData, photo, withAccount } from './murabbiy-sync.service';

describe('murabbiy-sync sanitizers (browser data is untrusted)', () => {
  it('photo accepts only small image data URLs', () => {
    expect(photo('data:image/jpeg;base64,AAAA')).toBe('data:image/jpeg;base64,AAAA');
    expect(photo('javascript:alert(1)')).toBeNull();
    expect(photo('data:text/html;base64,AAAA')).toBeNull();
    expect(photo('data:image/png;base64,' + 'A'.repeat(400_000))).toBeNull();
  });
  it('day parses YYYY-MM-DD as a UTC date only', () => {
    expect(day('2026-12-20')?.toISOString()).toBe('2026-12-20T00:00:00.000Z');
    expect(day('2026-13-40')).toBeNull();
    expect(day('20/12/2026')).toBeNull();
  });
  it('numMap keeps finite numbers only', () => {
    expect(numMap({ s10: 2.1, bad: 'x', nan: NaN })).toEqual({ s10: 2.1 });
    expect(numMap([1, 2])).toBeNull();
  });
  it('withAccount fills the name and photo from the account only where the coach has none', () => {
    const u = { firstName: ' Aziz ', lastName: 'Karimov', avatarUrl: 'https://x.test/a.jpg' };
    expect(withAccount(undefined, u)).toEqual({ name: 'Aziz Karimov', photo: 'https://x.test/a.jpg' });
    expect(withAccount({ name: 'Ali', photo: 'data:image/png;base64,AAAA' }, u)).toEqual({ name: 'Ali', photo: 'data:image/png;base64,AAAA' });
    expect(withAccount({ club: 'A', photo: null }, u)).toEqual({ club: 'A', name: 'Aziz Karimov' });
    expect(withAccount({}, { firstName: null, lastName: ' ', avatarUrl: 'javascript:alert(1)' })).toEqual({});
    expect(withAccount(undefined, null)).toEqual({});
  });
  it('matchData keeps a real match unchanged and drops everything unknown or out of range', () => {
    const m = {
      time: '16:00', rival: 'Bunyodkor', home: false, kind: 'league', size: 8, periods: 2, len: 25, formation: '2-3-1',
      lineup: ['a1', null, 'db-5'], events: [{ id: 'e1', t: 'goal', m: 12, p: 'a1', a: 'db-5' }, { id: 'e2', t: 'against', m: 0 }],
      clock: { p: 1, sec: 0 }, done: true, end: 50, us: 0, mins: { a1: 40 }, marks: { a1: 4 }, notes: 'ok',
    };
    expect(matchData(m)).toEqual(m);
    const bad = matchData({
      rival: 5, size: 99, periods: 1000, len: -1, formation: '<b>', lineup: ['<x>', {}], hack: 1,
      events: [{ id: 'e', t: 'boom', m: 1 }, { id: 'e', t: 'goal', m: 9999 }, null], marks: { a: 6, b: 3 }, mins: { '<i>': 5 },
    });
    expect(bad).toEqual({
      home: true, kind: 'friendly', size: 11, periods: 2, len: 45, lineup: [null, null], events: [], marks: { b: 3 }, mins: {},
    });
  });
  it('ledgerData keeps fees and payments and refuses anything else', () => {
    const fee = { t: 'fee', from: '2026-12', sum: 300000, group: 'U12' };
    const pay = { t: 'pay', month: '2026-12', player: 'a1', group: 'U12', sum: 150000, date: '2026-12-05', how: 'click' };
    expect(ledgerData({ ...fee, hack: 1 })).toEqual(fee);
    expect(ledgerData({ t: 'fee', from: '2026-12', sum: 0, player: 'a1' })).toEqual({ t: 'fee', from: '2026-12', sum: 0, player: 'a1' });
    expect(ledgerData({ t: 'fee', from: '2027-01', player: 'a1' })).toEqual({ t: 'fee', from: '2027-01', player: 'a1' });
    expect(ledgerData({ ...pay, id: 'x' })).toEqual(pay);
    for (const bad of [null, {}, { ...fee, from: '2026-13' }, { ...fee, sum: -1 }, { ...fee, sum: undefined }, { ...pay, sum: 0 }, { ...pay, sum: 1e12 }, { ...pay, player: '<b>' }])
      expect(ledgerData(bad as any)).toBeNull();
  });
  it('ownTestData keeps a coach\'s own test and refuses anything else', () => {
    const x = { name: '20 m', area: 'tech', unit: 's', better: 'low', how: '2 urinish', hidden: true };
    expect(ownTestData({ ...x, name: ' 20 m ', hack: 1 })).toEqual(x);
    expect(ownTestData({ ...x, how: '', hidden: 'yes' })).toEqual({ name: '20 m', area: 'tech', unit: 's', better: 'low' });
    for (const bad of [null, {}, { ...x, name: ' ' }, { ...x, unit: 'kg' }, { ...x, better: 'x' }, { ...x, area: 'body' }])
      expect(ownTestData(bad as any)).toBeNull();
  });
  it('db- ids never clash with PF base36 ids', () => {
    expect(asDbId('db-12')).toBe(12);
    expect(asDbId('s12')).toBeNull();
    expect(asDbId('k3x9a1lq0')).toBeNull();
  });
});
