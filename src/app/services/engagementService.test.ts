import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock, postMock, patchMock, deleteMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock('./api', () => ({
  registerAuthStateChangeHandler: vi.fn(),
  api: {
    get: getMock,
    post: postMock,
    patch: patchMock,
    delete: deleteMock,
  },
}));

const loadService = async () => {
  vi.resetModules();
  const mod = await import('./engagementService');
  return mod.default;
};

describe('engagementService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getEngagements caches repeated reads', async () => {
    const service = await loadService();
    getMock.mockResolvedValue({ data: { data: [{ id: 1, event_name: 'Event A' }] } });

    const a = await service.getEngagements();
    const b = await service.getEngagements();

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(a[0]?.id).toBe(1);
    expect(b[0]?.id).toBe(1);
  });

  it('only expands recurring scholar events from the official promotion date', async () => {
    const service = await loadService();
    getMock.mockResolvedValue({
      data: {
        data: [{
          id: 8,
          event_name: 'Recurring rehearsal',
          date: '2026-11-01',
          time: '09:00',
          recurrence_frequency: 'daily',
          recurrence_until: '2026-11-04',
          recurrence_days: [],
          recurrence_exceptions: [],
          scholar_eligible_from: '2026-11-03',
        }],
      },
    });

    const events = await service.getRehearsals();

    expect(events.map((event) => event.occurrence_date)).toEqual(['2026-11-03', '2026-11-04']);
    expect(events.every((event) => event.series_id === 8)).toBe(true);
  });

  it('loads event attendance through the event-scoped endpoint', async () => {
    const service = await loadService();
    getMock.mockResolvedValue({ data: { data: [{ engagement_id: 3, user_id: 9, status: 'present' }] } });

    const attendance = await service.getAttendance({ engagement_id: 3, session_date: '2026-11-10' });

    expect(getMock).toHaveBeenCalledWith('engagements/attendance', {
      params: { engagement_id: 3, session_date: '2026-11-10' },
    });
    expect(attendance[0]?.status).toBe('present');
  });

  it('downloads event attachments through the authenticated endpoint', async () => {
    const service = await loadService();
    const attachment = new Blob(['private attachment']);
    getMock.mockResolvedValue({ data: attachment });

    const downloaded = await service.downloadAttachment(12, 2);

    expect(getMock).toHaveBeenCalledWith('engagements/12/attachments/2', { responseType: 'blob' });
    expect(downloaded).toBe(attachment);
  });

  it('fetches attendance fresh on each read', async () => {
    const service = await loadService();
    getMock
      .mockResolvedValueOnce({ data: { data: [{ engagement_id: 3, user_id: 9, status: 'absent' }] } })
      .mockResolvedValueOnce({ data: { data: [{ engagement_id: 3, user_id: 9, status: 'present' }] } });

    await service.getAttendance();
    const updatedAttendance = await service.getAttendance();

    expect(getMock).toHaveBeenCalledTimes(2);
    expect(updatedAttendance[0]?.status).toBe('present');
  });

  it('saves event attendance separately and invalidates cached reads', async () => {
    const service = await loadService();
    getMock.mockResolvedValueOnce({ data: { data: [{ engagement_id: 3, user_id: 9, status: 'absent' }] } });
    await service.getAttendance();
    postMock.mockResolvedValueOnce({ data: { message: 'Event attendance saved.' } });

    await service.saveAttendance(3, '2026-11-10', [{ user_id: 9, status: 'present' }]);
    getMock.mockResolvedValueOnce({ data: { data: [{ engagement_id: 3, user_id: 9, status: 'present' }] } });
    const attendance = await service.getAttendance();

    expect(postMock).toHaveBeenCalledWith('engagements/3/attendance', {
      session_date: '2026-11-10',
      records: [{ user_id: 9, status: 'present' }],
    });
    expect(attendance[0]?.status).toBe('present');
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('createEngagement invalidates cache and maps response payload', async () => {
    const service = await loadService();

    getMock.mockResolvedValueOnce({ data: { data: [{ id: 2, event_name: 'Before' }] } });
    await service.getEngagements();
    expect(getMock).toHaveBeenCalledTimes(1);

    postMock.mockResolvedValueOnce({ data: { data: { id: 3, event_name: 'Created' } } });
    const created = await service.createEngagement({ event_name: 'Created' });

    getMock.mockResolvedValueOnce({ data: { data: [{ id: 3, event_name: 'Created' }] } });
    await service.getEngagements();

    expect(postMock).toHaveBeenCalledWith('engagements', { event_name: 'Created' });
    expect(created).toEqual({ id: 3, event_name: 'Created' });
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('uploads engagement attachments as multipart file content', async () => {
    const service = await loadService();
    const file = new File(['event attachment'], 'invitation.pdf', { type: 'application/pdf' });
    postMock.mockResolvedValueOnce({ data: { data: { id: 4, event_name: 'With attachment' } } });

    await service.createEngagement({ event_name: 'With attachment' }, [file]);

    const payload = postMock.mock.calls[0]?.[1] as FormData;
    expect(postMock).toHaveBeenCalledWith(
      'engagements',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    expect(payload.get('event_name')).toBe('With attachment');
    expect(payload.getAll('attachment_files[]')).toEqual([file]);
  });

  it('submitExcuse sends multipart payload and invalidates cache', async () => {
    const service = await loadService();

    getMock.mockResolvedValueOnce({ data: { data: [{ id: 7, reason: 'old' }] } });
    await service.getPendingExcuses();
    expect(getMock).toHaveBeenCalledTimes(1);

    postMock.mockResolvedValueOnce({ data: { data: { id: 8, reason: 'sick' } } });
    const file = new File(['proof'], 'proof.pdf', { type: 'application/pdf' });
    const excuse = await service.submitExcuse(5, 'sick', '2026-11-11', file);

    getMock.mockResolvedValueOnce({ data: { data: [{ id: 8, reason: 'sick' }] } });
    await service.getPendingExcuses();

    expect(postMock).toHaveBeenCalledWith(
      'engagements/5/excuses',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    expect(excuse).toEqual({ id: 8, reason: 'sick' });
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('update/review/delete route to expected endpoints', async () => {
    const service = await loadService();

    patchMock
      .mockResolvedValueOnce({ data: { data: { id: 11, event_name: 'Updated' } } })
      .mockResolvedValueOnce({ data: { data: { id: 22, status: 'approved' } } });
    deleteMock.mockResolvedValueOnce({ data: { message: 'Deleted' } });

    const updated = await service.updateEngagement(11, { event_name: 'Updated' });
    const reviewed = await service.reviewExcuse(22, { status: 'approved', review_notes: 'ok' });
    const deleted = await service.deleteEngagement(11);

    expect(patchMock).toHaveBeenNthCalledWith(1, 'engagements/11', { event_name: 'Updated' });
    expect(patchMock).toHaveBeenNthCalledWith(2, 'engagements/excuses/22/review', {
      status: 'approved',
      review_notes: 'ok',
    });
    expect(deleteMock).toHaveBeenCalledWith('engagements/11');
    expect(updated).toEqual({ id: 11, event_name: 'Updated' });
    expect(reviewed).toEqual({ id: 22, status: 'approved' });
    expect(deleted).toEqual({ data: { message: 'Deleted' } });
  });
});
