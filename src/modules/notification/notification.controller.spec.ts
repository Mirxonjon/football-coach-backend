import { NotificationController } from './notification.controller';

/** The reader is always the signed-in user, never somebody named in the request. */
it('notifications are read and marked for the signed-in user', async () => {
  const service: any = {
    listMy: jest.fn().mockResolvedValue({ items: [] }),
    markAllRead: jest.fn(),
    markRead: jest.fn(),
  };
  const controller = new NotificationController(service);
  const req = { user: { sub: 7 } };
  const query: any = { page: 2 };

  await expect(controller.list(req, query)).resolves.toEqual({ items: [] });
  await controller.markAllRead(req, { days: 14 });
  await controller.markRead(req, 5);

  expect(service.listMy).toHaveBeenCalledWith(7, query);
  expect(service.markAllRead).toHaveBeenCalledWith(7, 14);
  expect(service.markRead).toHaveBeenCalledWith(7, 5);
});
