import { registerAuthStateChangeHandler } from './api';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

export const createAuthenticatedCache = (ttlMs: number) => {
  const readCache = new Map<string, CacheEntry<unknown>>();
  const inFlight = new Map<string, Promise<unknown>>();
  let generation = 0;

  const invalidate = () => {
    generation += 1;
    readCache.clear();
    inFlight.clear();
  };

  registerAuthStateChangeHandler(invalidate);

  const read = async <T>(key: string, loader: () => Promise<T>): Promise<T> => {
    const now = Date.now();
    const existing = readCache.get(key);
    if (existing && existing.expiresAt > now) return existing.value as T;

    const running = inFlight.get(key);
    if (running) return running as Promise<T>;

    const requestGeneration = generation;
    const request = loader()
      .then((result) => {
        if (requestGeneration === generation) {
          readCache.set(key, { value: result, expiresAt: Date.now() + ttlMs });
        }
        return result;
      })
      .finally(() => {
        if (inFlight.get(key) === request) inFlight.delete(key);
      });

    inFlight.set(key, request);
    return request;
  };

  return { read, invalidate };
};
