import { describe, expect, it } from 'vitest';
import {
  calculateTraineeAttendanceStats,
  getDisplayAttendanceStatus,
  mergeAttendanceSessions,
} from './trainingAttendance';

describe('mergeAttendanceSessions', () => {
  it('includes scheduled dates without attendance records and preserves saved statuses', () => {
    expect(mergeAttendanceSessions([
      { session_date: '2026-11-12', no_practice: false, attendees: {} },
      { session_date: '2026-11-13', no_practice: true, attendees: {} },
      { session_date: '2026-11-14', no_practice: false, attendees: { '7': 'present' } },
    ], [
      { id: 21, session_date: '2026-11-12', status: 'absent' },
    ], 7)).toEqual([
      { id: 21, session_date: '2026-11-12', status: 'absent', no_practice: false },
      { id: '2026-11-13', session_date: '2026-11-13', status: 'unmarked', no_practice: true },
      { id: '2026-11-14', session_date: '2026-11-14', status: 'present', no_practice: false },
    ]);
  });

  it('retains attendance rows not represented in the session list', () => {
    expect(mergeAttendanceSessions([], [
      { id: 4, session_date: '2026-11-10', status: 'present', no_practice: false },
    ], 7)).toEqual([
      { id: 4, session_date: '2026-11-10', status: 'present', no_practice: false },
    ]);
  });
});

describe('calculateTraineeAttendanceStats', () => {
  const today = new Date('2026-11-11T12:00:00');

  it('displays a passed unmarked session as absent unless an excuse is pending', () => {
    expect(getDisplayAttendanceStatus(
      { session_date: '2026-11-10', status: 'unmarked' },
      today,
    )).toBe('absent');
    expect(getDisplayAttendanceStatus(
      { session_date: '2026-11-10', status: 'unmarked', has_pending_excuse: true },
      today,
    )).toBe('unmarked');
    expect(getDisplayAttendanceStatus(
      { session_date: '2026-11-11', status: 'unmarked' },
      today,
    )).toBe('unmarked');
  });

  it('compares join timestamps by their local calendar day', () => {
    // Local midnight on Nov 25 serialized as UTC; the day before it must stay unmarked, not absent.
    const joinedAt = new Date(2026, 10, 25).toISOString();
    expect(getDisplayAttendanceStatus(
      { session_date: '2026-11-24', status: 'unmarked' },
      new Date(2026, 10, 26, 12),
      joinedAt,
    )).toBe('unmarked');
  });

  it('does not display sessions before the trainee joined as absent', () => {
    expect(getDisplayAttendanceStatus(
      { session_date: '2026-11-05', status: 'unmarked' },
      today,
      '2026-11-10',
    )).toBe('unmarked');
    expect(getDisplayAttendanceStatus(
      { session_date: '2026-11-10', status: 'unmarked' },
      today,
      '2026-11-10',
    )).toBe('absent');
  });

  it('excludes excused, no-practice, and future sessions from the attendance rate', () => {
    const stats = calculateTraineeAttendanceStats([
      { session_date: '2026-11-10', status: 'present' },
      { session_date: '2026-11-09', status: 'absent' },
      { session_date: '2026-11-08', status: 'excused' },
      { session_date: '2026-11-07', status: 'present', no_practice: true },
      { session_date: '2026-11-12', status: 'absent' },
    ], today);

    expect(stats).toEqual({
      totalSessions: 2,
      attendedSessions: 1,
      attendanceRate: 50,
    });
  });

  it('returns zero attendance when every completed session is excused', () => {
    const stats = calculateTraineeAttendanceStats([
      { session_date: '2026-11-10', status: 'excused' },
    ], today);

    expect(stats).toEqual({
      totalSessions: 0,
      attendedSessions: 0,
      attendanceRate: 0,
    });
  });

  it('counts every three excused sessions as one absence', () => {
    const stats = calculateTraineeAttendanceStats([
      { session_date: '2026-11-02', status: 'present' },
      { session_date: '2026-11-03', status: 'excused' },
      { session_date: '2026-11-04', status: 'excused' },
      { session_date: '2026-11-05', status: 'excused' },
    ], today);

    expect(stats).toEqual({
      totalSessions: 2,
      attendedSessions: 1,
      attendanceRate: 50,
    });
  });

  it('excludes sessions before the trainee joined and supports camel-case no-practice rows', () => {
    const stats = calculateTraineeAttendanceStats([
      { session_date: '2026-11-08', status: 'present' },
      { session_date: '2026-11-10', status: 'absent' },
      { session_date: '2026-11-11', status: 'present', noPractice: true },
    ], today, '2026-11-09');

    expect(stats).toEqual({
      totalSessions: 1,
      attendedSessions: 0,
      attendanceRate: 0,
    });
  });

  it('compares ISO date-only sessions using local calendar dates', () => {
    const lateToday = new Date(2026, 10, 11, 23, 30);
    expect(calculateTraineeAttendanceStats([
      { session_date: '2026-11-11', status: 'present' },
      { session_date: '2026-11-12', status: 'absent' },
    ], lateToday)).toEqual({
      totalSessions: 1,
      attendedSessions: 1,
      attendanceRate: 100,
    });
  });

  it('counts passed unmarked sessions as absences, but not today or sessions with a pending excuse', () => {
    const rows = [
      { session_date: '2026-11-10', status: 'unmarked' },
      { session_date: '2026-11-11', status: 'unmarked' },
      { session_date: '2026-11-09', status: 'unmarked', has_pending_excuse: true },
    ];

    expect(calculateTraineeAttendanceStats(rows, new Date(2026, 10, 11, 12))).toEqual({
      totalSessions: 1,
      attendedSessions: 0,
      attendanceRate: 0,
    });
    expect(calculateTraineeAttendanceStats(rows, new Date(2026, 10, 12, 0))).toEqual({
      totalSessions: 2,
      attendedSessions: 0,
      attendanceRate: 0,
    });
  });

  it('keeps the exact attendance percentage for eligibility checks', () => {
    const rows = Array.from({ length: 99 }, (_, index) => ({
      session_date: '2026-11-10',
      status: index < 74 ? 'present' : 'absent',
    }));

    expect(calculateTraineeAttendanceStats(rows, today).attendanceRate).toBeCloseTo((74 / 99) * 100);
    expect(calculateTraineeAttendanceStats(rows, today).attendanceRate).toBeLessThan(75);
  });
});
