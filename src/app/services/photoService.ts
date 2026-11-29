import { useEffect, useState } from 'react';
import { api } from './api';

// Signed URLs live 30 minutes on the backend; refresh a little earlier so <img> loads never hit an expired signature.
const CACHE_TTL_MS = 20 * 60 * 1000;

type CachedUrl = { url: string | null; expiresAt: number };
const cache = new Map<string, CachedUrl>();
const pending = new Map<string, Promise<string | null>>();

export const getSignedPhotoUrl = (path: string): Promise<string | null> => {
  const cached = cache.get(path);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.url);

  const inFlight = pending.get(path);
  if (inFlight) return inFlight;

  const request = api
    .get<{ data: { url: string } }>('photos/sign', { params: { path } })
    .then((response) => {
      const url = response.data.data.url;
      cache.set(path, { url, expiresAt: Date.now() + CACHE_TTL_MS });
      return url;
    })
    .catch(() => null)
    .finally(() => pending.delete(path));

  pending.set(path, request);
  return request;
};

export const refreshSignedPhotoUrl = (path: string): Promise<string | null> => {
  cache.delete(path);
  return getSignedPhotoUrl(path);
};

export const usePhotoUrl = (path: string | null | undefined): string | null => {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setUrl(null);
    if (!path) return undefined;

    getSignedPhotoUrl(path).then((signed) => {
      if (active) setUrl(signed);
    });

    return () => {
      active = false;
    };
  }, [path]);

  return url;
};
