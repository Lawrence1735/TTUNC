import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock, postMock, patchMock, deleteMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock('./api', () => ({
  api: {
    get: getMock,
    post: postMock,
    patch: patchMock,
    delete: deleteMock,
  },
}));

const loadService = async () => {
  vi.resetModules();
  const mod = await import('./productService');
  return mod.default;
};

describe('productService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getProducts forwards filter params and returns payload', async () => {
    const service = await loadService();
    getMock.mockResolvedValueOnce({ data: [{ id: 1, name: 'Uniform A' }] });

    const products = await service.getProducts({ talent_group: 'marching-band', type: 'uniform' });

    expect(getMock).toHaveBeenCalledWith('products', {
      params: { talent_group: 'marching-band', type: 'uniform' },
    });
    expect(products[0]?.id).toBe(1);
  });

  it('create/update map response payloads', async () => {
    const service = await loadService();

    postMock.mockResolvedValueOnce({ data: { id: 2, name: 'Clarinet' } });
    patchMock.mockResolvedValueOnce({ data: { id: 2, name: 'Clarinet Updated' } });

    const created = await service.createProduct({ name: 'Clarinet' });
    const updated = await service.updateProduct(2, { name: 'Clarinet Updated' });

    expect(postMock).toHaveBeenCalledWith('products', { name: 'Clarinet' });
    expect(patchMock).toHaveBeenCalledWith('products/2', { name: 'Clarinet Updated' });
    expect(created).toEqual({ id: 2, name: 'Clarinet' });
    expect(updated).toEqual({ id: 2, name: 'Clarinet Updated' });
  });

  it('assignAccessory returns the assigned quantity record', async () => {
    const service = await loadService();
    const assigned = {
      id: 8,
      type: 'accessory',
      quantity: 2,
      assigned_to: 21,
      status: 'assigned',
    };
    postMock.mockResolvedValueOnce({ data: { data: assigned } });

    await expect(service.assignAccessory(4, { assigned_to: 21, quantity: 2 })).resolves.toEqual(assigned);
    expect(postMock).toHaveBeenCalledWith('products/4/assign-accessory', {
      assigned_to: 21,
      quantity: 2,
    });
  });

  it('return lifecycle endpoints map nested data payloads', async () => {
    const service = await loadService();

    postMock
      .mockResolvedValueOnce({ data: { data: { id: 3, status: 'return_pending' } } })
      .mockResolvedValueOnce({ data: { data: { id: 3, status: 'assigned' } } })
      .mockResolvedValueOnce({ data: { data: { id: 3, status: 'returned' } } });

    const requested = await service.requestReturn(3);
    const cancelled = await service.cancelReturn(3);
    const completed = await service.completeReturn(3, { condition: 'good', notes: 'ok' });

    expect(postMock).toHaveBeenNthCalledWith(1, 'products/3/request-return');
    expect(postMock).toHaveBeenNthCalledWith(2, 'products/3/cancel-return');
    expect(postMock).toHaveBeenNthCalledWith(3, 'products/3/complete-return', {
      condition: 'good',
      notes: 'ok',
    });
    expect(requested.status).toBe('return_pending');
    expect(cancelled.status).toBe('assigned');
    expect(completed.status).toBe('returned');
  });

  it('getPendingReturns and deleteProduct hit expected endpoints', async () => {
    const service = await loadService();

    getMock.mockResolvedValueOnce({ data: [{ id: 4, status: 'return_pending' }] });
    deleteMock.mockResolvedValueOnce({ data: { message: 'Deleted' } });

    const pending = await service.getPendingReturns();
    const deleted = await service.deleteProduct(4);

    expect(getMock).toHaveBeenCalledWith('products/returns/pending');
    expect(deleteMock).toHaveBeenCalledWith('products/4');
    expect(pending[0]?.id).toBe(4);
    expect(deleted).toEqual({ data: { message: 'Deleted' } });
  });
});
