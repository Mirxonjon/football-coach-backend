import { WeaviateService } from './weaviate.service';

describe('WeaviateService.replaceBook', () => {
  const make = (failAt = -1) => {
    const store = new Map([['old1', 1], ['old2', 1], ['other', 2]]);
    let n = 0;
    const filter = { byProperty: () => ({ equal: (v: number) => v }), byId: () => ({ containsAny: (ids: string[]) => ids }) };
    const col = {
      filter,
      query: { fetchObjects: async ({ filters }: any) => ({ objects: [...store].filter(([, b]) => b === filters).map(([uuid]) => ({ uuid })) }) },
      data: {
        insert: async (o: any) => {
          if (n === failAt) throw new Error('down');
          const id = `new${n++}`;
          store.set(id, o.properties.bookId);
          return id;
        },
        deleteMany: async (ids: string[]) => ids.forEach((i) => store.delete(i)),
      },
    };
    const s = new WeaviateService();
    jest.spyOn(s, 'ensureBookChunkCollection').mockResolvedValue();
    jest.spyOn(s, 'getClient').mockResolvedValue({ collections: { get: () => col } } as any);
    return { s, ids: () => [...store.keys()] };
  };
  const rows = [0, 1, 2].map((chunkIndex) => ({ bookId: 1, chunkIndex }) as any);

  it('puts the new chunks in place of the old ones', async () => {
    const { s, ids } = make();
    await s.replaceBook(1, rows);
    expect(ids()).toEqual(['other', 'new0', 'new1', 'new2']);
  });

  it('keeps the old chunks when a new one cannot be stored', async () => {
    const { s, ids } = make(2);
    await expect(s.replaceBook(1, rows)).rejects.toThrow('down');
    expect(ids()).toEqual(['old1', 'old2', 'other']);
  });
});
