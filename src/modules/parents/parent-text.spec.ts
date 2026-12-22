import { parentText, plain } from './parent-text';

const who = { child: 'Aziz Karimov', group: 'U12', coach: 'Sinov Murabbiy' };
const item = { player: 'a1' };

describe('messages to parents', () => {
  it('says only what the message needs, in the parent’s language', () => {
    const uz = parentText({ type: 'att', ref: 's1', date: '2026-12-22', time: '16:00', items: [] }, { ...item, state: 'no', sum: 5, goals: 3 }, who, 'uz')!;
    expect(uz).toContain("Aziz Karimov: mashg'ulotga kelmadi");
    expect(uz).toContain('22-dekabr, 16:00');
    expect(uz).not.toMatch(/gol|so'm/);
    const ru = parentText({ type: 'result', ref: 'm1', rival: 'Насаф', us: 2, them: 1, items: [] }, { ...item, mins: 45, goals: 1 }, who, 'ru')!;
    expect(ru).toContain('U12 – Насаф 2:1');
    expect(ru).toContain('45 мин. на поле, голы: 1');
    expect(parentText({ type: 'fee', ref: '2026-12', items: [] }, { ...item, sum: 1300000 }, who, 'uz')).toContain("1 300 000 so'm");
  });
  it('makes no text when a fact is missing', () => {
    expect(parentText({ type: 'att', ref: 's', items: [] }, { ...item, state: 'yes' }, who, 'uz')).toBeNull();
    expect(parentText({ type: 'match', ref: 'm', date: '2026-12-22', items: [] }, item, who, 'uz')).toBeNull();
    expect(parentText({ type: 'result', ref: 'm', rival: 'A', us: 1, items: [] }, item, who, 'uz')).toBeNull();
    expect(parentText({ type: 'fee', ref: 'm1', items: [] }, { ...item, sum: 5 }, who, 'uz')).toBeNull();
  });
  it('names cannot carry links, mentions or new lines', () => {
    expect(plain('evil.com/x\n@spam https://a.b')).not.toMatch(/[@/\n]|\w\.\w{2}/);
    expect(plain("O'g'il Jr. A.B")).toBe("O'g'il Jr. A.B");
  });
});
