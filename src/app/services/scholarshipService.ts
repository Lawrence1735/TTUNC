/**
 * scholarshipService.ts
 * Covers /api/v1/scholarship/*
 */

import { api } from './api';
import { createAuthenticatedCache } from './authenticatedCache';

const SCHOLARSHIP_CACHE_TTL_MS = 20000;
const scholarshipCache = createAuthenticatedCache(SCHOLARSHIP_CACHE_TTL_MS);
const cachedRead = scholarshipCache.read;

export interface Benefit {
  id: string;
  name: string;
  type: 'stipend' | 'allowance' | 'privilege' | 'discount';
  amount?: number | null;
  description: string;
  frequency: 'monthly' | 'semester' | 'annual' | 'one-time';
  status: 'active' | 'pending' | 'expired';
}

export interface ScholarshipRenewal {
  id: number;
  user_id: number;
  semester: string;
  year: number;
  gpa: number;
  documents: string[] | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
}

const scholarshipService = {
  getBenefits: () =>
    cachedRead('scholarship/benefits', () => api.get<{ data: Benefit[] }>('scholarship/benefits').then(r => r.data.data)),

  getRenewals: (params?: { user_id?: number }) =>
    cachedRead(
      `scholarship/renewals?user_id=${params?.user_id ?? 'all'}`,
      () => api.get<{ data: ScholarshipRenewal[] }>('scholarship/renewals', { params }).then(r => r.data.data)
    ),

  downloadRenewalDocument: (renewalId: number | string, documentIndex: number) =>
    api.get<Blob>(`scholarship/renewals/${renewalId}/documents/${documentIndex}`, { responseType: 'blob' }).then(r => r.data),
};

export default scholarshipService;
