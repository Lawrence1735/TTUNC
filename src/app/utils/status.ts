export const TRAINING_ACTIVE_STATUSES = new Set(['active', 'in_progress', 'in-training', 'in training']);

export const TRAINING_ACCESS_STATUSES = new Set(['active', 'in_progress', 'not_started']);

export const TRAINING_INACTIVE_STATUSES = new Set(['failed', 'inactive', 'dropped', 'graduated']);

export const APPLICATION_REJECTED_STATUSES = new Set(['disapproved', 'rejected']);

export type ScholarMemberStatus = 'active' | 'inactive' | 'graduated';

const normalizeStatusValue = (value?: string | null): string =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '_');

export const getScholarMemberStatus = (
  memberStatus?: string | null,
  isActive?: boolean | null,
): ScholarMemberStatus => {
  const normalized = normalizeStatusValue(memberStatus);
  if (normalized === 'graduated') return 'graduated';
  if (normalized === 'inactive' || normalized === 'dropped') return 'inactive';
  if (normalized === 'active') return 'active';
  return isActive === false ? 'inactive' : 'active';
};

export const isTrainingActiveStatus = (value?: string | null): boolean =>
  TRAINING_ACTIVE_STATUSES.has(normalizeStatusValue(value));

export const hasTrainingAccessStatus = (value?: string | null): boolean =>
  TRAINING_ACCESS_STATUSES.has(normalizeStatusValue(value));

export const isTrainingInactiveStatus = (value?: string | null): boolean =>
  TRAINING_INACTIVE_STATUSES.has(normalizeStatusValue(value));

export const isApplicationRejectedStatus = (value?: string | null): boolean =>
  APPLICATION_REJECTED_STATUSES.has(normalizeStatusValue(value));
