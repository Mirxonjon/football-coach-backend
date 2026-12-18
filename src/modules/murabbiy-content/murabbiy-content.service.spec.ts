import { MurabbiyContentService, planDrillKeys, planShapeError, seasonPlanKeys, seasonShapeError } from './murabbiy-content.service';

describe('MurabbiyContentService', () => {
  const rows = [
    { id: 1, key: 'u6w1', ages: '5–6', isFree: true, isActive: true, sortOrder: 0, data: { id: 'u6w1', ages: '5–6', title: { uz: 'a', ru: 'b' }, phases: { warm: ['e6-1'], main: [], cool: [] } } },
    { id: 2, key: 'u6w2', ages: '5–6', isFree: false, isActive: true, sortOrder: 1, data: { id: 'u6w2', ages: '5–6', title: { uz: 'c', ru: 'd' }, phases: { warm: ['e6-4'], main: [], cool: [] } } },
  ];
  const prisma: any = { planTemplate: { findMany: jest.fn().mockResolvedValue(rows), findUnique: jest.fn() }, seasonProgram: {} };
  const access: any = { hasPaidAccess: jest.fn() };
  const service = new MurabbiyContentService(prisma, access);

  it('anonymous: free plan is whole, paid plan keeps only card fields', async () => {
    const res = await service.list('plan', undefined);
    expect(access.hasPaidAccess).not.toHaveBeenCalled();
    expect(prisma.planTemplate.findMany.mock.calls[0][0].where).toEqual({ isActive: true });
    expect(res[0].isLocked).toBe(false);
    expect(res[0].data.phases).toBeDefined();
    expect(res[1].isLocked).toBe(true);
    expect(res[1].data.phases).toBeUndefined();
    expect(res[1].data.title).toEqual({ uz: 'c', ru: 'd' });
  });

  it('subscriber sees everything', async () => {
    access.hasPaidAccess.mockResolvedValue(true);
    const res = await service.list('plan', 5);
    expect(res.every((r) => !r.isLocked && r.data.phases)).toBe(true);
  });

  it('create refuses a duplicate key', async () => {
    prisma.planTemplate.findUnique.mockResolvedValue(rows[0]);
    await expect(service.create('plan', { key: 'u6w1', ages: '5–6', data: {} })).rejects.toThrow('already exists');
  });

  it('create refuses unknown drill keys in a plan', async () => {
    prisma.planTemplate.findUnique.mockResolvedValue(null);
    prisma.drill = { findMany: jest.fn().mockResolvedValue([{ sourceId: 'e6-1' }]) };
    await expect(
      service.create('plan', { key: 'new1', ages: '5–6', data: { title: { uz: 'a', ru: 'b' }, phases: { warm: ['e6-1'], main: ['nope-9'], cool: [] } } }),
    ).rejects.toThrow('Unknown drill keys: nope-9');
  });

  it('a plan used by a season can be neither deleted nor renamed', async () => {
    prisma.planTemplate.findUnique.mockImplementation(({ where }: any) => Promise.resolve(where.id === 1 ? rows[0] : null));
    prisma.seasonProgram.findMany = jest.fn().mockResolvedValue([{ key: 'epysa6', data: { units: [{ tpl: ['u6w1'] }] } }]);
    await expect(service.remove('plan', 1)).rejects.toThrow('used by season programmes: epysa6');
    await expect(service.update('plan', 1, { key: 'renamed' })).rejects.toThrow('used by season programmes');
  });

  it('key helpers read phases and units', () => {
    expect(planDrillKeys({ phases: { warm: ['a'], main: ['b', 3], cool: [] } })).toEqual(['a', 'b']);
    expect(seasonPlanKeys({ units: [{ tpl: ['p1'] }, { tpl: ['p2', 'p3'] }, {}] })).toEqual(['p1', 'p2', 'p3']);
  });

  it('shape checks: the stored imports pass, broken objects do not', () => {
    expect(planShapeError(rows[0].data)).toBeNull();
    expect(planShapeError({ title: 'x', phases: { warm: [], main: [], cool: [] } })).toMatch('title');
    expect(planShapeError({ title: { uz: 'a', ru: 'b' }, phases: { warm: [], main: [], cool: [] } })).toMatch('at least one');
    const season = { title: { uz: 'a', ru: 'b' }, startMonth: 8, units: [{ id: 'w1', kind: 'week', title: { uz: 'a', ru: 'b' }, weeks: 1, tpl: ['u6w1'] }] };
    expect(seasonShapeError(season)).toBeNull();
    expect(seasonShapeError({ ...season, startMonth: 12 })).toMatch('startMonth');
    expect(seasonShapeError({ ...season, units: [{ ...season.units[0], kind: 'x' }] })).toMatch('kind');
    expect(seasonShapeError({ ...season, units: [season.units[0], season.units[0]] })).toMatch('unique');
  });
});
