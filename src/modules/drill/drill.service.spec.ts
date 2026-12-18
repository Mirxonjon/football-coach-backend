import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { DrillService } from './drill.service';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { StorageService } from '@/common/services/storage/storage.service';

describe('DrillService', () => {
  let service: DrillService;

  const mockPrisma = {
    drill: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    drillFavorite: { upsert: jest.fn(), delete: jest.fn() },
    $transaction: jest.fn(),
  };

  const mockStorage = {
    // Treat every URL as external so signing is a pass-through in these tests.
    urlToKey: jest.fn().mockReturnValue(null),
    getSignedDownloadUrl: jest.fn(),
  };

  const mockAccess = { hasPaidAccess: jest.fn() };

  // Make access deterministic.
  const asFreeUser = () => mockAccess.hasPaidAccess.mockResolvedValue(false);
  const asPaidUser = () => mockAccess.hasPaidAccess.mockResolvedValue(true);

  beforeEach(async () => {
    jest.clearAllMocks();
    mockStorage.urlToKey.mockReturnValue(null);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DrillService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: StorageService, useValue: mockStorage },
        { provide: AccessService, useValue: mockAccess },
      ],
    }).compile();
    service = module.get<DrillService>(DrillService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll — paywall + favorites annotation', () => {
    const rows = [
      { id: 1, isFree: true, videoUrl: 'https://x/free.mp4', favorites: [{ id: 10 }] },
      { id: 2, isFree: false, videoUrl: 'https://x/paid.mp4', favorites: [] },
    ];

    it('marks paid drills locked for a free user and strips their videoUrl', async () => {
      asFreeUser();
      mockPrisma.$transaction.mockResolvedValue([rows, 2]);

      const res = await service.findAll(1, {});
      const [free, paid] = res.data;

      expect(free.isLocked).toBe(false);
      expect(free.isFavorite).toBe(true);
      expect(free.videoUrl).toBe('https://x/free.mp4');

      expect(paid.isLocked).toBe(true);
      expect(paid.isFavorite).toBe(false);
      expect(paid.videoUrl).toBeNull();

      // the raw favorites relation must not leak to the client
      expect((free as any).favorites).toBeUndefined();
      expect(res.meta).toEqual({ page: 1, limit: 12, total: 2, totalPages: 1 });
    });

    it('unlocks everything for a paid user', async () => {
      asPaidUser();
      mockPrisma.$transaction.mockResolvedValue([rows, 2]);

      const res = await service.findAll(1, {});
      expect(res.data.every((d: any) => d.isLocked === false)).toBe(true);
      expect(res.data[1].videoUrl).toBe('https://x/paid.mp4');
    });

    it('passes favorited=true through to a favorites filter', async () => {
      asFreeUser();
      mockPrisma.$transaction.mockResolvedValue([[], 0]);
      await service.findAll(1, { favorited: true });

      const findManyArgs = mockPrisma.$transaction.mock.calls[0][0];
      // first element of the transaction tuple is the findMany promise call;
      // assert the where clause carried a favorites filter via the recorded call
      expect(mockPrisma.drill.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ favorites: { some: { userId: 1 } } }),
        }),
      );
      expect(findManyArgs).toHaveLength(2);
    });
  });

  describe('findOne — locked drills hide the animation payload', () => {
    it('strips animation + video for a locked (paid) drill viewed by a free user', async () => {
      asFreeUser();
      mockPrisma.drill.findFirst.mockResolvedValue({
        id: 2,
        isFree: false,
        animation: { actors: [], steps: 1 },
        videoUrl: 'https://x/paid.mp4',
        thumbnailUrl: null,
        favorites: [],
      });

      const res = await service.findOne(1, 2);
      expect(res.isLocked).toBe(true);
      expect(res.animation).toBeNull();
      expect(res.videoUrl).toBeNull();
      expect(res.isFavorite).toBe(false);
    });

    it('returns the full animation for a free drill', async () => {
      asFreeUser();
      const animation = { actors: [{ id: 'a', path: [[0, 0]] }], steps: 1 };
      mockPrisma.drill.findFirst.mockResolvedValue({
        id: 1,
        isFree: true,
        animation,
        videoUrl: null,
        thumbnailUrl: null,
        favorites: [{ id: 7 }],
      });

      const res = await service.findOne(1, 1);
      expect(res.isLocked).toBe(false);
      expect(res.animation).toEqual(animation);
      expect(res.isFavorite).toBe(true);
    });

    it('throws NotFound for a missing drill', async () => {
      mockPrisma.drill.findFirst.mockResolvedValue(null);
      await expect(service.findOne(1, 404)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('PF 1:1 — public catalogue and full locking', () => {
    const paidDrill = {
      id: 3,
      isFree: false,
      titleUz: 'Rondo',
      descriptionUz: 'a'.repeat(300),
      descriptionRu: 'short',
      tipsUz: '• x',
      developsUz: 'pas',
      points: [{ uz: 'x', ru: 'y' }],
      benefit: [['pass'], 'u', 'r'],
      animation: { format: 'pf', scene: {} },
      videoUrl: 'https://x/v.mp4',
      thumbnailUrl: null,
      favorites: [],
    };

    it('anonymous visitor: no access lookup, favorites filtered to nobody, drill locked', async () => {
      mockPrisma.drill.findFirst.mockResolvedValue(paidDrill);
      const res: any = await service.findOne(undefined, 3);
      expect(mockAccess.hasPaidAccess).not.toHaveBeenCalled();
      const args = mockPrisma.drill.findFirst.mock.calls[0][0];
      expect(args.where).toEqual({ id: 3, isActive: true });
      expect(args.include.favorites.where.userId).toBe(-1);
      expect(res.isLocked).toBe(true);
    });

    it('locked drill keeps only the catalog card: teaser, no points/benefit/tips/animation/video', async () => {
      asFreeUser();
      mockPrisma.drill.findFirst.mockResolvedValue(paidDrill);
      const res: any = await service.findOne(1, 3);
      expect(res.descriptionUz.length).toBeLessThanOrEqual(111);
      expect(res.descriptionUz.endsWith('…')).toBe(true);
      expect(res.descriptionRu).toBe('short');
      for (const k of ['points', 'benefit', 'tipsUz', 'developsUz', 'animation', 'videoUrl'])
        expect(res[k]).toBeNull();
      expect(res.titleUz).toBe('Rondo');
    });

    it('list hides inactive drills and strips locked rows', async () => {
      asFreeUser();
      const { favorites, animation, ...row } = paidDrill;
      mockPrisma.drill.findMany.mockResolvedValue([{ ...row, favorites: [] }]);
      const res: any = await service.findAll(undefined, { all: true });
      expect(mockPrisma.drill.findMany.mock.calls[0][0].where.isActive).toBe(true);
      expect(res.data[0].points).toBeNull();
      expect(res.data[0].isLocked).toBe(true);
    });
  });

  describe('favorites toggle', () => {
    it('upserts on add (idempotent)', async () => {
      mockPrisma.drill.findUnique.mockResolvedValue({ id: 5 });
      mockPrisma.drillFavorite.upsert.mockResolvedValue({});
      const res = await service.addFavorite(1, 5);
      expect(mockPrisma.drillFavorite.upsert).toHaveBeenCalledWith({
        where: { userId_drillId: { userId: 1, drillId: 5 } },
        create: { userId: 1, drillId: 5 },
        update: {},
      });
      expect(res).toEqual({ drillId: 5, isFavorite: true });
    });

    it('is a no-op when removing a non-favorite', async () => {
      mockPrisma.drillFavorite.delete.mockRejectedValue(new Error('not found'));
      const res = await service.removeFavorite(1, 5);
      expect(res).toEqual({ drillId: 5, isFavorite: false });
    });
  });
});
