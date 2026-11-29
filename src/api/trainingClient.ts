import { isAxiosError } from 'axios';
import { api as apiClient } from '../app/services/api';
import { createAuthenticatedCache } from '../app/services/authenticatedCache';

const TRAINING_CACHE_TTL_MS = 20000;
const trainingCache = createAuthenticatedCache(TRAINING_CACHE_TTL_MS);

interface TrainingApiError {
  status?: number;
  message: string;
  data?: unknown;
  errors?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const normalizeTrainingError = (error: unknown, fallback: string): TrainingApiError => {
  const axiosError = isAxiosError(error) ? error : undefined;
  const legacyError = isRecord(error) ? error : undefined;
  const response = axiosError?.response;
  const responseData = response?.data ?? (
    isRecord(legacyError?.response) ? legacyError.response.data : undefined
  );
  const responseRecord = isRecord(responseData) ? responseData : undefined;
  const legacyResponse = isRecord(legacyError?.response) ? legacyError.response : undefined;
  // Laravel validation errors carry a generic message; the field-level reason is in `errors`.
  const fieldErrors = isRecord(responseRecord?.errors) ? Object.values(responseRecord.errors) : [];
  const firstFieldError = fieldErrors.flat().find((value): value is string => typeof value === 'string');
  const status = response?.status
    ?? (typeof legacyResponse?.status === 'number' ? legacyResponse.status : undefined)
    ?? (typeof legacyError?.status === 'number' ? legacyError.status : undefined);
  const message = status === 422 && firstFieldError
    ? firstFieldError
    : typeof responseRecord?.message === 'string'
      ? responseRecord.message
      : typeof legacyError?.message === 'string'
      ? legacyError.message
      : axiosError?.message || fallback;

  return {
    status,
    message,
    data: responseData ?? legacyError?.data,
    errors: responseRecord?.errors ?? legacyError?.errors,
  };
};

const invalidateTrainingCache = () => {
  trainingCache.invalidate();
};
const cachedRead = trainingCache.read;

export interface Trainee {
  id: number;
  user_id: number;
  user?: {
    id: number;
    name: string;
    email: string;
    role?: string;
  };
  completion_rate: number;
  resolved_completion_rate?: number;
  current_status: 'active' | 'inactive' | 'completed' | 'dropped' | 'graduated';
  member_status?: 'active' | 'inactive' | 'graduated';
  chapter?: string;
  chapters_completed?: Record<number, boolean>;
  instrument?: string;
  voice?: string;
  deactivation_note?: string;
  total_expected_sessions: number;
  date_joined?: string;
  created_at?: string;
  updated_at?: string;
}

export interface TraineeResponse {
  data: Trainee[];
  meta?: {
    total: number;
    per_page: number;
    current_page: number;
  };
}

export interface AttendanceRecordApi {
  id: number;
  trainee_id: number;
  traineeId?: number;
  session_date: string;
  sessionDate?: string;
  status: 'present' | 'absent' | 'excused' | 'unmarked';
  no_practice: boolean;
  noPractice?: boolean;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  trainee?: {
    id: number;
    user_id: number;
    user?: {
      id: number;
      name: string;
      email: string;
    };
  };
}

export interface AttendanceSessionApi {
  session_date?: string;
  sessionDate?: string;
  date?: string;
  no_practice?: boolean;
  noPractice?: boolean;
  attendees?: Record<string, 'present' | 'absent' | 'excused' | 'unmarked'>;
  marked_at?: Record<string, string>;
}

export class TrainingClient {
  /**
   * Fetch all trainees
   */
  async getTrainees(options?: { includeScholars?: boolean }): Promise<Trainee[]> {
    try {
      const baseParams = new URLSearchParams();
      if (options?.includeScholars) {
        baseParams.append('include_scholars', '1');
        // Scholar trainee profiles are created by an explicit POST, not as a side effect of the read.
        // A failed sync must not block the read; the list just won't include newly created profiles.
        try {
          await apiClient.post('training/trainees/sync-scholars');
        } catch (syncErr: unknown) {
          console.warn('Scholar trainee sync failed; loading existing trainees:', syncErr);
        }
      }
      return await cachedRead(`training/trainees?${baseParams.toString()}`, async () => {
        // The API paginates (20 per page); walk every page so no trainee is missing.
        const rows: Trainee[] = [];
        let page = 1;
        let lastPage = 1;
        do {
          const params = new URLSearchParams(baseParams);
          params.append('page', String(page));
          const response = await apiClient.get('training/trainees', { params });
          const body = response.data;
          const pageRows = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
          rows.push(...pageRows);
          lastPage = Number(body?.last_page) || 1;
          page += 1;
        } while (page <= lastPage);
        return rows;
      });
    } catch (err: unknown) {
      console.error('Failed to fetch trainees:', err);
      throw normalizeTrainingError(err, 'Failed to fetch trainees');
    }
  }

