import { AiChatService } from './ai-chat.service';

// the uuid package is ESM only, jest here runs CommonJS
jest.mock('uuid', () => ({ v4: () => 'id' }));

it.each([3, 60])('after %i messages the model gets the newest ones in order, the question last', async (n) => {
  const at = new Date();
  const rows = Array.from({ length: n }, (_, i) => ({ id: i + 1, chatId: 1, role: i % 2 ? 'assistant' : 'user', messageText: `m${i + 1}`, createdAt: at }));
  const prisma: any = {
    aiChat: { findFirst: jest.fn().mockResolvedValue({ id: 1 }), update: jest.fn() },
    aiRateLimit: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
    aiMessage: {
      create: jest.fn(({ data }) => { const m = { id: rows.length + 1, createdAt: at, ...data }; rows.push(m); return m; }),
      findMany: jest.fn(({ orderBy, take }) => {
        const desc = JSON.stringify(orderBy).includes('desc');
        return [...rows].sort((a, b) => (desc ? b.id - a.id : a.id - b.id)).slice(0, take);
      }),
    },
  };
  const config: any = { get: (k: string) => (k === 'AI_RATE_LIMIT_MAX' ? '30' : { apiKey: 'test', model: 'm' }) };
  const service = new AiChatService(prisma, {} as any, { sendToUser: jest.fn().mockResolvedValue({}) } as any, config);
  const create = jest.fn().mockResolvedValue({ choices: [{ message: { content: 'ok' } }] });
  (service as any).openai = { chat: { completions: { create } } };
  await service.sendMessage(7, 1, 'savol', '1.1.1.1');
  const sent = create.mock.calls[0][0].messages.slice(1).map((m: any) => m.content);
  expect(sent).toEqual([...Array.from({ length: n }, (_, i) => `m${i + 1}`), 'savol'].slice(-50));
});
