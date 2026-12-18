import { MurabbiyContentService } from './murabbiy-content.service';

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
});
