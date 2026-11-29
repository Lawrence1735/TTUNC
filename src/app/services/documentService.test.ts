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
  const mod = await import('./documentService');
  return mod.default;
};

describe('documentService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getDocuments forwards params and returns data list', async () => {
    const service = await loadService();
    getMock.mockResolvedValueOnce({ data: { data: [{ id: 1, title: 'Contract' }] } });

    const result = await service.getDocuments({ category: 'scholarship-contract', talent_group: 'marching-band' });

    expect(getMock).toHaveBeenCalledWith('documents', {
      params: { category: 'scholarship-contract', talent_group: 'marching-band' },
    });
    expect(result).toEqual([{ id: 1, title: 'Contract' }]);
  });

  it('getDocuments caches repeated reads for same params', async () => {
    const service = await loadService();
    getMock.mockResolvedValue({ data: { data: [{ id: 2, title: 'Report' }] } });

    const a = await service.getDocuments({ search: 'report' });
    const b = await service.getDocuments({ search: 'report' });

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(a[0]?.id).toBe(2);
    expect(b[0]?.id).toBe(2);
  });

  it('uploadDocument invalidates read cache', async () => {
    const service = await loadService();

    getMock.mockResolvedValueOnce({ data: { data: [{ id: 3, title: 'Before Upload' }] } });
    await service.getDocuments();
    expect(getMock).toHaveBeenCalledTimes(1);

    postMock.mockResolvedValueOnce({ data: { data: { id: 4, title: 'Uploaded' } } });
    const file = new File(['hello'], 'proof.pdf', { type: 'application/pdf' });
    await service.uploadDocument(file, {
      title: 'Uploaded',
      category: 'performance-report',
      tags: ['alpha', 'beta'],
    });

    getMock.mockResolvedValueOnce({ data: { data: [{ id: 4, title: 'Uploaded' }] } });
    await service.getDocuments();

    expect(postMock).toHaveBeenCalledWith(
      'documents',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('update and delete invalidate cache and return mapped responses', async () => {
    const service = await loadService();

    patchMock.mockResolvedValueOnce({ data: { data: { id: 5, title: 'Updated' } } });
    const updated = await service.updateDocument(5, { title: 'Updated' });

    deleteMock.mockResolvedValueOnce({ data: { message: 'Deleted' } });
    const deleted = await service.deleteDocument(5);

    expect(patchMock).toHaveBeenCalledWith('documents/5', { title: 'Updated' });
    expect(updated).toEqual({ id: 5, title: 'Updated' });
    expect(deleteMock).toHaveBeenCalledWith('documents/5');
    expect(deleted).toEqual({ data: { message: 'Deleted' } });
  });
});
