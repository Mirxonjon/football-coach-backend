import { StorageService } from '@/common/services/storage/storage.service';
import { LessonService } from './lesson.service';

const storage = new StorageService({
  accountId: 'acc', accessKeyId: 'test', secretAccessKey: 'test', region: 'auto', bucketName: 'bucket',
  endpoint: 'https://acc.eu.r2.cloudflarestorage.com', publicUrl: 'https://pub-x.r2.dev',
} as any);
const KEY = 'videos/2026-01-01/a.mp4';
const PERMANENT = `https://pub-x.r2.dev/${KEY}`;

beforeAll(() => jest.spyOn((storage as any).client, 'send').mockResolvedValue({}));

describe('lesson media links', () => {
  const setup = (block: any) => {
    const prisma: any = {
      lessonBlock: { findUnique: jest.fn().mockResolvedValue(block), update: jest.fn(({ data }) => data), create: jest.fn(({ data }) => data) },
      trainingLesson: { findUnique: jest.fn().mockResolvedValue({ id: 1, isFree: true, lessonBlocks: [block] }) },
    };
    const access: any = { hasPaidAccess: jest.fn().mockResolvedValue(true) };
    return new LessonService(prisma, {} as any, storage, access);
  };

  it('what the editor received and sends back is stored as the permanent link', async () => {
    const service = setup({ id: 5, blockType: 'VIDEO', contentUz: PERMANENT, contentRu: PERMANENT });
    const [seen] = (await service.findOne(1, 1)).lessonBlocks as any[];
    expect(seen.contentUz).toContain('X-Amz-Signature=');
    expect(await service.updateBlock(5, { contentUz: seen.contentUz, contentRu: seen.contentRu, duration: 9 } as any))
      .toEqual({ contentUz: PERMANENT, contentRu: PERMANENT, duration: 9 });
    expect(await service.createBlock(1, { blockType: 'VIDEO', contentUz: seen.contentUz, contentRu: 'https://youtu.be/x' } as any))
      .toEqual({ blockType: 'VIDEO', contentUz: PERMANENT, contentRu: 'https://youtu.be/x', lessonId: 1 });
  });

  it('a block already saved with an expired signed link opens again', async () => {
    const stale = `https://bucket.acc.eu.r2.cloudflarestorage.com/${KEY}?X-Amz-Date=20200101T000000Z&X-Amz-Expires=7200&X-Amz-Signature=old`;
    const [seen] = (await setup({ id: 5, blockType: 'VIDEO', contentUz: stale, contentRu: stale }).findOne(1, 1)).lessonBlocks as any[];
    expect(seen.contentUz).toContain(KEY);
    expect(seen.contentUz).toContain('X-Amz-Signature=');
    expect(seen.contentUz).not.toContain('Signature=old');
  });

  it('other links, other signed links and plain text are left alone', () => {
    for (const v of ['', 'Matn', PERMANENT, 'https://youtu.be/x', 'https://other.s3.amazonaws.com/a?X-Amz-Signature=1', 'Qarang: https://a.b/?X-Amz-Signature=1', 'https://a.b/ matn ?X-Amz-Signature=1'])
      expect(storage.toPermanentUrl(v)).toBe(v);
    expect(storage.toPermanentUrl(`https://acc.eu.r2.cloudflarestorage.com/bucket/${KEY}?X-Amz-Signature=1`)).toBe(PERMANENT);
  });
});
