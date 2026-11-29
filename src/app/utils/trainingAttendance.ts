import { getLocalDateKey } from './trainingDates';

export interface TrainingAttendanceRow {
  id?: string | number;
  session_date?: string | null;
  date?: string | null;
  status?: string | null;
  no_practice?: boolean;
  noPractice?: boolean;
  has_pending_excuse?: boolean;
}

export interface TrainingAttendanceSession {
  session_date: string;
  no_practice?: boolean;
  attendees?: Record<string, string | undefined> | null;
}

export type DisplayAttendanceStatus = 'present' | 'absent' | 'excused' | 'pending' | 'unmarked';

export interface TraineeAttendanceStats {
  totalSessions: number;
  attendedSessions: number;
  attendanceRate: number;
}

export const mergeAttendanceSessions = (
  sessions: TrainingAttendanceSession[],
  records: TrainingAttendanceRow[],
  traineeId: string | number,
): TrainingAttendanceRow[] => {
  const recordsByDate = new Map<string, TrainingAttendanceRow>();
  records.forEach((record) => {
    const date = record.session_date || record.date;
    if (date) recordsByDate.set(getAttendanceDateKey(date) || date, record);
  });

  const sessionsByDate = new Map<string, TrainingAttendanceRow>();
  sessions.forEach((session) => {
    const date = getAttendanceDateKey(session.session_date) || session.session_date;
    const record = recordsByDate.get(date);
    const status = record?.status ?? session.attendees?.[String(traineeId)] ?? 'unmarked';
    sessionsByDate.set(date, {
      id: record?.id ?? date,
      session_date: session.session_date,
      status,
      no_practice: Boolean(session.no_practice ?? record?.no_practice ?? record?.noPractice),
    });
  });

  records.forEach((record) => {
    const rawDate = record.session_date || record.date;
    if (!rawDate) return;
    const date = getAttendanceDateKey(rawDate) || rawDate;
    if (!sessionsByDate.has(date)) {
      sessionsByDate.set(date, {
        ...record,
        session_date: rawDate,
        no_practice: Boolean(record.no_practice ?? record.noPractice),
      });
    }
  });

  return [...sessionsByDate.values()].sort((a, b) =>
    String(a.session_date ?? a.date ?? '').localeCompare(String(b.session_date ?? b.date ?? ''))
  );
};

export const getDisplayAttendanceStatus = (
  row: TrainingAttendanceRow,
  today = new Date(),
  joinedAt?: string | null,
): DisplayAttendanceStatus => {
  const rawDate = row.session_date || row.date;
  const sessionDateKey = rawDate ? getAttendanceDateKey(rawDate) : null;
  if (sessionDateKey && sessionDateKey > getLocalDateKey(today)) return 'pending';

  const status = resolveAttendanceStatus(row, today, joinedAt);
  if (status === 'unmarked') return 'unmarked';
  return status === 'present' || status === 'excused' || status === 'absent'
    ? status
    : 'absent';
};

// A session that already passed and was never marked is an absence, unless an excuse is awaiting review.
// Sessions before the trainee joined are not absences, so they stay unmarked.
const resolveAttendanceStatus = (
  row: TrainingAttendanceRow,
  today: Date,
  joinedAt?: string | null,
): string => {
  const status = String(row.status || 'unmarked').toLowerCase();
  if (status !== 'unmarked' || row.has_pending_excuse) return status;
  const rawDate = row.session_date || row.date;
  const sessionDateKey = rawDate ? getAttendanceDateKey(rawDate) : null;
  if (!sessionDateKey) return status;
  const joinedDateKey = joinedAt ? getAttendanceDateKey(joinedAt) : null;
  if (joinedDateKey && sessionDateKey < joinedDateKey) return status;
  return sessionDateKey < getLocalDateKey(today) ? 'absent' : status;
};


const getAttendanceDateKey = (rawDate: string): string | null => {
  const value = String(rawDate).trim();
  // Plain dates are already local calendar days; UTC timestamps must be converted to the local day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

  const parsedDate = new Date(value);
  return Number.isNaN(parsedDate.getTime()) ? null : getLocalDateKey(parsedDate);
};

export const calculateTraineeAttendanceStats = (
  rows: TrainingAttendanceRow[],
  today = new Date(),
  joinedAt?: string | null,
): TraineeAttendanceStats => {
  const joinedDateKey = joinedAt ? getAttendanceDateKey(joinedAt) : null;
  const completedRows = rows.filter((row) => {
    if (row.no_practice || row.noPractice) return false;
    const rawDate = row.session_date || row.date;
    const sessionDateKey = rawDate ? getAttendanceDateKey(rawDate) : null;
    if (!sessionDateKey || (joinedDateKey && sessionDateKey < joinedDateKey)) return false;
    if (sessionDateKey > getLocalDateKey(today)) return false;
    const status = resolveAttendanceStatus(row, today);
    return status === 'present' || status === 'absent' || status === 'excused';
  });
  const attendedSessions = completedRows.filter(
    (row) => resolveAttendanceStatus(row, today) === 'present',
  ).length;
  const excusedSessions = completedRows.filter(
    (row) => resolveAttendanceStatus(row, today) === 'excused',
  ).length;
  const absentSessions = completedRows.length - attendedSessions - excusedSessions;
  const totalSessions = attendedSessions + absentSessions + Math.floor(excusedSessions / 3);

  return {
    totalSessions,
    attendedSessions,
    attendanceRate: totalSessions > 0
      ? (attendedSessions / totalSessions) * 100
      : 0,
  };
};
