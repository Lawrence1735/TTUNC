import { Fragment, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../services/api';
import academicRecordService from '../services/academicRecordService';
import { formatTermLabel, getCurrentSemester, normalizeSemesterKey } from '../services/SemesterService';
import { isAdminLikeRole } from '../constants/roles';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { SearchField } from './ui/search-filter';
import { CheckCircle, ChevronDown, FileText, Upload } from './ui/icons';
import { DashboardQuickStatCard } from './ui/DashboardQuickStatCard';
import { contractStatusLabel, type ScholarshipContract } from './ScholarshipContractsPanel';
import { ScholarRenewalScheduleDialog } from './ScholarRenewalActions';
import {
  ScholarshipDetailDrawer,
  type DrawerTab,
  type DrawerTarget,
  type RenewalAttendance,
} from './ScholarshipDetailDrawer';
import { getScholarMemberStatus } from '../utils/status';

type RenewalReportResult = {
  scholar_id: number;
  name: string;
  student_id?: string | null;
  eligibility: 'eligible' | 'not_eligible' | 'waiting' | 'missing';
  eligibility_reason: string;
  gpa?: number | null;
  grades?: Record<string, string | number>;
  evaluation_result: 'passed' | 'failed' | 'not_evaluated' | null;
  evaluation_reason?: string | null;
  rating?: number | null;
  evaluator?: string | null;
  evaluation_date?: string | null;
};

type RenewalReport = {
  id: number;
  talent_group: string;
  semester: string;
  year: number;
  results: RenewalReportResult[];
  status: 'submitted' | 'confirmed' | 'approved';
  submitted_at: string;
  confirmed_at?: string | null;
  approved_at?: string | null;
  submitter?: { name: string };
  confirmer?: { name: string };
  approver?: { name: string };
};

type GradeRequest = {
  id: number;
  talent_group: string;
  semester: string;
  year: number;
  status: 'pending' | 'fulfilled';
  requested_at: string;
  fulfilled_at?: string | null;
  summer_scholar_ids?: number[] | null;
  needs_grades?: Array<{ name: string; student_id?: string | null; reason: string }>;
  requester?: { name: string };
  fulfiller?: { name: string };
  scholars?: Array<{ id: number; name: string; student_id?: string | null }>;
};

type EligibilityGroup = 'both_passed' | 'grade_failed' | 'performance_failed' | 'both_failed' | 'pending';
type RenewalStatus = 'eligible' | 'conditional' | 'not_eligible' | 'pending';

// Stored as ids and resolved against current data so the drawer never shows a stale contract.
type DrawerSelection =
  | { kind: 'promotion'; promotionId: number }
  | { kind: 'scholar'; userId: number; semester: string; year: number };

// Talent group slugs match the values stored on grade requests and trainee profiles.
const TALENT_GROUP_TABS = [
  { label: 'Marching Band', slug: 'marching-band' },
  { label: 'Glee Club', slug: 'glee-club' },
  { label: 'Majorettes', slug: 'majorettes' },
  { label: 'Dance Club', slug: 'dance-club' },
] as const;

const promotionGroupSlug = (promotion: any): string | undefined => promotion.user?.talentGroup?.slug ?? promotion.user?.talent_group?.slug;

interface ScholarshipRenewalReportsPanelProps {
  role: 'director' | 'ssfgo' | 'cultural_arts_head';
  scholars?: any[];
  evaluations?: any[];
  onDataChanged?: () => void;
  // Optional controlled term so the parent table can follow the same semester and year.
  term?: { semester: string; year: number };
  onTermChange?: (term: { semester: string; year: number }) => void;
  // Opens the scholar's evaluation form from the Details panel.
  onEvaluateScholar?: (userId: number) => void;
  // Bump to reload panel data, e.g. after an evaluation is saved.
  refreshKey?: number;
  // Opens the evaluation drawer for this scholar in the latest term that includes them. Change nonce to re-trigger.
  focusScholar?: { userId: number; nonce: number; term?: { semester: string; year: number } } | null;
}

const PRE_EVALUATION_CONTRACT_STATUSES = ['grades_requested', 'not_eligible', 'ready_for_evaluation', 'evaluation_scheduled'];
// SSFGO only receives scholars after the Cultural Arts Head has endorsed the contract.
const SSFGO_VISIBLE_CONTRACT_STATUSES = ['pending_ssfgo_approval', 'completed'];
const normalizeGwaText = (value: string) => value.replace(/\boverall\s+(gpa|gwa)\b/gi, 'term GWA');

// Renewal terms: 1st Y (Aug–Dec) renews 2nd Y+1 (Jan–May); 2nd Y renews 1st Y. Summer does not renew.
const incomingRenewalTerm = (semester: string, year: number): { semester: string; year: number } | null => {
  if (semester === '1st') return { semester: '2nd', year: year + 1 };
  if (semester === '2nd') return { semester: '1st', year };
  return null;
};
const requiredGradesTerm = (incomingSemester: string, incomingYear: number): { semester: string; year: number } | null => {
  if (incomingSemester === '2nd') return { semester: '1st', year: incomingYear - 1 };
  if (incomingSemester === '1st') return { semester: '2nd', year: incomingYear };
  // Summer is optional and only scholars who take Summer classes need it; it is evaluated from 2nd semester.
  if (incomingSemester === 'summer') return { semester: '2nd', year: incomingYear };
  return null;
};
const semesterSentence = (semester: string, year: number) =>
  semester.toLowerCase() === 'summer' ? `Summer ${year}` : `${semester} Semester ${year}`;
const buildGradeCsvTemplate = (semester: string, year: number) =>
  `student_id,semester,year,gpa,course,Math 101,English 102\n23-12345,${semester},${year},1.75,Bachelor of Arts,1.5,2.0\n`;
// Uses the request's evaluation term so the template matches what the SSFGO import will validate.
const downloadGradeCsvTemplate = (semester: string, year: number) => {
  const url = URL.createObjectURL(new Blob([buildGradeCsvTemplate(semester, year)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `grades-template-${semester}-semester-${year}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

// A scholar counts as processed once a contract exists for them, which covers finished renewals too.
function ProcessedProgress({ processed, total, label, ariaLabel }: { processed: number; total: number; label: string; ariaLabel: string }) {
  const percent = total > 0 ? Math.round((processed / total) * 100) : 0;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-[#6c757d]">
        <span>{label}</span>
        <span>{processed}/{total}</span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-[#e9ecef]"
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={processed}
      >
        <div className="h-full bg-[#7A1E1E] transition-all" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}


export function ScholarshipRenewalReportsPanel({ role, scholars = [], evaluations: _evaluations = [], onDataChanged, term: controlledTerm, onTermChange, onEvaluateScholar, refreshKey, focusScholar }: ScholarshipRenewalReportsPanelProps) {
  const [reports, setReports] = useState<RenewalReport[]>([]);
  const [gradeRequests, setGradeRequests] = useState<GradeRequest[]>([]);
  const [academicRecords, setAcademicRecords] = useState<any[]>([]);
  const [internalTerm, setInternalTerm] = useState({ semester: '1st', year: new Date().getFullYear() });
  const term = controlledTerm ?? internalTerm;
  const requestSemester = term.semester;
  const requestYear = term.year;
  // Summer shares its evaluation term (2nd) with the 1st-semester renewal, so it needs its own flag.
  const [isSummerIncoming, setIsSummerIncoming] = useState(false);
  const isSummerMode = isSummerIncoming && requestSemester === '2nd';
  const incomingTerm = isSummerMode
    ? { semester: 'Summer', year: requestYear }
    : incomingRenewalTerm(requestSemester, requestYear);
  const incomingSemesterKey = isSummerMode ? 'summer' : (incomingTerm?.semester ?? '');
  // The director picks the incoming renewal term; the grades term is derived from it.
  const setIncomingTerm = (incomingSemester: string, incomingYear: number) => {
    if (incomingSemester === 'summer') {
      setIsSummerIncoming(true);
      setTerm({ semester: '2nd', year: incomingYear });
      return;
    }
    setIsSummerIncoming(false);
    const gradesTerm = requiredGradesTerm(incomingSemester, incomingYear);
    if (gradesTerm) setTerm(gradesTerm);
  };
  const setTerm = (next: { semester: string; year: number }) => {
    if (onTermChange) {
      onTermChange(next);
    } else {
      setInternalTerm(next);
    }
  };
  const [isLoading, setIsLoading] = useState(true);
  const [selectedGradeFiles, setSelectedGradeFiles] = useState<Record<number, File | undefined>>({});
  const [importingGradeRequestId, setImportingGradeRequestId] = useState<number | null>(null);
  const [promotions, setPromotions] = useState<any[]>([]);
  const [approvingPromotionId, setApprovingPromotionId] = useState<number | null>(null);
  const [approvingReportId, setApprovingReportId] = useState<number | null>(null);
  // SSFGO's Summer choices per renewal report; missing entries fall back to the Director's saved selection.
  const [summerSelections, setSummerSelections] = useState<Record<number, number[]>>({});
  const [activeGroupSlug, setActiveGroupSlug] = useState<string>(TALENT_GROUP_TABS[0].slug);
  const [drawerSelection, setDrawerSelection] = useState<DrawerSelection | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('evaluation');
  const [fulfillingRequestId, setFulfillingRequestId] = useState<number | null>(null);
  const [isRequestingGrades, setIsRequestingGrades] = useState(false);
  const [selectedScholarIds, setSelectedScholarIds] = useState<number[]>([]);
  const [scholarSearch, setScholarSearch] = useState('');
  const [contracts, setContracts] = useState<ScholarshipContract[]>([]);
  const [renewalStatusFilter, setRenewalStatusFilter] = useState<RenewalStatus | 'all'>('all');
  const [scheduleContract, setScheduleContract] = useState<ScholarshipContract | null>(null);
  const [scheduleScholarTarget, setScheduleScholarTarget] = useState<{ userId: number; semester: string; year: number } | null>(null);
  const [openPromotionBatchKey, setOpenPromotionBatchKey] = useState<string | null>(null);
  const [openRenewalBatchKey, setOpenRenewalBatchKey] = useState<string | null>(null);
  const [promotionDropdownInitialized, setPromotionDropdownInitialized] = useState(false);
  const [renewalDropdownInitialized, setRenewalDropdownInitialized] = useState(false);
  const promotionsSectionRef = useRef<HTMLElement | null>(null);
  const renewalSectionRef = useRef<HTMLElement | null>(null);
  const gradeRequestsSectionRef = useRef<HTMLElement | null>(null);
  const scrollToSection = (element: HTMLElement | null) => {
    element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const loadPanelData = async () => {
    setIsLoading(true);
    try {
      const requestsResponse = await api.get<any>('scholarship/grade-requests');

      const requestRows: GradeRequest[] = Array.isArray(requestsResponse.data?.data) ? requestsResponse.data.data : [];
      setGradeRequests(requestRows);
      const currentTermRequested = requestRows.some((gradeRequest) => (
        gradeRequest.semester === requestSemester && Number(gradeRequest.year) === requestYear
      ));
      if (requestRows.length > 0 && (role === 'director' || !currentTermRequested)) {
        const latest = requestRows.reduce((a, b) => (new Date(b.requested_at) > new Date(a.requested_at) ? b : a));
        setTerm({ semester: latest.semester, year: latest.year });
      }
      onDataChanged?.();
      setIsLoading(false);

      const backgroundLoads: Promise<void>[] = [];
      backgroundLoads.push(
        api.get<any>('scholarship/renewal-reports')
          .then((reportsResponse) => {
            const reportRows = Array.isArray(reportsResponse.data?.data) ? reportsResponse.data.data : [];
            setReports(reportRows);
          }),
      );
      if (isAdminLikeRole(role) || role === 'director') {
        backgroundLoads.push(
          api.get<any>('scholarship/promotions')
            .then((promotionsResponse) => {
              setPromotions(Array.isArray(promotionsResponse.data?.data) ? promotionsResponse.data.data : []);
            }),
        );
      }
      backgroundLoads.push(
        api.get<any>('academic-records')
          .then((recordsResponse) => {
            const recordRows = Array.isArray(recordsResponse.data?.data) ? recordsResponse.data.data : [];
            setAcademicRecords(recordRows);
          }),
      );
      backgroundLoads.push(
        api.get<any>('scholarship/contracts')
          .then((contractsResponse) => {
            setContracts(Array.isArray(contractsResponse.data?.data) ? contractsResponse.data.data : []);
          }),
      );
      void Promise.allSettled(backgroundLoads);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to load scholarship renewal reports.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadPanelData();
  }, [role]);

  useEffect(() => {
    if (refreshKey) void loadPanelData();
  }, [refreshKey]);

  const pendingGroups = gradeRequests.filter((gradeRequest) => !reports.some((report) => (
    report.talent_group === gradeRequest.talent_group
    && report.semester === gradeRequest.semester
    && report.year === gradeRequest.year
  )));
  const handleRequestGrades = async () => {
    const incoming = incomingTerm;
    if (!incoming) {
      toast.error('Grades can only be requested for 1st, 2nd or Summer renewals.');
      return;
    }
    try {
      setIsRequestingGrades(true);
      const response = await api.post<any>('scholarship/grade-requests', {
        semester: requestSemester,
        year: requestYear,
        incoming_semester: incoming.semester.toLowerCase(),
        incoming_year: incoming.year,
        scholar_ids: selectedScholarIds,
      });
      setSelectedScholarIds([]);
      toast.success(response.data?.already_requested
        ? `Grades for ${requestSemester} ${requestYear} were already requested.`
        : `Grades requested from SSFGO for ${requestSemester} ${requestYear}.`);
      await loadPanelData();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to request grades.');
    } finally {
      setIsRequestingGrades(false);
    }
  };

  const handleFulfillGradeRequest = async (gradeRequest: GradeRequest) => {
    try {
      setFulfillingRequestId(gradeRequest.id);
      await api.patch(`scholarship/grade-requests/${gradeRequest.id}/fulfill`, {});
      setGradeRequests((current) => current.filter((item) => item.id !== gradeRequest.id));
      toast.success('Grades marked as supplied. The Director has been notified.');
      await loadPanelData();
    } catch (error: any) {
      const missingScholars = error?.response?.data?.missing_scholars;
      toast.error(error?.response?.data?.message || 'Failed to fulfill grade request.', {
        description: Array.isArray(missingScholars) && missingScholars.length
          ? `Missing records: ${missingScholars.join(', ')}`
          : undefined,
      });
    } finally {
      setFulfillingRequestId(null);
    }
  };

  const handleImportGrades = async (gradeRequest: GradeRequest) => {
    const selectedGradeFile = selectedGradeFiles[gradeRequest.id];
    if (!selectedGradeFile) {
      toast.error('Select a CSV file to import.');
      return;
    }

    try {
      setImportingGradeRequestId(gradeRequest.id);
      const result = await academicRecordService.importCsv(selectedGradeFile, gradeRequest.id);
      toast.success(result.message);
      setSelectedGradeFiles((current) => {
        const next = { ...current };
        delete next[gradeRequest.id];
        return next;
      });
      await loadPanelData();
    } catch (error: any) {
      const validation = error?.response?.data?.errors;
      const rowError = validation ? Object.values(validation).flat()[0] : null;
      toast.error(String(rowError || error?.response?.data?.message || 'Academic record import failed.'));
    } finally {
      setImportingGradeRequestId(null);
    }
  };

  const handleApproveRenewalReport = async (report: RenewalReport, summerScholarIds: number[]) => {
    try {
      setApprovingReportId(report.id);
      await api.patch(`scholarship/renewal-reports/${report.id}/approve`, { summer_scholar_ids: summerScholarIds });
      toast.success('Renewal report approved.');
      await loadPanelData();
      onDataChanged?.();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to approve the renewal report.');
    } finally {
      setApprovingReportId(null);
    }
  };

  const handleApprovePromotion = async (promotion: any) => {
    try {
      setApprovingPromotionId(promotion.id);
      await api.patch(`scholarship/promotions/${promotion.id}/approve`, {});
      toast.success('Promotion scholarship approved.');
      await loadPanelData();
      onDataChanged?.();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to approve the promotion scholarship.');
    } finally {
      setApprovingPromotionId(null);
    }
  };

  const formatBatchLabel = formatTermLabel;


  // Admin-like roles review one talent group at a time; directors already receive only their own group.
  const scopedGradeRequests = gradeRequests.filter((gradeRequest) => !isAdminLikeRole(role) || gradeRequest.talent_group === activeGroupSlug);
  const termGradeRequest = scopedGradeRequests.find((gradeRequest) => (
    gradeRequest.semester === requestSemester && Number(gradeRequest.year) === requestYear
  ));
  const requestedScholarIds = new Set((termGradeRequest?.scholars ?? []).map((scholar) => Number(scholar.id)));

  const activeScholars = scholars.filter((scholar) => (
    getScholarMemberStatus(scholar.memberStatus ?? scholar.member_status, scholar.isActive ?? scholar.is_active) === 'active'
  ));
  const pickableScholars = activeScholars.filter((scholar) => !requestedScholarIds.has(Number(scholar.user_id ?? scholar.id)));
  const pickableScholarIds = new Set(pickableScholars.map((scholar) => Number(scholar.user_id ?? scholar.id)));
  const scholarIdsToRequest = selectedScholarIds.filter((id) => pickableScholarIds.has(id));
  const scholarSearchTerm = scholarSearch.trim().toLowerCase();
  const visibleScholars = scholarSearchTerm === ''
    ? pickableScholars
    : pickableScholars.filter((scholar) => (scholar.name ?? scholar.user?.name ?? '').toLowerCase().includes(scholarSearchTerm));
  const visibleScholarIds = visibleScholars.map((scholar) => Number(scholar.user_id ?? scholar.id));
  const allVisibleSelected = visibleScholarIds.length > 0 && visibleScholarIds.every((id) => scholarIdsToRequest.includes(id));
  // One grade request per term: once every active scholar is included and has grades, the request section is hidden.
  const termGradesComplete = Boolean(termGradeRequest)
    && (termGradeRequest?.needs_grades?.length ?? 0) === 0
    && pickableScholars.length === 0;

  const toggleScholarSelection = (userId: number) => {
    setSelectedScholarIds((current) => (
      current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]
    ));
  };

  const isDirector = role === 'director';

  const getEligibilityGroup = (row: { gradeEligibility?: { status: string }; attendance?: RenewalAttendance }): EligibilityGroup => {
    const gradeStatus = row.gradeEligibility?.status;
    const gradePassed = gradeStatus === 'eligible' ? true : gradeStatus === 'not_eligible' ? false : null;
    const performancePassed = row.attendance?.rate == null ? null : row.attendance.met;
    if (gradePassed === true && performancePassed === true) return 'both_passed';
    if (gradePassed === false && performancePassed === false) return 'both_failed';
    if (gradePassed === false && performancePassed === true) return 'grade_failed';
    if (gradePassed === true && performancePassed === false) return 'performance_failed';
    return 'pending';
  };

  const hasPassedRenewalEvaluation = (evaluation: any): boolean => {
    if (!evaluation) return false;
    const recommendForRenewal = evaluation.recommend_for_renewal ?? evaluation.recommendForRenewal;
    if (recommendForRenewal === false) return false;
    const evaluationResult = String(evaluation.evaluation_result ?? evaluation.result ?? '').toLowerCase().trim();
    if (evaluationResult === 'passed') return true;
    if (evaluationResult === 'failed' || evaluationResult === 'not_evaluated') return false;

    const recommendation = String(evaluation.recommendation ?? '').toLowerCase().trim();
    if (recommendation === 'continue' || recommendation === 'recommended' || recommendation === 'recommend') return true;

    const rating = Number(evaluation.rating);
    if (Number.isFinite(rating)) return rating >= 75;

    return false;
  };

  const getRenewalStatus = (row: { gradeEligibility?: { status: string }; attendance?: RenewalAttendance; renewalEvaluation?: any; renewalStatus?: RenewalStatus }): RenewalStatus => {
    if (row.renewalStatus) return row.renewalStatus;
    const gradeStatus = row.gradeEligibility?.status;
    const gradePending = gradeStatus == null || gradeStatus === 'missing' || gradeStatus === 'waiting';
    const performancePending = row.attendance?.rate == null;
    if (gradePending || performancePending) return 'pending';
    const recommendForRenewal = row.renewalEvaluation?.recommend_for_renewal ?? row.renewalEvaluation?.recommendForRenewal;
    if (recommendForRenewal === false) return 'not_eligible';
    const gradePassed = row.gradeEligibility?.status === 'eligible';
    const performancePassed = row.attendance?.rate != null && row.attendance.met === true;
    const evaluationPassed = hasPassedRenewalEvaluation(row.renewalEvaluation);

    if (gradePassed && performancePassed) return 'eligible';
    if (evaluationPassed && gradePassed !== performancePassed) return 'conditional';
    if (gradePassed !== performancePassed) return 'conditional';
    return 'not_eligible';
  };

  const buildScholarRows = (semester: string, year: number, roster: any[]) => roster.map((scholar) => {
    const userId = Number(scholar.user_id ?? scholar.id);
    const record = academicRecords.find((row) => (
      Number(row.user_id) === userId && row.semester === semester && Number(row.year) === year
    ));
    const contract = contracts.find((row) => (
      Number(row.user_id) === userId && row.semester === semester && Number(row.year) === year
    ));
    const gradeEligibility = record?.renewal_grade_eligibility as { status: string; reason: string } | undefined;
    const attendance = record?.renewal_attendance as RenewalAttendance | undefined;
    const renewalEvaluation = record?.renewal_evaluation ?? null;
    const renewalStatus = getRenewalStatus({ gradeEligibility, attendance, renewalEvaluation });
    return {
      userId,
      name: scholar.name ?? scholar.user?.name ?? 'Scholar',
      studentId: scholar.student_id ?? scholar.studentId ?? scholar.user?.student_id ?? null,
      gpa: record?.gpa ?? null,
      eligibility: record?.renewal_eligibility as { status: string; reason: string } | undefined,
      gradeEligibility,
      attendance,
      grades: (record?.grades ?? {}) as Record<string, string | number>,
      talentGroup: String(record?.user?.talentGroup?.slug ?? ''),
      renewalEvaluation,
      renewalStatus,
      group: getEligibilityGroup({ gradeEligibility, attendance }),
      contract,
    };
  });
  // Cultural Arts Head and SSFGO review only evaluated scholars; the rest stay with the director.
  const isVisibleToRole = (row: { contract?: ScholarshipContract }) => {
    if (role === 'ssfgo') {
      return row.contract != null && SSFGO_VISIBLE_CONTRACT_STATUSES.includes(row.contract.status);
    }
    return role !== 'cultural_arts_head' || (row.contract != null && !PRE_EVALUATION_CONTRACT_STATUSES.includes(row.contract.status));
  };
  const countGroups = (rows: { group: EligibilityGroup }[]) => rows.reduce<Record<EligibilityGroup, number>>((counts, row) => {
    counts[row.group] += 1;
    return counts;
  }, { both_passed: 0, grade_failed: 0, performance_failed: 0, both_failed: 0, pending: 0 });
  // Current term first, then the newest academic year, then the latest semester within it (summer, 2nd, 1st).
  const TERM_ORDER = ['1st', '2nd', 'summer'];
  const currentTerm = getCurrentSemester();
  const compareTermsCurrentFirst = (a: { semester: string; year: number }, b: { semester: string; year: number }) => {
    const aIsCurrent = a.semester === currentTerm.key && Number(a.year) === Number(currentTerm.year);
    const bIsCurrent = b.semester === currentTerm.key && Number(b.year) === Number(currentTerm.year);
    return Number(bIsCurrent) - Number(aIsCurrent) || b.year - a.year || TERM_ORDER.indexOf(b.semester) - TERM_ORDER.indexOf(a.semester);
  };
  const termFolders = Array.from<{ semester: string; year: number; scholars: any[] }>(
    scopedGradeRequests.reduce((terms, request) => {
      const key = `${request.semester}|${request.year}`;
      const term = terms.get(key) ?? { semester: request.semester, year: Number(request.year), scholars: [] as any[] };
      term.scholars.push(...(request.scholars ?? []));
      terms.set(key, term);
      return terms;
    }, new Map<string, { semester: string; year: number; scholars: any[] }>()).values(),
  ).map((term) => {
    const roster = Array.from(new Map(term.scholars.map((scholar) => [Number(scholar.user_id ?? scholar.id), scholar])).values());
    const rows = buildScholarRows(term.semester, term.year, roster).filter(isVisibleToRole);
    return { semester: term.semester, year: term.year, rows, counts: countGroups(rows) };
  }).sort(compareTermsCurrentFirst);

  useEffect(() => {
    if (!focusScholar || isLoading) return;
    const containsScholar = (item: { rows: { userId: number }[] }) => item.rows.some((row) => row.userId === focusScholar.userId);
    const folder = termFolders.find((item) => containsScholar(item) && item.semester === focusScholar.term?.semester && item.year === focusScholar.term?.year)
      ?? termFolders.find(containsScholar);
    if (!folder) {
      toast.error('No renewal evaluation found for this scholar.');
      return;
    }
    setTerm({ semester: folder.semester, year: folder.year });
    setDrawerSelection({ kind: 'scholar', userId: focusScholar.userId, semester: folder.semester, year: folder.year });
    setDrawerTab('evaluation');
  }, [focusScholar?.nonce, isLoading]);

  const pendingScopedRequests = scopedGradeRequests.filter((gradeRequest) => gradeRequest.status === 'pending');
  const isCurrentTerm = (semester: string, year: number) => (
    normalizeSemesterKey(String(semester)) === currentTerm.key && Number(year) === Number(currentTerm.year)
  );
  const activeGroupPendingGrades = gradeRequests.filter((gradeRequest) => (
    gradeRequest.talent_group === activeGroupSlug
    && gradeRequest.status === 'pending'
    && isCurrentTerm(gradeRequest.semester, Number(gradeRequest.year))
  )).length;
  const activeGroupCurrentTermPromotions = promotions.filter((promotion) => (
    promotionGroupSlug(promotion) === activeGroupSlug
    && (role !== 'ssfgo' || (promotion.contract != null && SSFGO_VISIBLE_CONTRACT_STATUSES.includes(promotion.contract.status)))
    && isCurrentTerm(String(promotion.semester), Number(promotion.year))
  )).length;
  const renewalFolderRows = termFolders
    .filter((folder) => isCurrentTerm(folder.semester, folder.year))
    .flatMap((folder) => folder.rows);
  const renewalContractsSigned = renewalFolderRows.filter((row) => row.contract?.status === 'completed').length;
  const promotionBatches = Array.from<{ semester: string; year: number; items: any[] }>(
    promotions
      .filter((promotion) => promotionGroupSlug(promotion) === activeGroupSlug)
      .filter((promotion) => role !== 'ssfgo' || (promotion.contract != null && SSFGO_VISIBLE_CONTRACT_STATUSES.includes(promotion.contract.status)))
      .reduce((batches, promotion) => {
        const semester = normalizeSemesterKey(String(promotion.semester));
        const key = `${semester}|${promotion.year}`;
        const batch = batches.get(key) ?? { semester, year: Number(promotion.year), items: [] as any[] };
        batch.items.push(promotion);
        batches.set(key, batch);
        return batches;
      }, new Map<string, { semester: string; year: number; items: any[] }>())
      .values(),
  ).sort(compareTermsCurrentFirst);

  useEffect(() => {
    const currentPromotionKey = promotionBatches.find((batch) => isCurrentTerm(batch.semester, batch.year))
      ? `${currentTerm.key}-${currentTerm.year}`
      : null;
    if (!promotionDropdownInitialized) {
      setOpenPromotionBatchKey(currentPromotionKey);
      setPromotionDropdownInitialized(true);
      return;
    }
    if (openPromotionBatchKey && !promotionBatches.some((batch) => `${batch.semester}-${batch.year}` === openPromotionBatchKey)) {
      setOpenPromotionBatchKey(currentPromotionKey);
    }
  }, [promotionBatches, currentTerm.key, currentTerm.year, openPromotionBatchKey, promotionDropdownInitialized]);

  useEffect(() => {
    const currentRenewalKey = termFolders.find((folder) => isCurrentTerm(folder.semester, folder.year))
      ? `${currentTerm.key}-${currentTerm.year}`
      : null;
    if (!renewalDropdownInitialized) {
      setOpenRenewalBatchKey(currentRenewalKey);
      setRenewalDropdownInitialized(true);
      return;
    }
    if (openRenewalBatchKey && !termFolders.some((folder) => `${folder.semester}-${folder.year}` === openRenewalBatchKey)) {
      setOpenRenewalBatchKey(currentRenewalKey);
    }
  }, [termFolders, currentTerm.key, currentTerm.year, openRenewalBatchKey, renewalDropdownInitialized]);

  const openScholarDrawer = (row: { userId: number }, semester: string, year: number) => {
    setDrawerSelection({ kind: 'scholar', userId: row.userId, semester, year });
    setDrawerTab('evaluation');
  };

  const openPromotionDrawer = (promotion: any) => {
    setDrawerSelection({ kind: 'promotion', promotionId: promotion.id });
    setDrawerTab('contract');
  };

  const drawerTarget: DrawerTarget | null = (() => {
    if (!drawerSelection) return null;
    if (drawerSelection.kind === 'promotion') {
      const promotion = promotions.find((row) => row.id === drawerSelection.promotionId);
      if (!promotion) return null;
      const userId = Number(promotion.user_id ?? promotion.user?.id);
      return {
        row: {
          userId,
          name: promotion.user?.name ?? 'Scholar',
          studentId: promotion.user?.student_id ?? null,
          gpa: null,
          group: 'pending',
          contract: promotion.contract ?? undefined,
        },
        semester: String(promotion.semester),
        year: Number(promotion.year),
        promotion,
      };
    }
    const folder = termFolders.find((item) => item.semester === drawerSelection.semester && item.year === drawerSelection.year);
    const row = folder?.rows.find((item) => item.userId === drawerSelection.userId);
    return row && folder ? { row, semester: folder.semester, year: folder.year } : null;
  })();

  if (isLoading) {
    const loadingTitle = isAdminLikeRole(role) || role === 'director'
      ? 'Scholarship and Evaluation Management'
      : 'Scholarship Renewal Reports';
    const loadingDescription = role === 'director'
      ? 'Review trainees promoted to scholars, then select a term, request grades from SSFGO, and review each scholar\'s eligibility result.'
      : isAdminLikeRole(role)
      ? 'Review trainees promoted to scholars and each scholar\'s renewal eligibility result.'
      : 'Review your scholarship renewal reports.';

    return (
      <Card className="border-[#e0e0e0] shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-bold text-black">
            <FileText className="h-5 w-5" />
            {loadingTitle}
          </CardTitle>
          <CardDescription>{loadingDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="h-16 rounded-lg bg-[#F1F5F9]" />
            <div className="h-16 rounded-lg bg-[#F1F5F9]" />
            <div className="h-16 rounded-lg bg-[#F1F5F9]" />
            <div className="h-16 rounded-lg bg-[#F1F5F9]" />
          </div>
          <div className="h-44 rounded-lg bg-[#F8FAFC]" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-[#e0e0e0] shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-bold text-black">
          <FileText className="h-5 w-5" />
          {isAdminLikeRole(role) || role === 'director'
            ? 'Scholarship and Evaluation Management'
            : 'Scholarship Renewal Reports'}
        </CardTitle>
        <CardDescription>
          {role === 'director'
            ? 'Review trainees promoted to scholars, then select a term, request grades from SSFGO, and review each scholar\'s eligibility result.'
            : isAdminLikeRole(role)
            ? 'Review trainees promoted to scholars and each scholar\'s renewal eligibility result.'
            : 'Review your scholarship renewal reports.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isAdminLikeRole(role) && (
        <Fragment>
        <div role="tablist" aria-label="Talent groups" className="flex flex-wrap gap-2">
          {TALENT_GROUP_TABS.map((tab) => {
            const isActive = activeGroupSlug === tab.slug;
            return (
              <button
                key={tab.slug}
                type="button"
                role="tab"
                aria-selected={isActive}
                title={tab.label}
                onClick={() => setActiveGroupSlug(tab.slug)}
                className={`flex shrink-0 items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors ${isActive ? 'border-[#7A1E1E] bg-[#7A1E1E] text-white shadow-sm' : 'border-[#e0e0e0] bg-white text-[#6c757d] hover:text-[#1A1A1A]'}`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:grid-cols-4"
          aria-label="Quick stats"
        >
          {role !== 'cultural_arts_head' && (
            <DashboardQuickStatCard
              label="Pending Grade Requests"
              value={activeGroupPendingGrades}
              onClick={() => scrollToSection(gradeRequestsSectionRef.current)}
            />
          )}
          <DashboardQuickStatCard
            label="Trainee Promotions"
            value={activeGroupCurrentTermPromotions}
            onClick={() => scrollToSection(promotionsSectionRef.current)}
          />
          <DashboardQuickStatCard
            label="Renewal Scholars"
            value={renewalFolderRows.length}
            onClick={() => scrollToSection(renewalSectionRef.current)}
          />
          <DashboardQuickStatCard
            label="Signed Contracts"
            value={renewalContractsSigned}
            onClick={() => scrollToSection(renewalSectionRef.current)}
          />
        </div>
        </Fragment>
        )}
        {role === 'ssfgo' && (
          <section ref={gradeRequestsSectionRef} className="space-y-3 rounded-lg border border-[#e0e0e0] p-4" aria-label="Grade requests">
            <h3 className="text-sm font-semibold text-[#1A1A1A]">
              Grade requests · {TALENT_GROUP_TABS.find((tab) => tab.slug === activeGroupSlug)?.label}
            </h3>
            {pendingScopedRequests.length === 0 ? (
              <div className="flex items-center gap-2 rounded bg-green-50 p-3 text-sm text-green-900">
                <CheckCircle className="h-4 w-4 text-green-700" />
                All requested grades supplied
              </div>
            ) : pendingScopedRequests.map((gradeRequest) => (
              <div key={gradeRequest.id} className="space-y-3 rounded border border-[#E2E8F0] p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{gradeRequest.talent_group} · {gradeRequest.semester} {gradeRequest.year}</p>
                    <p className="mt-1 text-xs text-[#6c757d]">Requested by {gradeRequest.requester?.name || 'Director'} · {new Date(gradeRequest.requested_at).toLocaleString()}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleFulfillGradeRequest(gradeRequest)}
                    disabled={fulfillingRequestId === gradeRequest.id || (gradeRequest.needs_grades?.length ?? 0) > 0}
                  >
                    {fulfillingRequestId === gradeRequest.id ? 'Checking records...' : 'Mark supplied'}
                  </Button>
                </div>
                <div className="space-y-3">
                  <div className={`rounded p-3 text-sm ${(gradeRequest.needs_grades?.length ?? 0) > 0 ? 'bg-amber-50 text-amber-900' : 'bg-green-50 text-green-900'}`}>
                    {(gradeRequest.needs_grades?.length ?? 0) > 0 ? (
                      <>
                        <p className="font-medium">
                          Grades or final results are still needed for {gradeRequest.needs_grades?.length} scholar(s):
                        </p>
                        <ul className="mt-2 list-inside list-disc space-y-1">
                          {gradeRequest.needs_grades?.map((scholar) => (
                            <li key={`${gradeRequest.id}-${scholar.student_id || scholar.name}`}>
                              {scholar.name}{scholar.student_id ? ` (${scholar.student_id})` : ''} — {scholar.reason}
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p>All scholars have complete final grades. You can mark this request as supplied.</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-white p-3 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1 space-y-2">
                      <label className="text-sm font-medium" htmlFor={`grade-csv-${gradeRequest.id}`}>
                        Grades CSV for {gradeRequest.semester} {gradeRequest.year}
                      </label>
                      <Input
                        id={`grade-csv-${gradeRequest.id}`}
                        type="file"
                        accept=".csv,text/csv"
                        onChange={(event) => setSelectedGradeFiles((current) => ({
                          ...current,
                          [gradeRequest.id]: event.target.files?.[0],
                        }))}
                      />
                      <div className="space-y-1 text-xs text-[#6c757d]">
                        <p>
                          Required columns: <span className="font-medium">student_id</span>, <span className="font-medium">semester</span>, <span className="font-medium">year</span>, <span className="font-medium">gpa</span> (term GWA, 1.00–5.00), and at least one subject column with its grade. Optional: <span className="font-medium">course</span>.
                        </p>
                        <p>Semester and year must match {gradeRequest.semester} {gradeRequest.year}. Students must be scholars in {gradeRequest.talent_group}.</p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button type="button" variant="outline" size="sm" onClick={() => downloadGradeCsvTemplate(gradeRequest.semester, gradeRequest.year)}>
                            <FileText className="mr-2 h-4 w-4" />
                            Download CSV Template
                          </Button>
                          <span>Template uses {semesterSentence(gradeRequest.semester, gradeRequest.year)}.</span>
                        </div>
                        <pre className="overflow-x-auto rounded bg-slate-50 p-2 text-[11px] text-slate-700">{buildGradeCsvTemplate(gradeRequest.semester, gradeRequest.year).trimEnd()}</pre>
                      </div>
                    </div>
                    <Button
                      onClick={() => void handleImportGrades(gradeRequest)}
                      disabled={!selectedGradeFiles[gradeRequest.id] || importingGradeRequestId === gradeRequest.id}
                      className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                    >
                      <Upload className="mr-2 h-4 w-4" />
                      {importingGradeRequestId === gradeRequest.id ? 'Importing...' : 'Import grades'}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </section>
        )}
        {(isAdminLikeRole(role) || role === 'director') && (
          <section ref={promotionsSectionRef} className="space-y-3" aria-label="Trainee promotion scholarships">
            <h3 className="text-sm font-semibold text-[#1A1A1A]">Trainee promotions</h3>
            {promotionBatches.length === 0 ? (
              <p className="rounded-md border border-dashed border-[#e0e0e0] p-4 text-center text-sm text-[#6c757d]">No promotion scholarships to review for this group.</p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-[#e0e0e0] bg-white">
                <table className="w-full text-left text-sm" aria-label="Trainee promotion batches">
                  <thead className="bg-[#F8F9FA] text-xs text-[#6c757d]">
                    <tr>
                      <th className="px-3 py-2 font-medium">Batch</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e0e0e0]">
                  {promotionBatches.map((batch) => (
                    <tr key={`${batch.semester}-${batch.year}`}>
                      <td className="p-2 align-top">
                        <details
                          open={openPromotionBatchKey === `${batch.semester}-${batch.year}`}
                          onToggle={(event) => {
                            const isOpen = (event.currentTarget as HTMLDetailsElement).open;
                            setOpenPromotionBatchKey(isOpen ? `${batch.semester}-${batch.year}` : null);
                          }}
                          className="group rounded-lg border border-[#e0e0e0] bg-white"
                        >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1A1A1A]">{formatBatchLabel(batch.semester, batch.year)}</p>
                    <p className="mt-1 text-xs text-[#6c757d]">{batch.items.length} trainee{batch.items.length === 1 ? '' : 's'}</p>
                  </div>
                  <ChevronDown className="h-4 w-4 shrink-0 text-[#6c757d] transition-transform group-open:rotate-180" />
                </summary>
                <div className="overflow-x-auto border-t border-[#e0e0e0]">
                  <div className="p-3">
                    <ProcessedProgress
                      processed={batch.items.filter((promotion) => promotion.contract != null).length}
                      total={batch.items.length}
                      label="Trainee promotions processed"
                      ariaLabel={`Trainee promotions processed for ${formatBatchLabel(batch.semester, batch.year)}`}
                    />
                  </div>
                  <table className="w-full min-w-[720px] text-left text-sm" aria-label={`Trainee promotions ${formatBatchLabel(batch.semester, batch.year)}`}>

                    <thead className="bg-[#F8F9FA] text-xs text-[#6c757d]">
                      <tr>
                        <th className="px-3 py-2">Name</th>
                        <th className="px-3 py-2">Student ID</th>
                        <th className="px-3 py-2">Renewal status</th>
                        <th className="px-3 py-2">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e0e0e0]">
                      {batch.items.map((promotion) => {
                        const contractSigned = promotion.contract?.status === 'completed';
                        return (
                          <tr key={promotion.id}>
                            <td className="px-3 py-2 font-medium">{promotion.user?.name ?? 'Scholar'}</td>
                            <td className="px-3 py-2">{promotion.user?.student_id || '—'}</td>
                            <td className="px-3 py-2 text-xs">
                              {(() => {
                                if (!promotion.contract) return 'Pending';
                                const statusLabel = contractStatusLabel(promotion.contract);
                                if (statusLabel === 'Ready for evaluation') return 'Pending';
                                return statusLabel;
                              })()}
                            </td>
                            <td className="px-3 py-2">
                              <Button
                                size="sm"
                                variant={contractSigned || role !== 'ssfgo' ? 'outline' : 'default'}
                                className={contractSigned || role !== 'ssfgo' ? '' : 'bg-[#7A1E1E] hover:bg-[#6A1919]'}
                                onClick={() => openPromotionDrawer(promotion)}
                              >
                                {contractSigned || role !== 'ssfgo' ? 'Details' : 'Contract & Accept'}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                        </details>
                      </td>
                    </tr>
                  ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        {(isAdminLikeRole(role) || role === 'director') && (
          <section ref={renewalSectionRef} className="space-y-3" aria-label="Scholarship Renewal Reports">
            <div>
              <h3 className="text-sm font-semibold text-[#1A1A1A]">Scholarship Renewal Reports</h3>
              <p className="mt-1 text-xs text-[#6c757d]">Scholars must meet the 75% attendance minimum across engagements and rehearsals. Only scholars who pass both the grade and performance checks can be evaluated.</p>
            </div>
            {termFolders.length === 0 ? (
              <p className="rounded-md border border-dashed border-[#e0e0e0] p-4 text-center text-sm text-[#6c757d]">No grade requests yet for this group.</p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-[#e0e0e0] bg-white">
                <div className="bg-[#F8F9FA] px-3 py-2 text-xs text-[#6c757d]">Batch</div>
                <div className="divide-y divide-[#e0e0e0]">
            {termFolders.map((folder) => {
              const folderProcessed = folder.rows.filter((row) => row.contract != null).length;
              const folderRows = folder.rows.filter((row) => (
                renewalStatusFilter === 'all' || getRenewalStatus(row) === renewalStatusFilter
              ));
              return (
                <details
                  key={`${folder.semester}-${folder.year}`}
                  open={openRenewalBatchKey === `${folder.semester}-${folder.year}`}
                  onToggle={(event) => {
                    const isOpen = (event.currentTarget as HTMLDetailsElement).open;
                    setOpenRenewalBatchKey(isOpen ? `${folder.semester}-${folder.year}` : null);
                  }}
                  className="group m-2 rounded-lg border border-[#e0e0e0] bg-white"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1A1A1A]">{formatBatchLabel(folder.semester, folder.year)}</p>
                      <p className="mt-1 text-xs text-[#6c757d]">
                        {folder.rows.length} scholar{folder.rows.length === 1 ? '' : 's'} · Eligible {folder.counts.both_passed} · Conditional {folder.counts.grade_failed + folder.counts.performance_failed} · Not eligible {folder.counts.both_failed} · Pending {folder.counts.pending}
                      </p>
                      <p className="mt-1 text-xs text-[#6c757d]">
                        Evaluation Term: {formatBatchLabel(folder.semester, folder.year)} · Incoming Renewal Semester: {(() => { const next = incomingRenewalTerm(folder.semester, folder.year); return next ? formatBatchLabel(next.semester, next.year) : 'Not renewable'; })()}
                      </p>
                    </div>
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#6c757d] transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="space-y-4 border-t border-[#e0e0e0] p-3">
                    {role === 'ssfgo' && (() => {
                      const report = reports.find((item) => (
                        item.talent_group === activeGroupSlug
                        && item.semester === folder.semester
                        && Number(item.year) === folder.year
                      ));
                      if (!report) return null;
                      const passedResults = report.results.filter((result) => result.evaluation_result === 'passed');
                      const passedIds = passedResults.map((result) => Number(result.scholar_id));
                      const gradeRequest = gradeRequests.find((item) => (
                        item.talent_group === report.talent_group
                        && item.semester === report.semester
                        && Number(item.year) === Number(report.year)
                      ));
                      const savedSummerIds = (gradeRequest?.summer_scholar_ids ?? [])
                        .map(Number)
                        .filter((id) => passedIds.includes(id));
                      const isSecondSemester = folder.semester === '2nd';
                      const selectedSummerIds = isSecondSemester ? (summerSelections[report.id] ?? savedSummerIds) : [];
                      const canApprove = report.status === 'confirmed';
                      return (
                        <div className="space-y-3 rounded-lg border border-[#e0e0e0] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-[#1A1A1A]">Final approval</p>
                              <p className="text-xs text-[#6c757d]">
                                {report.status === 'approved'
                                  ? `Approved${report.approver?.name ? ` by ${report.approver.name}` : ''}`
                                  : report.status === 'confirmed'
                                    ? 'Ready for SSFGO approval'
                                    : 'Waiting for the Cultural Arts Head to acknowledge this report'}
                              </p>
                            </div>
                            {report.status !== 'approved' && (
                              <Button
                                size="sm"
                                className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                                disabled={!canApprove || approvingReportId === report.id}
                                onClick={() => void handleApproveRenewalReport(report, selectedSummerIds)}
                              >
                                {approvingReportId === report.id ? 'Approving...' : 'Approve renewal'}
                              </Button>
                            )}
                          </div>
                          {isSecondSemester && (
                            <fieldset className="space-y-2">
                              <legend className="text-sm font-medium text-[#1A1A1A]">Summer Scholarship (Summer {folder.year})</legend>
                              <p className="text-xs text-[#6c757d]">Only scholars who take Summer classes need this. Checked scholars are pre-filled from the Director's selection.</p>
                              {passedResults.length === 0 ? (
                                <p className="text-xs text-[#6c757d]">No passed scholars in this report.</p>
                              ) : passedResults.map((result) => {
                                const scholarId = Number(result.scholar_id);
                                return (
                                  <label key={scholarId} className="flex items-center gap-2 text-sm">
                                    <input
                                      type="checkbox"
                                      checked={selectedSummerIds.includes(scholarId)}
                                      disabled={!canApprove}
                                      onChange={() => setSummerSelections((current) => {
                                        const base = current[report.id] ?? savedSummerIds;
                                        return {
                                          ...current,
                                          [report.id]: base.includes(scholarId)
                                            ? base.filter((id) => id !== scholarId)
                                            : [...base, scholarId],
                                        };
                                      })}
                                    />
                                    {result.name}
                                  </label>
                                );
                              })}
                            </fieldset>
                          )}
                        </div>
                      );
                    })()}
                    <ProcessedProgress
                      processed={folderProcessed}
                      total={folder.rows.length}
                      label="Renewal scholars processed"
                      ariaLabel={`Renewal scholars processed for ${formatBatchLabel(folder.semester, folder.year)}`}
                    />
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Filter scholars by renewal status">
                      {([
                          { value: 'all', label: 'All', count: folder.rows.length },
                          { value: 'eligible', label: 'Eligible', count: folder.counts.both_passed },
                          { value: 'conditional', label: 'Conditional', count: folder.counts.grade_failed + folder.counts.performance_failed },
                          { value: 'not_eligible', label: 'Not Eligible', count: folder.counts.both_failed },
                          { value: 'pending', label: 'Pending', count: folder.counts.pending },
                        ] as const).map((filterOption) => {
                          const isActive = renewalStatusFilter === filterOption.value;
                          return (
                            <Button
                              key={filterOption.value}
                              size="sm"
                              variant={isActive ? 'default' : 'outline'}
                              aria-pressed={isActive}
                              onClick={() => setRenewalStatusFilter(filterOption.value)}
                              className={isActive ? 'bg-[#7A1E1E] hover:bg-[#6A1919]' : ''}
                            >
                              {filterOption.label} ({filterOption.count})
                            </Button>
                          );
                        })}
                    </div>
                    <div className="overflow-x-auto rounded border border-[#e0e0e0]">
                      <table className="w-full min-w-[960px] text-left text-sm">
                        <thead className="bg-[#F8F9FA] text-xs text-[#6c757d]">
                          <tr>
                            <th className="px-3 py-2">Scholar</th>
                            <th className="px-3 py-2">Grade status</th>
                            <th className="px-3 py-2">Performance status</th>
                            <th className="px-3 py-2">Renewal status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e0e0e0]">
                          {folderRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-3 py-4 text-center text-[#6c757d]">
                                {folder.rows.length === 0 ? 'No active scholars in this talent group.' : 'No scholars in this group.'}
                              </td>
                            </tr>
                          ) : folderRows.map((row) => (
                            <tr key={row.userId}>
                              <td className="px-3 py-2 font-medium">{row.name}</td>
                              <td className="px-3 py-2">
                                {(() => {
                                  const gradeStatus = row.gradeEligibility?.status;
                                  const isPending = gradeStatus == null || gradeStatus === 'missing' || gradeStatus === 'waiting';
                                  const gradePassed = gradeStatus === 'eligible';
                                  return (
                                    <span className={
                                      isPending
                                        ? 'font-medium text-amber-700'
                                        : gradePassed
                                          ? 'font-medium text-green-700'
                                          : 'font-medium text-red-600'
                                    }>
                                      {isPending ? 'Pending' : gradePassed ? 'Passed' : 'Below Requirement'}
                                    </span>
                                  );
                                })()}
                                <span className="block text-xs text-[#6c757d]">GWA {row.gpa == null ? '—' : Number(row.gpa).toFixed(2)}</span>
                                {row.gradeEligibility?.reason && <span className="block text-xs text-[#6c757d]">{normalizeGwaText(row.gradeEligibility.reason)}</span>}
                              </td>
                              <td className="px-3 py-2">
                                <span className={`font-medium ${
                                  row.attendance?.rate == null
                                    ? 'text-amber-700'
                                    : row.attendance.met
                                      ? 'text-green-700'
                                      : 'text-red-600'
                                }`}>
                                  {row.attendance?.rate == null ? 'Pending' : row.attendance.met ? 'Passed' : 'Below Requirement'}
                                </span>
                                {row.attendance?.rate != null ? (
                                  <span className="block text-xs text-[#6c757d]">
                                    {Number(row.attendance.rate).toFixed(1)}% ({row.attendance.attended}/{row.attendance.counted} sessions)
                                  </span>
                                ) : row.attendance ? (
                                  <span className="block text-xs text-[#6c757d]">No attendance recorded</span>
                                ) : (
                                  <span className="block text-xs text-[#6c757d]">No record yet</span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-xs">
                                {(() => {
                                  if (!row.contract) {
                                    return row.renewalStatus === 'not_eligible'
                                      ? <span className="font-medium text-red-600">Cannot be renewed</span>
                                      : 'Pending';
                                  }
                                  const statusLabel = contractStatusLabel(row.contract);
                                  if (statusLabel === 'Ready for evaluation') return 'Pending';
                                  return statusLabel;
                                })()}
                              </td>
                              <td className="px-3 py-2">
                                <Button size="sm" variant="outline" onClick={() => openScholarDrawer(row, folder.semester, folder.year)}>
                                  Details
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </details>
              );
            })}
                </div>
              </div>
            )}
          </section>
        )}
        {role === 'director' && !termGradesComplete && (
          <section ref={gradeRequestsSectionRef} className="space-y-3 border-b border-[#e0e0e0] pb-4" aria-label="Select term and manage scholarship evaluations">
            <div>
              <h3 className="text-sm font-semibold text-[#1A1A1A]">Academic term</h3>
              <p className="mt-1 text-xs text-[#6c757d]">{isDirector ? 'Select the term, request grades, then review each scholar\'s eligibility result below. Schedule scholars here, then evaluate them from their details below.' : 'Open a semester folder to review each scholar\'s grade result, performance result, and evaluation group.'}</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                {isDirector && (<>
              <div className="w-full space-y-2 sm:w-44">
                <label className="text-sm font-medium" htmlFor="grade-request-incoming-semester">Incoming renewal semester</label>
                <Select value={incomingSemesterKey} onValueChange={(value) => setIncomingTerm(value, incomingTerm?.year ?? requestYear)}>
                  <SelectTrigger id="grade-request-incoming-semester"><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1st">1st</SelectItem>
                    <SelectItem value="2nd">2nd</SelectItem>
                    <SelectItem value="summer">Summer (optional)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="w-full space-y-2 sm:w-32">
                <label className="text-sm font-medium" htmlFor="grade-request-incoming-year">Incoming year</label>
                <Input
                  id="grade-request-incoming-year"
                  type="number"
                  min="2000"
                  max="2100"
                  value={incomingTerm?.year ?? requestYear}
                  disabled={!incomingTerm}
                  onChange={(event) => incomingTerm && setIncomingTerm(incomingSemesterKey, Number(event.target.value))}
                />
              </div>
              <div className="w-full space-y-2 sm:w-44">
                <label className="text-sm font-medium" htmlFor="grade-request-required-term">Required grades term</label>
                <Input id="grade-request-required-term" value={semesterSentence(requestSemester, requestYear)} disabled readOnly />
              </div>
              </>)}
                {isDirector && (
                <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  variant="outline"
                  onClick={() => void handleRequestGrades()}
                  disabled={isRequestingGrades || isLoading || scholarIdsToRequest.length === 0 || !incomingTerm}
                >
                  {isRequestingGrades ? 'Requesting...' : 'Request grades from SSFGO'}
                </Button>
              </div>
                )}
            </div>
              {isDirector && incomingTerm && (
                <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
                  Note: To renew scholars for <strong>{semesterSentence(incomingTerm.semester, incomingTerm.year)}</strong>, you must request and upload grades from <strong>{semesterSentence(requestSemester, requestYear)}</strong>.
                </p>
              )}
              {isDirector && (
            <section className="space-y-2" aria-label="Select scholars to request grades for">
              <h4 className="text-xs font-semibold text-[#1A1A1A]">Scholars to request grades for</h4>
              {(pickableScholars.length > 0 || visibleScholars.length > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {pickableScholars.length > 0 && (
                    <SearchField
                      value={scholarSearch}
                      onChange={setScholarSearch}
                      placeholder="Search scholars by name..."
                      ariaLabel="Search scholars"
                    />
                  )}
                  {visibleScholars.length > 0 && !isSummerMode && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="ml-auto"
                      onClick={() => setSelectedScholarIds((current) => (
                        allVisibleSelected
                          ? current.filter((id) => !visibleScholarIds.includes(id))
                          : Array.from(new Set([...current, ...visibleScholarIds]))
                      ))}
                    >
                      {allVisibleSelected ? 'Clear selection' : 'Select all'}
                    </Button>
                  )}
                </div>
              )}
              {pickableScholars.length === 0 ? (
                <p className="text-xs text-[#6c757d]">{activeScholars.length === 0 ? 'No active scholars in this talent group.' : 'All active scholars are already included in this term\'s request.'}</p>
              ) : visibleScholars.length === 0 ? (
                <p className="text-xs text-[#6c757d]">No scholars match "{scholarSearch.trim()}".</p>
              ) : (
                <ul className="grid rounded-md border border-[#e0e0e0] bg-white sm:grid-cols-2">
                  {visibleScholars.map((scholar) => {
                    const userId = Number(scholar.user_id ?? scholar.id);
                    const label = scholar.name ?? scholar.user?.name ?? 'Scholar';
                    return (
                      <li key={userId} className="border-b border-[#e0e0e0] last:border-b-0 sm:odd:border-r">
                        <label className="!mb-0 !flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                          <input
                            type="checkbox"
                            className="!m-0 !h-4 !w-4 !min-h-0 !min-w-0 !shrink-0 !p-0 !border-0 !appearance-auto"
                            checked={scholarIdsToRequest.includes(userId)}
                            onChange={() => toggleScholarSelection(userId)}
                          />
                          <span className="text-[#1A1A1A]">{label}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
              )}
            {!isDirector && (
              <section className="space-y-2" aria-label="Semester folders">
                <h4 className="text-xs font-semibold text-[#1A1A1A]">Semesters</h4>
                {termFolders.length === 0 ? (
                  <p className="text-xs text-[#6c757d]">No grade requests yet.</p>
                ) : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {termFolders.map((folder) => {
                      const isSelected = folder.semester === requestSemester && folder.year === requestYear;
                      return (
                        <li key={`${folder.semester}-${folder.year}`}>
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setTerm({ semester: folder.semester, year: folder.year })}
                            className={`w-full rounded-md border p-3 text-left ${isSelected ? 'border-[#7A1E1E] bg-[#FBF5F5]' : 'border-[#e0e0e0] bg-white hover:bg-[#F8F9FA]'}`}
                          >
                            <p className="text-sm font-medium text-[#1A1A1A]">{formatBatchLabel(folder.semester, folder.year)}</p>
                            <p className="mt-1 text-xs text-[#6c757d]">
                              {folder.rows.length} scholar{folder.rows.length === 1 ? '' : 's'} · Both passed {folder.counts.both_passed} · Grade failed {folder.counts.grade_failed} · Performance failed {folder.counts.performance_failed} · Both failed {folder.counts.both_failed} · Pending {folder.counts.pending}
                            </p>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
          </section>
        )}

        {role !== 'director' && role !== 'ssfgo' && !isLoading && pendingGroups.length > 0 && (
          <section className="space-y-3 pb-4" aria-label="Pending renewal groups">
            <h3 className="text-sm font-semibold text-[#1A1A1A]">Pending renewals</h3>
            <div className="space-y-2">
              {pendingGroups.map((gradeRequest) => (
                <div key={`pending-${gradeRequest.id}`} className="flex flex-col gap-2 rounded-md border border-[#e0e0e0] p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium text-[#1A1A1A]">{gradeRequest.talent_group} · {gradeRequest.semester} {gradeRequest.year}</p>
                    <p className="mt-1 text-xs text-[#6c757d]">
                      Requested {new Date(gradeRequest.requested_at).toLocaleString()}
                    </p>
                  </div>
                  <Badge className={gradeRequest.status === 'fulfilled' ? 'bg-blue-700' : 'bg-amber-600'}>
                    {gradeRequest.status === 'fulfilled' ? 'Awaiting director report' : 'Awaiting grades'}
                  </Badge>
                </div>
              ))}
            </div>
          </section>
        )}
      </CardContent>
      <ScholarshipDetailDrawer
        role={role}
        target={drawerTarget}
        batchLabel={drawerTarget ? formatBatchLabel(drawerTarget.semester, drawerTarget.year) : ''}
        tab={drawerTab}
        onTabChange={setDrawerTab}
        onClose={() => setDrawerSelection(null)}
        onChanged={() => void loadPanelData()}
        onScheduleContract={(contract) => {
          setDrawerSelection(null);
          setScheduleContract(contract);
        }}
        onScheduleScholar={(userId, semester, year) => {
          setDrawerSelection(null);
          setScheduleContract(null);
          setScheduleScholarTarget({ userId, semester, year });
        }}
        onEvaluate={(userId) => {
          setDrawerSelection(null);
          onEvaluateScholar?.(userId);
        }}
        onAcceptPromotion={(promotion) => void handleApprovePromotion(promotion)}
        approvingPromotion={drawerTarget?.promotion != null && approvingPromotionId === drawerTarget.promotion.id}
      />
      <ScholarRenewalScheduleDialog
        contract={scheduleContract}
        scholarTarget={scheduleScholarTarget}
        open={scheduleContract !== null || scheduleScholarTarget !== null}
        onOpenChange={(open) => { if (!open) { setScheduleContract(null); setScheduleScholarTarget(null); } }}
        onSaved={() => void loadPanelData()}
      />
    </Card>
  );
}
