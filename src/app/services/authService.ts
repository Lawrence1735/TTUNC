/**
 * authService.ts
 * Wraps POST /api/v1/auth/login, POST /api/v1/auth/logout, GET /api/v1/auth/me
 */

import { isAxiosError } from 'axios';
import { api, setToken, clearToken, getToken } from './api';
import { normalizePersonName } from '../utils/nameNormalization';

// ── Types (mirrors UserResource from Laravel) ─────────────────────────────────
export interface AuthUser {
  id: string | number;
  name: string;
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
  /** Post-nominal credentials, e.g. "LPT". Only officer roles keep it. */
  suffix?: string | null;
  /** "Name, Suffix" when a suffix is set, otherwise the name. */
  display_name?: string;
  email: string;
  role: 'ssfgo' | 'cultural_arts_head' | 'director' | 'scholar' | 'student' | 'trainee' | 'registrar';
  talent_group?: string | null;
  /** Groups a director may switch to (from the server). */
  talent_groups?: string[];
  /** True until a turnover account changes its temporary password. */
  must_change_password?: boolean;
  talentGroup?: string;
  student_id?: string | null;
  birthdate?: string | null;
  age?: number | string | null;
  gender?: string | null;
  phone?: string;
  permanent_street?: string | null;
  permanent_barangay?: string | null;
  permanent_city?: string | null;
  permanent_province?: string | null;
  permanent_region?: string | null;
  residing_address?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_relationship?: string | null;
  emergency_contact_mobile?: string | null;
  scholarship_percentage?: number | string | null;
  scholarshipPercentage?: number;
  is_active?: boolean;
  member_status?: 'active' | 'inactive' | 'dropped' | 'graduated' | null;
  memberStatus?: 'active' | 'inactive' | 'dropped' | 'graduated';
  trainingStatus?: string;
  applicationStatus?: string;
  dateJoined?: string | null;
  becameScholarAt?: string | null;
  created_at?: string;
}

type BackendAuthUser = AuthUser & {
  talent_group?: string | null;
  training_status?: string | null;
  application_status?: string | null;
};

const normalizeAuthUser = (rawUser: BackendAuthUser): AuthUser => {
  const rawScholarshipPercentage = rawUser.scholarship_percentage ?? rawUser.scholarshipPercentage;
  const scholarshipPercentage =
    rawScholarshipPercentage == null || rawScholarshipPercentage === ''
      ? undefined
      : Number(rawScholarshipPercentage);

  return {
    ...rawUser,
    name: normalizePersonName(rawUser.name),
    first_name: rawUser.first_name != null ? normalizePersonName(rawUser.first_name) : rawUser.first_name,
    middle_name: rawUser.middle_name != null ? normalizePersonName(rawUser.middle_name) : rawUser.middle_name,
    last_name: rawUser.last_name != null ? normalizePersonName(rawUser.last_name) : rawUser.last_name,
    talentGroup: rawUser.talent_group ?? rawUser.talentGroup ?? undefined,
    trainingStatus: rawUser.training_status ?? rawUser.trainingStatus ?? undefined,
    memberStatus: rawUser.member_status ?? rawUser.memberStatus ?? undefined,
    applicationStatus: rawUser.application_status ?? rawUser.applicationStatus ?? undefined,
    scholarshipPercentage: Number.isFinite(scholarshipPercentage) ? scholarshipPercentage : undefined,
  };
};

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface PositionHistoryRow {
  id: number;
  position: string;
  talent_group: string | null;
  holder_name: string | null;
  holder_email: string | null;
  starts_at: string | null;
  ends_at: string | null;
  changed_by: string | null;
}

export interface PositionTurnoverPayload {
  assignment_id: number;
  /** The signed-in user's own password, required before any turnover. */
  current_password: string;
  /** Set to attach an existing user instead of creating a new one. */
  existing_user_id?: number;
  name?: string;
  email?: string;
  password?: string;
  suffix?: string;
}

export interface TurnoverCandidate {
  id: number;
  name: string;
  display_name?: string;
  email: string;
}

export interface PositionTurnoverResponse {
  message: string;
  user_id: number;
  /** True when the signed-in user turned over their own position and was deactivated. */
  signed_out?: boolean;
}

export interface ForgotPasswordPayload {
  email: string;
  role?: 'ssfgo' | 'cultural_arts_head' | 'director' | 'scholar' | 'trainee' | 'student' | 'registrar';
}

export interface ResetPasswordPayload {
  email: string;
  token: string;
  password: string;
  password_confirmation: string;
}

// ── Auth service ──────────────────────────────────────────────────────────────
export const authService = {
  /**
   * Authenticate and store the token.
   * Returns the user so the caller can update app state immediately.
   */
  async login(payload: LoginPayload): Promise<LoginResponse> {
    const { data } = await api.post<LoginResponse>('auth/login', payload);
    const user = normalizeAuthUser(data.user as BackendAuthUser);
    setToken(data.token);
    return { token: data.token, user };
  },

  async logout(): Promise<void> {
    if (!getToken()) {
      clearToken();
      return;
    }

    try {
      await api.post('logout');
    } catch (error) {
      if (!isAxiosError(error) || error.response?.status !== 401) throw error;
    } finally {
      clearToken();
    }
  },

  async me(): Promise<AuthUser> {
    const { data } = await api.get<BackendAuthUser>('me');
    return normalizeAuthUser(data);
  },

  async switchTalentGroup(talentGroup: string): Promise<{ talent_group: string; talent_groups: string[] }> {
    const { data } = await api.patch<{ talent_group: string; talent_groups: string[] }>('me/talent-group', {
      talent_group: talentGroup,
    });
    return data;
  },

  async positionHistory(): Promise<PositionHistoryRow[]> {
    const { data } = await api.get<{ data: PositionHistoryRow[] }>('position-history');
    return data.data;
  },

  async confirmPassword(password: string): Promise<void> {
    await api.post('auth/confirm-password', { password });
  },

  async positionTurnover(payload: PositionTurnoverPayload): Promise<PositionTurnoverResponse> {
    const { data } = await api.post<PositionTurnoverResponse>('position-turnover', payload);
    return data;
  },

  async positionTurnoverCandidates(assignmentId: number): Promise<TurnoverCandidate[]> {
    const { data } = await api.get<{ data: TurnoverCandidate[] }>('position-turnover/candidates', {
      params: { assignment_id: assignmentId },
    });
    return data.data;
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await api.post('auth/change-password', {
      current_password: currentPassword,
      new_password: newPassword,
      new_password_confirmation: newPassword,
    });
  },

  async forgotPassword(payload: ForgotPasswordPayload): Promise<{ message: string }> {
    const { data } = await api.post<{ message: string }>('auth/forgot-password', payload);
    return data;
  },

  async resetPassword(payload: ResetPasswordPayload): Promise<{ message: string }> {
    const { data } = await api.post<{ message: string }>('auth/reset-password', payload);
    return data;
  },

  /**
   * Rehydrate user from storage.
   * Intentionally returns null: authentication state is validated from backend /me.
   */
  getStoredUser(): AuthUser | null {
    return null;
  },
};
