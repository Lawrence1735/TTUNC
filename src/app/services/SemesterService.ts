/**
 * Semester Service - Frontend
 *
 * The current academic term and the semester rules (months, renewal deadline)
 * are owned by the backend. Call loadAcademicTerm() after sign-in before using
 * the synchronous helpers below.
 */
import { api } from './api';

export interface Semester {
  name: string;
  key: string;
  academic_year: string;
  months: number[];
  renewal_deadline_days: number;
  year?: number;
}

interface SemesterRule {
  key: string;
  name: string;
  months: number[];
  renewal_deadline_days: number;
}

interface AcademicTermState {
  current: Semester;
  semesters: SemesterRule[];
}

let termState: AcademicTermState | null = null;

const UNKNOWN_SEMESTER = (): Semester => ({
  name: 'Unknown Semester',
  key: 'unknown',
  academic_year: '',
  months: [],
  renewal_deadline_days: 90,
});

const applyTermResponse = (payload: AcademicTermState): void => {
  termState = {
    current: payload.current,
    semesters: payload.semesters ?? termState?.semesters ?? [],
  };
};

/**
 * Fetch the current academic term and semester rules from the backend.
 */
export async function loadAcademicTerm(): Promise<void> {
  const { data } = await api.get('academic-terms/current');
  applyTermResponse(data.data);
}

/**
 * Admin: set the current academic term (semester key + calendar year).
 */
export async function setCurrentAcademicTerm(semester: string, year: number): Promise<void> {
  const { data } = await api.put('academic-terms/current', { semester, year });
  applyTermResponse(data.data);
}

export function isAcademicTermLoaded(): boolean {
  return termState !== null;
}

/**
 * Get the current semester as set by the backend
 */
export function getCurrentSemester(): Semester {
  return termState?.current ?? UNKNOWN_SEMESTER();
}

/**
 * Get semester by key
 */
export function getSemesterByKey(key: string): Semester | null {
  if (!termState) return null;

  const rule = termState.semesters.find((sem) => sem.key === key);
  if (!rule) return null;

  return buildSemester(rule);
}

/**
 * Get all configured semesters
 */
export function getAllSemesters(): Semester[] {
  if (!termState) return [];
  return termState.semesters.map((rule) => buildSemester(rule));
}

/**
 * Calculate renewal deadline for current semester
 */
export function getRenewalDeadline(): Date {
  const semester = getCurrentSemester();
  const now = new Date();
  const year = now.getFullYear();

  const firstMonth = semester.months[0] || now.getMonth() + 1;

  const startOfSemester = new Date(year, firstMonth - 1, 1, 0, 0, 0);

  const deadline = new Date(startOfSemester);
  deadline.setDate(deadline.getDate() + semester.renewal_deadline_days - 1);
  deadline.setHours(23, 59, 59, 999);

  return deadline;
}

/**
 * Check if renewal can still be submitted
 */
export function isWithinRenewalWindow(): boolean {
  const now = new Date();
  const deadline = getRenewalDeadline();
  return now <= deadline;
}

/**
 * Get days remaining until renewal deadline
 */
export function getDaysUntilRenewalDeadline(): number {
  const now = new Date();
  const deadline = getRenewalDeadline();

  if (now > deadline) {
    return 0;
  }

  const diffTime = deadline.getTime() - now.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  return diffDays;
}

/**
 * Get rating period string (for evaluation forms)
 */
export function getCurrentRatingPeriod(): string {
  if (!termState) return 'Current term not loaded';
  return formatSemesterDisplay(termState.current);
}

/**
 * Get semester for a specific date
 */
export function getSemesterForDate(date: Date): Semester | null {
  if (!termState) return null;

  const month = date.getMonth() + 1;
  const rule = termState.semesters.find((sem) => sem.months.includes(month));
  if (!rule) return null;

  return buildSemester(rule, date.getFullYear());
}

/**
 * Format semester display string
 */
export function formatSemesterDisplay(semester: Semester): string {
  return `${semester.name}, SY ${semester.academic_year}`;
}

export const SEMESTER_NAMES: Record<string, string> = {
  '1st': '1st Semester',
  '2nd': '2nd Semester',
  summer: 'Summer Semester',
};

/** Accepts a semester key ("2nd") or its display name ("2nd Semester") and returns the key. */
export function normalizeSemesterKey(value: string): string {
  const normalized = value.trim().toLowerCase();
  const match = Object.entries(SEMESTER_NAMES).find(([key, name]) => normalized === key || normalized === name.toLowerCase());
  return match ? match[0] : normalized;
}

/**
 * School year from a semester key and its calendar year, matching the backend.
 * The 1st semester starts the school year; 2nd and summer fall in the year after it.
 * Example: ('1st', 2026) and ('2nd', 2027) → "2026-2027".
 */
export function formatSchoolYear(semester: string, year: number): string {
  const startYear = normalizeSemesterKey(semester) === '1st' ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
}

/** Same shape as formatSemesterDisplay: "1st Semester, SY 2026-2027". */
export function formatTermLabel(semester: string, year: number): string {
  const key = normalizeSemesterKey(semester);
  return `${SEMESTER_NAMES[key] ?? `${semester} Semester`}, SY ${formatSchoolYear(key, year)}`;
}

function buildSemester(rule: SemesterRule, year?: number): Semester {
  const termYear = year ?? termState?.current.year ?? new Date().getFullYear();
  return {
    ...rule,
    academic_year: getAcademicYear(rule.months[0] || 1, termYear),
    year: termYear,
  };
}

/**
 * Academic year label from a semester's first month and calendar year.
 * Example: August 2025 → "2025-2026"; January 2026 → "2025-2026".
 */
function getAcademicYear(month: number, year: number): string {
  const firstSemester = termState?.semesters.find((sem) => sem.key === '1st');
  const firstSemesterMonths = firstSemester?.months ?? [];

  if (firstSemesterMonths.includes(month)) {
    return `${year}-${year + 1}`;
  }

  return `${year - 1}-${year}`;
}
