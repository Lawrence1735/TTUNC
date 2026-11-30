/**
 * api.ts
 * Base Axios client for TalentTrackUNC.
 * All requests go to the Laravel backend at /api/v1.
 */

import axios, { AxiosError, type AxiosInstance } from 'axios';

let inMemoryToken: string | null = null;
const TOKEN_STORAGE_KEY = 'ttunc_auth_token';
const authStateChangeHandlers = new Set<() => void>();

const notifyAuthStateChange = () => {
  authStateChangeHandlers.forEach((handler) => handler());
};

export const registerAuthStateChangeHandler = (handler: () => void) => {
  authStateChangeHandlers.add(handler);
  return () => authStateChangeHandlers.delete(handler);
};

const readStoredToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
};

const writeStoredToken = (token: string | null) => {
  if (typeof window === 'undefined') return;

  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
};

inMemoryToken = readStoredToken();

// ── Config ────────────────────────────────────────────────────────────────────
const configuredApiUrl = import.meta.env.VITE_API_URL;
if (import.meta.env.PROD && !configuredApiUrl) {
  throw new Error('VITE_API_URL must be set when building for production.');
}
const rawApiUrl = (configuredApiUrl ?? 'http://127.0.0.1:8000').replace(/\/+$/, '');
/** Backend origin without the /api/v1 suffix. Use for building absolute storage/photo URLs. */
export const API_BASE_URL = rawApiUrl.replace(/\/api\/v1$/i, '');
const API_BASE = `${API_BASE_URL}/api/v1`;

// ── Axios instance ─────────────────────────────────────────────────────────────
export const api: AxiosInstance = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  withCredentials: false, // Using token auth (Sanctum), not cookie sessions
});

// ── Request interceptor — attach token ────────────────────────────────────────
api.interceptors.request.use((config) => {
  const token = inMemoryToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── Response interceptor — handle 401 globally ────────────────────────────────
api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      const requestUrl = error.config?.url ?? '';
      const isAuthLoginRequest = requestUrl.includes('auth/login');

      // Keep login failures local to the login form. Only clear stale auth state
      // for protected endpoint 401 responses.
      if (!isAuthLoginRequest) {
        clearToken();
      }
    }
    return Promise.reject(error);
  },
);

// ── Token helpers ─────────────────────────────────────────────────────────────
export const setToken = (token: string) => {
  const changed = inMemoryToken !== token;
  inMemoryToken = token;
  writeStoredToken(token);
  if (changed) notifyAuthStateChange();
};
export const clearToken = () => {
  const changed = inMemoryToken !== null;
  inMemoryToken = null;
  writeStoredToken(null);
  if (changed) notifyAuthStateChange();
};
export const getToken = () => inMemoryToken ?? readStoredToken();
