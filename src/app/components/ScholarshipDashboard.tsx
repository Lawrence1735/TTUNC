import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { ScholarshipContractsPanel, type ScholarshipContract } from './ScholarshipContractsPanel';
import { ScholarshipDetailDrawer, type DrawerTab, type DrawerTarget } from './ScholarshipDetailDrawer';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { toast } from 'sonner';
import { 
  AlertCircle,
  Calendar,
  GraduationCap,
  Award,
  FileText,
  User,
  LogOut,
  Lock
} from './ui/icons';
import type { User as UserType, ScholarshipRenewal } from '../App';
import type { Evaluation } from './DirectorDashboardEnhanced';
import { getTalentGroupName } from './ui/unc-colors';
import { DashboardTopBar } from './DashboardTopBar';
import { 
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from './ui/dropdown-menu';
// ── Accessibility components (WCAG 2.1 AA / ISO 9241 / ISO 25010) ──────────────
import { SkipToContent } from './accessibility';
import { isTrainingActiveStatus } from '../utils/status';
import { getAdminLikeRoleLabel, isAdminLikeRole } from '../constants/roles';
import academicRecordService, { type AcademicRecord } from '../services/academicRecordService';
import {
  DEFAULT_TALENT_KEY,
  SECTION_A_CRITERIA,
  SECTION_B_CRITERIA,
  SECTION_C_CRITERIA,
} from '../constants/evaluationCriteria';
import { formatTermLabel } from '../services/SemesterService';

interface ScholarshipDashboardProps {
  user: UserType;
  onLogout: () => void;
  renewals: ScholarshipRenewal[];
  evaluations: Evaluation[];
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  onNavigate?: (view: 'scholar' | 'member-profile' | 'training' | 'engagement' | 'scholarship' | 'settings', tab?: 'account' | 'security' | 'administration' | 'logout') => void;
}

const getStandardStatus = (passed: boolean) => (passed ? 'Passed' : 'Below Requirement');
const normalizeGwaText = (value: string) => value.replace(/\boverall\s+(gpa|gwa)\b/gi, 'term GWA');
const toValidTermYear = (value: unknown): number | null => {
  const raw = typeof value === 'string' ? value.trim() : value;
  if (raw === '' || raw == null) return null;
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(parsed)) return null;
  const year = Math.trunc(parsed);
  return year >= 2000 ? year : null;
};

