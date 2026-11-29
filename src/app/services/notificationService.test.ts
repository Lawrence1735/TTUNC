import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock, postMock, deleteMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock('./api', () => ({
  api: {
    get: getMock,
    post: postMock,
    delete: deleteMock,
  },
}));

const loadService = async () => {
  vi.resetModules();
  const mod = await import('./notificationService');
  return mod.default;
};

describe('notificationService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('normalizes wrapped notifications payload', async () => {
    const service = await loadService();
    const meta = { current_page: 1, per_page: 50, total: 1, last_page: 1, unread_count: 1 };
    getMock.mockResolvedValueOnce({ data: { data: [{ id: 1, title: 'A' }], meta } });

    const result = await service.getNotifications();

    expect(getMock).toHaveBeenCalledWith('notifications', { params: { page: 1 } });
    expect(result).toEqual({ data: [{ id: 1, title: 'A' }], meta });
  });

  it('normalizes array notifications payload', async () => {
    const service = await loadService();
    getMock.mockResolvedValueOnce({ data: [{ id: 2, title: 'B' }] });

    const result = await service.getNotifications();

    expect(result).toEqual({ data: [{ id: 2, title: 'B' }], meta: null });
  });

  it('throws for an unexpected payload shape', async () => {
    const service = await loadService();
    getMock.mockResolvedValueOnce({ data: { unexpected: true } });

    await expect(service.getNotifications()).rejects.toThrow('Unexpected notifications response format.');
  });

  it('requests the selected notification page', async () => {
    const service = await loadService();
    getMock.mockResolvedValueOnce({ data: { data: [], meta: null } });

    await service.getNotifications(3);

    expect(getMock).toHaveBeenCalledWith('notifications', { params: { page: 3 } });
  });

  it('routes mark and delete actions to expected endpoints', async () => {
    const service = await loadService();

    await service.markRead(10);
    await service.markAllRead();
    await service.deleteNotification(10);

    expect(postMock).toHaveBeenNthCalledWith(1, 'notifications/10/read');
    expect(postMock).toHaveBeenNthCalledWith(2, 'notifications/read-all');
    expect(deleteMock).toHaveBeenCalledWith('notifications/10');
  });
});
