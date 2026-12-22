import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '@/common/services/storage/storage.service';

describe('UsersService', () => {
  let service: UsersService;
  const mockPrisma = {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(({ data }) => data),
    },
  };
  const R2 = 'https://pub-x.r2.dev/';
  const mockStorage = {
    urlToKey: (u: string) => (u.startsWith(R2) ? u.slice(R2.length) : null),
    deleteByUrl: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: StorageService, useValue: mockStorage },
      ],
    }).compile();
    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getById', () => {
    it('should call prisma.user.findUnique with id', async () => {
      const user = { id: 1, phone: '+998901234567' };
      mockPrisma.user.findUnique.mockResolvedValue(user);
      const result = await service.getById(1);
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { id: 1 } });
      expect(result).toEqual(user);
    });

    it('should return null for non-existent user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      const result = await service.getById(999);
      expect(result).toBeNull();
    });
  });

  describe('getByPhone', () => {
    it('should call prisma.user.findUnique with phone', async () => {
      const user = { id: 1, phone: '+998901234567' };
      mockPrisma.user.findUnique.mockResolvedValue(user);
      const result = await service.getByPhone('+998901234567');
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { phone: '+998901234567' } });
      expect(result).toEqual(user);
    });
  });

  describe('avatar', () => {
    const has = (avatarUrl: string | null) => mockPrisma.user.findUnique.mockResolvedValue({ avatarUrl });
    const saved = () => mockPrisma.user.update.mock.calls[0][0].data;

    it('a storage file cannot be claimed as an avatar, the other fields are still saved', async () => {
      for (const key of ['videos/a.mp4', 'avatars/2026-01-01/other-user.png']) {
        jest.clearAllMocks();
        has(null);
        await service.updateMe(1, { firstName: 'A', avatarUrl: R2 + key });
        expect(saved()).toEqual({ firstName: 'A' });
      }
    });

    it('the current avatar, an outside picture and an empty value are accepted as before', async () => {
      const mine = R2 + 'avatars/2026-01-01/mine.png';
      for (const avatarUrl of [mine, 'https://lh3.googleusercontent.com/a/x', '']) {
        jest.clearAllMocks();
        has(mine);
        await service.updateMe(1, { avatarUrl });
        expect(saved()).toEqual({ avatarUrl });
      }
    });

    it('removing the avatar deletes only files under avatars/', async () => {
      for (const [url, times] of [
        [R2 + 'avatars/2026-01-01/mine.png', 1],
        [R2 + 'videos/2026-01-01/lesson.mp4', 0],
        [R2 + 'avatars/../videos/lesson.mp4', 0],
        ['https://lh3.googleusercontent.com/a/x', 0],
        [null, 0],
      ] as const) {
        jest.clearAllMocks();
        has(url);
        await service.deleteAvatar(1);
        expect(mockStorage.deleteByUrl).toHaveBeenCalledTimes(times);
        expect(saved()).toEqual({ avatarUrl: null });
      }
    });
  });
});
