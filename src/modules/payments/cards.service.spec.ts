import { CardsService } from './cards.service';

/** One saved card, matched the way Prisma would match the flat conditions used here. */
const setup = (saved: any) => {
  const prisma: any = {
    card: {
      findFirst: jest.fn(({ where }) => (Object.entries(where).every(([k, v]) => saved[k] === v) ? saved : null)),
      create: jest.fn(({ data }) => ({ id: 2, ...data })),
    },
  };
  const click: any = { requestCardToken: jest.fn().mockResolvedValue({ card_token: 't2', phone_number: '998*' }) };
  return { prisma, click, service: new CardsService(prisma, click) };
};
const dto: any = { cardNumber: '8600000000001234', expireDate: '1228' };
const card = { id: 1, userId: 7, last4: '1234', expireDate: '1228', isVerified: true };

it('a card whose token died can be added again, a working one still cannot be added twice', async () => {
  const dead = setup({ ...card, isActive: false });
  expect((await dead.service.initAdd(7, dto)).cardId).toBe(2);
  const live = setup({ ...card, isActive: true });
  await expect(live.service.initAdd(7, dto)).rejects.toThrow('already saved');
  expect(live.click.requestCardToken).not.toHaveBeenCalled();
});

it('one account can request only 10 card SMS an hour', async () => {
  const { service, click } = setup({ ...card, isActive: false });
  for (let i = 0; i < 10; i++) await service.initAdd(7, dto);
  await expect(service.initAdd(7, dto)).rejects.toMatchObject({ status: 429 });
  await service.initAdd(8, dto);
  expect(click.requestCardToken).toHaveBeenCalledTimes(11);
});
