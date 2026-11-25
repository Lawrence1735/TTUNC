import { useState, useEffect, useMemo, useRef } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card';
import { TabsContent } from './ui/tabs';
import { Badge } from './ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Calendar, FileText, Search, ChevronRight, TrendingUp, Users } from './ui/icons';
import { toast } from 'sonner';
import { DashboardQuickStatCard } from './ui/DashboardQuickStatCard';
import { TOTAL_TRAINING_CHAPTERS } from './chapterRubrics';
import { calculateTraineeAttendanceStats, getDisplayAttendanceStatus } from '../utils/trainingAttendance';
import { formatTrainingDate, getLocalDateKey } from '../utils/trainingDates';
import {
  TIME_SLOTS,
  type ScheduleBooking,
  formatSlotLabel,
  getTodayDateKey,
  isPastSlot,
  isSlotTaken,
} from '../utils/evaluationSlots';
import { isChapterEvaluationPassed } from '../utils/trainingEvaluation';
import { api } from '../services/api';
import { Textarea } from './ui/textarea';

interface DirectorTrainingTabProps {
  trainees: any[];
  deactivatedTrainees?: any[];
  trainingCompletionRate: number;
  traineeSearchTerm: string;
  setTraineeSearchTerm: (v: string) => void;
  traineeStatuses: Record<string, string>; // reserved for future use
  traineeChapters: Record<string, Record<string, boolean>>;
  traineeInstruments: Record<string, string>;
  traineeVoices: Record<string, string>;
  showInstrumentInTraineeTables?: boolean;
  assignmentColumnLabel?: string;
  trainingAttendance: any[];
  selectedAttendanceDate: string;
  setSelectedAttendanceDate: (date: string) => void;
  isTrainingComplete: (trainee: any) => boolean;
  setTrainingAttendance: (v: any[]) => void;
  setSelectedTrainee: (t: any) => void;
  setShowTraineeDialog: (v: boolean) => void;
  setSelectedTraineePerformance: (t: any) => void;
  setShowTraineePerformanceDialog: (v: boolean) => void;
  setShowAddDateDialog: (v: boolean) => void;
  setShowSummaryReportDialog: (v: boolean) => void;
  setShowEvaluationDialog?: (v: boolean) => void;
  onScheduleFinalEvaluation?: (trainee: any, payload: { scheduled_at: string; venue: string }) => Promise<void> | void;
  onSyncAttendanceSession?: (
    sessionDate: string,
    attendees: Record<string, any>,
    noPractice?: boolean,
    traineeId?: number,
  ) => Promise<void>;
  evaluations: any[];
  onReactivateTrainee?: (trainee: any) => void;
}

type TraineeSortFilter = 'all' | 'passed_to_scholar' | 'ready_for_evaluation' | 'in_training';

const trainingDateKey = (date: string | Date): string => {
  const value = String(date);
  const isoDate = /^(\d{4}-\d{2}-\d{2})/.exec(value)?.[1];
  if (isoDate) return isoDate;
  const parsed = date instanceof Date ? date : new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : getLocalDateKey(parsed);
};

