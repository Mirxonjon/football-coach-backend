import { asDbId, day, numMap, photo } from './murabbiy-sync.service';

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
  it('db- ids never clash with PF base36 ids', () => {
    expect(asDbId('db-12')).toBe(12);
    expect(asDbId('s12')).toBeNull();
    expect(asDbId('k3x9a1lq0')).toBeNull();
  });
});
