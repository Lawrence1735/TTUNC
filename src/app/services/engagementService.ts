/**
 * engagementService.ts
 * Covers /api/v1/engagements/*
 */

import { api } from './api';
import { createAuthenticatedCache } from './authenticatedCache';

const ENGAGEMENT_CACHE_TTL_MS = 20000;
const engagementCache = createAuthenticatedCache(ENGAGEMENT_CACHE_TTL_MS);

const invalidateEngagementCache = () => {
  engagementCache.invalidate();
};
const cachedRead = engagementCache.read;

export interface EngagementExcuse {
  id: number;
  engagement_id: number;
  user_id: number;
  reason: string;
  session_date?: string | null;
  attachment_path?: string | null;
  attachment_name?: string | null;
  attachment_mime?: string | null;
  attachment_size?: number | null;
  status: 'pending' | 'approved' | 'rejected';
  submitted_at: string | null;
  reviewed_at: string | null;
  reviewed_by?: number | null;
  review_notes?: string | null;
  engagement?: Engagement;
  user?: { id: number; name: string; email?: string | null };
}

export interface EngagementAttendance {
  id: number;
  engagement_id: number;
  user_id: number;
  session_date: string;
  status: 'present' | 'absent' | 'excused';
  created_at?: string | null;
  updated_at?: string | null;
}

export interface EngagementRosterScholar {
  id: number;
  user_id: number;
  name: string;
  talent_group: string | null;
  member_status: string;
  is_active: boolean;
  became_scholar_at: string;
}

export interface Engagement {
  id: number | string;
  event_name: string;
  description: string | null;
  date: string;          // YYYY-MM-DD
  time: string;          // HH:MM
  end_time?: string | null;
  recurrence_frequency?: 'none' | 'daily' | 'weekly' | 'custom';
  recurrence_days?: string[] | null;
  recurrence_until?: string | null;
  recurrence_exceptions?: string[] | null;
  assigned_scholars?: Array<{ id: number; name: string }> | number[];
  series_id?: number;
  occurrence_date?: string;
  scholar_eligible_from?: string | null;
  venue: string;
  organization_name?: string | null;
  contact_person?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  attachments?: Array<{
    name: string;
    size?: number;
    type?: string;
    attachment_index?: number;
    url?: string;
    path?: string;
    available?: boolean;
  }> | null;
  talent_groups: string[] | null;
  type: 'performance' | 'rehearsal' | 'workshop' | 'competition';
  status: 'scheduled' | 'completed' | 'cancelled' | 'pending_admin_approval' | 'pending_director_approval' | 'rejected';
  rejection_reason?: string | null;
  current_user_excuse?: EngagementExcuse | null;
  current_user_excuses?: EngagementExcuse[] | null;
}

const withOccurrenceExcuse = (row: Engagement, dateKey: string): Engagement => ({
  ...row,
  current_user_excuse: row.current_user_excuses?.find((excuse) => excuse.session_date?.slice(0, 10) === dateKey) ?? null,
});

const expandRecurrences = (rows: Engagement[]): Engagement[] => rows.flatMap((row) => {
  const frequency = row.recurrence_frequency ?? 'none';
  const eligibleFrom = row.scholar_eligible_from?.slice(0, 10);
  if (!row.date) return eligibleFrom ? [] : [row];
  const startKey = row.date.slice(0, 10);
  if (frequency === 'none' || !row.recurrence_until) {
    return !eligibleFrom || startKey >= eligibleFrom ? [withOccurrenceExcuse(row, startKey)] : [];
  }

  const [startYear, startMonth, startDay] = startKey.split('-').map(Number);
  const [endYear, endMonth, endDay] = row.recurrence_until.slice(0, 10).split('-').map(Number);
  const start = new Date(startYear, startMonth - 1, startDay);
  const end = new Date(endYear, endMonth - 1, endDay);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return !eligibleFrom || startKey >= eligibleFrom ? [withOccurrenceExcuse(row, startKey)] : [];
  }

  const weekdayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const days = row.recurrence_days?.length
    ? row.recurrence_days
    : frequency === 'weekly'
      ? [weekdayKeys[start.getDay()]]
      : [];
  const exceptions = new Set((row.recurrence_exceptions ?? []).map((date) => date.slice(0, 10)));
  const occurrences: Engagement[] = [];
  const cursor = new Date(start);

  for (let count = 0; cursor <= end && count <= 730; cursor.setDate(cursor.getDate() + 1), count += 1) {
    const dateKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    const matches = frequency === 'daily'
      || ((frequency === 'weekly' || frequency === 'custom') && days.includes(weekdayKeys[cursor.getDay()]));
    if (matches && !exceptions.has(dateKey) && (!eligibleFrom || dateKey >= eligibleFrom)) {
      occurrences.push({ ...withOccurrenceExcuse(row, dateKey), series_id: Number(row.id), occurrence_date: dateKey, date: dateKey });
    }
  }

  return occurrences.length > 0 ? occurrences : [];
});

