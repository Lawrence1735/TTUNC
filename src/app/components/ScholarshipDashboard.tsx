import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { NotificationPanel, type NotificationPagination } from './NotificationPanel';
import { ScholarshipContractsPanel } from './ScholarshipContractsPanel';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { toast } from 'sonner';
import { 
  XCircle,
  CheckCircle,
  AlertCircle,
  Calendar,
  GraduationCap,
  Award,
  FileText,
  ChevronDown,
  User,
  Bell,
  LogOut,
  Lock
} from './ui/icons';
import type { User as UserType, ScholarshipRenewal, Notification } from '../App';
import type { Evaluation } from './DirectorDashboardEnhanced';
import { getTalentGroupName } from './ui/unc-colors';
import { DashboardTopBar } from './DashboardTopBar';
import { 
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from './ui/dropdown-menu';
// ── Accessibility components (WCAG 2.1 AA / ISO 9241 / ISO 25010) ──────────────
import { SkipToContent, EmptyState } from './accessibility';
import { isTrainingActiveStatus } from '../utils/status';
import { getAdminLikeRoleLabel, isAdminLikeRole } from '../constants/roles';
import { DEFAULT_TALENT_KEY, SECTION_A_CRITERIA, SECTION_B_CRITERIA, SECTION_C_CRITERIA, normalizeTalentKey } from '../constants/evaluationCriteria';
import { SECTION_WEIGHTS, calculateEvaluationScores, getOverallTalentScholarRating } from '../utils/evaluationScoring';import academicRecordService, { type AcademicRecord } from '../services/academicRecordService';

interface ScholarshipDashboardProps {
  user: UserType;
  onLogout: () => void;
  renewals: ScholarshipRenewal[];
  evaluations: Evaluation[];
  notifications: Notification[];
  unreadNotificationCount?: number;
  notificationPagination?: NotificationPagination;
  onMarkNotificationRead: (notificationId: string) => void;
  onDeleteNotification?: (notificationId: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onNavigate?: (view: 'scholar' | 'member-profile' | 'training' | 'engagement' | 'scholarship' | 'settings', tab?: 'account' | 'security' | 'administration' | 'logout') => void;
}

const isPassingGrade = (value: string | number | null | undefined) => {
  if (value === '' || value == null) return null;
  const numeric = Number(value);
  if (Number.isNaN(numeric)) return null;
  return numeric >= 1 && numeric <= 3;
};

const gradeToneClass = (value: string | number | null | undefined) => {
  const passing = isPassingGrade(value);
  if (passing === null) return 'border-slate-200 bg-slate-100 text-slate-700';
  return passing
    ? 'border-green-200 bg-green-50 text-green-800'
    : 'border-red-200 bg-red-50 text-red-700';
};

const getStandardStatus = (passed: boolean) => (passed ? 'Passed' : 'Below Requirement');
const normalizeGwaText = (value: string) => value.replace(/\boverall\s+(gpa|gwa)\b/gi, 'term GWA');

export function ScholarshipDashboard({ 
  user, 
  onLogout,
  renewals,
  evaluations,
  notifications,
  unreadNotificationCount,
  notificationPagination,
  onMarkNotificationRead,
  onDeleteNotification,
  onMarkAllNotificationsRead,
  onNavigate
}: ScholarshipDashboardProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [hiddenNotifIds, setHiddenNotifIds] = useState<string[]>([]);
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [expandedRenewalId, setExpandedRenewalId] = useState<string | null>(null);
  const [academicRecords, setAcademicRecords] = useState<AcademicRecord[]>([]);
  const [academicRecordsLoading, setAcademicRecordsLoading] = useState(true);

  useEffect(() => {
    academicRecordService.list()
      .then(setAcademicRecords)
      .catch(() => toast.error('Failed to load official academic records.'))
      .finally(() => setAcademicRecordsLoading(false));
  }, [user.id]);

  const visibleNotifications = notifications.filter(n => !hiddenNotifIds.includes(n.id));
  const unreadNotifications = visibleNotifications.filter(n => !n.read);
  const unreadCount = unreadNotificationCount ?? unreadNotifications.length;
  const latestAcademicRecord = academicRecords[0] || null;
  const renewalEligibility = (latestAcademicRecord as any)?.renewal_eligibility
    || { status: 'missing', reason: 'Waiting for official grades (SSFGO).' };
  const latestRenewal = renewals
    .filter(r => r.userId === user.id)
    .slice()
    .sort((a, b) => {
      const aTime = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
      const bTime = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
      return bTime - aTime;
    })[0];
  const renewalScheduleRaw = user.renewalEvaluationScheduledAt
    || latestRenewal?.renewalScheduledAt;
  const renewalVenue = user.renewalEvaluationVenue || latestRenewal?.renewalVenue;
  const renewalScheduleDate = renewalScheduleRaw ? new Date(renewalScheduleRaw) : null;
  const hasValidRenewalSchedule = Boolean(renewalScheduleDate && !Number.isNaN(renewalScheduleDate.getTime()));
  const renewalScheduleText = hasValidRenewalSchedule
    ? renewalScheduleDate?.toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';
  const visibleEvaluations = evaluations.filter((evaluation) => {
    const evaluationType = String(evaluation?.evaluationType ?? (evaluation as any)?.evaluation_type ?? '').toLowerCase().trim();
    const hasChapterNumber = Boolean(evaluation?.chapterNumber ?? (evaluation as any)?.chapter_number);
    return (evaluationType === 'trainee_final' || evaluationType === 'scholar_renewal' || (!evaluationType && !hasChapterNumber));
  });
  const latestEvaluation = visibleEvaluations.length > 0
    ? [...visibleEvaluations].sort((a, b) => {
        const dateA = new Date(a.date).getTime();
        const dateB = new Date(b.date).getTime();
        if (dateA !== dateB) return dateB - dateA;

        const ratingA = Number(a?.rating ?? 0);
        const ratingB = Number(b?.rating ?? 0);
        if (ratingA !== ratingB) return ratingB - ratingA;
        return Number(b?.id ?? 0) - Number(a?.id ?? 0);
      })[0]
    : null;
  const getEvaluationCategory = (evaluation: Evaluation) => {
    const evaluationType = String(evaluation?.evaluationType ?? (evaluation as any)?.evaluation_type ?? '').toLowerCase().trim();
    return evaluationType === 'scholar_renewal' ? 'Scholarship Renewal Evaluation' : 'Final Evaluation';
  };
  const getEvaluationRubric = (evaluation: Evaluation) => {
    const talentKey = normalizeTalentKey(evaluation.talentGroup || user.talentGroup);
    const sectionBTitle = talentKey === 'marching-band'
      ? 'Section II: Musical Performance'
      : talentKey === 'glee-club'
        ? 'Section II: Vocal Performance'
        : talentKey === 'dance-club'
          ? 'Section II: Dance Performance'
          : 'Section II: Majorette Performance';
    const definitions = [
      {
        key: 'A',
        title: 'Section I: Training Performance',
        weight: SECTION_WEIGHTS.A,
        labels: SECTION_A_CRITERIA[talentKey] || SECTION_A_CRITERIA[DEFAULT_TALENT_KEY],
        scores: evaluation.sectionA as Record<string, unknown> | undefined,
      },
      {
        key: 'B',
        title: sectionBTitle,
        weight: SECTION_WEIGHTS.B,
        labels: SECTION_B_CRITERIA[talentKey] || SECTION_B_CRITERIA[DEFAULT_TALENT_KEY],
        scores: evaluation.sectionB as Record<string, unknown> | undefined,
      },
      {
        key: 'C',
        title: 'Section III: Character and Commitment',
        weight: SECTION_WEIGHTS.C,
        labels: SECTION_C_CRITERIA[talentKey] || SECTION_C_CRITERIA[DEFAULT_TALENT_KEY],
        scores: evaluation.sectionC as Record<string, unknown> | undefined,
      },
    ];

    const sections = definitions.map((definition) => {
      const rows = definition.labels.map((label, idx) => {
        const raw = Number(definition.scores?.[`criterion${idx + 1}`]);
        return { label, score: Number.isFinite(raw) && raw > 0 ? raw : null };
      });
      const scored = rows.filter((row) => row.score !== null);
      const average = scored.length > 0
        ? scored.reduce((sum, row) => sum + (row.score as number), 0) / scored.length
        : null;
      const points = average === null ? null : (average / 4) * definition.weight;
      return { ...definition, rows, average, points };
    });

    const hasScores = sections.some((section) => section.average !== null);
    const breakdown = calculateEvaluationScores({
      sectionA: evaluation.sectionA as any,
      sectionB: evaluation.sectionB as any,
      sectionC: evaluation.sectionC as any,
    });

    return {
      hasScores,
      sections,
      totalScore: breakdown.totalScore,
      overallRating4: breakdown.overallRating4,
      adjectival: getOverallTalentScholarRating(breakdown.totalScore),
    };
  };
  const latestRenewalEvaluation = visibleEvaluations
    .filter((evaluation) => getEvaluationCategory(evaluation) === 'Scholarship Renewal Evaluation')
    .filter((evaluation) => {
      if (!latestAcademicRecord) return true;
      const semester = String(evaluation.semester ?? (evaluation as any).semester ?? '');
      const year = String(evaluation.academicYear ?? (evaluation as any).academic_year ?? '');
      return !semester && !year
        ? false
        : semester === String(latestAcademicRecord.semester)
          && year === String(latestAcademicRecord.year);
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

  const hasRecordPassedGradeRequirement = (record: AcademicRecord) => {
    if (isPassingGrade(record.gpa) !== true) return false;
    const gradeValues = Object.values(record.grades ?? {});
    if (gradeValues.length === 0) return false;
    return gradeValues.every((grade) => isPassingGrade(grade) === true);
  };

  const hasRecordPassedPerformanceRequirement = (record: AcademicRecord) => {
    const matchingEvaluation = visibleEvaluations
      .filter((evaluation) => String(evaluation?.evaluationType ?? (evaluation as any)?.evaluation_type ?? '').toLowerCase().trim() === 'scholar_renewal')
      .filter((evaluation) => {
        const semester = String(evaluation.semester ?? (evaluation as any).semester ?? '').trim();
        const academicYear = String(evaluation.academicYear ?? (evaluation as any).academic_year ?? '').trim();
        return semester === String(record.semester).trim() && academicYear === String(record.year).trim();
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

    if (!matchingEvaluation) return false;

    return Number(matchingEvaluation.rating ?? 0) >= 75
      || matchingEvaluation.recommendForRenewal === true
      || String((matchingEvaluation as any).recommendation ?? '') === 'continue';
  };
  const renewalEvaluationPassed = latestRenewalEvaluation
    ? Number(latestRenewalEvaluation.rating ?? 0) >= 75
      || latestRenewalEvaluation.recommendForRenewal === true
      || String((latestRenewalEvaluation as any).recommendation ?? '') === 'continue'
    : null;
  // Grant percentage comes only from database-backed evaluation data; null means none recorded yet.
  const grantPercentageValue = Number(
    user.scholarshipPercentage
      ?? latestEvaluation?.scholarshipPercentage
      ?? 0
  );
  const scholarshipPercentage = grantPercentageValue > 0 ? grantPercentageValue : null;

  const roleLabelMap: Record<string, string> = {
    ssfgo: 'SSFGO Dashboard',
    cultural_arts_head: 'Cultural Arts Head Dashboard',
    director: 'Director Dashboard',
    scholar:  'Scholar Dashboard',
    trainee:  'Trainee Dashboard',
    student:  'Student Dashboard',
  };
  const dashboardLabel =
    user.role === 'trainee' || isTrainingActiveStatus(user.trainingStatus)
      ? 'Trainee Dashboard'
      : roleLabelMap[user.role] ?? 'Scholar Dashboard';

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      {/* Skip to main content — WCAG 2.4.1 */}
      <SkipToContent />

      {/* ── Header ──────────────────────────────────────────────────────────── */}
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <DashboardTopBar
        subtitle={dashboardLabel}
        userName={user.name}
        userRoleLabel={
          user.talentGroup
            ? getTalentGroupName(user.talentGroup)
            : isAdminLikeRole(user.role)
              ? getAdminLikeRoleLabel(user.role)
              : user.role === 'director'
                ? 'Director'
                : user.role === 'scholar'
                  ? 'Scholar'
                  : user.role === 'trainee' || isTrainingActiveStatus(user.trainingStatus)
                    ? 'Trainee'
                    : 'Student'
        }
        notificationControl={
          <div className="relative">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative w-9 h-9 p-0 flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white hover:border-[#7A1E1E] hover:text-[#7A1E1E] text-[#475569] transition-colors"
              aria-label={
                unreadCount > 0
                  ? `Notifications — ${unreadCount} unread`
                  : 'Notifications — no unread'
              }
              aria-expanded={showNotifications}
              aria-controls="notifications-panel"
              aria-haspopup="dialog"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <Badge
                  className="absolute -top-1 -right-1 h-4 w-4 flex items-center justify-center p-0 bg-[#7A1E1E] text-white text-[9px] font-bold"
                  aria-hidden="true"
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Badge>
              )}
            </Button>

            {showNotifications && (
              <NotificationPanel
                notifications={visibleNotifications}
                pagination={notificationPagination}
                onMarkAsRead={(id) => onMarkNotificationRead(id)}
                onMarkAllAsRead={() => {
                  if (onMarkAllNotificationsRead) {
                    onMarkAllNotificationsRead();
                    return;
                  }
                  visibleNotifications.filter(n => !n.read).forEach(n => onMarkNotificationRead(n.id));
                }}
                onDeleteNotification={(id) => {
                  if (onDeleteNotification) {
                    onDeleteNotification(id);
                    return;
                  }
                  setHiddenNotifIds(prev => [...prev, id]);
                }}
                onClose={() => setShowNotifications(false)}
              />
            )}
          </div>
        }
        menuContent={
          <>
            <DropdownMenuLabel>My Account</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onNavigate?.('settings', 'account')}>
              <User className="w-4 h-4 mr-2" aria-hidden="true" />Account Settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onNavigate?.('settings', 'security')}>
              <Lock className="w-4 h-4 mr-2" aria-hidden="true" />Security
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setShowLogoutConfirmation(true)} variant="destructive">
              <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />Logout
            </DropdownMenuItem>
          </>
        }
      />

      {/* ── Dashboard Navigation ─────────────────────────────────────────────── */}
      {onNavigate && (
        <nav className="bg-white border-b border-[#E2E8F0]" aria-label="Dashboard sections">
          <div className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px]">
            <div className="flex gap-0 overflow-x-auto" role="tablist" aria-label="Dashboard views">
              {([
                { key: 'member-profile', label: 'Member Profile', active: false, cb: () => onNavigate('member-profile'), Icon: User },
                { key: 'training',       label: 'Training',       active: false, cb: () => onNavigate('training'),      Icon: GraduationCap },
                { key: 'engagement',     label: 'Engagement',     active: false, cb: () => onNavigate('engagement'),    Icon: Calendar },
                { key: 'scholarship',    label: 'Scholarship',    active: true,  cb: undefined,                          Icon: Award },
              ] as const).map(({ key, label, active, cb, Icon }) => (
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
      )}

      {/* ── Main Content ─────────────────────────────────────────────────────── */}
      <main id="main-content" className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px] py-6">
        {/* Welcome */}
        <div className="mb-8">
          <h2 className="mb-2 text-[#880808]">Scholarship Management</h2>
          <p className="text-muted-foreground">
            View official grades, renewal eligibility, and Director evaluation results.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] gap-6 items-start">

          <section aria-labelledby="academic-records-heading" className="order-1 lg:order-1 lg:col-start-1 lg:row-start-1">
            <Card className="border-[#E2E8F0] shadow-sm">
              <CardHeader>
                <CardTitle id="academic-records-heading" className="text-[#880808]">Academic Records</CardTitle>
                <CardDescription>Official records associated with your student ID</CardDescription>
              </CardHeader>
              <CardContent>
                {academicRecordsLoading ? (
                  <p className="py-6 text-sm text-muted-foreground">Loading academic records...</p>
                ) : academicRecords.length === 0 ? (
                  <p className="py-6 text-sm text-muted-foreground">No official academic records are available.</p>
                ) : (
                  <Table className="table-fixed min-w-[560px]" aria-labelledby="academic-records-heading">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-[150px]">Semester</TableHead>
                        <TableHead className="w-[90px]">GPA</TableHead>
                        <TableHead className="w-[150px]">Grade Status</TableHead>
                        <TableHead className="w-[170px]">Performance Status</TableHead>
                        <TableHead>Subject grades</TableHead>
                        <TableHead className="w-[120px]">Imported</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {academicRecords.map((record) => {
                        const subjects = Object.entries(record.grades ?? {});
                        const gradeStatus = getStandardStatus(hasRecordPassedGradeRequirement(record));
                        const performanceStatus = getStandardStatus(hasRecordPassedPerformanceRequirement(record));
                        return (
                          <TableRow key={record.id}>
                            <TableCell className="align-top whitespace-normal">
                              <p className="font-semibold text-[#0F172A]">{record.semester}</p>
                              <p className="text-xs text-slate-500">{record.year}</p>
                            </TableCell>
                            <TableCell className="align-top">
                              {record.gpa == null ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                <span className={`inline-flex rounded-md border px-2 py-0.5 text-sm font-semibold tabular-nums ${gradeToneClass(record.gpa)}`}>
                                  {record.gpa.toFixed(2)}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="align-top">
                              <Badge className={gradeStatus === 'Passed'
                                ? 'bg-green-100 text-green-800 hover:bg-green-100'
                                : 'bg-red-100 text-red-800 hover:bg-red-100'}>
                                {gradeStatus}
                              </Badge>
                            </TableCell>
                            <TableCell className="align-top">
                              <Badge className={performanceStatus === 'Passed'
                                ? 'bg-green-100 text-green-800 hover:bg-green-100'
                                : 'bg-red-100 text-red-800 hover:bg-red-100'}>
                                {performanceStatus}
                              </Badge>
                            </TableCell>
                            <TableCell className="align-top whitespace-normal">
                              {subjects.length === 0 ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                <ul className="flex flex-wrap gap-1.5" aria-label="Subject grades">
                                  {subjects.map(([subject, grade]) => (
                                    <li
                                      key={subject}
                                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs ${gradeToneClass(grade)}`}
                                    >
                                      <span>{subject}</span>
                                      <span className="font-semibold tabular-nums">{grade}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </TableCell>
                            <TableCell className="align-top text-slate-500">
                              {new Date(record.created_at).toLocaleDateString()}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </section>

          {/* ── Scholarship Details ──────────────────────────────────────────── */}
          <section aria-labelledby="scholarship-details-heading" className="order-2 lg:order-2 lg:col-start-2 lg:row-start-1 lg:row-span-2">
            <Card className="border-[#E2E8F0] shadow-sm" id="scholarship-details">
              <CardHeader>
                <CardTitle className="text-[#880808] flex items-center" id="scholarship-details-heading">
                  <Award className="w-5 h-5 mr-2" aria-hidden="true" />
                  Scholarship Details
                </CardTitle>
                <CardDescription className="text-[#6c757d]">
                  Your current scholarship grant information
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-5">
                  <div className="rounded-xl bg-[#F8FAFC] px-4 py-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-[#6c757d]">Current Grant</p>
                      {scholarshipPercentage !== null ? (
                        <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Active</Badge>
                      ) : (
                        <Badge className="bg-slate-100 text-slate-700 hover:bg-slate-100">Not assigned</Badge>
                      )}
                    </div>
                    <p
                      className="mt-2 text-4xl leading-none text-[#880808]"
                      aria-label={scholarshipPercentage !== null
                        ? `Current scholarship grant: ${scholarshipPercentage} percent`
                        : 'No scholarship grant percentage recorded'}
                    >
                      {scholarshipPercentage !== null ? `${scholarshipPercentage}%` : '—'}
                    </p>
                  </div>

                  <dl className="space-y-2 text-sm">
                    <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-x-3 rounded-md px-1 py-1">
                      <dt className="text-[#64748B]">Student ID</dt>
                      <dd className="text-[#0F172A] font-semibold text-right tabular-nums">{user.studentId || '—'}</dd>
                    </div>
                    <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-x-3 rounded-md px-1 py-1">
                      <dt className="text-[#64748B]">Talent Group</dt>
                      <dd className="text-[#0F172A] font-semibold text-right">{user.talentGroup?.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase()) || '—'}</dd>
                    </div>
                  </dl>

                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg" role="note" aria-label="Scholarship renewal criteria">
                    <h3 className="text-sm text-blue-900 mb-2 flex items-center">
                      <AlertCircle className="w-4 h-4 mr-2" aria-hidden="true" />
                      Renewal Criteria
                    </h3>
                    <p className="mb-2 text-sm text-blue-800">
                      SSFGO supplies your grades. You do not need to upload or submit academic documents.
                    </p>
                    <ul className="space-y-1 text-sm text-blue-800">
                      <li className="flex items-start space-x-2">
                        <span className="text-blue-600 mt-1" aria-hidden="true">•</span>
                        <span>Official (SSFGO/Admin-imported) term GWA and subject grades must meet the passing standard</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="text-blue-600 mt-1" aria-hidden="true">•</span>
                        <span>Attend your scheduled renewal evaluation</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="text-blue-600 mt-1" aria-hidden="true">•</span>
                        <span>Wait for your Director's evaluation result</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="text-blue-600 mt-1" aria-hidden="true">•</span>
                        <span>Maintain good standing with the university</span>
                      </li>
                    </ul>
                  </div>
                </div>
              </CardContent>
            </Card>
          </section>

          <div className="order-1 lg:order-1 lg:col-start-1 space-y-6">
          <ScholarshipContractsPanel role="scholar" />

          {/* ── Renewal Application ──────────────────────────────────────────── */}
          <section aria-labelledby="renewal-section-heading" className="lg:col-start-1 lg:row-start-2">
            <Card className="border-[#E2E8F0] shadow-sm" id="renewal-section">
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-[#880808] flex items-center" id="renewal-section-heading">
                      <FileText className="w-5 h-5 mr-2" aria-hidden="true" />
                      Renewal Progress
                    </CardTitle>
                    <CardDescription className="text-[#6c757d]">
                      Follow your official grade eligibility and Director evaluation status here.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 md:grid-cols-2" aria-label="Renewal process status">
                  <div className={`rounded-lg border p-4 ${
                    renewalEligibility.status === 'eligible'
                      ? 'border-green-200 bg-green-50'
                      : renewalEligibility.status === 'not_eligible'
                      ? 'border-red-200 bg-red-50'
                      : 'border-amber-200 bg-amber-50'
                  }`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">1. Eligibility from official grades</h3>
                      <Badge className={renewalEligibility.status === 'eligible'
                        ? 'bg-green-700'
                        : renewalEligibility.status === 'not_eligible'
                        ? 'bg-red-700'
                        : 'bg-amber-600'}>
                        {renewalEligibility.status === 'eligible'
                          ? 'Eligible'
                          : renewalEligibility.status === 'not_eligible'
                          ? 'Not eligible'
                          : 'Waiting for grades'}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm text-slate-700">{normalizeGwaText(renewalEligibility.reason)}</p>
                  </div>

                  <div className={`rounded-lg border p-4 ${
                    latestRenewalEvaluation
                      ? renewalEvaluationPassed ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'
                      : renewalEligibility.status === 'eligible'
                      ? 'border-blue-200 bg-blue-50'
                      : 'border-slate-200 bg-slate-50'
                  }`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">2. Director evaluation</h3>
                      <Badge className={latestRenewalEvaluation
                        ? renewalEvaluationPassed ? 'bg-green-700' : 'bg-red-700'
                        : renewalEligibility.status === 'eligible' ? 'bg-blue-700' : 'bg-slate-600'}>
                        {latestRenewalEvaluation
                          ? renewalEvaluationPassed ? 'Passed' : 'Not qualified'
                          : renewalEligibility.status !== 'eligible'
                          ? 'Not available yet'
                          : hasValidRenewalSchedule ? 'Scheduled' : 'Waiting for schedule'}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm text-slate-700">
                      {latestRenewalEvaluation
                        ? renewalEvaluationPassed
                          ? `Your Director completed the renewal evaluation${latestRenewalEvaluation.rating != null ? ` with a rating of ${latestRenewalEvaluation.rating}%` : ''}.`
                          : latestRenewalEvaluation.improvements || latestRenewalEvaluation.notes || 'Contact your Director for the evaluation reason.'
                        : renewalEligibility.status !== 'eligible'
                        ? 'A renewal evaluation can be scheduled after your grade eligibility is confirmed.'
                        : hasValidRenewalSchedule
                        ? `Attend on ${renewalScheduleText}${renewalVenue ? ` at ${renewalVenue}` : ''}.`
                        : 'Your Director will provide your evaluation schedule.'}
                    </p>
                  </div>
                </div>


              </CardContent>
            </Card>
          </section>

          {/* ── Renewal History & Evaluations ───────────────────────────────── */}
          <section aria-labelledby="renewal-history-heading" className="lg:col-start-1 lg:row-start-3">
            <Card className="border-[#E2E8F0] shadow-sm" id="renewal-history">
              <CardHeader>
                <CardTitle className="text-[#880808] flex items-center" id="renewal-history-heading">
                  <FileText className="w-5 h-5 mr-2" aria-hidden="true" />
                  Renewal History &amp; Evaluations
                </CardTitle>
                <CardDescription className="text-[#6c757d]">
                  Your Director's evaluations, results, and feedback
                </CardDescription>
              </CardHeader>
              <CardContent>
                {visibleEvaluations.length > 0 ? (
                  <ol className="space-y-4" aria-label="Evaluation history, most recent first">
                    {visibleEvaluations
                      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                      .map((evaluation) => {
                        const itemId = String(evaluation.id || `eval-${evaluation.date}`);
                        const isExpanded = expandedRenewalId === itemId;
                        const isScholarRenewal = getEvaluationCategory(evaluation) === 'Scholarship Renewal Evaluation';
                        const rubric = getEvaluationRubric(evaluation);
                        const renewalPassed = Number(evaluation.rating ?? 0) >= 75
                          || evaluation.recommendForRenewal === true
                          || String((evaluation as any).recommendation ?? '') === 'continue';
                        const matchingRenewal = renewals.find(r => 
                          r.userId === user.id && 
                          r.status !== 'pending' &&
                          new Date(r.submittedAt || '').getFullYear() === new Date(evaluation.date).getFullYear()
                        );

                        return (
                          <li key={evaluation.id}>
                            <article
                              className="border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] overflow-hidden"
                              aria-label={`Evaluation dated ${new Date(evaluation.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`}
                            >
                              <button
                                type="button"
                                className="w-full px-4 py-3 sm:px-5 sm:py-4 flex items-start justify-between gap-3 text-left hover:bg-white/70 transition-colors"
                                onClick={() => setExpandedRenewalId(prev => (prev === itemId ? null : itemId))}
                                aria-expanded={isExpanded}
                                aria-controls={`renewal-eval-panel-${itemId}`}
                              >
                                <div>
                                  <Badge className={evaluation.evaluationType === 'scholar_renewal'
                                    ? 'bg-blue-100 text-blue-800 hover:bg-blue-100 text-[11px] mb-2'
                                    : 'bg-rose-100 text-rose-800 hover:bg-rose-100 text-[11px] mb-2'}>
                                    {getEvaluationCategory(evaluation)}
                                  </Badge>
                                  <h3 className="font-bold text-[#1A1A1A] text-[15px] sm:text-[16px]">
                                    {new Date(evaluation.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                                  </h3>
                                  <p className="text-[12px] text-[#6c757d] mt-1">
                                    Evaluated by: {evaluation.ratedBy || 'Director'}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  {(isScholarRenewal || evaluation.recommendForRenewal !== undefined) && (
                                    <Badge className={(isScholarRenewal ? renewalPassed : evaluation.recommendForRenewal)
                                      ? 'bg-green-100 text-green-800 hover:bg-green-100 text-[12px]' 
                                      : 'bg-red-100 text-red-800 hover:bg-red-100 text-[12px]'
                                    }>
                                      {isScholarRenewal
                                        ? renewalPassed ? (
                                          <>
                                            <CheckCircle className="w-3 h-3 mr-1" aria-hidden="true" />
                                            Passed
                                          </>
                                        ) : (
                                          <>
                                            <XCircle className="w-3 h-3 mr-1" aria-hidden="true" />
                                            Not qualified
                                          </>
                                        )
                                        : evaluation.recommendForRenewal ? (
                                        <>
                                          <CheckCircle className="w-3 h-3 mr-1" aria-hidden="true" />
                                          Recommended
                                        </>
                                      ) : (
                                        <>
                                          <XCircle className="w-3 h-3 mr-1" aria-hidden="true" />
                                          Not Recommended
                                        </>
                                      )}
                                    </Badge>
                                  )}
                                  <ChevronDown
                                    className={`w-4 h-4 text-[#64748B] transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                                    aria-hidden="true"
                                  />
                                </div>
                              </button>

                              {isExpanded && (
                                <div id={`renewal-eval-panel-${itemId}`} className="px-4 pb-4 sm:px-5 sm:pb-5 border-t border-[#E2E8F0]">
                                  {/* Performance Summary Grid */}
                                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 mb-4">
                                    {(rubric.hasScores || evaluation.overallRating) && (
                                      <div className="p-3 bg-white rounded-lg border border-[#e0e0e0] text-center">
                                        <dt className="text-[10px] text-[#6c757d] mb-1">Overall Rating</dt>
                                        <dd className="text-[20px] font-bold text-[#880808]">
                                          {rubric.hasScores ? rubric.overallRating4.toFixed(2) : evaluation.overallRating}/4.00
                                        </dd>
                                      </div>
                                    )}
                                    {(rubric.hasScores || evaluation.adjectivalRating) && (
                                      <div className="p-3 bg-white rounded-lg border border-[#e0e0e0] text-center">
                                        <dt className="text-[10px] text-[#6c757d] mb-1">Rating</dt>
                                        <dd className="text-[14px] font-bold text-[#1A1A1A]">
                                          {rubric.hasScores ? rubric.adjectival : evaluation.adjectivalRating}
                                        </dd>
                                      </div>
                                    )}
                                    {Number(evaluation.scholarshipPercentage) > 0 && (
                                      <div className="p-3 bg-rose-50 rounded-lg text-center border border-rose-100">
                                        <dt className="text-[10px] text-rose-700 mb-1">Scholarship</dt>
                                        <dd className="text-[20px] font-bold text-rose-800" aria-label={`${evaluation.scholarshipPercentage} percent scholarship`}>
                                          {evaluation.scholarshipPercentage}%
                                        </dd>
                                      </div>
                                    )}
                                  </dl>

                                  {rubric.hasScores && (
                                    <div className="mb-3">
                                      <p className="mb-2 text-[10px] font-bold text-[#6c757d]">
                                        RUBRIC SCORES (1–4 per criterion) · Total {rubric.totalScore.toFixed(2)}/100
                                      </p>
                                      <div className="space-y-3">
                                        {rubric.sections.map((section) => (
                                          <div key={section.key} className="rounded-lg border border-[#e0e0e0] bg-white overflow-hidden">
                                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F8FAFC] border-b border-[#e0e0e0]">
                                              <p className="text-[12px] font-bold text-[#1A1A1A]">{section.title} ({section.weight}%)</p>
                                              <p className="text-[12px] text-[#6c757d]">
                                                Average {section.average !== null ? section.average.toFixed(2) : '—'}
                                                {' · '}
                                                {section.points !== null ? section.points.toFixed(2) : '—'} pts
                                              </p>
                                            </div>
                                            <Table>
                                              <TableHeader>
                                                <TableRow>
                                                  <TableHead className="text-[11px]">Criterion</TableHead>
                                                  <TableHead className="text-[11px] text-right w-20">Score</TableHead>
                                                </TableRow>
                                              </TableHeader>
                                              <TableBody>
                                                {section.rows.map((row, idx) => (
                                                  <TableRow key={`${section.key}-${idx}`}>
                                                    <TableCell className="text-[12px] py-1.5 whitespace-normal">{row.label}</TableCell>
                                                    <TableCell className="text-[12px] py-1.5 text-right font-semibold">
                                                      {row.score !== null ? `${row.score}/4` : '—'}
                                                    </TableCell>
                                                  </TableRow>
                                                ))}
                                              </TableBody>
                                            </Table>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {isScholarRenewal && !renewalPassed && (
                                    <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3">
                                      <p className="mb-1 text-[10px] font-bold text-red-800">REASON NOT QUALIFIED</p>
                                      <p className="text-[12px] leading-[18px] text-red-900">
                                        {evaluation.improvements || evaluation.notes || 'Contact your Director for the evaluation reason.'}
                                      </p>
                                    </div>
                                  )}

                                  {/* GPA info from matching renewal */}
                                  {matchingRenewal && (
                                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg mb-3">
                                      <div className="flex items-center justify-between">
                                        <div>
                                          <p className="text-[12px] text-blue-800 font-medium">
                                            {matchingRenewal.semester} — Year: {matchingRenewal.year}
                                          </p>
                                          <p className="text-[10px] text-blue-600 mt-1">
                                            Submitted GPA: <strong>{matchingRenewal.gpa.toFixed(2)}</strong>
                                          </p>
                                        </div>
                                        {matchingRenewal.reviewedAt && (
                                          <p className="text-[10px] text-blue-600">
                                            Reviewed: {matchingRenewal.reviewedAt.toLocaleDateString()}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  )}

                                  {/* Director comments */}
                                  {evaluation.notes && evaluation.notes !== evaluation.improvements && (
                                    <div className="p-3 mb-3 bg-white border border-[#e0e0e0] rounded-lg">
                                      <p className="text-[10px] font-bold text-[#6c757d] mb-1">DIRECTOR COMMENTS</p>
                                      <p className="text-[12px] text-[#1A1A1A] leading-[18px] whitespace-pre-line">{evaluation.notes}</p>
                                    </div>
                                  )}

                                  {/* Feedback */}
                                  {(evaluation.strengths || evaluation.improvements) && (
                                    <div className="space-y-2">
                                      {evaluation.strengths && (
                                        <div className="p-3 bg-green-50 border border-green-200 rounded-lg">
                                          <p className="text-[10px] font-bold text-green-800 mb-1">STRENGTHS</p>
                                          <p className="text-[12px] text-green-900 leading-[18px]">{evaluation.strengths}</p>
                                        </div>
                                      )}
                                      {evaluation.improvements && (
                                        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
                                          <p className="text-[10px] font-bold text-blue-800 mb-1">AREAS FOR IMPROVEMENT</p>
                                          <p className="text-[12px] text-blue-900 leading-[18px]">{evaluation.improvements}</p>
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* Renewal review notes */}
                                  {matchingRenewal?.reviewNotes && (
                                    <div className="mt-3 p-3 bg-gray-100 rounded border border-gray-300">
                                      <p className="text-[10px] text-[#6c757d] mb-1">RENEWAL REVIEW NOTES:</p>
                                      <p className="text-[12px] text-[#1A1A1A]">{matchingRenewal.reviewNotes}</p>
                                    </div>
                                  )}
                                </div>
                              )}
                            </article>
                          </li>
                        );
                      })}
                  </ol>
                ) : (
                  <EmptyState
                    icon={<FileText className="w-12 h-12" />}
                    title="No evaluation history"
                    description="No evaluation records are available yet. Your director will submit evaluations at the end of each semester."
                  />
                )}
              </CardContent>
            </Card>
          </section>
          </div>
        </div>
      </main>

      {/* Logout confirmation ────────────────────────────────────────── */}
      <Dialog open={showLogoutConfirmation} onOpenChange={setShowLogoutConfirmation}>
        <DialogContent className="border-[#E0E0E0]">
          <DialogHeader>
            <DialogTitle className="text-[#1A1A1A]">Confirm Logout</DialogTitle>
            <DialogDescription className="text-[#6C757D]">
              Are you sure you want to logout? You will be redirected to the login page.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end space-x-2 mt-4">
            <Button
              variant="outline"
              className="min-h-[44px]"
              onClick={() => setShowLogoutConfirmation(false)}
            >
              Cancel
            </Button>
            <Button 
              variant="destructive"
              className="min-h-[44px]"
              onClick={() => {
                setShowLogoutConfirmation(false);
                onLogout();
              }}
            >
              <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />Logout            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
