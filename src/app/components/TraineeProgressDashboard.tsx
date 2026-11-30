import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Alert, AlertDescription } from './ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { DashboardHeader } from './DashboardHeader';
import { Calendar, AlertCircle, FileText, BarChart3, User as UserIcon, Award, GraduationCap, Music, Users } from './ui/icons';
import { api } from '../services/api';
import type { User, TrainingRecord, Evaluation } from '../App';
import { getChapterRubric, TOTAL_TRAINING_CHAPTERS } from './chapterRubrics';
import { ScholarshipContractsPanel } from './ScholarshipContractsPanel';
import { RenewalCriteriaCard } from './RenewalCriteriaCard';
import {
  calculateTraineeAttendanceStats,
  getDisplayAttendanceStatus,
  mergeAttendanceSessions,
} from '../utils/trainingAttendance';
import { formatTrainingDate, getLocalDateKey } from '../utils/trainingDates';
import {
  getChapterNumberFromEvaluation,
  getFinalEvaluationProgressStatus,
  isChapterEvaluationPassed,
} from '../utils/trainingEvaluation';

interface TraineeProgressDashboardProps {
  user: User;
  onLogout: () => void;
  trainingRecord: TrainingRecord | null;
  evaluations: Evaluation[];
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  onNavigateToSettings?: (tab?: 'account' | 'security' | 'administration' | 'logout') => void;
  onNavigate?: (view: 'member-profile' | 'training' | 'engagement' | 'scholarship') => void;
}

const getGroupTerminology = (talentGroup: string) => {
  switch (talentGroup) {
    case 'marching-band':
      return { moduleName: 'Module', sessionName: 'Training Session' };
    case 'majorettes':
      return { moduleName: 'Routine', sessionName: 'Practice Session' };
    case 'glee-club':
      return { moduleName: 'Routine', sessionName: 'Vocal Session' };
    case 'dance-club':
      return { moduleName: 'Routine', sessionName: 'Dance Session' };
    default:
      return { moduleName: 'Module', sessionName: 'Training Session' };
  }
};

const getEvaluationRatingColor = (rating: number) => {
  if (rating >= 4) return '#10b981';
  if (rating >= 3) return '#f59e0b';
  return '#ef4444';
};

const getTalentGroupLabel = (talentGroup: string) => {
  switch (talentGroup) {
    case 'marching-band':
      return 'Marching Band';
    case 'glee-club':
      return 'Glee Club';
    case 'dance-club':
      return 'Dance Club';
    case 'majorettes':
      return 'Majorettes';
    default:
      return 'Unassigned Group';
  }
};

