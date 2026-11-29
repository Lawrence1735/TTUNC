import { beforeEach, describe, expect, it, vi } from 'vitest';

const { handlers } = vi.hoisted(() => ({
  handlers: new Set<() => void>(),
}));

vi.mock('./api', () => ({
  registerAuthStateChangeHandler: (handler: () => void) => {
    handlers.add(handler);
    return () => handlers.delete(handler);
  },
}));

describe('authenticated cache', () => {
  beforeEach(() => {
    handlers.clear();
    vi.resetModules();
  });

  it('clears cached data when the authentication state changes', async () => {
    const { createAuthenticatedCache } = await import('./authenticatedCache');
    const cache = createAuthenticatedCache(20_000);
    const loader = vi.fn()
      .mockResolvedValueOnce('first user')
      .mockResolvedValueOnce('second user');

    await expect(cache.read('profile', loader)).resolves.toBe('first user');
    handlers.forEach((handler) => handler());

    await expect(cache.read('profile', loader)).resolves.toBe('second user');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('does not repopulate the cache with a response from the previous session', async () => {
    const { createAuthenticatedCache } = await import('./authenticatedCache');
    const cache = createAuthenticatedCache(20_000);
    let resolveOldRequest: (value: string) => void = () => undefined;
    const oldRequest = cache.read(
      'profile',
      () => new Promise<string>((resolve) => {
        resolveOldRequest = resolve;
      }),
    );

    handlers.forEach((handler) => handler());
    resolveOldRequest('first user');
    await expect(oldRequest).resolves.toBe('first user');

    const loader = vi.fn().mockResolvedValue('second user');
    await expect(cache.read('profile', loader)).resolves.toBe('second user');
    expect(loader).toHaveBeenCalledOnce();
  });
});
