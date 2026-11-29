import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock, postMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
}));

vi.mock('../app/services/api', () => ({
  registerAuthStateChangeHandler: vi.fn(),
  api: {
    get: getMock,
    post: postMock,
  },
}));

const loadClient = async () => {
  vi.resetModules();
  const mod = await import('./applicationClient');
  return mod.applicationClient;
};

describe('applicationClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('getApplications builds query params and returns backend payload', async () => {
    const client = await loadClient();
    getMock.mockResolvedValueOnce({
      data: { data: [{ id: '1' }], current_page: 1, per_page: 20, total: 1, last_page: 1 },
    });

    const result = await client.getApplications({
      status: 'pending',
      talent_group: 'marching-band',
      search: 'john',
      page: 2,
    });

    expect(getMock).toHaveBeenCalledWith(
      'recruitment/applications?status=pending&talent_group=marching-band&search=john&page=2',
    );
    expect(result.total).toBe(1);
  });

  it('getApplications de-duplicates concurrent requests with the same key', async () => {
    const client = await loadClient();
    getMock.mockResolvedValue({
      data: { data: [{ id: '1' }], current_page: 1, per_page: 20, total: 1, last_page: 1 },
    });

    const [a, b] = await Promise.all([
      client.getApplications({ status: 'pending' }),
      client.getApplications({ status: 'pending' }),
    ]);

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(a.data[0]?.id).toBe('1');
    expect(b.data[0]?.id).toBe('1');
  });

  it('scheduleInterview invalidates cache so next list fetch refetches', async () => {
    const client = await loadClient();
    getMock.mockResolvedValueOnce({
      data: { data: [{ id: '1' }], current_page: 1, per_page: 20, total: 1, last_page: 1 },
    });

    await client.getApplications();
    expect(getMock).toHaveBeenCalledTimes(1);

    postMock.mockResolvedValueOnce({ data: { message: 'Scheduled', interview: { id: 'i-1' } } });
    await client.scheduleInterview('1', { scheduled_at: '2026-08-15 10:00:00', venue: 'Gym' });

    getMock.mockResolvedValueOnce({
      data: { data: [{ id: '1' }], current_page: 1, per_page: 20, total: 1, last_page: 1 },
    });
    await client.getApplications();

    expect(postMock).toHaveBeenCalledWith('recruitment/applications/1/schedule-interview', {
      scheduled_at: '2026-08-15 10:00:00',
      venue: 'Gym',
    });
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('approveApplication maps backend error message from response when present', async () => {
    const client = await loadClient();
    postMock.mockRejectedValueOnce({
      response: {
        status: 422,
        data: { message: 'Application is not eligible for approval.' },
      },
      message: 'Request failed',
    });

    await expect(client.approveApplication('9')).rejects.toMatchObject({
      status: 422,
      message: 'Application is not eligible for approval.',
      data: { message: 'Application is not eligible for approval.' },
    });
  });
});