const buildEngagementFormData = (data: Partial<Engagement>, files: File[]): FormData => {
  const form = new FormData();
  Object.entries(data).forEach(([key, value]) => {
    if (value === null || value === undefined) return;
    if (Array.isArray(value)) {
      value.forEach((item) => form.append(`${key}[]`, String(item)));
      return;
    }
    form.append(key, String(value));
  });
  files.forEach((file) => form.append('attachment_files[]', file));
  return form;
};

const engagementService = {
  getEngagements: () =>
    cachedRead('engagements', () => api.get<{ data: Engagement[] }>('engagements').then(r => r.data.data))
      .then(expandRecurrences),

  getRehearsals: () =>
    cachedRead('engagements/rehearsals', () => api.get<{ data: Engagement[] }>('engagements/rehearsals').then(r => r.data.data))
      .then(expandRecurrences),

  getAttendance: (params?: { engagement_id?: number | string; session_date?: string }) =>
    api.get<{ data: EngagementAttendance[] }>('engagements/attendance', { params }).then(r => r.data.data),

  getAttendanceRoster: (params: { engagement_id: number | string; session_date: string }) =>
    api.get<{ data: EngagementRosterScholar[] }>('engagements/attendance/roster', { params }).then(r => r.data.data),

  downloadAttachment: (engagementId: number | string, attachmentIndex: number) =>
    api.get<Blob>(`engagements/${engagementId}/attachments/${attachmentIndex}`, { responseType: 'blob' }).then(r => r.data),

  saveAttendance: (
    engagementId: number | string,
    sessionDate: string,
    records: Array<{ user_id: number; status: EngagementAttendance['status'] }>,
  ) =>
    api.post(`engagements/${engagementId}/attendance`, {
      session_date: sessionDate,
      records,
    }).then(response => {
      invalidateEngagementCache();
      return response.data;
    }),

  createEngagement: (data: Partial<Engagement>, files: File[] = []) => {
    const request = files.length > 0
      ? api.post<{ data: Engagement }>('engagements', buildEngagementFormData(data, files), {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      : api.post<{ data: Engagement }>('engagements', data);

    return request.then(r => {
      invalidateEngagementCache();
      return r.data.data;
    });
  },

  updateEngagement: (id: number | string, data: Partial<Engagement>) =>
    api.patch<{ data: Engagement }>(`engagements/${id}`, data).then(r => {
      invalidateEngagementCache();
      return r.data.data;
    }),

  submitExcuse: (id: number | string, reason: string, sessionDate: string, attachment?: File | null) => {
    const formData = new FormData();
    formData.append('reason', reason);
    formData.append('session_date', sessionDate);
    if (attachment) {
      formData.append('attachment', attachment);
    }

    return api
      .post<{ data: EngagementExcuse }>(`engagements/${id}/excuses`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then(r => {
        invalidateEngagementCache();
        return r.data.data;
      });
  },

  getPendingExcuses: () =>
    cachedRead('engagements/excuses/pending', () => api.get<{ data: EngagementExcuse[] }>('engagements/excuses/pending').then(r => r.data.data)),

  getExcuseAttachments: () =>
    cachedRead('engagements/excuses/attachments', () => api.get<{ data: EngagementExcuse[] }>('engagements/excuses/attachments').then(r => r.data.data)),

  downloadExcuseAttachment: (id: number | string) =>
    api.get<Blob>(`engagements/excuses/${id}/attachment`, { responseType: 'blob' }).then(r => r.data),

  reviewExcuse: (id: number | string, data: { status: 'approved' | 'rejected'; review_notes?: string }) =>
    api.patch<{ data: EngagementExcuse }>(`engagements/excuses/${id}/review`, data).then(r => {
      invalidateEngagementCache();
      return r.data.data;
    }),

  deleteEngagement: (id: number | string) =>
    api.delete(`engagements/${id}`).then((response) => {
      invalidateEngagementCache();
      return response;
    }),
};

export default engagementService;
