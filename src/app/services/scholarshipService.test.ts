import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
}));

vi.mock('./api', () => ({
  registerAuthStateChangeHandler: vi.fn(),
  api: {
    get: getMock,
  },
}));

const loadService = async () => {
  vi.resetModules();
  const mod = await import('./scholarshipService');
  return mod.default;
};

describe('scholarshipService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getBenefits caches repeated reads', async () => {
    const service = await loadService();
    getMock.mockResolvedValue({ data: { data: [{ id: 'b1', name: 'Allowance' }] } });

    const a = await service.getBenefits();
    const b = await service.getBenefits();

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(a[0]?.id).toBe('b1');
    expect(b[0]?.id).toBe('b1');
  });

  it('getRenewals forwards params and uses cache key by user_id', async () => {
    const service = await loadService();
    getMock.mockResolvedValue({ data: { data: [{ id: 10, user_id: 7 }] } });

    const first = await service.getRenewals({ user_id: 7 });
    const second = await service.getRenewals({ user_id: 7 });

    expect(getMock).toHaveBeenCalledWith('scholarship/renewals', { params: { user_id: 7 } });
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(first[0]?.id).toBe(10);
    expect(second[0]?.id).toBe(10);
  });
});
