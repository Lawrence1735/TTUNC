import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock, patchMock, postMock, deleteMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  patchMock: vi.fn(),
  postMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock('../app/services/api', () => ({
  registerAuthStateChangeHandler: vi.fn(),
  api: {
    get: getMock,
    patch: patchMock,
    post: postMock,
    delete: deleteMock,
  },
}));

const loadModule = async () => {
  vi.resetModules();
  return import('./trainingClient');
};

describe('trainingClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('getTrainees sends include_scholars filter and normalizes data array', async () => {
    const mod = await loadModule();
    const client = mod.default;

    getMock.mockResolvedValueOnce({
      data: {
        data: [{ id: 1, user_id: 11, completion_rate: 0, current_status: 'active', total_expected_sessions: 10 }],
      },
    });

    const result = await client.getTrainees({ includeScholars: true });

    expect(getMock).toHaveBeenCalledWith('training/trainees', {
      params: expect.any(URLSearchParams),
    });
    const params = getMock.mock.calls[0][1]?.params as URLSearchParams;
    expect(params.get('include_scholars')).toBe('1');
    expect(postMock).toHaveBeenCalledWith('training/trainees/sync-scholars');
    expect(postMock.mock.invocationCallOrder[0]).toBeLessThan(getMock.mock.invocationCallOrder[0]);
    expect(Array.isArray(result)).toBe(true);
    expect(result[0]?.id).toBe(1);
  });

  it('getTrainees still loads trainees when the scholar sync fails', async () => {
    const mod = await loadModule();
    const client = mod.default;

    postMock.mockRejectedValueOnce(new Error('sync down'));
    getMock.mockResolvedValueOnce({
      data: { data: [{ id: 2, user_id: 12, completion_rate: 0, current_status: 'active', total_expected_sessions: 10 }] },
    });

    const result = await client.getTrainees({ includeScholars: true });

    expect(result[0]?.id).toBe(2);
  });

  it('getTrainees caches repeated reads by key', async () => {
    const mod = await loadModule();
    const client = mod.default;

    getMock.mockResolvedValue({
      data: [{ id: 2, user_id: 12, completion_rate: 30, current_status: 'active', total_expected_sessions: 10 }],
    });

    const first = await client.getTrainees();
    const second = await client.getTrainees();

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(first[0]?.id).toBe(2);
    expect(second[0]?.id).toBe(2);
  });

  it('updateTrainee invalidates cache so next getTrainees refetches', async () => {
    const mod = await loadModule();
    const client = mod.default;

    getMock.mockResolvedValueOnce({
      data: [{ id: 3, user_id: 13, completion_rate: 10, current_status: 'active', total_expected_sessions: 10 }],
    });
    await client.getTrainees();
    expect(getMock).toHaveBeenCalledTimes(1);

    patchMock.mockResolvedValueOnce({
      data: {
        data: { id: 3, user_id: 13, completion_rate: 20, current_status: 'active', total_expected_sessions: 10 },
      },
    });
    await client.updateTrainee(3, { completion_rate: 20 });

    getMock.mockResolvedValueOnce({
      data: [{ id: 3, user_id: 13, completion_rate: 20, current_status: 'active', total_expected_sessions: 10 }],
    });
    await client.getTrainees();

    expect(patchMock).toHaveBeenCalledWith('training/trainees/3', { completion_rate: 20 });
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('upsertAttendanceSession invalidates cached attendance before a reload', async () => {
    const mod = await loadModule();
    const client = mod.default;

    getMock.mockResolvedValueOnce({
      data: { data: [{ id: 8, trainee_id: 3, session_date: '2026-11-11', status: 'unmarked', no_practice: false }] },
    });
    expect((await client.getAttendance())[0]?.status).toBe('unmarked');

    postMock.mockResolvedValueOnce({ data: { message: 'Attendance saved.' } });
    await client.upsertAttendanceSession({
      session_date: '2026-11-11',
      records: [{ trainee_id: 3, status: 'present' }],
    });

    getMock.mockResolvedValueOnce({
      data: { data: [{ id: 8, trainee_id: 3, session_date: '2026-11-11', status: 'present', no_practice: false }] },
    });
    expect((await client.getAttendance())[0]?.status).toBe('present');
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('loads persisted attendance sessions from the session endpoint', async () => {
    const mod = await loadModule();
    const client = mod.default;
    getMock.mockResolvedValueOnce({
      data: {
        data: [{
          session_date: '2026-11-09',
          no_practice: false,
          attendees: { '3': 'present' },
        }],
      },
    });

    await expect(client.getAttendanceSessions()).resolves.toEqual([{
      session_date: '2026-11-09',
      no_practice: false,
      attendees: { '3': 'present' },
    }]);
    expect(getMock).toHaveBeenCalledWith('training/attendance/sessions');
  });

  it('saves a training date independently of attendance rows and invalidates reads', async () => {
    const mod = await loadModule();
    const client = mod.default;
    getMock.mockResolvedValueOnce({ data: { data: [] } });
    await client.getAttendanceSessions();

    postMock.mockResolvedValueOnce({
      data: {
        message: 'Training session saved.',
        data: { session_date: '2026-11-09', no_practice: false },
      },
    });
    await client.saveAttendanceSession({ session_date: '2026-11-09' });

    getMock.mockResolvedValueOnce({ data: { data: [] } });
    await client.getAttendanceSessions();
    expect(postMock).toHaveBeenCalledWith('training/attendance/sessions', {
      session_date: '2026-11-09',
    });
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('promoteTrainee maps backend response error shape', async () => {
    const mod = await loadModule();
    const client = mod.default;

    postMock.mockRejectedValueOnce({
      response: {
        status: 422,
        data: { message: 'Final evaluation requirement not met.' },
      },
      message: 'Request failed',
    });

    await expect(client.promoteTrainee(5)).rejects.toMatchObject({
      status: 422,
      message: 'Final evaluation requirement not met.',
      data: { message: 'Final evaluation requirement not met.' },
    });
  });

  it.each([
    { status: 401, message: 'Unauthenticated.' },
    { status: 403, message: 'You may not access this trainee.' },
    { status: 422, message: 'The date field is required.', responseMessage: 'The given data was invalid.' },
  ])('preserves backend status and validation details for HTTP $status errors', async ({ status, message, responseMessage }) => {
    const mod = await loadModule();
    const client = mod.default;
    const data = {
      message: responseMessage ?? message,
      errors: { date: ['The date field is required.'] },
    };

    getMock.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status, data },
      message: 'Request failed',
    });

    await expect(client.getTrainees()).rejects.toMatchObject({
      status,
      message,
      data,
      errors: data.errors,
    });
  });
});