export function DirectorTrainingTab({
  trainees,
  deactivatedTrainees = [],
  trainingCompletionRate,
  traineeSearchTerm,
  setTraineeSearchTerm,
  // traineeStatuses unused in current view but kept for API compatibility
  traineeChapters,
  traineeInstruments,
  traineeVoices,
  showInstrumentInTraineeTables = true,
  assignmentColumnLabel = 'Instrument',
  trainingAttendance,
  selectedAttendanceDate,
  setSelectedAttendanceDate,
  isTrainingComplete,
  setTrainingAttendance,
  setSelectedTrainee,
  setShowTraineeDialog,
  setSelectedTraineePerformance,
  setShowTraineePerformanceDialog,
  setShowAddDateDialog,
  setShowSummaryReportDialog,
  setShowEvaluationDialog,
  onScheduleFinalEvaluation,
  onSyncAttendanceSession,
  evaluations,
  onReactivateTrainee,
}: DirectorTrainingTabProps) {
  // State for attendance date-selection and calendar navigation
  const [calendarViewDate, setCalendarViewDate] = useState(() => ({ year: new Date().getFullYear(), month: new Date().getMonth() }));
  const [showScheduleDialog, setShowScheduleDialog] = useState(false);
  const [scheduleTarget, setScheduleTarget] = useState<any | null>(null);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({ date: '', time: '', venue: '' });
  const [scheduleBookings, setScheduleBookings] = useState<ScheduleBooking[]>([]);

  const scheduleUserId = scheduleTarget?.user_id ?? scheduleTarget?.user?.id ?? scheduleTarget?._rawTrainee?.user_id;

  useEffect(() => {
    if (!showScheduleDialog || !scheduleForm.date) {
      setScheduleBookings([]);
      return;
    }
    let cancelled = false;
    api
      .get<{ data: ScheduleBooking[] }>('scholarship/contracts/booked-slots', {
        params: { date: scheduleForm.date, user_id: scheduleUserId, venue: scheduleForm.venue.trim() || undefined },
      })
      .then((response) => {
        if (!cancelled) setScheduleBookings(response.data.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setScheduleBookings([]);
      });
    return () => {
      cancelled = true;
    };
  }, [showScheduleDialog, scheduleForm.date, scheduleForm.venue, scheduleUserId]);
  const [traineeSortFilter, setTraineeSortFilter] = useState<TraineeSortFilter>('all');
  const [pendingExcuses, setPendingExcuses] = useState<any[]>([]);
  const [attendanceView, setAttendanceView] = useState<'attendance' | 'excuses'>('attendance');
  const [excuseReviewTarget, setExcuseReviewTarget] = useState<{ excuse: any; status: 'approved' | 'rejected' } | null>(null);
  const [excuseReviewNotes, setExcuseReviewNotes] = useState('');
  const [isReviewingExcuse, setIsReviewingExcuse] = useState(false);

  useEffect(() => {
    let active = true;
    api.get('training/excuses', { params: { status: 'pending' } })
      .then((res) => {
        if (active) setPendingExcuses(Array.isArray(res.data?.data) ? res.data.data : []);
      })
      .catch(() => {
        if (active) setPendingExcuses([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const openExcuseReview = (excuse: any, status: 'approved' | 'rejected') => {
    setExcuseReviewTarget({ excuse, status });
    setExcuseReviewNotes('');
  };

  const submitExcuseReview = async () => {
    if (!excuseReviewTarget) return;
    const { excuse, status } = excuseReviewTarget;
    setIsReviewingExcuse(true);
    try {
      await api.patch(`training/excuses/${excuse.id}/review`, {
        status,
        review_notes: excuseReviewNotes.trim() || null,
      });
      setPendingExcuses((prev) => prev.filter((row) => row.id !== excuse.id));
      toast.success(`Excuse ${status}`);
      setExcuseReviewTarget(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to review the excuse.');
    } finally {
      setIsReviewingExcuse(false);
    }
  };

  const downloadExcuseAttachment = async (excuse: any) => {
    try {
      const res = await api.get(`training/excuses/${excuse.id}/attachment`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = excuse.attachment_name || 'excuse-attachment';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to download the attachment.');
    }
  };

  // When attendance data loads, auto-select the most recent date if current selection has no record
  useEffect(() => {
    if (trainingAttendance.length === 0) return;
    const hasMatch = trainingAttendance.some(
      r => trainingDateKey(r.date) === selectedAttendanceDate
    );
    if (!hasMatch) {
      // Pick the most recent training date
      const sorted = [...trainingAttendance].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      const latest = sorted[0];
      const latestDateStr = trainingDateKey(latest.date);
      setSelectedAttendanceDate(latestDateStr);
      // Navigate the calendar to that month
      const d = new Date(latest.date);
      setCalendarViewDate({ year: d.getFullYear(), month: d.getMonth() });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainingAttendance]);

  useEffect(() => {
    const [year, month] = selectedAttendanceDate.split('-').map(Number);
    if (year && month) setCalendarViewDate({ year, month: month - 1 });
  }, [selectedAttendanceDate]);

  const getAttendanceKey = (trainee: any): string => String(trainee?._rawTrainee?.id || trainee?.id || '');

  const hasPendingExcuseFor = (attendanceKey: string, date?: string | Date | null): boolean =>
    Boolean(date) && pendingExcuses.some((excuse) =>
      String(excuse?.trainee_id) === attendanceKey
      && String(excuse?.session_date ?? '').slice(0, 10) === trainingDateKey(date as string | Date));

  const hasPassedChapter = (trainee: any, chapterNum: number): boolean =>
    evaluations.some((evaluation: any) => {
      if (String(evaluation?.traineeId ?? '') !== String(trainee?.id ?? '')) return false;
      const type = String(evaluation?.evaluationType ?? evaluation?.evaluation_type ?? '').toLowerCase();
      const evaluatedChapter = Number(evaluation?.chapterNumber ?? evaluation?.chapter_number ?? 0);
      if ((type && type !== 'chapter') || evaluatedChapter !== chapterNum) return false;
      if (String(evaluation?.status ?? 'submitted').toLowerCase() === 'draft') return false;

      return isChapterEvaluationPassed(evaluation);
    });

  const getMethodsCompletion = (trainee: any): number => {
    const completedChapters = Array.from({ length: TOTAL_TRAINING_CHAPTERS }, (_, index) => index + 1)
      .filter((chapterNum) => hasPassedChapter(trainee, chapterNum))
      .length;
    return Math.round((completedChapters / TOTAL_TRAINING_CHAPTERS) * 100);
  };

  const getTraineeJoinedAt = (trainee: any): string | undefined =>
    trainee?._rawTrainee?.became_scholar_at
    ?? trainee?._rawTrainee?.becameScholarAt
    ?? trainee?.became_scholar_at
    ?? trainee?.becameScholarAt
    ?? trainee?.dateJoined
    ?? trainee?._rawTrainee?.date_joined
    ?? trainee?._rawTrainee?.dateJoined;

  const getTraineeAttendanceRate = (trainee: any): number => {
    const attendanceKey = getAttendanceKey(trainee);
    const joinedAt = getTraineeJoinedAt(trainee);
    return calculateTraineeAttendanceStats(
      trainingAttendance.map((record) => ({
        date: record?.date,
        status: record?.attendees?.[attendanceKey],
        noPractice: record?.noPractice,
        has_pending_excuse: hasPendingExcuseFor(attendanceKey, record?.date),
      })),
      new Date(),
      joinedAt,
    ).attendanceRate;
  };

  // Training completion combines methods progress and attendance session completion.
  const getTraineeCompletion = (trainee: any): number => {
    const methodsCompletion = getMethodsCompletion(trainee);
    const attendanceCompletion = getTraineeAttendanceRate(trainee);
    return Math.round((methodsCompletion + attendanceCompletion) / 2);
  };

  const quickStats = useMemo(() => {
    const statusOf = (t: any) => String(t?.currentStatus ?? t?.trainingStatus ?? t?._rawTrainee?.current_status ?? '').toLowerCase();
    const activeCount = trainees.filter((t) => {
      const s = statusOf(t);
      if (!s) return true;
      return s === 'active' || s === 'in_progress' || s === 'in-training' || s === 'in training';
    }).length;

    const completionValues = trainees.map(getTraineeCompletion).filter((v) => Number.isFinite(v));
    const avgCompletion = completionValues.length > 0
      ? Math.round(completionValues.reduce((sum, v) => sum + v, 0) / completionValues.length)
      : Number(trainingCompletionRate || 0);

    return {
      activeTrainees: activeCount,
      completionRate: avgCompletion,
    };
  }, [trainees, traineeChapters, trainingCompletionRate, trainingAttendance, evaluations]);

  const traineeManagementRef = useRef<HTMLDivElement | null>(null);
  const attendanceRef = useRef<HTMLDivElement | null>(null);

  const getFinalEvaluationSchedule = (trainee: any) => {
    const rawScheduledAt =
      trainee?.finalEvaluationScheduledAt
      || trainee?.final_evaluation_scheduled_at
      || trainee?._rawTrainee?.final_evaluation_scheduled_at
      || trainee?._rawTrainee?.finalEvaluationScheduledAt;

    const rawVenue =
      trainee?.finalEvaluationVenue
      || trainee?.final_evaluation_venue
      || trainee?._rawTrainee?.final_evaluation_venue
      || trainee?._rawTrainee?.finalEvaluationVenue
      || '';

    if (!rawScheduledAt) return null;
    const scheduledAt = new Date(rawScheduledAt);
    if (Number.isNaN(scheduledAt.getTime())) return null;

    const now = new Date();
    const isScheduleDay =
      scheduledAt.getFullYear() === now.getFullYear() &&
      scheduledAt.getMonth() === now.getMonth() &&
      scheduledAt.getDate() === now.getDate();

    return {
      scheduledAt,
      venue: String(rawVenue || ''),
      isScheduleDay,
    };
  };

  const getTraineeTrainingState = (trainee: any): Exclude<TraineeSortFilter, 'all'> => {
    const normalizedStatus = String(
      trainee?.currentStatus
      ?? trainee?.trainingStatus
      ?? trainee?._rawTrainee?.current_status
      ?? ''
    ).toLowerCase();

    const isScholarRole = String(
      trainee?._rawTrainee?.user?.role
      ?? trainee?.role
      ?? ''
    ).toLowerCase() === 'scholar';

    const hasPassedStatus =
      normalizedStatus === 'completed'
      || normalizedStatus === 'qualified'
      || isScholarRole;

    const attendanceRate = getTraineeAttendanceRate(trainee);
    const hasMethodsRequirement = isTrainingComplete(trainee);
    const hasAttendanceRequirement = attendanceRate >= 75;
    const hasScheduledEvaluationDate = Boolean(getFinalEvaluationSchedule(trainee));

    if (hasPassedStatus) {
      return 'passed_to_scholar';
    }

    if (hasMethodsRequirement && hasAttendanceRequirement && hasScheduledEvaluationDate) {
      return 'ready_for_evaluation';
    }

    return 'in_training';
  };

  const getTraineeStatusLabel = (trainee: any): string => {
    const status = String(
      trainee?.currentStatus
      ?? trainee?._rawTrainee?.current_status
      ?? trainee?.trainingStatus
      ?? ''
    ).toLowerCase();

    if (status === 'inactive' || status === 'dropped' || status === 'completed' || status === 'graduated') {
      return status.charAt(0).toUpperCase() + status.slice(1);
    }

    return 'Active';
  };

  const getTraineeStatusClass = (trainee: any): string => {
    const status = getTraineeStatusLabel(trainee);
    if (status === 'Active') return 'bg-green-100 text-green-800';
    if (status === 'Inactive') return 'bg-amber-100 text-amber-900';
    if (status === 'Dropped') return 'bg-rose-100 text-rose-800';
    if (status === 'Graduated') return 'bg-slate-200 text-slate-800';
    return 'bg-blue-100 text-blue-800';
  };

  const filteredTrainees = useMemo(() => {
    const filteredBySearch = trainees.filter((trainee) => {
      if (!traineeSearchTerm.trim()) return true;
      return trainee.name.toLowerCase().includes(traineeSearchTerm.toLowerCase().trim());
    });

    if (traineeSortFilter === 'all') {
      return filteredBySearch;
    }

    return filteredBySearch.filter((trainee) => getTraineeTrainingState(trainee) === traineeSortFilter);
  }, [trainees, traineeSearchTerm, traineeSortFilter, traineeChapters, trainingAttendance, evaluations]);

  const openScheduleDialog = (trainee: any) => {
    const schedule = getFinalEvaluationSchedule(trainee);
    const initialDate = schedule ? getLocalDateKey(schedule.scheduledAt) : '';
    const initialTime = schedule
      ? `${String(schedule.scheduledAt.getHours()).padStart(2, '0')}:${String(schedule.scheduledAt.getMinutes()).padStart(2, '0')}`
      : '';

    setScheduleTarget(trainee);
    setScheduleForm({
      date: initialDate,
      time: initialTime,
      venue: schedule?.venue || 'Music Building Room 201',
    });
    setShowScheduleDialog(true);
  };

  const handleSaveSchedule = async () => {
    if (!scheduleTarget) return;
    if (!scheduleForm.date || !scheduleForm.time) {
      toast.error('Please set both date and time for final evaluation.');
      return;
    }
    if (!scheduleForm.venue.trim()) {
      toast.error('Please set the evaluation venue.');
      return;
    }
    if (scheduleForm.date < getTodayDateKey()) {
      toast.error('That date has already passed. Pick today or a later date.');
      return;
    }
    if (isPastSlot(scheduleForm.date, scheduleForm.time)) {
      toast.error('That time has already passed. Pick a later slot.');
      return;
    }
    if (isSlotTaken(scheduleBookings, scheduleForm.time)) {
      toast.error('That time slot is already taken.');
      return;
    }

    const scheduledAt = new Date(`${scheduleForm.date}T${scheduleForm.time}:00`);
    if (Number.isNaN(scheduledAt.getTime())) {
      toast.error('Invalid schedule date/time.');
      return;
    }

    try {
      setIsSavingSchedule(true);
      await onScheduleFinalEvaluation?.(scheduleTarget, {
        // Manila wall-clock string; toISOString() would be stored as UTC and shift the time by 8 hours.
        scheduled_at: `${scheduleForm.date} ${scheduleForm.time}:00`,
        venue: scheduleForm.venue.trim(),
      });
      toast.success(`Final evaluation ${getFinalEvaluationSchedule(scheduleTarget) ? 'rescheduled' : 'scheduled'} successfully.`);
      setShowScheduleDialog(false);
      setScheduleTarget(null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save final evaluation schedule.');
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderTraineeActions = (trainee: any, mobile = false) => {
    const schedule = getFinalEvaluationSchedule(trainee);
    const scheduleText = schedule
      ? `${schedule.scheduledAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} ${schedule.scheduledAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : '';
    const methodsCompletion = getMethodsCompletion(trainee);
    const attendanceRate = getTraineeAttendanceRate(trainee);

    const isEvaluationCompleted = evaluations.some(
      (e) => String(e.traineeId) === String(trainee.id)
        && String(e.evaluationType ?? e.evaluation_type ?? '').toLowerCase() === 'trainee_final'
        && e.status !== 'draft'
    );
    const hasMethodsRequirement = isTrainingComplete(trainee);
    const hasAttendanceRequirement = attendanceRate >= 75;
    const isProgressQualified = hasMethodsRequirement && hasAttendanceRequirement;
    const hasScheduledEvaluationDate = Boolean(schedule);
    const canOpenEvaluation = isProgressQualified && Boolean(schedule?.isScheduleDay);
    const progressRequirementHint = `Requires all 30 chapters completed and passed, plus at least 75% attendance (Current chapter progress: ${methodsCompletion}%, attendance: ${Math.round(attendanceRate)}%)`;
    const scheduleTitle = isProgressQualified
      ? 'Set or reschedule final evaluation schedule'
      : hasScheduledEvaluationDate
      ? `You can reschedule the existing appointment. Opening the evaluation still requires the training requirements. ${progressRequirementHint}`
      : progressRequirementHint;
    const evaluationTitle = !isProgressQualified
      ? progressRequirementHint
      : !hasScheduledEvaluationDate
      ? 'Set a final evaluation date first before opening evaluation'
      : !schedule?.isScheduleDay
      ? 'Evaluation can only be opened on its scheduled date'
      : (isEvaluationCompleted ? 'Evaluation completed' : 'Open evaluation');

    return (
      <div className={`flex ${mobile ? 'justify-end' : 'justify-end'} items-start gap-2 flex-nowrap`}>
        <div className="w-[120px] shrink-0">
          <Button
            size="sm"
            variant="outline"
            className="w-full"
            style={{
              borderColor: isEvaluationCompleted ? '#9ca3af' : '#7A1E1E',
              color: isEvaluationCompleted ? '#6b7280' : '#7A1E1E',
              backgroundColor: isEvaluationCompleted ? '#f3f4f6' : 'transparent',
            }}
            onClick={() => { setSelectedTraineePerformance(trainee); setShowTraineePerformanceDialog(true); }}
          >
            <TrendingUp className="w-3 h-3 mr-1" />Performance
          </Button>
        </div>

        <div className="w-[154px] shrink-0 flex flex-col items-stretch">
          <Button
            size="sm"
            variant="outline"
            className="w-full border-[#2563EB] text-[#2563EB] hover:bg-[#EFF6FF] disabled:opacity-50 disabled:pointer-events-none"
            disabled={!isProgressQualified && !hasScheduledEvaluationDate}
            onClick={() => openScheduleDialog(trainee)}
            title={scheduleTitle}
          >
            <Calendar className="w-3 h-3 mr-1" />
            {schedule ? 'Reschedule' : 'Schedule'}
          </Button>
          {schedule && (
            <span className="mt-1 text-[10px] text-[#2563EB] leading-tight">
              Scheduled {scheduleText}
            </span>
          )}
        </div>

        <div className="w-[118px] shrink-0">
          <Button
            size="sm"
            variant="outline"
            className="w-full disabled:opacity-50 disabled:pointer-events-none"
            disabled={!canOpenEvaluation}
            style={{
              borderColor: isEvaluationCompleted ? '#16a34a' : canOpenEvaluation ? '#7A1E1E' : '#d1d5db',
              color: isEvaluationCompleted ? '#16a34a' : canOpenEvaluation ? 'white' : '#9ca3af',
              backgroundColor: isEvaluationCompleted ? '#dcfce7' : canOpenEvaluation ? '#7A1E1E' : '#f3f4f6',
            }}
            onClick={() => { setSelectedTrainee(trainee); setShowEvaluationDialog?.(true); }}
            title={evaluationTitle}
          >
            {isEvaluationCompleted ? '✓ Evaluated' : 'Evaluate'}
          </Button>
        </div>
      </div>
    );
  };

  return (
          <TabsContent value="training" id="tab-panel-training" role="tabpanel" aria-label="Training" className="space-y-6">
            {/* Quick Stats */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-xl">
              <DashboardQuickStatCard
                label="Active Trainees"
                value={quickStats.activeTrainees}
                onClick={() => scrollToSection(traineeManagementRef)}
              />
              <DashboardQuickStatCard
                label="Training Completion Rate"
                value={`${quickStats.completionRate}%`}
                onClick={() => scrollToSection(attendanceRef)}
              />
            </div>

            {deactivatedTrainees.length > 0 && (
              <Card className="border border-[#e0e0e0] shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-[16px] text-[#880808]">Deactivated Trainees</CardTitle>
                  <CardDescription>Inactive and dropped trainee accounts cannot sign in. Reactivate them to restore access.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {deactivatedTrainees.map((trainee) => (
                    <div key={trainee.id} className="flex items-center justify-between border border-[#e0e0e0] rounded-md px-3 py-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-[#1a1a1a]">{trainee.name}</p>
                          <Badge className={getTraineeStatusClass(trainee)}>{getTraineeStatusLabel(trainee)}</Badge>
                        </div>
                        <p className="text-xs text-[#6c757d]">{trainee.studentId || trainee.email || 'No ID'}</p>
                        {trainee.deactivationNote && (
                          <p className="text-xs text-[#7A1E1E] mt-1">Reason: {trainee.deactivationNote}</p>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white"
                        onClick={() => onReactivateTrainee?.(trainee)}
                      >
                        Reactivate
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Trainee Management Table */}
            <div ref={traineeManagementRef}>
            <Card className="border-[1.6px] border-[#e0e0e0] shadow-md">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center">
                      <Users className="w-5 h-5 mr-2" />
                      Trainee Management
                    </CardTitle>
                    <CardDescription>View and manage all trainees</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {/* Search Bar and Sort Filter */}
                <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="relative" style={{ width: "420px", maxWidth: "100%" }}>
                    <Search style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", width: 13, height: 13, color: "#94A3B8", pointerEvents: "none", zIndex: 10 }} />
                    <Input
                      type="text"
                      placeholder="Search by trainee name..."
                      value={traineeSearchTerm}
                      onChange={(e) => setTraineeSearchTerm(e.target.value)}
                      style={{ paddingLeft: 36, height: 42, borderRadius: 10, border: "1px solid #CBD5E1", background: "#F8FAFC" }}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", whiteSpace: "nowrap", marginLeft: "auto", maxWidth: "100%" }}>
                    <label htmlFor="trainee-sort-filter" style={{ fontSize: 12, fontWeight: 600, color: "#475569", whiteSpace: "nowrap" }}>Filter by Status:</label>
                    <select
                      id="trainee-sort-filter"
                      value={traineeSortFilter}
                      onChange={(e) => setTraineeSortFilter(e.target.value as TraineeSortFilter)}
                      style={{
                        width: 300,
                        maxWidth: "100%",
                        minWidth: 0,
                        height: 42,
                        padding: "8px 12px",
                        borderRadius: 6,
                        border: "1px solid #E2E8F0",
                        background: "#F8FAFC",
                        fontSize: 12,
                        fontWeight: 500,
                        color: "#0F172A",
                        cursor: "pointer",
                        appearance: "none",
                        paddingRight: 24,
                        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2394A3B8' d='M6 9L1 4h10z'/%3E%3C/svg%3E")`,
                        backgroundRepeat: "no-repeat",
                        backgroundPosition: "right 8px center",
                      }}
                    >
                      <option value="all">All trainees</option>
                      <option value="passed_to_scholar">Passed final evaluation (awaiting admin)</option>
                      <option value="ready_for_evaluation">Ready for final evaluation</option>
                      <option value="in_training">Not yet done with training</option>
                    </select>
                  </div>
                </div>

                {(() => {
                  if (filteredTrainees.length === 0) {
                    return <p className="text-center text-[#6c757d] py-8">No trainees found</p>;
                  }
                  return (
                    <>
                      {/* Mobile: tappable cards */}
                      <div className="md:hidden space-y-2 overflow-y-auto max-h-[640px]">
                        {filteredTrainees.map((trainee) => {
                          // ─── DATA SOURCE MAPPING ───
                          // Training Completion: % of 30 chapters marked as completed (tracked in traineeChapters state)
                          // Date Joined: trainee.dateJoined from User model in database
                          // Display the group's configured instrument or voice assignment.
                          
                          const trainingCompletion = getTraineeCompletion(trainee);
                          
                          const assignment = showInstrumentInTraineeTables
                            ? assignmentColumnLabel === 'Voice Part'
                              ? trainee.voice || trainee.assignedVoice || traineeVoices[trainee.id!] || '—'
                              : trainee.instrument || trainee.assignedInstrument || traineeInstruments[trainee.id!] || '—'
                            : '';
                          
                          const dateJoined = trainee.dateJoined
                            ? new Date(trainee.dateJoined).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                            : '—';
                          return (
                            <div key={trainee.id} className="border border-[#e0e0e0] rounded-lg overflow-hidden">
                              <div className="p-3 cursor-pointer hover:bg-gray-50 active:bg-gray-100 transition-colors"
                                onClick={() => { setSelectedTrainee(trainee); setShowTraineeDialog(true); }}>
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <span className="text-sm font-medium text-[#1a1a1a] truncate">{trainee.name}</span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <Badge className={getTraineeStatusClass(trainee)}>{getTraineeStatusLabel(trainee)}</Badge>
                                    <ChevronRight className="w-4 h-4 text-[#6c757d]" />
                                  </div>
                                </div>
                                {assignment && <p className="text-xs text-[#6c757d]">{assignment}</p>}
                                <div className="flex items-center justify-between mt-1">
                                  <span className="text-xs text-[#6c757d]">{dateJoined}</span>
                                  <span className={`text-xs font-medium ${trainingCompletion >= 90 ? 'text-green-600' : trainingCompletion >= 75 ? 'text-[#7A1E1E]' : trainingCompletion >= 50 ? 'text-yellow-600' : trainingCompletion > 0 ? 'text-orange-500' : 'text-slate-400'}`}>
                                    {trainingCompletion}% complete
                                  </span>
                                </div>
                              </div>
                              <div className="px-3 py-2 bg-gray-50 border-t border-[#e0e0e0]">
                                {renderTraineeActions(trainee, true)}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop: clickable table */}
                      <div className="hidden md:block border border-[#e0e0e0] rounded-lg overflow-auto h-[540px]">
                        <Table className="min-w-max">
                          <TableHeader className="bg-white sticky top-0 z-10">
                            <TableRow>
                              <TableHead>Name</TableHead>
                              <TableHead>Status</TableHead>
                              {showInstrumentInTraineeTables && <TableHead>{assignmentColumnLabel}</TableHead>}
                              <TableHead>Date Joined</TableHead>
                              <TableHead>Training Completion</TableHead>
                              <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredTrainees.map((trainee) => {
                              // IMPORTANT: Use resolved completion from backend/chapter progress.
                              const trainingCompletion = getTraineeCompletion(trainee);
                              
                              const assignment = showInstrumentInTraineeTables
                                ? assignmentColumnLabel === 'Voice Part'
                                  ? trainee.voice || trainee.assignedVoice || traineeVoices[trainee.id!] || '—'
                                  : trainee.instrument || trainee.assignedInstrument || traineeInstruments[trainee.id!] || '—'
                                : '';
                              
                              const dateJoined = trainee.dateJoined
                                ? new Date(trainee.dateJoined).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                                : '—';
                              
                              return (
                                <TableRow key={trainee.id} className="hover:bg-gray-50">
                                  <TableCell className="font-medium cursor-pointer text-[#1a1a1a] hover:underline"
                                    onClick={() => { setSelectedTrainee(trainee); setShowTraineeDialog(true); }}>
                                    {trainee.name}
                                  </TableCell>
                                  <TableCell>
                                    <Badge className={getTraineeStatusClass(trainee)}>{getTraineeStatusLabel(trainee)}</Badge>
                                  </TableCell>
                                  {showInstrumentInTraineeTables && (
                                    <TableCell className="text-[#6c757d]">{assignment}</TableCell>
                                  )}
                                  <TableCell className="text-[#6c757d]">{dateJoined}</TableCell>
                                  <TableCell>
                                    <span className={`font-medium ${trainingCompletion >= 90 ? 'text-green-600' : trainingCompletion >= 75 ? 'text-[#7A1E1E]' : trainingCompletion >= 50 ? 'text-yellow-600' : trainingCompletion > 0 ? 'text-orange-500' : 'text-slate-400'}`}>
                                      {trainingCompletion}%
                                    </span>
                                  </TableCell>
                                  <TableCell className="text-right">
                                    {renderTraineeActions(trainee)}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </>
                  );
                })()}
              </CardContent>
            </Card>
            </div>

            <Dialog open={excuseReviewTarget !== null} onOpenChange={(open) => { if (!open && !isReviewingExcuse) setExcuseReviewTarget(null); }}>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>{excuseReviewTarget?.status === 'approved' ? 'Approve Excuse' : 'Reject Excuse'}</DialogTitle>
                  <DialogDescription>
                    {excuseReviewTarget?.status === 'approved'
                      ? 'The session will be marked as excused.'
                      : 'Review notes are required so the trainee knows why the excuse was rejected.'}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-2">
                  <Label htmlFor="excuse-review-notes">
                    Review notes {excuseReviewTarget?.status === 'rejected' ? '(required)' : '(optional)'}
                  </Label>
                  <Textarea
                    id="excuse-review-notes"
                    rows={3}
                    value={excuseReviewNotes}
                    onChange={(e) => setExcuseReviewNotes(e.target.value)}
                  />
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setExcuseReviewTarget(null)} disabled={isReviewingExcuse}>
                    Cancel
                  </Button>
                  <Button
                    className="bg-[#7A1E1E] hover:bg-[#651818] text-white"
                    onClick={submitExcuseReview}
                    disabled={isReviewingExcuse || (excuseReviewTarget?.status === 'rejected' && !excuseReviewNotes.trim())}
                  >
                    {isReviewingExcuse ? 'Saving...' : 'Confirm'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Training Attendance - Modern 2-column design */}
            <div ref={attendanceRef}>
            <Card className="border-[1.6px] border-[#e0e0e0] shadow-md overflow-hidden">
              <CardHeader className="border-b border-[#e0e0e0]">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                      <CardTitle className="text-[#880808]">Training Attendance</CardTitle>
                      <div className="inline-flex rounded-md bg-[#f1f3f5] p-0.5 text-xs font-medium">
                        <button
                          type="button"
                          onClick={() => setAttendanceView('attendance')}
                          className={`px-3 py-1 rounded-[5px] transition-colors ${attendanceView === 'attendance' ? 'bg-white text-[#7A1E1E] shadow-sm' : 'text-[#6c757d] hover:text-[#7A1E1E]'}`}
                        >
                          Attendance
                        </button>
                        <button
                          type="button"
                          onClick={() => setAttendanceView('excuses')}
                          className={`px-3 py-1 rounded-[5px] flex items-center gap-1.5 transition-colors ${attendanceView === 'excuses' ? 'bg-white text-[#7A1E1E] shadow-sm' : 'text-[#6c757d] hover:text-[#7A1E1E]'}`}
                        >
                          Excuse requests
                          {pendingExcuses.length > 0 && (
                            <span className="rounded-full bg-[#7A1E1E] px-1.5 text-[10px] leading-4 text-white">
                              {pendingExcuses.length}
                            </span>
                          )}
                        </button>
                      </div>
                    </div>
                    <CardDescription>
                      {attendanceView === 'attendance'
                        ? 'Select a session date on the calendar to mark attendance'
                        : 'Review trainee excuse requests'}
                    </CardDescription>
                  </div>
                  {attendanceView === 'attendance' && (
                  <div className="flex gap-3 shrink-0">
                    <Button
                      onClick={() => {
                        if (trainees.length === 0) {
                          toast.error('No trainees available for attendance tracking');
                          return;
                        }
                        setShowAddDateDialog(true);
                      }}
                      className="bg-[#7A1E1E] hover:bg-[#6A1919] px-4 py-2"
                    >
                      <Calendar className="w-4 h-4 mr-2" />
                      <span className="hidden sm:inline">{trainingAttendance.length === 0 ? 'Generate Dates' : 'Manage Dates'}</span>
                      <span className="sm:hidden">{trainingAttendance.length === 0 ? 'Generate' : 'Manage'}</span>
                    </Button>
                    <Button
                      className="bg-[#7A1E1E] hover:bg-[#6A1919] text-white px-4 py-2"
                      onClick={() => setShowSummaryReportDialog(true)}
                      disabled={trainingAttendance.length === 0}
                    >
                      <FileText className="w-4 h-4 mr-2" />
                      <span className="hidden sm:inline">Summary Report</span>
                      <span className="sm:hidden">Report</span>
                    </Button>
                  </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {attendanceView === 'excuses' ? (
                  pendingExcuses.length === 0 ? (
                    <div className="flex flex-col items-center justify-center text-center px-6" style={{ minHeight: 480 }}>
                      <h3 className="font-medium text-[#7A1E1E] mb-1">No Pending Excuse Requests</h3>
                      <p className="text-sm text-slate-400">Trainee excuse requests waiting for review will appear here</p>
                    </div>
                  ) : (
                    <div className="p-4" style={{ minHeight: 480 }}>
                    <div className="border border-[#e0e0e0] rounded-lg overflow-auto max-h-[420px]">
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-white">
                        <TableRow>
                          <TableHead>Trainee</TableHead>
                          <TableHead>Session</TableHead>
                          <TableHead>Reason</TableHead>
                          <TableHead>Attachment</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pendingExcuses.map((excuse) => (
                          <TableRow key={excuse.id}>
                            <TableCell className="font-medium">{excuse.trainee?.user?.name ?? 'Trainee'}</TableCell>
                            <TableCell className="text-sm">
                              {formatTrainingDate(String(excuse.session_date).slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}
                            </TableCell>
                            <TableCell className="max-w-[320px] whitespace-normal text-sm">{excuse.reason}</TableCell>
                            <TableCell>
                              {excuse.attachment_path ? (
                                <Button variant="link" size="sm" className="h-auto p-0" onClick={() => downloadExcuseAttachment(excuse)}>
                                  {excuse.attachment_name || 'Download'}
                                </Button>
                              ) : (
                                <span className="text-sm text-[#6c757d]">None</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-2">
                                <Button size="sm" variant="outline" onClick={() => openExcuseReview(excuse, 'rejected')}>
                                  Reject
                                </Button>
                                <Button
                                  size="sm"
                                  className="bg-[#7A1E1E] hover:bg-[#651818] text-white"
                                  onClick={() => openExcuseReview(excuse, 'approved')}
                                >
                                  Approve
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    </div>
                    </div>
                  )
                ) : trainingAttendance.length === 0 ? (
                  <div className="text-center py-12 px-6">
                    <Calendar className="w-12 h-12 mx-auto text-slate-300 mb-3" />
                    <h3 className="font-medium text-[#7A1E1E] mb-1">No Attendance Sessions Yet</h3>
                    <p className="text-sm text-slate-400">Click "Generate Dates" to create training sessions and start tracking attendance</p>
                  </div>
                ) : (() => {
                  const { year: calYear, month: calMonth } = calendarViewDate;
                  const firstDay = new Date(calYear, calMonth, 1).getDay();
                  const startOffset = (firstDay + 6) % 7; // Monday-first
                  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
                  const datesWithRecords = new Set(
                    trainingAttendance.map(r => trainingDateKey(r.date))
                  );
                  const todayStr = getLocalDateKey();
                  const monthName = new Date(calYear, calMonth, 1).toLocaleDateString('en-US', { month: 'long' });
                  const selectedRecord = trainingAttendance.find(
                    r => trainingDateKey(r.date) === selectedAttendanceDate
                  );
                  const sessionStatuses = trainees.map((trainee) => {
                    const attendanceKey = getAttendanceKey(trainee);
                    const rawStatus = selectedRecord?.attendees?.[attendanceKey];
                    return getDisplayAttendanceStatus({
                      date: selectedAttendanceDate,
                      status: typeof rawStatus === 'string' ? rawStatus : undefined,
                      has_pending_excuse: hasPendingExcuseFor(attendanceKey, selectedAttendanceDate),
                    }, new Date(), getTraineeJoinedAt(trainee));
                  });
                  const presentCount = sessionStatuses.filter((status) => status === 'present').length;
                  const absentCount = sessionStatuses.filter((status) => status === 'absent').length;
                  const excusedCount = sessionStatuses.filter((status) => status === 'excused').length;
                  const countableSessionStatuses = presentCount + absentCount;
                  const sessionRate = countableSessionStatuses > 0
                    ? Math.round((presentCount / countableSessionStatuses) * 100)
                    : 0;

                  return (
                    <div className="flex flex-col lg:flex-row" style={{ minHeight: 480 }}>

                      {/* Left Panel — Mini-calendar + session stats */}
                      <div className="w-full lg:w-64 xl:w-72 bg-slate-50 border-b lg:border-b-0 lg:border-l border-[#e0e0e0] p-5 flex-shrink-0 space-y-5 lg:order-2">

                        {/* Mini Calendar */}
                        <div>
                          <div className="flex items-center justify-between mb-3">
                            <button
                              onClick={() => setCalendarViewDate((prev: { year: number; month: number }) => {
                                const d = new Date(prev.year, prev.month - 1, 1);
                                return { year: d.getFullYear(), month: d.getMonth() };
                              })}
                              className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                            >‹</button>
                            <span className="text-sm font-semibold text-[#1a1a1a]">{monthName} {calYear}</span>
                            <button
                              onClick={() => setCalendarViewDate((prev: { year: number; month: number }) => {
                                const d = new Date(prev.year, prev.month + 1, 1);
                                return { year: d.getFullYear(), month: d.getMonth() };
                              })}
                              className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                            >›</button>
                          </div>
                          <div className="grid grid-cols-7 mb-1">
                            {['Mo','Tu','We','Th','Fr','Sa','Su'].map(d => (
                              <div key={d} className="text-center text-[10px] font-semibold text-slate-400 py-1">{d}</div>
                            ))}
                          </div>
                          <div className="grid grid-cols-7 gap-y-1">
                            {Array.from({ length: startOffset }).map((_, i) => <div key={`e${i}`} />)}
                            {Array.from({ length: daysInMonth }).map((_, i) => {
                              const day = i + 1;
                              const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                              const isToday = dateStr === todayStr;
                              const isSelected = dateStr === selectedAttendanceDate;
                              const hasRecord = datesWithRecords.has(dateStr);
                              const isFutureDate = dateStr > todayStr;
                              const isClickable = hasRecord;
                              return (
                                <div key={day} className="flex flex-col items-center">
                                  <button
                                    onClick={() => { if (isClickable) setSelectedAttendanceDate(dateStr); }}
                                    title={isFutureDate && hasRecord ? 'Select to update this session plan' : undefined}
                                    className={`w-7 h-7 flex items-center justify-center rounded-full text-xs font-medium transition-all ${
                                      isSelected
                                        ? 'bg-[#7A1E1E] text-white font-bold'
                                        : isToday && hasRecord
                                        ? 'bg-amber-100 text-amber-800 font-bold hover:bg-amber-200 cursor-pointer'
                                        : isToday
                                        ? 'bg-amber-50 text-amber-600 font-bold'
                                        : isFutureDate && hasRecord
                                        ? 'text-slate-400 hover:bg-white cursor-pointer'
                                        : hasRecord
                                        ? 'text-[#1a1a1a] hover:bg-white cursor-pointer'
                                        : 'text-slate-300 cursor-default'
                                    }`}
                                  >
                                    {day}
                                  </button>
                                  {hasRecord && (
                                    <div className={`w-1 h-1 rounded-full mt-0.5 ${
                                      isSelected ? 'bg-[#7A1E1E]' : isToday ? 'bg-amber-400' : 'bg-green-400'
                                    }`} />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {/* Legend */}
                          <div className="mt-4 space-y-1.5">
                            {[
                              { dot: 'bg-green-400', label: 'Session recorded' },
                              { dot: 'bg-amber-400', label: 'Today' },
                            ].map(({ dot, label }) => (
                              <div key={label} className="flex items-center gap-2">
                                <div className={`w-2 h-2 rounded-full flex-shrink-0 ${dot}`} />
                                <span className="text-[10px] text-slate-400">{label}</span>
                              </div>
                            ))}
                            <div className="flex items-center gap-2">
                              <div className="w-5 h-2.5 rounded bg-[#7A1E1E] flex-shrink-0" />
                              <span className="text-[10px] text-slate-400">Selected</span>
                            </div>
                          </div>
                        </div>

                        {/* Session Stats Card */}
                        <div className="bg-white rounded-xl border border-[#e0e0e0] p-4">
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3">
                            {selectedRecord
                              ? formatTrainingDate(selectedAttendanceDate, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
                              : 'No Date Selected'}
                          </p>
                          {!selectedRecord ? (
                            <p className="text-xs text-slate-400">Select a highlighted date to view session stats</p>
                          ) : selectedRecord.noPractice ? (
                            <span className="inline-flex items-center bg-slate-100 text-slate-500 text-xs font-medium px-2.5 py-1 rounded-full">No Practice Day</span>
                          ) : (
                            <div className="space-y-2.5">
                              {[
                                { dot: 'bg-green-400', label: 'Present', val: presentCount, color: 'text-green-700' },
                                { dot: 'bg-slate-300', label: 'Absent',  val: absentCount,  color: 'text-slate-500' },
                                { dot: 'bg-amber-400', label: 'Excused', val: excusedCount, color: 'text-amber-600' },
                              ].map(({ dot, label, val, color }) => (
                                <div key={label} className="flex items-center justify-between">
                                  <div className="flex items-center gap-1.5">
                                    <div className={`w-2 h-2 rounded-full ${dot}`} />
                                    <span className="text-sm text-slate-600">{label}</span>
                                  </div>
                                  <span className={`text-sm font-bold ${color}`}>{val}</span>
                                </div>
                              ))}
                              <div className="pt-2 border-t border-slate-100">
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-xs font-semibold text-slate-500">Session Rate</span>
                                  <span className={`text-sm font-bold ${
                                    sessionRate >= 75 ? 'text-green-700' : sessionRate >= 50 ? 'text-amber-600' : 'text-slate-400'
                                  }`}>{sessionRate}%</span>
                                </div>
                                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      sessionRate >= 75 ? 'bg-green-400' : sessionRate >= 50 ? 'bg-amber-400' : 'bg-slate-300'
                                    }`}
                                    style={{ width: `${sessionRate}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                          {selectedRecord && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="mt-3 w-full"
                              onClick={async () => {
                                const noPractice = !selectedRecord.noPractice;
                                const updated = trainingAttendance.map((record) =>
                                  trainingDateKey(record.date) === selectedAttendanceDate
                                    ? { ...record, noPractice }
                                    : record
                                );
                                const updatedRecord = updated.find(
                                  (record) => trainingDateKey(record.date) === selectedAttendanceDate
                                );
                                if (!updatedRecord) return;

                                setTrainingAttendance(updated);
                                try {
                                  await onSyncAttendanceSession?.(
                                    selectedAttendanceDate,
                                    updatedRecord.attendees || {},
                                    noPractice
                                  );
                                  toast.success(noPractice
                                    ? 'Marked as no-practice day'
                                    : 'Practice day restored');
                                } catch (error) {
                                  setTrainingAttendance(trainingAttendance);
                                  toast.error(error instanceof Error ? error.message : 'Failed to update training date');
                                }
                              }}
                            >
                              {selectedRecord.noPractice ? 'Restore Practice Day' : 'Mark No Practice'}
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Right Panel — Attendance Roster */}
                      <div className="flex-1 overflow-auto lg:order-1">
                        {!selectedRecord ? (
                          <div className="flex flex-col items-center justify-center h-full text-center p-10">
                            <div className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center mb-4">
                              <Calendar className="w-7 h-7 text-slate-300" />
                            </div>
                            <p className="font-semibold text-slate-500 mb-1">Select a Session Date</p>
                            <p className="text-xs text-slate-400 max-w-xs">Click any highlighted date on the calendar to view and mark attendance for that session</p>
                          </div>
                        ) : selectedRecord.noPractice ? (
                          <div className="flex flex-col items-center justify-center h-full text-center p-10">
                            <p className="text-lg font-semibold text-slate-400">No Practice</p>
                            <p className="text-xs text-slate-300 mt-1">This date was marked as no practice</p>
                          </div>
                        ) : (
                          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-[0_1px_8px_rgba(15,23,42,0.04)]">
                            <table className="w-full border-collapse">
                              <thead>
                                <tr className="bg-[#EEF2F7] border-b border-slate-300">
                                  <th className="text-left px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Name</th>
                                  <th className="text-left px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                  <th className="text-left px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Timestamp</th>
                                  <th className="text-left px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Today's Accomplishment</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {selectedAttendanceDate > todayStr && (
                                  <tr>
                                    <td colSpan={4} className="px-5 py-3">
                                      <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                        <span className="font-semibold">⚠</span>
                                        Attendance cannot be marked — this session has not happened yet.
                                      </div>
                                    </td>
                                  </tr>
                                )}
                                {trainees.map((trainee, idx) => {
                                  const attendanceKey = getAttendanceKey(trainee);
                                  const rawStatus = selectedRecord.attendees?.[attendanceKey];
                                  const currentStatus = getDisplayAttendanceStatus({
                                    date: selectedAttendanceDate,
                                    status: typeof rawStatus === 'string' ? rawStatus : undefined,
                                    has_pending_excuse: hasPendingExcuseFor(attendanceKey, selectedAttendanceDate),
                                  }, new Date(), getTraineeJoinedAt(trainee));
                                  const isEditableSession = selectedAttendanceDate === todayStr;
                                  const joinedAt = getTraineeJoinedAt(trainee);
                                  const isBeforeJoin = Boolean(joinedAt) && selectedAttendanceDate < String(joinedAt).slice(0, 10);
                                  const attendanceStats = calculateTraineeAttendanceStats(
                                    trainingAttendance.map((record) => ({
                                      date: record?.date,
                                      status: record?.attendees?.[attendanceKey],
                                      noPractice: record?.noPractice,
                                      has_pending_excuse: hasPendingExcuseFor(attendanceKey, record?.date),
                                    })),
                                    new Date(),
                                    joinedAt,
                                  );
                                  const totalSessions = attendanceStats.totalSessions;
                                  const presentTotal = attendanceStats.attendedSessions;
                                  const overallRate = Math.round(attendanceStats.attendanceRate);
                                  const assignment = showInstrumentInTraineeTables
                                    ? assignmentColumnLabel === 'Voice Part'
                                      ? trainee.voice || trainee.assignedVoice || traineeVoices[trainee.id!] || ''
                                      : trainee.instrument || trainee.assignedInstrument || traineeInstruments[trainee.id!] || ''
                                    : '';
                                  const totalModules = TOTAL_TRAINING_CHAPTERS;
                                  const modulePercent = getMethodsCompletion(trainee);
                                  const completedModules = Math.round((Math.min(100, Math.max(0, modulePercent)) / 100) * totalModules);

                                  const canMarkAttendance = isEditableSession && !selectedRecord.noPractice;
                                  const markedAtIso: string | undefined = selectedRecord?.markedAt?.[attendanceKey];
                                  const markedAtLabel = markedAtIso
                                    ? new Date(markedAtIso).toLocaleString('en-US', {
                                        month: 'short',
                                        day: 'numeric',
                                        year: 'numeric',
                                        hour: 'numeric',
                                        minute: '2-digit',
                                      })
                                    : null;

                                  return (
                                    <tr key={trainee.id} className="hover:bg-slate-50 transition-colors">
                                      {/* Name */}
                                      <td className="px-5 py-4">
                                        <p className="text-sm font-semibold text-[#1a1a1a] leading-tight">{trainee.name}</p>
                                        {assignment && <p className="text-xs text-slate-400 mt-0.5">{assignment}</p>}
                                        <p className="text-xs text-slate-300 mt-0.5">#{idx + 1}</p>
                                      </td>

                                      {/* Status pills */}
                                      <td className="px-5 py-4">
                                        <div className="inline-flex items-center gap-0.5 bg-slate-100 rounded-lg p-1">
                                          {([
                                            { status: 'present' as const, label: 'Present', active: 'bg-white text-green-700 shadow-sm ring-1 ring-green-200' },
                                            { status: 'absent'  as const, label: 'Absent',  active: 'bg-white text-rose-500 shadow-sm ring-1 ring-rose-200'  },
                                            { status: 'excused' as const, label: 'Excused', active: 'bg-white text-amber-600 shadow-sm ring-1 ring-amber-200' },
                                          ]).map(({ status, label, active }) => (
                                            <button
                                              key={status}
                                              disabled={!canMarkAttendance || status === 'excused'}
                                              title={status === 'excused'
                                                ? 'Excused is set automatically when an excuse request is approved'
                                                : !canMarkAttendance
                                                  ? selectedRecord.noPractice
                                                    ? 'Attendance cannot be marked on a no-practice day'
                                                    : selectedAttendanceDate > todayStr
                                                      ? 'Session has not happened yet'
                                                      : undefined
                                                  : undefined}
                                              onClick={async () => {
                                                if (!canMarkAttendance || status === 'excused') return;
                                                const updated = trainingAttendance.map(r =>
                                                  trainingDateKey(r.date) === selectedAttendanceDate
                                                    ? { ...r, attendees: { ...r.attendees, [attendanceKey]: status }, markedAt: { ...r.markedAt, [attendanceKey]: new Date().toISOString() } }
                                                    : r
                                                );
                                                setTrainingAttendance(updated);
                                                const selectedUpdated = updated.find(
                                                  (r) => trainingDateKey(r.date) === selectedAttendanceDate
                                                );
                                                if (selectedUpdated && onSyncAttendanceSession) {
                                                  try {
                                                    await onSyncAttendanceSession(
                                                      selectedAttendanceDate,
                                                      { [attendanceKey]: status },
                                                      Boolean(selectedUpdated.noPractice),
                                                      Number(trainee?._rawTrainee?.id),
                                                    );
                                                  } catch (error) {
                                                    setTrainingAttendance(trainingAttendance);
                                                    toast.error(error instanceof Error ? error.message : 'Failed to save attendance');
                                                  }
                                                }
                                              }}
                                              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                                                !canMarkAttendance || status === 'excused'
                                                  ? (currentStatus === status ? `${active} opacity-60 cursor-not-allowed` : 'text-slate-300 cursor-not-allowed')
                                                  : currentStatus === status
                                                  ? active
                                                  : 'text-slate-400 hover:text-slate-600 hover:bg-white/60'
                                              }`}
                                            >
                                              {label}
                                            </button>
                                          ))}
                                        </div>
                                        <p className={`text-[11px] font-medium mt-1.5 ${
                                          overallRate >= 75 ? 'text-green-600' : overallRate >= 50 ? 'text-amber-600' : 'text-slate-400'
                                        }`}>{presentTotal}/{totalSessions} sessions &bull; {overallRate}% overall</p>
                                      </td>

                                      {/* Timestamp of when this trainee's attendance was last marked */}
                                      <td className="px-5 py-4">
                                        {isBeforeJoin ? (
                                          <>
                                            <p className="text-sm font-medium text-slate-400">—</p>
                                            <p className="text-[11px] font-semibold mt-1 text-slate-400">Not joined yet</p>
                                          </>
                                        ) : currentStatus === 'unmarked' || currentStatus === 'pending' ? (
                                          <p className="text-sm font-medium text-slate-400">Not yet marked</p>
                                        ) : (
                                          <>
                                            <p className="text-sm font-medium text-[#1a1a1a]">{markedAtLabel ?? '—'}</p>
                                            <p className={`text-[11px] font-semibold mt-1 ${
                                              currentStatus === 'present' ? 'text-green-600' :
                                              currentStatus === 'excused' ? 'text-amber-600' : 'text-rose-500'
                                            }`}>
                                              {currentStatus === 'present' ? '✓ Marked Present' :
                                               currentStatus === 'excused' ? '~ Excused Absence' : '✗ Absent'}
                                            </p>
                                          </>
                                        )}
                                      </td>

                                      {/* Today's Accomplishment — module progress */}
                                      <td className="px-5 py-4">
                                        {selectedAttendanceDate === todayStr ? (
                                          <>
                                            <div className="flex items-center justify-between mb-1">
                                              <span className="text-xs font-semibold text-[#1a1a1a]">
                                                {completedModules}/{totalModules} Modules
                                              </span>
                                              <span className={`text-xs font-bold ml-3 ${
                                                modulePercent === 100 ? 'text-green-600' :
                                                modulePercent >= 50  ? 'text-[#7A1E1E]' : 'text-slate-400'
                                              }`}>{modulePercent}%</span>
                                            </div>
                                            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden w-36">
                                              <div
                                                className={`h-full rounded-full transition-all ${
                                                  modulePercent === 100 ? 'bg-green-400' :
                                                  modulePercent >= 50  ? 'bg-[#7A1E1E]' : 'bg-slate-300'
                                                }`}
                                                style={{ width: `${modulePercent}%` }}
                                              />
                                            </div>
                                            {modulePercent === 100 && (
                                              <p className="text-[10px] text-green-600 font-semibold mt-1">All modules complete ✓</p>
                                            )}
                                          </>
                                        ) : (
                                          <p className="text-sm text-slate-500">Accomplishment is only shown for today's session.</p>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                    </div>
                  );
                })()}
              </CardContent>
            </Card>
            </div>

            <Dialog open={showScheduleDialog} onOpenChange={setShowScheduleDialog}>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Schedule Final Evaluation</DialogTitle>
                  <DialogDescription>
                    Set the final evaluation date/time and venue. Evaluation can only be opened on the exact scheduled date.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="final-eval-date">Date</Label>
                      <Input
                        id="final-eval-date"
                        type="date"
                        min={getTodayDateKey()}
                        value={scheduleForm.date}
                        onChange={(e) => setScheduleForm((prev) => ({ ...prev, date: e.target.value }))}
                      />
                    </div>
                    <div>
                      <Label htmlFor="final-eval-time">Time (15 min slots)</Label>
                      <select
                        id="final-eval-time"
                        value={scheduleForm.time}
                        disabled={!scheduleForm.date}
                        onChange={(e) => setScheduleForm((prev) => ({ ...prev, time: e.target.value }))}
                        className="h-11 w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2 text-base outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
                      >
                        <option value="">Select time</option>
                        {TIME_SLOTS.map((time) => {
                          const taken = isSlotTaken(scheduleBookings, time);
                          const past = isPastSlot(scheduleForm.date, time);
                          return (
                            <option key={time} value={time} disabled={taken || past}>
                              {formatSlotLabel(time)}{taken ? ' (taken)' : past ? ' (passed)' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                  {scheduleForm.date && (
                    <div className="rounded-md border border-[#E0E0E0] p-2 text-xs">
                      <p className="mb-1 font-medium">Booked on {scheduleForm.date}</p>
                      {scheduleBookings.length === 0 ? (
                        <p className="text-[#6c757d]">No evaluations booked yet.</p>
                      ) : (
                        <ul className="space-y-1">
                          {scheduleBookings.map((booking, index) => (
                            <li key={`${booking.start}-${index}`}>
                              {formatSlotLabel(booking.start)} · {booking.name}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  <div>
                    <Label htmlFor="final-eval-venue">Venue</Label>
                    <Input
                      id="final-eval-venue"
                      value={scheduleForm.venue}
                      onChange={(e) => setScheduleForm((prev) => ({ ...prev, venue: e.target.value }))}
                      placeholder="e.g. Music Building Room 201"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowScheduleDialog(false)}>
                    Cancel
                  </Button>
                  <Button
                    className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                    onClick={() => void handleSaveSchedule()}
                    disabled={isSavingSchedule}
                  >
                    {isSavingSchedule ? 'Saving...' : 'Save Schedule'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </TabsContent>
  );
}
