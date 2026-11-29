import { beforeEach, describe, expect, it, vi } from 'vitest';

const { postMock, getMock, setTokenMock, clearTokenMock, getStoredTokenMock } = vi.hoisted(() => ({
  postMock: vi.fn(),
  getMock: vi.fn(),
  setTokenMock: vi.fn(),
  clearTokenMock: vi.fn(),
  getStoredTokenMock: vi.fn(),
}));

vi.mock('./api', () => ({
  api: {
    post: postMock,
    get: getMock,
  },
  setToken: setTokenMock,
  clearToken: clearTokenMock,
  getToken: getStoredTokenMock,
}));

import { authService } from './authService';

describe('authService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getStoredTokenMock.mockReturnValue('token-123');
  });

  it('login stores token and normalizes backend user fields', async () => {
    postMock.mockResolvedValueOnce({
      data: {
        token: 'token-123',
        user: {
          id: 42,
          name: 'Test User',
          email: 'test@example.com',
          role: 'trainee',
          talent_group: 'marching-band',
          training_status: 'active',
          application_status: 'approved',
          scholarship_percentage: '75',
        },
      },
    });

    const result = await authService.login({ email: 'test@example.com', password: 'secret' });

    expect(postMock).toHaveBeenCalledWith('auth/login', {
      email: 'test@example.com',
      password: 'secret',
    });
    expect(setTokenMock).toHaveBeenCalledWith('token-123');
    expect(result.token).toBe('token-123');
    expect(result.user.talentGroup).toBe('marching-band');
    expect(result.user.trainingStatus).toBe('active');
    expect(result.user.applicationStatus).toBe('approved');
    expect(result.user.scholarshipPercentage).toBe(75);
  });

  it('me normalizes user fields from backend payload', async () => {
    getMock.mockResolvedValueOnce({
      data: {
        id: 7,
        name: 'Jane Scholar',
        email: 'jane@example.com',
        role: 'scholar',
        talent_group: 'dance-club',
        scholarship_percentage: 60,
      },
    });

    const user = await authService.me();

    expect(getMock).toHaveBeenCalledWith('me');
    expect(user.talentGroup).toBe('dance-club');
    expect(user.scholarshipPercentage).toBe(60);
  });

  it('logout clears token even when API call fails', async () => {
    postMock.mockRejectedValueOnce(new Error('network error'));

    await expect(authService.logout()).rejects.toThrow('network error');

    expect(postMock).toHaveBeenCalledWith('logout');
    expect(clearTokenMock).toHaveBeenCalledTimes(1);
  });

  it('logout treats an already-invalid token as logged out', async () => {
    postMock.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 401 },
    });

    await expect(authService.logout()).resolves.toBeUndefined();

    expect(postMock).toHaveBeenCalledWith('logout');
    expect(clearTokenMock).toHaveBeenCalledTimes(1);
  });

  it('logout skips the API request when no token remains', async () => {
    getStoredTokenMock.mockReturnValueOnce(null);

    await expect(authService.logout()).resolves.toBeUndefined();

    expect(postMock).not.toHaveBeenCalled();
    expect(clearTokenMock).toHaveBeenCalledTimes(1);
  });

  it('forgotPassword and resetPassword return backend message', async () => {
    postMock
      .mockResolvedValueOnce({ data: { message: 'Reset link sent.' } })
      .mockResolvedValueOnce({ data: { message: 'Password updated.' } });

    const forgot = await authService.forgotPassword({ email: 'user@example.com', role: 'student' });
    const reset = await authService.resetPassword({
      email: 'user@example.com',
      token: 'abc123',
      password: 'NewPass#2026',
      password_confirmation: 'NewPass#2026',
    });

    expect(forgot.message).toBe('Reset link sent.');
    expect(reset.message).toBe('Password updated.');
    expect(postMock).toHaveBeenNthCalledWith(1, 'auth/forgot-password', {
      email: 'user@example.com',
      role: 'student',
    });
    expect(postMock).toHaveBeenNthCalledWith(2, 'auth/reset-password', {
      email: 'user@example.com',
      token: 'abc123',
      password: 'NewPass#2026',
      password_confirmation: 'NewPass#2026',
    });
  });

  it('getStoredUser returns null to enforce /me revalidation', () => {
    expect(authService.getStoredUser()).toBeNull();
  });
});