  /**
   * Get specific trainee by ID
   */
  async getTrainee(traineeId: number): Promise<Trainee> {
    try {
      return await cachedRead(`training/trainees/${traineeId}`, async () => {
        const response = await apiClient.get(`training/trainees/${traineeId}`);
        return response.data?.data || response.data;
      });
    } catch (err: unknown) {
      console.error(`Failed to fetch trainee ${traineeId}:`, err);
      throw normalizeTrainingError(err, `Failed to fetch trainee ${traineeId}`);
    }
  }

  /**
   * Update trainee (status, completion rate, etc.)
   */
  async updateTrainee(traineeId: number, updates: Partial<Trainee>): Promise<Trainee> {
    try {
      const response = await apiClient.patch(`training/trainees/${traineeId}`, updates);
      invalidateTrainingCache();
      return response.data?.data || response.data;
    } catch (err: unknown) {
      console.error(`Failed to update trainee ${traineeId}:`, err);
      throw normalizeTrainingError(err, `Failed to update trainee ${traineeId}`);
    }
  }

  /**
   * Fetch attendance rows
   */
  async getAttendance(filters?: { trainee_id?: number; date_from?: string; date_to?: string }): Promise<AttendanceRecordApi[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.trainee_id) params.append('trainee_id', filters.trainee_id.toString());
      if (filters?.date_from) params.append('date_from', filters.date_from);
      if (filters?.date_to) params.append('date_to', filters.date_to);
      return await cachedRead(`training/attendance?${params.toString()}`, async () => {
        const response = await apiClient.get('training/attendance', { params });
        const data = response.data?.data || response.data || [];
        return Array.isArray(data) ? data : [];
      });
    } catch (err: unknown) {
      console.error('Failed to fetch attendance:', err);
      throw normalizeTrainingError(err, 'Failed to fetch attendance');
    }
  }

  async getAttendanceSessions(talentGroup?: string): Promise<AttendanceSessionApi[]> {
    try {
      const cacheKey = talentGroup
        ? `training/attendance/sessions?talent_group=${encodeURIComponent(talentGroup)}`
        : 'training/attendance/sessions';
      return await cachedRead(cacheKey, async () => {
        const response = talentGroup
          ? await apiClient.get('training/attendance/sessions', { params: { talent_group: talentGroup } })
          : await apiClient.get('training/attendance/sessions');
        const data = response.data?.data || response.data || [];
        return Array.isArray(data) ? data : [];
      });
    } catch (err: unknown) {
      console.error('Failed to fetch attendance sessions:', err);
      throw normalizeTrainingError(err, 'Failed to fetch attendance sessions');
    }
  }

  async saveAttendanceSession(data: {
    session_date: string;
    no_practice?: boolean;
    talent_group?: string;
  }): Promise<any> {
    try {
      const response = await apiClient.post('training/attendance/sessions', data);
      invalidateTrainingCache();
      return response.data?.data || response.data;
    } catch (err: unknown) {
      console.error('Failed to save training session:', err);
      throw normalizeTrainingError(err, 'Failed to save training session');
    }
  }

  /**
   * Save one session attendance batch
   */
  async upsertAttendanceSession(data: {
    session_date: string;
    no_practice?: boolean;
    talent_group?: string;
    records: Array<{ trainee_id: number; status: 'present' | 'absent' | 'excused' | 'unmarked' }>;
  }): Promise<any> {
    try {
      const response = await apiClient.post('training/attendance/batch', data);
      invalidateTrainingCache();
      return response.data?.data || response.data;
    } catch (err: unknown) {
      console.error('Failed to upsert attendance session:', err);
      throw normalizeTrainingError(err, 'Failed to save attendance session');
    }
  }

  /**
   * Delete all attendance records for one session date.
   * Evaluators must pass talent_group; the API rejects the request otherwise.
   */
  async deleteAttendanceSession(sessionDate: string, talentGroup?: string): Promise<any> {
    try {
      const response = await apiClient.delete(`training/attendance/session/${sessionDate}`, {
        params: talentGroup ? { talent_group: talentGroup } : undefined,
      });
      invalidateTrainingCache();
      return response.data?.data || response.data;
    } catch (err: unknown) {
      console.error('Failed to delete attendance session:', err);
      throw normalizeTrainingError(err, 'Failed to delete attendance session');
    }
  }

  /**
   * Clear all attendance records visible to current user scope
   */
  async clearAttendance(talentGroup?: string): Promise<any> {
    try {
      const response = await apiClient.delete('training/attendance', {
        params: talentGroup ? { talent_group: talentGroup } : undefined,
      });
      invalidateTrainingCache();
      return response.data?.data || response.data;
    } catch (err: unknown) {
      console.error('Failed to clear attendance:', err);
      throw normalizeTrainingError(err, 'Failed to clear attendance');
    }
  }

  /**
   * Create a new evaluation
   */
  async createEvaluation(data: any): Promise<any> {
    try {
      const response = await apiClient.post('training/evaluations', data);
      invalidateTrainingCache();
      return response.data?.data || response.data;
    } catch (err: unknown) {
      console.error('Failed to create evaluation:', err);
      throw normalizeTrainingError(err, 'Failed to create evaluation');
    }
  }

  /**
   * Update an existing evaluation
   */
  async updateEvaluation(evaluationId: number, data: any): Promise<any> {
    try {
      const response = await apiClient.patch(`training/evaluations/${evaluationId}`, data);
      invalidateTrainingCache();
      return response.data?.data || response.data;
    } catch (err: unknown) {
      console.error(`Failed to update evaluation ${evaluationId}:`, err);
      throw normalizeTrainingError(err, `Failed to update evaluation ${evaluationId}`);
    }
  }

  /**
   * Promote a trainee to scholar after passing their final evaluation
   */
  async promoteTrainee(traineeId: number): Promise<{ message: string; user: any }> {
    try {
      const response = await apiClient.post(`training/trainees/${traineeId}/promote`);
      invalidateTrainingCache();
      return response.data;
    } catch (err: unknown) {
      console.error(`Failed to promote trainee ${traineeId}:`, err);
      throw normalizeTrainingError(err, `Failed to promote trainee ${traineeId}`);
    }
  }

  /**
   * Fetch all evaluations
   */
  async getEvaluations(filters?: { trainee_id?: number; status?: string }): Promise<any[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.trainee_id) params.append('trainee_id', filters.trainee_id.toString());
      if (filters?.status) params.append('status', filters.status);

      return await cachedRead(`training/evaluations?${params.toString()}`, async () => {
        const response = await apiClient.get('training/evaluations', { params });
        const data = response.data?.data || response.data || [];
        return Array.isArray(data) ? data : [];
      });
    } catch (err: unknown) {
      console.error('Failed to fetch evaluations:', err);
      throw normalizeTrainingError(err, 'Failed to fetch evaluations');
    }
  }
}

export default new TrainingClient();