export function TraineeProgressDashboard({
  user,
  onLogout,
  trainingRecord: _trainingRecord,
  evaluations: _evaluations,
  onNotificationsClick,
  onNavigateToSettings,
  onNavigate,
}: TraineeProgressDashboardProps) {
  const [, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trainee, setTrainee] = useState<any | null>(null);
  const [attendanceRows, setAttendanceRows] = useState<any[]>([]);
  const [evaluationRows, setEvaluationRows] = useState<any[]>([]);
  const [excuseRows, setExcuseRows] = useState<any[]>([]);
  const [excuseTarget, setExcuseTarget] = useState<string | null>(null);
  const [excuseReason, setExcuseReason] = useState('');
  const [excuseFile, setExcuseFile] = useState<File | null>(null);
  const [excuseSubmitting, setExcuseSubmitting] = useState(false);
  const [excuseError, setExcuseError] = useState<string | null>(null);
  const [backendStats, setBackendStats] = useState<any | null>(null);
  const [selectedChapterNumber, setSelectedChapterNumber] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'training' | 'scholarship'>('training');


  useEffect(() => {
    let isMounted = true;

    const loadTrainingData = async () => {
      try {
        setError(null);

        // Load trainee profile + trainee-scoped records in parallel.
        // For trainee/student/scholar roles, backend already filters by authenticated user.
        const [traineesRes, evaluationsRes] = await Promise.all([
          api.get('training/trainees'),
          api.get('training/evaluations'),
        ]);

        const traineesData = Array.isArray(traineesRes.data?.data)
          ? traineesRes.data.data
          : Array.isArray(traineesRes.data)
            ? traineesRes.data
            : [];

        const currentTrainee = traineesData.find(
          (row: any) => String(row?.user_id ?? row?.user?.id) === String(user.id)
        );

        if (!currentTrainee) {
          throw new Error('No trainee training profile found for this account yet.');
        }

        if (!isMounted) return;

        // Important: Training tab attendance should be trainee-scoped only.
        // This excludes engagement/rehearsal attendance entries recorded via user_id.
        const [attendanceRes, sessionsRes, excusesRes] = await Promise.all([
          api.get('training/attendance', {
            params: { trainee_id: currentTrainee.id },
          }),
          api.get('training/attendance/sessions'),
          api.get('training/excuses'),
        ]);

        if (!isMounted) return;

        const attendanceRecords = Array.isArray(attendanceRes.data?.data) ? attendanceRes.data.data : [];
        const trainingSessions = Array.isArray(sessionsRes.data?.data) ? sessionsRes.data.data : [];
        setTrainee(currentTrainee);
        // Scholars who never started training have no attendance or chapter progress, so no dates are listed.
        const hasTrainingData =
          attendanceRecords.length > 0 ||
          (Array.isArray(currentTrainee.chapters_completed) && currentTrainee.chapters_completed.length > 0);
        // Only dates with a practice-day session for this trainee's group are shown.
        const practiceDates = new Set(trainingSessions.map((session: any) => String(session.session_date).slice(0, 10)));
        setAttendanceRows(
          hasTrainingData
            ? mergeAttendanceSessions(trainingSessions, attendanceRecords, currentTrainee.id)
                .filter((row) => practiceDates.has(String(row.session_date ?? row.date).slice(0, 10)))
            : [],
        );
        setExcuseRows(Array.isArray(excusesRes.data?.data) ? excusesRes.data.data : []);
        setEvaluationRows(Array.isArray(evaluationsRes.data?.data) ? evaluationsRes.data.data : []);
        setBackendStats(null);
      } catch (err: any) {
        if (!isMounted) return;
        setError(err?.response?.data?.message || err?.message || 'Failed to load trainee training data.');
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadTrainingData();

    return () => {
      isMounted = false;
    };
  }, [user.id]);

  const talentGroup = String(
    user.talentGroup || trainee?.talent_group || trainee?.user?.talent_group || ''
  ).toLowerCase().trim();
  const terminology = getGroupTerminology(talentGroup);

  const extractChapterNumberFromEvaluation = (evalRow: any): number | null => {
    return getChapterNumberFromEvaluation(evalRow);
  };

  const evaluatedChapterNumbers = useMemo(() => {
    const chapters = new Set<number>();
    evaluationRows.forEach((evalRow) => {
      const chapterNum = extractChapterNumberFromEvaluation(evalRow);
      if (chapterNum && isChapterEvaluationPassed(evalRow)) chapters.add(chapterNum);
    });
    return chapters;
  }, [evaluationRows]);

  const chapterRows = useMemo(() => {
    const totalChapters = TOTAL_TRAINING_CHAPTERS;
    const raw = trainee?.chapters_completed;

    const isChapterComplete = (chapterNumber: number): boolean => {
      if (!raw) return false;
      if (Array.isArray(raw)) return Boolean(raw[chapterNumber - 1]);
      if (typeof raw === 'object') {
        return Boolean(raw[String(chapterNumber)] ?? raw[chapterNumber]);
      }
      return false;
    };

    return Array.from({ length: totalChapters }, (_, idx) => {
      const chapterNumber = idx + 1;
      const completedByChapterMap = isChapterComplete(chapterNumber);
      const completedByEvaluation = evaluatedChapterNumbers.has(chapterNumber);
      const rubric = getChapterRubric(chapterNumber);
      return {
        chapterNumber,
        methodLabel: `${terminology.moduleName} ${chapterNumber}`,
        methodName: rubric?.title || `${terminology.moduleName} ${chapterNumber}`,
        completed: completedByChapterMap && completedByEvaluation,
      };
    });
  }, [trainee, terminology.moduleName, evaluatedChapterNumbers, talentGroup]);

  const selectedChapterEvaluations = useMemo(() => {
    if (!selectedChapterNumber) return [];
    return evaluationRows
      .filter((evalRow) =>
        extractChapterNumberFromEvaluation(evalRow) === selectedChapterNumber
        && String(evalRow?.evaluation_type ?? evalRow?.evaluationType ?? 'chapter').toLowerCase() === 'chapter'
      )
      .sort((a, b) => (Number(a?.attempt_no) || 0) - (Number(b?.attempt_no) || 0) || Number(a?.id) - Number(b?.id));
  }, [evaluationRows, selectedChapterNumber]);

  const selectedChapterRubric = useMemo(() => {
    if (!selectedChapterNumber) return null;
    return getChapterRubric(selectedChapterNumber);
  }, [selectedChapterNumber, talentGroup]);

  const selectedChapterLatestEvaluation = useMemo(() => {
    if (selectedChapterEvaluations.length === 0) return null;
    return [...selectedChapterEvaluations].sort((a, b) => {
      const ratingA = Number(a?.rating ?? 0);
      const ratingB = Number(b?.rating ?? 0);
      if (ratingA !== ratingB) return ratingB - ratingA;

      const dateA = new Date(a?.date ?? a?.evaluation_date ?? a?.evaluationDate ?? 0).getTime();
      const dateB = new Date(b?.date ?? b?.evaluation_date ?? b?.evaluationDate ?? 0).getTime();
      return dateB - dateA;
    })[0];
  }, [selectedChapterEvaluations]);

  const selectedChapterCriteriaScores = useMemo(() => {
    const source = String(selectedChapterLatestEvaluation?.notes || '');
    if (!source) return {} as Record<string, number>;

    const criteriaMatch = source.match(/criteria:\s*(.+)$/i);
    if (!criteriaMatch) return {} as Record<string, number>;

    const parsed: Record<string, number> = {};
    criteriaMatch[1].split(',').forEach((part) => {
      const [rawKey, rawValue] = part.split(':').map((s) => String(s || '').trim());
      if (!rawKey || !rawValue) return;
      const val = Number(rawValue);
      if (!Number.isFinite(val)) return;
      parsed[rawKey.toLowerCase()] = val;
    });

    return parsed;
  }, [selectedChapterLatestEvaluation]);

  const getSessionDate = (row: any): string | null => {
    const rawDate = row?.session_date || row?.date;
    if (!rawDate) return null;
    const value = String(rawDate);
    const dateKey = /^(\d{4}-\d{2}-\d{2})/.exec(value)?.[1];
    if (dateKey) return dateKey;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : getLocalDateKey(parsed);
  };

  const EXCUSE_WINDOW_DAYS = 2;

  const findExcuseForDate = (date: string | null) =>
    date ? excuseRows.find((row) => String(row?.session_date ?? '').slice(0, 10) === date) ?? null : null;

  const canRequestExcuse = (row: any, date: string | null): boolean => {
    if (!date || row.no_practice || row.noPractice) return false;
    const displayStatus = getDisplayAttendanceStatus(row, new Date(), trainee?.date_joined ?? trainee?.dateJoined);
    if (displayStatus === 'present' || displayStatus === 'excused') return false;
    if (findExcuseForDate(date)) return false;
    const deadline = new Date(`${date}T00:00:00`);
    deadline.setDate(deadline.getDate() + EXCUSE_WINDOW_DAYS);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return deadline > today;
  };

  const excuseBadgeClass = (status: string): string =>
    status === 'approved'
      ? 'bg-green-100 text-green-800'
      : status === 'rejected'
        ? 'bg-red-100 text-red-800'
        : 'bg-amber-100 text-amber-700';

  const openExcuseDialog = (date: string) => {
    setExcuseTarget(date);
    setExcuseReason('');
    setExcuseFile(null);
    setExcuseError(null);
  };

  const submitExcuse = async () => {
    if (!excuseTarget) return;
    setExcuseSubmitting(true);
    setExcuseError(null);
    try {
      const form = new FormData();
      form.append('session_date', excuseTarget);
      form.append('reason', excuseReason.trim());
      if (excuseFile) form.append('attachment', excuseFile);
      const res = await api.post('training/excuses', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const created = res.data?.data;
      if (created) setExcuseRows((prev) => [created, ...prev]);
      setExcuseTarget(null);
    } catch (err: any) {
      setExcuseError(err?.response?.data?.message || 'Failed to submit the excuse request.');
    } finally {
      setExcuseSubmitting(false);
    }
  };

  const attendanceRowsWithExcuses = useMemo(() => {
    const pendingDates = new Set(
      excuseRows
        .filter((excuse) => excuse?.status === 'pending')
        .map((excuse) => String(excuse?.session_date ?? '').slice(0, 10)),
    );
    const joinedDate = trainee?.date_joined ?? trainee?.dateJoined;
    const joinedDateKey = joinedDate ? String(joinedDate).slice(0, 10) : null;
    return attendanceRows
      .filter((row) => {
        const sessionDate = getSessionDate(row);
        return !joinedDateKey || !sessionDate || sessionDate >= joinedDateKey;
      })
      .map((row) => ({
      ...row,
      has_pending_excuse: pendingDates.has(String(row?.session_date ?? row?.date ?? '').slice(0, 10)),
      }));
  }, [attendanceRows, excuseRows, trainee]);

  const stats = useMemo(() => {
    const attendanceStats = calculateTraineeAttendanceStats(
      attendanceRowsWithExcuses,
      new Date(),
      trainee?.date_joined ?? trainee?.dateJoined,
    );
    const { totalSessions, attendedSessions } = attendanceStats;
    const attendanceRate = attendanceStats.totalSessions > 0
      ? attendanceStats.attendanceRate
      : Number(backendStats?.attendance_rate ?? 0);

    const chapterCompletionRate = chapterRows.length > 0
      ? Math.round((chapterRows.filter((c) => c.completed).length / chapterRows.length) * 100)
      : 0;
    const overallProgress = chapterCompletionRate;

    const avgEvalRating = evaluationRows.length > 0
      ? (evaluationRows.reduce((sum: number, e: any) => sum + Number(e.rating || 0), 0) / evaluationRows.length)
      : 0;

    return { totalSessions, attendedSessions, attendanceRate, overallProgress, avgEvalRating };
  }, [attendanceRowsWithExcuses, backendStats, chapterRows, evaluationRows, trainee]);

  const assignedInstrument =
    trainee?.instrument
    ?? trainee?.assigned_instrument
    ?? user.assignedInstrument
    ?? (user as any)?.assigned_instrument
    ?? '';

  const assignedVoice =
    trainee?.voice
    ?? trainee?.assigned_voice
    ?? user.assignedVoice
    ?? (user as any)?.assigned_voice
    ?? '';

  const requiresInstrumentAllocation = talentGroup === 'marching-band';
  const requiresVoiceAllocation = talentGroup === 'glee-club';
  const hasRequiredAllocation = requiresInstrumentAllocation
    ? Boolean(String(assignedInstrument).trim())
    : requiresVoiceAllocation
      ? Boolean(String(assignedVoice).trim())
      : true;
  const assignmentLabel = requiresVoiceAllocation
    ? 'Assigned Voice Part'
    : requiresInstrumentAllocation
      ? 'Assigned Instrument'
      : 'Training Allocation';
  const assignmentValue = requiresVoiceAllocation
    ? String(assignedVoice).trim() || 'Not assigned yet'
    : requiresInstrumentAllocation
      ? String(assignedInstrument).trim() || 'Not assigned yet'
      : 'Not required';
  const membershipType = user.role === 'scholar' ? 'Scholar' : 'Trainee';

  const traineeRenewalEvaluation = (contract: { semester: string; year: number | string }) => {
    const latestFirst = (items: any[]) => [...items]
      .sort((a, b) => new Date(b?.evaluation_date ?? b?.date ?? 0).getTime() - new Date(a?.evaluation_date ?? a?.date ?? 0).getTime());
    const renewalRows = latestFirst(evaluationRows
      .filter((item) => String(item?.evaluation_type ?? item?.evaluationType ?? '').toLowerCase() === 'scholar_renewal')
      .filter((item) =>
        String(item?.semester ?? '') === String(contract.semester)
        && String(item?.academic_year ?? item?.academicYear ?? '') === String(contract.year)));
    // Fall back to the trainee's final evaluation when the renewal form was saved under that type.
    const row = renewalRows[0] ?? latestFirst(evaluationRows
      .filter((item) => String(item?.evaluation_type ?? item?.evaluationType ?? '').toLowerCase() === 'trainee_final'))[0];
    if (!row) return null;
    return {
      rating: row.rating ?? null,
      adjectival_rating: row.adjectival_rating ?? row.adjectivalRating ?? null,
      recommendation: row.recommendation ?? null,
      evaluation_date: row.evaluation_date ?? row.date ?? null,
      strengths: row.strengths ?? null,
      improvements: row.improvements ?? null,
      notes: row.notes ?? null,
      section_a: row.section_a ?? null,
      section_b: row.section_b ?? null,
      section_c: row.section_c ?? null,
    };
  };
  const assignedGroupLabel = getTalentGroupLabel(talentGroup);

  const finalEvaluationSchedule = useMemo(() => {
    const rawScheduledAt =
      trainee?.final_evaluation_scheduled_at
      || trainee?.finalEvaluationScheduledAt
      || trainee?.final_evaluation_date
      || null;
    const rawVenue =
      trainee?.final_evaluation_venue
      || trainee?.finalEvaluationVenue
      || '';

    if (!rawScheduledAt) return null;
    const scheduledAt = new Date(rawScheduledAt);
    if (Number.isNaN(scheduledAt.getTime())) return null;

    const isDue = new Date() >= scheduledAt;
    return {
      scheduledAt,
      venue: String(rawVenue || ''),
      isDue,
    };
  }, [trainee]);

  const finalEvaluationMetric = useMemo(() => {
    const recommendationToLabel = (raw: any): string => {
      const value = String(raw || '').toLowerCase();
      if (!value) return '';
      if (value === 'continue') return 'Continue';
      if (value === 'probation') return 'Probation';
      if (value === 'waitlisted') return 'Waitlisted';
      if (value === 'discontinue') return 'Discontinue';
      if (value === 'accepted') return 'Accepted';
      if (value === 'accepted_probation') return 'Accepted (Probation)';
      if (value === 'not_qualified') return 'Not Qualified';
      return value.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
    };

    const parseDate = (row: any): Date => {
      const raw = row?.evaluation_date || row?.evaluationDate || row?.rated_date || row?.ratedDate || row?.created_at;
      const parsed = raw ? new Date(raw) : new Date(0);
      return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
    };

    const finalRows = evaluationRows
      .filter((row: any) =>
        String(row?.evaluation_type ?? row?.evaluationType ?? '').toLowerCase() === 'trainee_final'
        && String(row?.status ?? 'submitted').toLowerCase() !== 'draft'
      )
      .sort((a: any, b: any) => parseDate(b).getTime() - parseDate(a).getTime());

    const latestFinal = finalRows[0];
    if (latestFinal) {
      const overallRaw = Number(latestFinal?.overall_rating ?? latestFinal?.overallRating);
      const legacyRatingRaw = Number(latestFinal?.rating);
      const hasOverall = Number.isFinite(overallRaw) && overallRaw > 0;
      const hasLegacyRating = Number.isFinite(legacyRatingRaw) && legacyRatingRaw > 0;
      const evaluatedAt = parseDate(latestFinal);
      const hasEvaluatedDate = evaluatedAt.getTime() > 0;

      const ratingLabel = hasOverall
        ? `${overallRaw.toFixed(2)}/4.00`
        : hasLegacyRating
          ? `${legacyRatingRaw.toFixed(1)}/100`
          : '';

      return {
        label: 'Final Evaluation',
        value: getFinalEvaluationProgressStatus(
          [latestFinal],
          Boolean(finalEvaluationSchedule),
          chapterRows.length > 0 && chapterRows.every((chapter) => chapter.completed),
          stats.totalSessions > 0 && stats.attendanceRate >= 75,
        ),
        subtext: [
          ratingLabel ? `Result: ${ratingLabel}` : 'Result recorded',
          recommendationToLabel(latestFinal?.recommendation)
            ? `Recommendation: ${recommendationToLabel(latestFinal?.recommendation)}`
            : '',
          hasEvaluatedDate
            ? `Date: ${evaluatedAt.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}`
            : '',
        ].filter(Boolean).join(' | '),
      };
    }

    const hasCompletedModules = chapterRows.length > 0 && chapterRows.every((chapter) => chapter.completed);
    const meetsAttendanceRequirement = stats.totalSessions > 0 && stats.attendanceRate >= 75;
    if (finalEvaluationSchedule && hasCompletedModules && meetsAttendanceRequirement) {
      const scheduleText = finalEvaluationSchedule.scheduledAt.toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      return {
        label: 'Final Evaluation',
        value: 'Pending',
        subtext: `Scheduled: ${scheduleText}${finalEvaluationSchedule.venue ? ` at ${finalEvaluationSchedule.venue}` : ''}`,
      };
    }

    const isReadyForFinalEvaluation = hasCompletedModules && meetsAttendanceRequirement;
    const unfinishedModules = chapterRows.filter((chapter) => !chapter.completed).length;
    const missingReasons: string[] = [];
    if (unfinishedModules > 0) {
      missingReasons.push(`${unfinishedModules} of ${chapterRows.length} modules not yet passed`);
    }
    if (!meetsAttendanceRequirement) {
      missingReasons.push(
        stats.totalSessions === 0
          ? 'No training sessions recorded yet (75% attendance required)'
          : `Attendance ${stats.attendanceRate}% (75% required)`,
      );
    }

    return {
      label: 'Final Evaluation',
      value: isReadyForFinalEvaluation ? 'Ready' : 'Not Ready',
      subtext: isReadyForFinalEvaluation
        ? 'Awaiting schedule from director.'
        : missingReasons.join(' | '),
    };
  }, [evaluationRows, finalEvaluationSchedule, trainee, chapterRows, stats]);

  return (
    <div className="min-h-screen bg-background">
      <div className="sticky top-0 z-50">
      <DashboardHeader
        user={user}
        onLogout={onLogout}
        dashboardTitle={user.role === 'scholar' ? 'Scholar Dashboard' : 'Trainee Dashboard'}
        onNotificationsClick={onNotificationsClick}
        onNavigateToSettings={onNavigateToSettings}
      />

      <nav className="bg-white border-b border-[#E2E8F0]" aria-label="Dashboard sections">
          <div className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px]">
            <div className="flex gap-0 overflow-x-auto" role="tablist" aria-label="Dashboard views">
              {([
                { key: 'member-profile', label: 'Member Profile', active: false, cb: () => onNavigate?.('member-profile'), Icon: UserIcon },
                { key: 'training',       label: 'Training',       active: activeTab === 'training',    cb: () => setActiveTab('training'),    Icon: GraduationCap },
                { key: 'engagement',     label: 'Engagement',     active: false, cb: () => onNavigate?.('engagement'),   Icon: Calendar },
                { key: 'scholarship',    label: 'Scholarship',    active: activeTab === 'scholarship', cb: () => setActiveTab('scholarship'), Icon: Award },
              ] as const).filter(({ key }) => onNavigate || key === 'training' || key === 'scholarship').map(({ key, label, active, cb, Icon }) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={active}
                  aria-current={active ? 'page' : undefined}
                  onClick={cb}
                  className={`relative flex items-center gap-2 px-4 py-3.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 border-b-2 ${
                    active
                      ? 'border-[#7A1E1E] text-[#7A1E1E]'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A] hover:border-[#E2E8F0]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </nav>
      </div>

      <main id="main-content" className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px] py-6 space-y-6">
        {error && (
          <Alert className="mb-6 border-red-200 bg-red-50">
            <AlertCircle className="w-5 h-5" />
            <AlertDescription className="text-red-700">{error}</AlertDescription>
          </Alert>
        )}

        {activeTab === 'training' && (
          <>
        {/* Quick Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
          <MetricCard
            label="Sessions Attended"
            value={stats.attendedSessions}
            subtext={`of ${stats.totalSessions} total`}
          />
          <MetricCard
            label="Attendance Rate"
            value={`${Math.round(stats.attendanceRate)}%`}
            subtext="Overall participation"
          />
          <MetricCard
            label="Progress"
            value={`${stats.overallProgress}%`}
            subtext="Chapter completion"
          />
          <MetricCard
            label={finalEvaluationMetric.label}
            value={finalEvaluationMetric.value}
            subtext={finalEvaluationMetric.subtext}
          />
        </div>

        {/* Assignment Card */}
        {user.talentGroup && (
          <Card className="border-[#e3e7ee] shadow-sm bg-white">
            <CardHeader>
              <CardTitle className="text-[#1E293B] flex items-center">
                Your Assignment
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
                  <p className="text-xs uppercase tracking-wide text-[#6c757d] flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-[#64748B]" />
                    {assignmentLabel}
                  </p>
                  <p className="mt-1.5 text-lg font-semibold text-[#1E293B]">{assignmentValue}</p>
                </div>

                <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
                  <p className="text-xs uppercase tracking-wide text-[#6c757d]">Membership Type</p>
                  <div className="mt-2">
                    <Badge className="bg-slate-100 text-slate-700 border border-slate-200">
                      {membershipType}
                    </Badge>
                  </div>
                </div>

                <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
                  <p className="text-xs uppercase tracking-wide text-[#6c757d] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#64748B]" />
                    Talent Group
                  </p>
                  <p className="mt-1.5 text-lg font-semibold text-[#1E293B]">{assignedGroupLabel}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          <div className="h-full">
            {/* Chapter/Method Progress Table */}
            <Card className="border-[#e3e7ee] shadow-sm h-full flex flex-col">
              <CardHeader>
                <CardTitle className="flex items-center text-[#7A1E1E]">
                  <FileText className="w-5 h-5 mr-2" />
                  Method / Chapter Progress
                </CardTitle>
                <CardDescription>Tap a module square to view evaluations, rubric criteria, and comments.</CardDescription>
              </CardHeader>
              <CardContent className="flex-1 overflow-auto">
                {!hasRequiredAllocation ? (
                  <Alert className="border-yellow-500 bg-yellow-50">
                    <AlertCircle className="w-4 h-4 text-yellow-600" />
                    <AlertDescription className="text-yellow-800">
                      {requiresInstrumentAllocation
                        ? 'Your training modules will be available after your director assigns your instrument.'
                        : 'Your training routines will be available after your director assigns your voice part.'}
                    </AlertDescription>
                  </Alert>
                ) : chapterRows.length > 0 ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 sm:grid-cols-5 xl:grid-cols-6 gap-2">
                      {chapterRows.map((chapter) => (
                        <button
                          key={chapter.chapterNumber}
                          type="button"
                          onClick={() => setSelectedChapterNumber(chapter.chapterNumber)}
                          className={`aspect-square rounded-lg border flex flex-col items-center justify-center text-sm font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#7A1E1E]/50 ${
                            chapter.completed
                              ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          } ${selectedChapterNumber === chapter.chapterNumber ? 'ring-2 ring-[#7A1E1E] border-[#7A1E1E]' : ''}`}
                          aria-label={`${terminology.moduleName} ${chapter.chapterNumber} - ${chapter.methodName} - ${chapter.completed ? 'Completed' : 'Pending'}`}
                          title={`${terminology.moduleName} ${chapter.chapterNumber}: ${chapter.methodName}`}
                        >
                          <span className="text-sm leading-none">{chapter.chapterNumber}</span>
                          <span className="mt-1 px-1 text-[10px] leading-tight text-center font-medium text-[#475569]">
                            {chapter.methodName}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2 text-xs">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-green-50 text-green-700 border border-green-200">
                        Completed: {chapterRows.filter((c) => c.completed).length}
                      </span>
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-50 text-slate-600 border border-slate-200">
                        Pending: {chapterRows.filter((c) => !c.completed).length}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-center py-8 text-[#6c757d]">No chapter progress records yet.</p>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="h-full">
            <Card className="border-[#e3e7ee] shadow-sm h-full flex flex-col">
              <CardHeader>
                <CardTitle className="flex items-center text-[#7A1E1E]">
                  <Calendar className="w-5 h-5 mr-2" />
                  Attendance Record
                </CardTitle>
                <CardDescription>Your {terminology.sessionName} attendance history</CardDescription>
              </CardHeader>
              <CardContent className="flex-1 overflow-auto">
                {attendanceRows.length > 0 ? (
                  <div className="overflow-x-auto max-h-[560px]">
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-white">
                        <TableRow className="bg-[#f8fafc]">
                          <TableHead>Date</TableHead>
                          <TableHead>Attendance</TableHead>
                          <TableHead>Excuse request</TableHead>
                          <TableHead>Request status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {attendanceRowsWithExcuses.map((row) => {
                          const parsedDate = getSessionDate(row);
                          const isNoPractice = Boolean(row.no_practice ?? row.noPractice);
                          const displayStatus = getDisplayAttendanceStatus(row, new Date(), trainee?.date_joined ?? trainee?.dateJoined);
                          const excuse = findExcuseForDate(parsedDate);
                          const attendanceLabel = isNoPractice
                            ? 'No Practice'
                            : displayStatus === 'unmarked'
                              ? 'Not Marked Yet'
                              : displayStatus === 'pending'
                                ? 'Upcoming'
                                : displayStatus;
                          const statusClass = isNoPractice
                            ? 'bg-slate-100 text-slate-700'
                            : displayStatus === 'present'
                              ? 'bg-green-100 text-green-800'
                              : displayStatus === 'excused'
                                ? 'bg-amber-100 text-amber-700'
                                : displayStatus === 'pending' || displayStatus === 'unmarked'
                                  ? 'bg-slate-100 text-slate-700'
                                  : 'bg-red-100 text-red-800';
                          return (
                            <TableRow key={row.id} className="hover:bg-[#f8fafc]">
                              <TableCell className="text-sm">
                                {parsedDate
                                  ? formatTrainingDate(parsedDate, { month: 'short', day: 'numeric', year: 'numeric' })
                                  : '—'}
                              </TableCell>
                              <TableCell>
                                <Badge className={statusClass}>
                                  {String(attendanceLabel).replace(/_/g, ' ')}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                {excuse ? (
                                  <span className="text-sm text-[#6c757d]">Submitted</span>
                                ) : canRequestExcuse(row, parsedDate) ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E]/5"
                                    onClick={() => openExcuseDialog(parsedDate as string)}
                                  >
                                    Request excuse
                                  </Button>
                                ) : (
                                  <span className="text-sm text-[#6c757d]">—</span>
                                )}
                              </TableCell>
                              <TableCell>
                                {excuse ? (
                                  <Badge
                                    className={excuseBadgeClass(String(excuse.status))}
                                    title={excuse.review_notes ?? undefined}
                                  >
                                    {String(excuse.status).charAt(0).toUpperCase() + String(excuse.status).slice(1)}
                                  </Badge>
                                ) : (
                                  <span className="text-sm text-[#6c757d]">—</span>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div />
                )}
              </CardContent>
            </Card>
          </div>
        </div>
          </>
        )}

        <Dialog
          open={excuseTarget !== null}
          onOpenChange={(open) => {
            if (!open && !excuseSubmitting) setExcuseTarget(null);
          }}
        >
          <DialogContent className="sm:max-w-[520px] border-[#e3e7ee]">
            <DialogHeader>
              <DialogTitle className="text-[#7A1E1E]">Request excuse</DialogTitle>
              <DialogDescription>
                {excuseTarget
                  ? `Session on ${formatTrainingDate(excuseTarget, { month: 'short', day: 'numeric', year: 'numeric' })}.`
                  : ''}{' '}
                Requests must be submitted within {EXCUSE_WINDOW_DAYS} days of the session.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="trainee-excuse-reason" className="text-sm font-medium text-[#1E293B]">
                  Reason
                </label>
                <Textarea
                  id="trainee-excuse-reason"
                  value={excuseReason}
                  onChange={(e) => setExcuseReason(e.target.value)}
                  placeholder="Explain why you could not attend (at least 10 characters)"
                  rows={4}
                  maxLength={2000}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="trainee-excuse-attachment" className="text-sm font-medium text-[#1E293B]">
                  Supporting document (optional)
                </label>
                <input
                  id="trainee-excuse-attachment"
                  type="file"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                  onChange={(e) => setExcuseFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-sm"
                />
                <p className="text-xs text-[#6c757d]">PDF, DOC, DOCX, JPG, or PNG up to 5 MB.</p>
              </div>
              {excuseError && (
                <Alert>
                  <AlertDescription>{excuseError}</AlertDescription>
                </Alert>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setExcuseTarget(null)} disabled={excuseSubmitting}>
                  Cancel
                </Button>
                <Button
                  className="bg-[#7A1E1E] hover:bg-[#651818] text-white"
                  onClick={submitExcuse}
                  disabled={excuseSubmitting || excuseReason.trim().length < 10}
                >
                  {excuseSubmitting ? 'Submitting...' : 'Submit request'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {activeTab === 'scholarship' && (
          // Trainee signs the evaluated contract before the director, CAH and SSFGO
          <>
            <ScholarshipContractsPanel
              role="trainee"
              getScholarDetails={(contract) => ({
                record: null,
                evaluation: traineeRenewalEvaluation(contract),
              })}
            />
            <RenewalCriteriaCard talentGroup={talentGroup} />
          </>
        )}

        <Dialog
          open={selectedChapterNumber !== null && hasRequiredAllocation}
          onOpenChange={(open) => {
            if (!open) setSelectedChapterNumber(null);
          }}
        >
          <DialogContent className="sm:max-w-[860px] max-h-[85vh] overflow-y-auto border-[#e3e7ee]">
            <DialogHeader>
              <DialogTitle className="flex items-center text-[#7A1E1E]">
                <BarChart3 className="w-5 h-5 mr-2" />
                {selectedChapterNumber
                  ? `${terminology.moduleName} ${selectedChapterNumber}: ${selectedChapterRubric?.title || 'Details'}`
                  : 'Module Criteria & Evaluation'}
              </DialogTitle>
              <DialogDescription>Rubric criteria, scores, and comments from director chapter evaluation.</DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {selectedChapterRubric && (
                <div className="border border-[#e2e8f0] rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-[#f8fafc]">
                        <TableHead className="text-xs">Criteria</TableHead>
                        <TableHead className="text-xs w-[100px]">Score</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedChapterRubric.criteria.map((criterion) => {
                        const score = selectedChapterCriteriaScores[String(criterion.key).toLowerCase()];
                        return (
                          <TableRow key={criterion.key}>
                            <TableCell className="text-sm">{criterion.label}</TableCell>
                            <TableCell className="text-sm font-semibold">{Number.isFinite(score) ? score : '—'}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}

              {selectedChapterEvaluations.length > 0 ? (
                selectedChapterEvaluations.map((evalRow, idx) => {
                  const attemptNo = Number(evalRow?.attempt_no) || idx + 1;
                  const attemptRating = Number(evalRow.rating || 0);
                  const attemptPassed = attemptRating >= 75;
                  return (
                  <div key={evalRow?.id ?? idx} className="p-3 border border-[#e0e0e0] rounded-lg">
                    <div className="flex items-start justify-between mb-2">
                      <span className="text-sm font-semibold text-[#0f172a]">
                        Attempt {attemptNo} of 3 · {evalRow?.trainee?.user?.name || user.name}
                      </span>
                      <div className="flex items-center gap-2">
                        <Badge
                          className={`text-xs ${attemptPassed ? 'bg-green-600' : 'bg-amber-600'} text-white`}
                        >
                          {attemptPassed ? 'Passed' : 'Needs Improvement'}
                        </Badge>
                        <Badge
                          style={{
                            backgroundColor: getEvaluationRatingColor(attemptRating / 20),
                            color: 'white'
                          }}
                          className="text-xs"
                        >
                          {attemptRating}/100
                        </Badge>
                      </div>
                    </div>
                    <p className="text-xs text-[#6c757d] mb-2">
                      {evalRow.evaluation_date ? new Date(evalRow.evaluation_date).toLocaleDateString() : 'Date N/A'}
                    </p>
                    <div className="text-xs bg-blue-50 border-l-2 border-blue-400 p-2 rounded text-[#1e40af]">
                      <strong>Recommendation:</strong> <span className="capitalize">{evalRow.recommendation || 'pending'}</span>
                    </div>
                    {evalRow.strengths && (
                      <div className="text-xs mt-2 p-2 bg-green-50 rounded text-[#15803d]">
                        <strong>Strengths:</strong> {evalRow.strengths}
                      </div>
                    )}
                    {evalRow.improvements && (
                      <div className="text-xs mt-2 p-2 bg-amber-50 rounded text-[#92400e]">
                        <strong>Areas for Improvement:</strong> {evalRow.improvements}
                      </div>
                    )}
                    {evalRow.notes && (
                      <div className="text-xs mt-2 p-2 bg-amber-50 rounded text-[#92400e]">
                        <strong>Comments:</strong> {evalRow.notes}
                      </div>
                    )}
                  </div>
                  );
                })
              ) : (
                <p className="text-center py-4 text-[#6c757d]">No evaluation/comments yet for this module.</p>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}

interface MetricCardProps {
  label: string;
  value: string | number;
  subtext: string;
}

function MetricCard({ label, value, subtext }: MetricCardProps) {
  return (
    <Card className="border border-[#E5EAF2] bg-white rounded-xl shadow-none">
      <CardContent className="py-3.5 px-4">
        <div>
          <div>
            <p className="text-sm font-medium text-[#64748B] mb-0.5">{label}</p>
            <p className="text-2xl leading-tight font-semibold text-[#0F172A]">
              {value}
            </p>
            <p className="text-xs text-[#94A3B8] mt-1">{subtext}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