export function ScholarshipDashboard({ 
  user, 
  onLogout,
  renewals,
  evaluations,
  unreadNotifications = 0,
  onNotificationsClick,
  onNavigate
}: ScholarshipDashboardProps) {
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [showPromotionDetails, setShowPromotionDetails] = useState(false);
  const [promotionDetailsTab, setPromotionDetailsTab] = useState<DrawerTab>('evaluation');
  const [academicRecords, setAcademicRecords] = useState<AcademicRecord[]>([]);
  const [, setAcademicRecordsLoading] = useState(true);

  useEffect(() => {
    academicRecordService.list()
      .then(setAcademicRecords)
      .catch(() => toast.error('Failed to load official academic records.'))
      .finally(() => setAcademicRecordsLoading(false));
  }, [user.id]);

  const latestRenewal = renewals
    .filter(r => r.userId === user.id)
    .slice()
    .sort((a, b) => {
      const aTime = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
      const bTime = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
      return bTime - aTime;
    })[0];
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
  const latestTraineePromotionEvaluation = visibleEvaluations
    .filter((evaluation) => getEvaluationCategory(evaluation) === 'Final Evaluation')
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
  const promotionSemester = String(
    latestTraineePromotionEvaluation?.semester
      ?? latestRenewal?.semester
      ?? '1st',
  );
  const promotionYear = toValidTermYear(
    latestTraineePromotionEvaluation?.academicYear
      ?? (latestTraineePromotionEvaluation as any)?.academic_year,
  )
    ?? toValidTermYear(latestRenewal?.year)
    ?? new Date().getFullYear();
  const hasPromotionBatch = Boolean(latestTraineePromotionEvaluation);
  const promotionContract = renewals
    .filter((renewal) => (
      renewal.userId === user.id
      && String(renewal.semester ?? '') === String(promotionSemester)
      && Number(renewal.year ?? 0) === Number(promotionYear)
    ))
    .slice()
    .sort((a, b) => {
      const aTime = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
      const bTime = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
      return bTime - aTime;
    })[0] ?? latestRenewal;
  const promotionStatusLabel = (() => {
    const renewalStatus = String(promotionContract?.status ?? '').toLowerCase();
    if (renewalStatus === 'approved') return 'Completed';
    if (renewalStatus === 'rejected') return 'Not eligible';
    return 'Pending';
  })();
  const promotionContractForDrawer: ScholarshipContract | undefined = promotionContract
    ? {
        id: Number(promotionContract.id),
        user_id: Number(user.id),
        semester: promotionContract.semester,
        year: Number(promotionContract.year),
        status:
          promotionContract.status === 'approved'
            ? 'completed'
            : promotionContract.status === 'rejected'
              ? 'not_eligible'
              : 'grades_requested',
        eligibility_reason: promotionContract.reviewNotes ?? null,
        evaluation_scheduled_at: promotionContract.renewalScheduledAt ?? null,
        evaluation_venue: promotionContract.renewalVenue ?? null,
        signature_path: null,
        signed_at: null,
        director_signature_path: null,
        director_signed_at: null,
        approved_at: null,
        acknowledged_at: null,
        approver_signature_path: null,
        scholarship_percentage: latestTraineePromotionEvaluation?.scholarshipPercentage ?? null,
        evaluation_notes: (latestTraineePromotionEvaluation as any)?.notes ?? null,
        form_snapshot: null,
        user: {
          id: Number(user.id),
          name: user.name,
          student_id: user.studentId || null,
          talent_group: user.talentGroup || null,
        },
      }
    : undefined;
  const promotionEvaluationForDrawer = latestTraineePromotionEvaluation
    ? {
        rating: latestTraineePromotionEvaluation.rating ?? null,
        adjectival_rating:
          (latestTraineePromotionEvaluation as any).adjectivalRating
          ?? (latestTraineePromotionEvaluation as any).adjectival_rating
          ?? null,
        recommendation: (latestTraineePromotionEvaluation as any).recommendation ?? null,
        evaluation_date: latestTraineePromotionEvaluation.date
          ? new Date(latestTraineePromotionEvaluation.date).toISOString()
          : null,
        strengths: (latestTraineePromotionEvaluation as any).strengths ?? null,
        improvements: (latestTraineePromotionEvaluation as any).improvements ?? null,
        notes: (latestTraineePromotionEvaluation as any).notes ?? null,
        section_a:
          (latestTraineePromotionEvaluation as any).section_a
          ?? (latestTraineePromotionEvaluation as any).sectionAScores
          ?? null,
        section_b:
          (latestTraineePromotionEvaluation as any).section_b
          ?? (latestTraineePromotionEvaluation as any).sectionBScores
          ?? null,
        section_c:
          (latestTraineePromotionEvaluation as any).section_c
          ?? (latestTraineePromotionEvaluation as any).sectionCScores
          ?? null,
      }
    : null;
  const promotionDrawerTarget: DrawerTarget | null = hasPromotionBatch
    ? {
        row: {
          userId: Number(user.id),
          name: user.name,
          studentId: user.studentId || null,
          gpa: null,
          group: 'pending',
          contract: promotionContractForDrawer,
        },
        semester: promotionSemester,
        year: promotionYear,
        promotion: {
          id: Number((latestTraineePromotionEvaluation as any)?.id ?? 0),
          status: promotionContract?.status === 'approved' ? 'approved' : 'pending',
          user: {
            name: user.name,
            student_id: user.studentId || null,
            talentGroup: { slug: user.talentGroup || null },
            talent_group: { slug: user.talentGroup || null },
          },
          contract: promotionContractForDrawer,
          evaluation: promotionEvaluationForDrawer,
        },
      }
    : null;

  const getScholarDetails = (contract: { semester: string; year: number | string }) => {
    const record = academicRecords.find((item) =>
      String(item.semester) === String(contract.semester) && String(item.year) === String(contract.year),
    );
    const evaluation = visibleEvaluations
      .filter((item) => getEvaluationCategory(item) === 'Scholarship Renewal Evaluation')
      .filter((item) =>
        String(item.semester ?? '') === String(contract.semester)
        && String(item.academicYear ?? (item as any).academic_year ?? '') === String(contract.year))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
    return {
      record: record ?? null,
      evaluation: evaluation
        ? {
            rating: evaluation.rating ?? null,
            adjectival_rating: (evaluation as any).adjectivalRating ?? (evaluation as any).adjectival_rating ?? null,
            recommendation: (evaluation as any).recommendation ?? null,
            evaluation_date: evaluation.date ? new Date(evaluation.date).toISOString() : null,
            notes: (evaluation as any).notes ?? null,
          }
        : null,
    };
  };

  const renderScholarGradeStatusCell = (contract: { semester: string; year: number | string }) => {
    const { record } = getScholarDetails(contract);
    const eligibility = (record as any)?.renewal_grade_eligibility as { status: string; reason?: string } | undefined;
    const gradeStatus = eligibility?.status;
    const isPending = gradeStatus == null || gradeStatus === 'missing' || gradeStatus === 'waiting';
    const passed = gradeStatus === 'eligible';
    return (
      <>
        <span className={isPending ? 'font-medium text-amber-700' : passed ? 'font-medium text-green-700' : 'font-medium text-red-600'}>
          {isPending ? 'Pending' : getStandardStatus(passed)}
        </span>
        <span className="block text-xs text-[#6c757d]">GWA {record?.gpa == null ? '—' : Number(record.gpa).toFixed(2)}</span>
        {eligibility?.reason && <span className="block text-xs text-[#6c757d]">{normalizeGwaText(eligibility.reason)}</span>}
      </>
    );
  };

  const renderScholarPerformanceStatusCell = (contract: { semester: string; year: number | string }) => {
    const { record } = getScholarDetails(contract);
    const attendance = (record as any)?.renewal_attendance as {
      rate: number | null; attended: number; counted: number; met: boolean;
    } | undefined;
    if (!attendance || attendance.rate == null) {
      return (
        <>
          <span className="font-medium text-amber-700">Pending</span>
          <span className="block text-xs text-[#6c757d]">{attendance ? 'No attendance recorded' : 'No record yet'}</span>
        </>
      );
    }
    return (
      <>
        <span className={attendance.met ? 'font-medium text-green-700' : 'font-medium text-red-600'}>
          {getStandardStatus(attendance.met)}
        </span>
        <span className="block text-xs text-[#6c757d]">
          {Number(attendance.rate).toFixed(1)}% ({attendance.attended}/{attendance.counted} sessions)
        </span>
      </>
    );
  };

  // Grant percentage comes only from database-backed evaluation data; null means none recorded yet.
  const grantPercentageValue = Number(
    user.scholarshipPercentage
      ?? latestEvaluation?.scholarshipPercentage
      ?? 0
  );
  const scholarshipPercentage = grantPercentageValue > 0 ? grantPercentageValue : null;
  const talentKey = user.talentGroup === 'marching-band'
    ? 'marching-band'
    : user.talentGroup === 'glee-club'
    ? 'glee-club'
    : user.talentGroup === 'dance-club'
    ? 'dance-club'
    : 'majorettes';
  const sectionAList = SECTION_A_CRITERIA[talentKey as keyof typeof SECTION_A_CRITERIA] || SECTION_A_CRITERIA[DEFAULT_TALENT_KEY];
  const sectionBList = SECTION_B_CRITERIA[talentKey as keyof typeof SECTION_B_CRITERIA] || SECTION_B_CRITERIA[DEFAULT_TALENT_KEY];
  const sectionCList = SECTION_C_CRITERIA[talentKey as keyof typeof SECTION_C_CRITERIA] || SECTION_C_CRITERIA[DEFAULT_TALENT_KEY];
  const sectionBTitle = talentKey === 'marching-band'
    ? 'Section II: Musical Performance'
    : talentKey === 'glee-club'
    ? 'Section II: Vocal Performance'
    : talentKey === 'dance-club'
    ? 'Section II: Dance Performance'
    : 'Section II: Majorette Performance';
  const totalCriteriaItems = sectionAList.length + sectionBList.length + sectionCList.length;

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
      <div className="sticky top-0 z-50">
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
        unreadNotifications={unreadNotifications}
        onNotificationsClick={onNotificationsClick}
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
      </div>

      {/* ── Main Content ─────────────────────────────────────────────────────── */}
      <main id="main-content" className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px] py-6">
        <div className="grid grid-cols-1 gap-6 items-start">
          <div className="order-1">
            <ScholarshipContractsPanel
              role="scholar"
              getScholarDetails={getScholarDetails}
              renderGradeStatusCell={renderScholarGradeStatusCell}
              renderPerformanceStatusCell={renderScholarPerformanceStatusCell}
              topContent={
                <section aria-labelledby="scholarship-details-heading" className="space-y-3">
                  <div>
                    <h3 id="scholarship-details-heading" className="flex items-center text-sm font-semibold text-[#880808]">
                      <Award className="w-4 h-4 mr-2" aria-hidden="true" />
                      Scholarship Details
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-[#F8FAFC] text-left text-[#64748B]">
                        <tr>
                          <th scope="col" className="px-4 py-2 font-medium">Student ID</th>
                          <th scope="col" className="px-4 py-2 font-medium">Talent Group</th>
                          <th scope="col" className="px-4 py-2 font-medium">Current Grant</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="text-[#0F172A]">
                          <td className="px-4 py-3 font-semibold tabular-nums">{user.studentId || '—'}</td>
                          <td className="px-4 py-3 font-semibold">{user.talentGroup?.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase()) || '—'}</td>
                          <td
                            className="px-4 py-3 font-semibold text-[#880808]"
                            aria-label={scholarshipPercentage !== null
                              ? `Current scholarship grant: ${scholarshipPercentage} percent`
                              : 'No scholarship grant percentage recorded'}
                          >
                            {scholarshipPercentage !== null ? `${scholarshipPercentage}%` : '—'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div className="pt-2">
                    <h4 className="flex items-center text-sm font-semibold text-[#880808]">
                      <AlertCircle className="w-4 h-4 mr-2" aria-hidden="true" />
                      Trainee Promotion Evaluation
                    </h4>
                    {!hasPromotionBatch ? (
                      <p className="mt-2 text-xs text-[#6c757d]">No trainee promotion evaluation record found yet.</p>
                    ) : (
                      <div className="mt-2 overflow-x-auto rounded-lg border border-[#e0e0e0] bg-white">
                        <table className="w-full min-w-[720px] text-left text-sm" aria-label="Trainee promotions">
                          <thead className="bg-[#F8F9FA] text-xs text-[#6c757d]">
                            <tr>
                              <th className="px-3 py-2">Name</th>
                              <th className="px-3 py-2">Term</th>
                              <th className="px-3 py-2">Status</th>
                              <th className="px-3 py-2">% Scholarship</th>
                              <th className="px-3 py-2">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#e0e0e0]">
                            <tr>
                              <td className="px-3 py-2 font-medium">{user.name}</td>
                              <td className="px-3 py-2">{promotionSemester} · {promotionYear}</td>
                              <td className="px-3 py-2 text-xs">{promotionStatusLabel}</td>
                              <td className="px-3 py-2">
                                {latestTraineePromotionEvaluation?.scholarshipPercentage != null
                                  ? `${latestTraineePromotionEvaluation.scholarshipPercentage}%`
                                  : '—'}
                              </td>
                              <td className="px-3 py-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setPromotionDetailsTab('evaluation');
                                    setShowPromotionDetails(true);
                                  }}
                                >
                                  Details
                                </Button>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                  <div className="pt-2">
                    <h4 className="flex items-center text-sm font-semibold text-[#880808]">
                      <Award className="w-4 h-4 mr-2" aria-hidden="true" />
                      Scholar Renewal Evaluation
                    </h4>
                  </div>
                </section>
              }
            />

            <Card className="mt-6 border-[1.6px] border-[#e0e0e0] shadow-md">
              <CardHeader>
                <CardTitle className="flex items-center">
                  <FileText className="w-5 h-5 mr-2" />
                  Scholarship Renewal Evaluation Criteria
                </CardTitle>
                <CardDescription>Performance evaluation sections and rating structure</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-[0_1px_8px_rgba(15,23,42,0.04)]">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b border-slate-300 bg-[#EEF2F7]">
                          <th className="text-left px-4 py-3 text-slate-800 font-medium">Section</th>
                          <th className="text-left px-4 py-3 text-slate-800 font-medium">Criteria Items</th>
                          <th className="text-center px-4 py-3 text-slate-800 font-medium">Items</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3.5 font-medium text-slate-800">Section I: Training Performance (25%)</td>
                          <td className="px-4 py-3.5 text-sm text-slate-600">{sectionAList.join(', ')}</td>
                          <td className="px-4 py-3.5 text-center">
                            <Badge className="bg-[#7A1E1E]">{sectionAList.length} items</Badge>
                          </td>
                        </tr>
                        <tr className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3.5 font-medium text-slate-800">{sectionBTitle} (60%)</td>
                          <td className="px-4 py-3.5 text-sm text-slate-600">{sectionBList.join(', ')}</td>
                          <td className="px-4 py-3.5 text-center">
                            <Badge className="bg-[#7A1E1E]">{sectionBList.length} items</Badge>
                          </td>
                        </tr>
                        <tr className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3.5 font-medium text-slate-800">Section III: Character and Commitment (15%)</td>
                          <td className="px-4 py-3.5 text-sm text-slate-600">{sectionCList.join(', ')}</td>
                          <td className="px-4 py-3.5 text-center">
                            <Badge className="bg-[#7A1E1E]">{sectionCList.length} items</Badge>
                          </td>
                        </tr>
                        <tr className="bg-slate-50">
                          <td colSpan={2} className="px-4 py-3.5 font-medium text-right text-slate-800">TOTAL EVALUATION ITEMS</td>
                          <td className="px-4 py-3.5 text-center">
                            <Badge className="bg-green-600">{totalCriteriaItems} items</Badge>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-4 space-y-3">
                    <div className="p-3 bg-blue-50 border-l-4 border-blue-600 rounded">
                      <p className="text-sm font-medium">Rating Scale for Each Criterion:</p>
                      <ul className="text-sm text-[#6c757d] mt-2 space-y-1 ml-4">
                        <li>• <span className="font-medium">Excellent (4 points):</span> Consistently exceeds expectations and demonstrates exceptional ability and commitment.</li>
                        <li>• <span className="font-medium">Good (3 points):</span> Frequently meets or exceeds expectations and shows strong, consistent performance.</li>
                        <li>• <span className="font-medium">Satisfactory (2 points):</span> Meets basic expectations and demonstrates acceptable performance.</li>
                        <li>• <span className="font-medium">Needs Improvement (1 point):</span> Does not yet meet expectations and requires further development.</li>
                      </ul>
                    </div>

                    <div className="p-4 bg-gray-50 rounded-lg border-2 border-[#7A1E1E]">
                      <p className="font-medium text-center mb-2">Overall Rating Calculation</p>
                      <p className="text-sm text-[#6c757d] text-center">
                        Section score = (section average / 4) x section weight. Total score = Section I + Section II + Section III (out of 100).
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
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

      <ScholarshipDetailDrawer
        role="scholar"
        target={showPromotionDetails ? promotionDrawerTarget : null}
        batchLabel={formatTermLabel(promotionSemester, promotionYear)}
        tab={promotionDetailsTab}
        onTabChange={setPromotionDetailsTab}
        onClose={() => setShowPromotionDetails(false)}
        onChanged={() => {}}
        onScheduleContract={() => {}}
        onScheduleScholar={() => {}}
        onAcceptPromotion={() => {}}
        approvingPromotion={false}
      />
    </div>
  );
}
