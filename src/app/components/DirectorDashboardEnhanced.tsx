import { useState, useEffect, type Dispatch, type SetStateAction } from 'react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Tabs, TabsContent } from './ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Checkbox } from './ui/checkbox';
import { Progress } from './ui/progress';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Separator } from './ui/separator';
import { ScrollArea } from './ui/scroll-area';
import { Alert, AlertDescription } from './ui/alert';
import { toast } from 'sonner';
import { 
  LogOut, 
  Users, 
  CheckCircle,
  XCircle,
  Calendar,
  CalendarPlus,
  GraduationCap,
  Send,
  FileText,
  User,
  Phone,
  Music,
  Edit,
  Trash2,
  Package,
  AlertCircle,
  Trophy,
  X,
  Shirt,
  Star,
  Download,
  Award,
} from './ui/icons';
import { User as UserType, Application } from '../App';
import { getTalentGroupName } from './ui/unc-colors';
import { DirectorHeader } from './DirectorHeader';
import { DocumentsDashboard } from './DocumentsDashboardTabs';
import { ProductLifecycleControls } from './ProductLifecycleControls';
import { UniformPieceList } from './UniformPieceList';
import { CompleteReturnDialog } from './CompleteReturnDialog';
import { EvaluationFormDialog } from './EvaluationFormDialog';
import { ChapterEvaluationDialog } from './ChapterEvaluationDialog';
import { DirectorEngagementRehearsalView } from './DirectorEngagementRehearsalView';
import { TOTAL_TRAINING_CHAPTERS } from './chapterRubrics';
// ── Accessibility components (WCAG 2.1 AA / ISO 9241 / ISO 25010) ──────────────
import { SkipToContent } from './accessibility';
import { ApplicationDetailsDialog } from './ApplicationDetailsDialog';
import { DirectorRecruitmentTab } from './DirectorRecruitmentTab';
import { DirectorTrainingTab } from './DirectorTrainingTab';
import { DirectorMemberProfileTab } from './DirectorMemberProfileTab';
import { DirectorScholarshipTab } from './DirectorScholarshipTab';
import { ScholarRenewalFooter, useScholarRenewalContract } from './ScholarRenewalActions';
import { ScholarGradeHistory } from './ScholarGradeHistory';
import { TraineeDetailsDialog } from './TraineeDetailsDialog';
import type { Evaluation } from './types';
import trainingClient from '../../api/trainingClient';
import { applicationClient, ApplicationResponse } from '../../api/applicationClient';
import engagementService from '../services/engagementService';
import announcementService from '../services/announcementService';
import { api } from '../services/api';
import { getScholarMemberStatus } from '../utils/status';
import {
  DEFAULT_TALENT_KEY,
  SECTION_A_CRITERIA,
  SECTION_B_CRITERIA,
  SECTION_C_CRITERIA,
  normalizeTalentKey,
} from '../constants/evaluationCriteria';
import {
  calculateEvaluationScores,
  calculateSectionAverage,
  calculateSectionTotal,
  getScholarshipPercentage,
  getOverallTalentScholarRating,
} from '../utils/evaluationScoring';
import { formatTrainingDate, generateTrainingDateKeys, getLocalDateKey } from '../utils/trainingDates';
import { calculateTraineeAttendanceStats as calculateTrainingAttendanceStats } from '../utils/trainingAttendance';
import { isChapterEvaluationPassed, resolveBackendTraineeId as findBackendTraineeId, resolveTraineeIdFromUserId as findBackendTraineeIdFromUserId } from '../utils/trainingEvaluation';
import { calculateAgeFromBirthdate, formatProfileDate } from '../utils/profileDates';
import { normalizePersonName } from '../utils/nameNormalization';

interface DirectorDashboardProps {
  user: UserType;
  onLogout: () => void;
  applications: Application[];
  evaluations: Evaluation[];
  setEvaluations: Dispatch<SetStateAction<Evaluation[]>>;
  onUpdateUser?: (userId: string, updates: Partial<UserType>) => void;
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  onViewChange?: (view: 'overview' | 'applications' | 'training' | 'engagement' | 'roster' | 'documents' | 'settings', tab?: 'account' | 'security' | 'administration' | 'logout') => void;
  initialSection?: 'recruitment' | 'training' | 'member-profile' | 'scholarship' | 'engagement' | 'documents';
  initialEngagementModule?: 'engagements' | 'rehearsals';
  initialEngagementMode?: 'list' | 'calendar';
  initialEngagementDate?: string;
  onCompleteInventoryReturn?: (
    itemId: string,
    pieces?: Array<{ id: number; condition: 'excellent' | 'good' | 'fair' | 'needs_repair' | 'damaged' }>,
  ) => Promise<{ status?: string } | void> | { status?: string } | void;
  onCancelInventoryReturn?: (itemId: string) => Promise<void> | void;
  onUpdateProductLifecycle?: (itemId: string, payload: any) => Promise<void>;
  inventoryItems?: any[];
  onAddInventoryItem?: (item: any) => Promise<void> | void;
  onUpdateInventoryItem?: (itemId: string, updates: any) => Promise<void> | void;
  onAssignAccessory?: (itemId: string, userId: string, quantity: number) => Promise<void> | void;
  onRefreshInventoryItems?: () => Promise<void>;
}

interface InterviewSchedule {
  id: string;
  applicationId: string;
  applicantName: string;
  applicantEmail: string;
  date: string;
  time: string;
  venue: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  notes?: string;
  googleCalendarEventId?: string;
}



interface AttendanceRecord {
  date: string;
  attendees: { [userId: string]: boolean | 'present' | 'excused' | 'absent' | 'unmarked' | { status: boolean; timestamp?: string } };
  markedAt?: Record<string, string>;
  noPractice?: boolean;
}

type ConfirmationAction =
  | { kind: 'instrument-condition'; value: 'good' | 'bad' }
  | { kind: 'uniform-reassign' }
  | { kind: 'instrument-reassign' }
  | { kind: 'instrument-return-complete' }
  | { kind: 'uniform-return-cancel' }
  | { kind: 'instrument-return-cancel' }
  | { kind: 'member-status'; scholarId: string; status: 'active' | 'inactive' | 'graduated' }
  | null;

export type { Evaluation };

const MAX_EVALUATION_ATTEMPTS = 3;
const MAX_SCHOLAR_RENEWAL_ATTEMPTS = 3;
const MARCHING_BAND_INSTRUMENT_OPTIONS = [
  'Clarinet',
  'Flute',
  'Trumpet',
  'Alto Sax',
  'Tenor Sax',
  'French Horn',
  'Sousaphone',
  'Percussion',
  'Trombone',
  'Baritone',
];

interface EngagementRequest {
  id: string;
  occurrenceDate?: string;
  eventName: string;
  date: Date;
  time: string;
  venue: string;
  description: string;
  type?: 'performance' | 'rehearsal' | 'workshop' | 'competition';
  status: 'pending' | 'accepted' | 'completed' | 'rejected' | 'pending_admin_approval' | 'pending_director_approval' | 'scheduled';
  attendanceRecords?: AttendanceRecord[];
  attachment?: string; // Optional attachment for formality documents
}

interface LatestUpdate {
  id: string;
  category: string;
  date: string;
  icon: string;
  title: string;
  description: string;
  talentGroup: string;
  createdBy: string;
  createdAt: Date;
}

const createSectionScores = (count: number): Record<string, number> =>
  Object.fromEntries(
    Array.from({ length: count }, (_, idx) => [`criterion${idx + 1}`, 0])
  ) as Record<string, number>;

const createBlankEvaluationForm = (talentGroup?: string | null) => {
  const talentKey = normalizeTalentKey(talentGroup || DEFAULT_TALENT_KEY);
  const sectionALength = (SECTION_A_CRITERIA[talentKey] || SECTION_A_CRITERIA[DEFAULT_TALENT_KEY]).length;
  const sectionBLength = (SECTION_B_CRITERIA[talentKey] || SECTION_B_CRITERIA[DEFAULT_TALENT_KEY]).length;
  const sectionCLength = (SECTION_C_CRITERIA[talentKey] || SECTION_C_CRITERIA[DEFAULT_TALENT_KEY]).length;

  return {
    scholarName: '',
    talentUnit: '',
    ratingPeriod: '',
    sectionA: createSectionScores(sectionALength),
    sectionB: createSectionScores(sectionBLength),
    sectionC: createSectionScores(sectionCLength),
    strengths: '',
    improvements: '',
    recommendForRenewal: undefined as boolean | undefined,
    finalRecommendation: undefined as 'accepted' | 'accepted_probation' | 'waitlisted' | 'not_qualified' | undefined,
    scholarshipPercentage: undefined as number | undefined,
    ratedBy: '',
    ratedDate: '',
    discussionDate: '',
    scholarSignatureDate: '',
  };
};

export function DirectorDashboardEnhanced({ 
  user, 
  onLogout, 
  applications, 
  evaluations: propEvaluations,
  setEvaluations: setPropEvaluations,
  onUpdateUser,
  unreadNotifications = 0,
  onNotificationsClick,
  onViewChange,
  initialSection,
  initialEngagementModule,
  initialEngagementMode,
  initialEngagementDate,
  onCompleteInventoryReturn,
  onCancelInventoryReturn,
  onUpdateProductLifecycle,
  inventoryItems = [],
  onAddInventoryItem,
  onUpdateInventoryItem,
  onAssignAccessory,
  onRefreshInventoryItems
}: DirectorDashboardProps) {
  const rawApiUrl = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
  const backendOrigin = rawApiUrl.replace(/\/api\/v1$/i, '');
  const toAbsoluteBackendUrl = (value?: string | null): string | undefined => {
    const raw = String(value || '').trim();
    if (!raw) return undefined;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith('/')) return `${backendOrigin}${raw}`;
    return `${backendOrigin}/${raw}`;
  };
  const getScholarPhotoSrc = (scholar?: Partial<UserType> | null): string => {
    const rawUrl = (scholar as any)?.profilePhotoUrl ?? (scholar as any)?.profile_photo_url;
    return toAbsoluteBackendUrl(rawUrl) || '';
  };

  const [currentView, setCurrentView] = useState<'recruitment' | 'training' | 'member-profile' | 'scholarship' | 'engagement' | 'documents'>(initialSection ?? 'recruitment');
  const [inventoryTab, setInventoryTab] = useState<'uniforms' | 'instruments' | 'accessories' | 'returns'>('uniforms');
  const [showApplicationDialog, setShowApplicationDialog] = useState(false);
  const [showInterviewDialog, setShowInterviewDialog] = useState(false);
  const [selectedApplication, setSelectedApplication] = useState<Application | null>(null);
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [visitedViews, setVisitedViews] = useState<Record<'scholarship' | 'engagement' | 'documents', boolean>>({
    scholarship: initialSection === 'scholarship',
    engagement: initialSection === 'engagement',
    documents: initialSection === 'documents',
  });
  
  // Applications state for API fetching
  const [fetchedApplications, setFetchedApplications] = useState<ApplicationResponse[]>([]);
  const [, setApplicationsLoading] = useState(false);
  
  const [interviewSchedules, setInterviewSchedules] = useState<InterviewSchedule[]>([]);

  const [interviewForm, setInterviewForm] = useState({
    date: '',
    time: '',
    venue: 'Music Building Room 201',
    notes: ''
  });

  // Training module state
  const [selectedTrainee, setSelectedTrainee] = useState<UserType | null>(null);
  const [selectedScholar, setSelectedScholar] = useState<UserType | null>(null);
  const [selectedScholarProfileLoading, setSelectedScholarProfileLoading] = useState(false);
  const [isDashboardLoading, setIsDashboardLoading] = useState(true);
  const [loadedTrainingData, setLoadedTrainingData] = useState(false);
  const [loadedAcademicData, setLoadedAcademicData] = useState(false);
  const [loadedEngagementData, setLoadedEngagementData] = useState(false);
  const [loadedLatestUpdates, setLoadedLatestUpdates] = useState(false);
  const [scholarProfileApplicationsByUserId, setScholarProfileApplicationsByUserId] = useState<Record<string, ApplicationResponse>>({});
  const [selectedTraineePerformance, setSelectedTraineePerformance] = useState<UserType | null>(null);
  const [showTraineeDialog, setShowTraineeDialog] = useState(false);
  const [showScholarDialog, setShowScholarDialog] = useState(false);
  const [showEvaluationDialog, setShowEvaluationDialog] = useState(false);
  const [renewalRefreshKey, setRenewalRefreshKey] = useState(0);
  const [scholarEvaluationFocus, setScholarEvaluationFocus] = useState<{ userId: number; nonce: number; term?: { semester: string; year: number } } | null>(null);

  // Clear the calendar focus once the user leaves the Scholarship tab, so reopening it doesn't reopen the drawer.
  useEffect(() => {
    if (currentView !== 'scholarship') setScholarEvaluationFocus(null);
  }, [currentView]);
  const [showTraineePerformanceDialog, setShowTraineePerformanceDialog] = useState(false);
  const [showReassignmentConfirmation, setShowReassignmentConfirmation] = useState(false);
  const [reassignmentData, setReassignmentData] = useState<{ traineeId: string; traineeBackendId: number | null; type: 'instrument' | 'voice'; newValue: string; oldValue: string } | null>(null);
  const [showAddDateDialog, setShowAddDateDialog] = useState(false);
  const [showSummaryReportDialog, setShowSummaryReportDialog] = useState(false);
  const [newAttendanceDate, setNewAttendanceDate] = useState('');
  const [deletingAttendanceDate, setDeletingAttendanceDate] = useState<string | null>(null);
  // Evaluators have no home group, so attendance actions must name one.
  const [attendanceGroup, setAttendanceGroup] = useState<string>(
    () => user.talentGroup || user.talent_groups?.[0] || '',
  );
  const isEvaluatorAttendance = user.role === 'evaluator';
  const attendanceGroupParam = isEvaluatorAttendance ? attendanceGroup : undefined;
  const [selectedDatesToAdd, setSelectedDatesToAdd] = useState<string[]>([]);
  const [selectedTrainingAttendanceDate, setSelectedTrainingAttendanceDate] = useState(getLocalDateKey());
  const [dateGenerationForm, setDateGenerationForm] = useState({
    startDate: '',
    endDate: '',
    frequency: 'weekly' as 'weekly' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday',
    trainingDays: [] as string[]
  });
  const [showAssignInstrumentDialog, setShowAssignInstrumentDialog] = useState(false);
  const [showAssignAccessoryDialog, setShowAssignAccessoryDialog] = useState(false);
  const [showViewUniformDialog, setShowViewUniformDialog] = useState(false);
  const [showViewInstrumentDialog, setShowViewInstrumentDialog] = useState(false);
  const [showViewAccessoryDialog, setShowViewAccessoryDialog] = useState(false);
  const [selectedUniform, setSelectedUniform] = useState<any>(null);
  const [showCompleteReturnDialog, setShowCompleteReturnDialog] = useState(false);
  const [selectedInstrument, setSelectedInstrument] = useState<any>(null);
  const [selectedAccessory, setSelectedAccessory] = useState<any>(null);
  const [accessoryQuantityDraft, setAccessoryQuantityDraft] = useState('');
  const [accessoryAssignmentQuantity, setAccessoryAssignmentQuantity] = useState('1');
  const [assignScholarId, setAssignScholarId] = useState(''); // Track selected scholar for assignment
  const [inventoryActionItemId, setInventoryActionItemId] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<ConfirmationAction>(null);
  const [isProcessingConfirmation, setIsProcessingConfirmation] = useState(false);

  useEffect(() => {
    if (initialSection) {
      setCurrentView(initialSection);
    }
  }, [initialSection]);

  useEffect(() => {
    if (currentView === 'scholarship' || currentView === 'engagement' || currentView === 'documents') {
      setVisitedViews((prev) => (prev[currentView] ? prev : { ...prev, [currentView]: true }));
    }
  }, [currentView]);
  const [, setInventoryUpdateTrigger] = useState(0); // Trigger re-render for inventory updates
  const [showEngagementAttendanceDialog, setShowEngagementAttendanceDialog] = useState(false);
  const [showPerformanceDialog, setShowPerformanceDialog] = useState(false);
  const [showLatestUpdateDialog, setShowLatestUpdateDialog] = useState(false);
  
  // Form submission loading states
  const [isSubmittingUpdate, setIsSubmittingUpdate] = useState(false);
  
  // Attachment preview state
  const [showAttachmentPreview, setShowAttachmentPreview] = useState(false);
  const [selectedAttachment] = useState<{ name: string; type: string; url?: string | null } | null>(null);
  const [, setLoadingPerformanceData] = useState(false);
  const [selectedScholarInventoryItems, setSelectedScholarInventoryItems] = useState<any[]>([]);
  const [selectedScholarInventoryLoadFailed, setSelectedScholarInventoryLoadFailed] = useState(false);
  const [selectedScholarCurrentScholarship, setSelectedScholarCurrentScholarship] = useState(0);
  // Form validation states for Latest Update
  const [updateFormTouched, setUpdateFormTouched] = useState({
    category: false,
    date: false,
    title: false,
    description: false
  });
  const [updateFormErrors, setUpdateFormErrors] = useState({
    category: '',
    date: '',
    title: '',
    description: ''
  });
  
  // Latest Updates State
  const [latestUpdates, setLatestUpdates] = useState<LatestUpdate[]>([]);
  const [latestUpdateForm, setLatestUpdateForm] = useState({
    category: '',
    date: '',
    icon: 'trophy',
    title: '',
    description: ''
  });
  const [showEditUpdateDialog, setShowEditUpdateDialog] = useState(false);
  const [editingUpdate, setEditingUpdate] = useState<LatestUpdate | null>(null);
  
  // Instrument assignment and training chapters
  const [traineeInstruments, setTraineeInstruments] = useState<{[traineeId: string]: string}>({});
  // Voice assignment for Glee Club
  const [traineeVoices, setTraineeVoices] = useState<{[traineeId: string]: string}>({});
  const [traineeChapters, setTraineeChapters] = useState<{[traineeId: string]: {[chapter: number]: boolean}}>({});

  // Chapter evaluation tracking: { traineeId: { chapterNum: { passed: boolean, score: number, date?: Date } } }
  const [chapterEvaluations, setChapterEvaluations] = useState<{
    [traineeId: string]: {
      [chapterNum: number]: {
        passed: boolean;
        score?: number;
        date?: Date;
        notes?: string;
      }
    }
  }>({});

  // Per-chapter evaluation dialog state
  const [showChapterEvalDialog, setShowChapterEvalDialog] = useState(false);
  const [selectedChapterForEval, setSelectedChapterForEval] = useState<{ traineeId: string; chapterNum: number } | null>(null);
  const [, setChapterEvalForm] = useState({
    score: 0,
    notes: '',
    passed: true
  });

  const [selectedScholarForPerformance, setSelectedScholarForPerformance] = useState<UserType | null>(null);
  const scholarRenewal = useScholarRenewalContract(selectedScholarForPerformance?.id);
  const [selectedEngagement, setSelectedEngagement] = useState<EngagementRequest | null>(null);
  
  // Trainee status tracking (in_training or deactivated)
  const [traineeStatuses] = useState<{ [userId: string]: 'in_training' | 'deactivated' }>({});
  const [showDeactivateWarning, setShowDeactivateWarning] = useState(false);
  const [traineeToDeactivate, setTraineeToDeactivate] = useState<UserType | null>(null);
  const [deactivationReason, setDeactivationReason] = useState('');

  // Attendance tracking for training
  const [trainingAttendance, setTrainingAttendance] = useState<AttendanceRecord[]>([]);

  // Use evaluations from props
  const evaluations = propEvaluations;
  const setEvaluations = setPropEvaluations;
  const inferEvaluationType = (evaluation: any): 'chapter' | 'trainee_final' | 'scholar_renewal' => {
    const explicitType = String(
      evaluation?.evaluationType ?? evaluation?.evaluation_type ?? ''
    ).toLowerCase();

    if (explicitType === 'chapter' || explicitType === 'scholar_renewal' || explicitType === 'trainee_final') {
      return explicitType;
    }

    if (evaluation?.chapterNumber || evaluation?.chapter_number) {
      return 'chapter';
    }

    if (typeof evaluation?.recommendForRenewal === 'boolean' || typeof evaluation?.recommend_for_renewal === 'boolean') {
      return 'scholar_renewal';
    }

    return 'trainee_final';
  };

  const inferChapterNumber = (evaluation: any): number | undefined => {
    const explicit = Number(evaluation?.chapterNumber ?? evaluation?.chapter_number ?? 0);
    if (Number.isFinite(explicit) && explicit > 0) {
      return explicit;
    }

    const notes = String(evaluation?.notes ?? '');
    const chapterMatch = notes.match(/\bChapter\s+(\d+)\b/i);
    if (!chapterMatch) return undefined;

    const parsed = Number(chapterMatch[1]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  };

  const getEvaluationAttemptStats = (
    traineeUserId: string,
    evaluationType: 'chapter' | 'trainee_final' | 'scholar_renewal',
    chapterNumber?: number,
    semester?: string,
    academicYear?: string,
  ): { attemptsUsed: number; attemptsRemaining: number; highestRating: number | null } => {
    const scoped = evaluations.filter((row: any) => {
      if (String(row?.traineeId ?? '') !== String(traineeUserId)) {
        return false;
      }

      const rowType = inferEvaluationType(row);
      if (rowType !== evaluationType) {
        return false;
      }

      if (evaluationType === 'chapter') {
        return inferChapterNumber(row) === chapterNumber;
      }

      if (evaluationType === 'scholar_renewal' && semester && academicYear) {
        return String(row?.semester ?? '') === semester
          && String(row?.academicYear ?? row?.academic_year ?? '') === academicYear;
      }

      return true;
    });

    const attemptsUsed = scoped.length;
    const maxAttempts = evaluationType === 'scholar_renewal'
      ? MAX_SCHOLAR_RENEWAL_ATTEMPTS
      : MAX_EVALUATION_ATTEMPTS;
    const attemptsRemaining = Math.max(0, maxAttempts - attemptsUsed);
    const highestRating = scoped.length
      ? scoped.reduce((max, row) => Math.max(max, Number(row?.rating ?? 0)), 0)
      : null;

    return {
      attemptsUsed,
      attemptsRemaining,
      highestRating,
    };
  };

  const getPersistedChapterEvaluation = (traineeId: string, chapterNum: number) => {
    const attempts = evaluations.filter((row: any) =>
      String(row?.traineeId ?? '') === String(traineeId)
      && inferEvaluationType(row) === 'chapter'
      && inferChapterNumber(row) === chapterNum
      && String(row?.status ?? 'submitted').toLowerCase() !== 'draft'
    );
    if (attempts.length === 0) return undefined;

    const passingAttempt = attempts.find((row: any) => isChapterEvaluationPassed(row));
    const selectedAttempt = passingAttempt ?? attempts.reduce((best: any, row: any) =>
      Number(row?.rating ?? 0) > Number(best?.rating ?? 0) ? row : best
    );
    const notes = String(selectedAttempt?.notes ?? '');
    const average = notes.match(/\bAvg:\s*([\d.]+)\s*\/\s*4\b/i);
    const rating = Number(selectedAttempt?.rating ?? 0);

    return {
      passed: Boolean(passingAttempt),
      score: average ? Number(average[1]) : rating / 25,
      notes,
      date: selectedAttempt?.date ? new Date(selectedAttempt.date) : undefined,
    };
  };

  const getEvaluationTimestamp = (evaluation: any): number => {
    const parsed = new Date(
      evaluation?.date ?? evaluation?.evaluation_date ?? evaluation?.evaluationDate ?? evaluation?.created_at ?? 0
    ).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const pickHighestEvaluation = <T extends { rating?: number }>(rows: T[]): T | null => {
    if (!rows.length) return null;

    return [...rows]
      .sort((a, b) => {
        const ratingA = Number(a?.rating ?? 0);
        const ratingB = Number(b?.rating ?? 0);
        if (ratingA !== ratingB) return ratingB - ratingA;

        const dateA = getEvaluationTimestamp(a as any);
        const dateB = getEvaluationTimestamp(b as any);
        if (dateA !== dateB) return dateB - dateA;

        return Number((b as any)?.id ?? 0) - Number((a as any)?.id ?? 0);
      })[0] as T;
  };

  const [evaluationForm, setEvaluationForm] = useState(() => createBlankEvaluationForm(user?.talentGroup));

  // Engagement requests — loaded from API
  const [engagementRequests, setEngagementRequests] = useState<EngagementRequest[]>([]);

  // Assignment forms
  const [instrumentForm, setInstrumentForm] = useState({
    serialNumber: '',
    propertyTag: '',
    isPersonalOwned: false,
    instrumentName: '',
    instrumentType: '',
    condition: 'good' as 'good' | 'bad',
    propertyType: 'unc-property' as 'unc-property' | 'own-property',
    assignedTo: ''
  });

  const [accessoryForm, setAccessoryForm] = useState({
    accessoryName: '',
    accessoryType: '',
    quantity: 1,
    description: ''
  });

  // Scholar assignments and inventory
  const [scholarAssignments, setScholarAssignments] = useState<{[scholarId: string]: {
    uniforms: Array<{item: string; size: string; assignedDate: Date}>;
    instruments: Array<{name: string; serialNumber: string; condition: string; assignedDate: Date}>;
    accessories: Array<{name: string; quantity: number; assignedDate: Date}>;
    status: 'active' | 'inactive' | 'completed' | 'graduated';
  }}>({});

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [scholarSearchTerm, setScholarSearchTerm] = useState('');
  const [traineeSearchTerm, setTraineeSearchTerm] = useState('');

  // Inventory filters
  const [uniformFilters] = useState({
    condition: 'all',
    status: 'all',
    uniformSet: 'all',
    serialType: 'all'
  });
  const [instrumentFilters, setInstrumentFilters] = useState({
    condition: 'all',
    propertyType: 'all',
    status: 'all',
    instrumentType: 'all',
    serialType: 'all'
  });
  const [accessoryFilters, setAccessoryFilters] = useState({
    accessoryType: 'all'
  });

  // Trainee API state
  const [traineesList, setTraineesList] = useState<any[]>([]);
  const [academicRecords, setAcademicRecords] = useState<any[]>([]);
  const [, setRenewalGradeRequests] = useState<any[]>([]);

  const loadRenewalGradeRequests = async () => {
    try {
      const response = await api.get<any>('scholarship/grade-requests');
      setRenewalGradeRequests(Array.isArray(response.data?.data) ? response.data.data : []);
    } catch {
      setRenewalGradeRequests([]);
    }
  };

  useEffect(() => {
    void loadRenewalGradeRequests();
  }, []);

  const refetchAcademicRecords = async () => {
    try {
      const response = await api.get<any>('academic-records');
      setAcademicRecords(Array.isArray(response.data?.data) ? response.data.data : []);
    } catch (err: any) {
      console.error('[DirectorDashboard] Failed to load academic records:', err?.response?.status, err?.message);
      setAcademicRecords([]);
    }
  };

  const refetchEngagementRequests = async () => {
    try {
      const [engagements, rehearsals, attendanceRows] = await Promise.all([
        engagementService.getEngagements(),
        engagementService.getRehearsals(),
        engagementService.getAttendance(),
      ]);
      const combined = [...engagements, ...rehearsals];

      const toSessionDateKey = (value: any): string => {
        const raw = String(value || '').trim();
        if (!raw) return '';
        const parsed = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`);
        if (Number.isNaN(parsed.getTime())) return '';
        const year = parsed.getFullYear();
        const month = `${parsed.getMonth() + 1}`.padStart(2, '0');
        const day = `${parsed.getDate()}`.padStart(2, '0');
        return `${year}-${month}-${day}`;
      };

      const attendanceByOccurrence: Record<string, Record<string, 'present' | 'absent' | 'excused'>> = {};
      (Array.isArray(attendanceRows) ? attendanceRows : []).forEach((row: any) => {
        const dateKey = toSessionDateKey(row?.sessionDate ?? row?.session_date);
        const eventId = row?.engagementId ?? row?.engagement_id;
        const userId = row?.userId ?? row?.user_id ?? row?.user?.id;
        if (!dateKey || eventId == null || userId == null) return;

        const rawStatus = String(row?.status || '').toLowerCase().trim();
        const status: 'present' | 'absent' | 'excused' =
          rawStatus === 'present' || rawStatus === 'excused' ? rawStatus : 'absent';

        const occurrenceKey = `${eventId}:${dateKey}`;
        if (!attendanceByOccurrence[occurrenceKey]) {
          attendanceByOccurrence[occurrenceKey] = {};
        }
        attendanceByOccurrence[occurrenceKey][String(userId)] = status;
      });

      setEngagementRequests(combined.map((e: any) => {
        const backendStatus = String(e.status || 'scheduled');
        const status: EngagementRequest['status'] =
          backendStatus === 'pending_admin_approval' || backendStatus === 'pending_director_approval'
            ? 'pending'
            : backendStatus === 'scheduled'
            ? 'accepted'
            : backendStatus === 'completed'
            ? 'completed'
            : backendStatus === 'rejected'
            ? 'rejected'
            : (backendStatus as EngagementRequest['status']);

        const eventDateKey = toSessionDateKey(e.occurrence_date ?? e.date);
        const eventId = e.series_id ?? e.id;
        const attendees = eventDateKey ? attendanceByOccurrence[`${eventId}:${eventDateKey}`] : undefined;
        const attendanceRecords = attendees
          ? [{ date: eventDateKey, attendees, noPractice: false }]
          : [];

        return {
          id: String(e.id),
          occurrenceDate: eventDateKey,
          eventName: e.event_name ?? e.title ?? '',
          date: new Date(e.date),
          time: e.time ?? '',
          venue: e.venue ?? '',
          description: e.description ?? '',
          type: e.type ?? 'performance',
          status,
          attachment: Array.isArray(e.attachments) && e.attachments.length > 0
            ? (typeof e.attachments[0] === 'string' ? e.attachments[0] : e.attachments[0]?.name)
            : undefined,
          attendanceRecords,
        };
      }));
    } catch (error) {
      console.error('Failed to load event attendance.', error);
    }
  };

  const refetchLatestUpdates = async () => {
    try {
      const rows = await announcementService.getAnnouncements();
      setLatestUpdates(rows.map((a: any) => ({
        id: String(a.id),
        category: a.category,
        date: String(a.date).slice(0, 10),
        icon: a.icon || 'trophy',
        title: a.title,
        description: a.description,
        talentGroup: getTalentGroupName(a.talent_group || directorTalentGroup || ''),
        createdBy: normalizePersonName(a.creator?.name || user.name),
        createdAt: a.created_at ? new Date(a.created_at) : new Date(),
      })));
    } catch {
      // Non-blocking for dashboard load
    }
  };
  const [, setTraineesLoading] = useState(true);

  const handleSaveEngagementAttendance = async () => {
    if (!selectedEngagement) {
      toast.error('No engagement selected');
      return;
    }

    const sessionDate = (() => {
      if (selectedEngagement.occurrenceDate) return selectedEngagement.occurrenceDate;
      const parsed = new Date(selectedEngagement.date);
      if (Number.isNaN(parsed.getTime())) return '';
      const year = parsed.getFullYear();
      const month = `${parsed.getMonth() + 1}`.padStart(2, '0');
      const day = `${parsed.getDate()}`.padStart(2, '0');
      return `${year}-${month}-${day}`;
    })();

    if (!sessionDate) {
      toast.error('Invalid engagement date for attendance');
      return;
    }

    const attendees = selectedEngagement.attendanceRecords?.[0]?.attendees ?? {};
    const records = scholars
      .filter((scholar) => Boolean(scholar.id) && isScholarEligibleForEvent(scholar, selectedEngagement.date))
      .map((scholar) => ({
        user_id: Number(scholar.id),
        status: normalizeAttendanceStatus(attendees[scholar.id!]),
      }));

    try {
      await engagementService.saveAttendance(selectedEngagement.id, sessionDate, records);

      await refetchEngagementRequests();
      setShowEngagementAttendanceDialog(false);
      toast.success('Attendance saved successfully');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save engagement attendance');
    }
  };

  // Scholars fetched directly from API (self-sufficient — not relying on App.tsx users prop timing)
  const [fetchedScholars, setFetchedScholars] = useState<UserType[]>([]);
  const [, setScholarsLoading] = useState(true);

  const normalizeAttendanceStatus = (value: any): 'present' | 'absent' | 'excused' => {
    if (value && typeof value === 'object') {
      return normalizeAttendanceStatus(value.status);
    }
    if (value && typeof value === 'object') {
      return normalizeAttendanceStatus(value.status);
    }
    if (value === 'present' || value === true) return 'present';
    if (value === 'excused') return 'excused';
    return 'absent';
  };

  const parseAttendanceDate = (rawDate: string | Date): Date => {
    if (rawDate instanceof Date) return new Date(rawDate);
    const dateValue = String(rawDate).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(dateValue)
      ? new Date(`${dateValue}T00:00:00`)
      : new Date(dateValue);
  };

  const isOnOrBeforeToday = (rawDate: string | Date | undefined | null): boolean => {
    if (!rawDate) return false;
    const parsed = parseAttendanceDate(rawDate);
    if (Number.isNaN(parsed.getTime())) return false;

    const today = new Date();
    today.setHours(23, 59, 59, 999);
    return parsed.getTime() <= today.getTime();
  };

  const getScholarEligibilityDate = (scholar: any): Date | null => {
    const scholarId = String(scholar?.id ?? '').trim();
    const trainee = traineesList.find((row: any) =>
      String(row?.user_id ?? row?.userId ?? row?.user?.id ?? '').trim() === scholarId
    );
    const rawDate = trainee?._rawTrainee?.became_scholar_at
      ?? trainee?._rawTrainee?.becameScholarAt
      ?? trainee?.became_scholar_at
      ?? trainee?.becameScholarAt
      ?? scholar?._rawTrainee?.became_scholar_at
      ?? scholar?.became_scholar_at
      ?? scholar?.becameScholarAt;
    if (!rawDate) return null;

    const dateValue = String(rawDate).trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateValue)
      ? new Date(`${dateValue}T00:00:00`)
      : new Date(dateValue);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const isScholarEligibleForEvent = (scholar: any, eventDate: unknown): boolean => {
    const eligibilityDate = getScholarEligibilityDate(scholar);
    if (!eventDate || !(eventDate instanceof Date || typeof eventDate === 'string')) return false;
    const parsedEventDate = parseAttendanceDate(eventDate);
    if (!eligibilityDate || Number.isNaN(parsedEventDate.getTime())) return false;

    const eventDay = new Date(parsedEventDate.getFullYear(), parsedEventDate.getMonth(), parsedEventDate.getDate());
    const eligibilityDay = new Date(eligibilityDate.getFullYear(), eligibilityDate.getMonth(), eligibilityDate.getDate());
    return eventDay >= eligibilityDay;
  };

  const getScholarAttendanceLookupKeys = (scholarId: string): string[] => {
    const normalizedScholarId = String(scholarId || '').trim();
    if (!normalizedScholarId) return [];
    return [normalizedScholarId];
  };

  const getEngagementAttendanceStatusForScholar = (
    engagement: EngagementRequest,
    scholarId: string
  ): 'present' | 'absent' | 'excused' | null => {
    const keys = getScholarAttendanceLookupKeys(scholarId);
    if (keys.length === 0) return null;

    const records = Array.isArray(engagement.attendanceRecords) ? engagement.attendanceRecords : [];
    for (const record of records) {
      for (const key of keys) {
        const value = record?.attendees?.[key];
        if (value !== undefined) {
          return normalizeAttendanceStatus(value);
        }
      }
    }

    return null;
  };

  const getScholarPastAttendanceSessions = (scholar: UserType) => {
    const scholarId = String(scholar.id || '');
    return engagementRequests
      .filter((engagement) => {
        const status = String(engagement.status || '').toLowerCase();
        if (status !== 'accepted' && status !== 'scheduled' && status !== 'completed') return false;
        const eventDate = engagement.occurrenceDate || engagement.date;
        return isOnOrBeforeToday(eventDate) && isScholarEligibleForEvent(scholar, eventDate);
      })
      .map((engagement) => ({
        engagement,
        status: getEngagementAttendanceStatusForScholar(engagement, scholarId),
      }));
  };

  const getScholarAttendanceBreakdown = (scholar: UserType) => {
    const sessions = getScholarPastAttendanceSessions(scholar);
    const summarize = (items: typeof sessions) => {
      const recorded = items.filter(({ status }) => status !== null);
      const present = recorded.filter(({ status }) => status === 'present').length;
      const excused = recorded.filter(({ status }) => status === 'excused').length;
      const effective = recorded.length - excused;
      return {
        total: items.length,
        present,
        absent: Math.max(0, recorded.length - present - excused),
        excused,
        notRecorded: items.length - recorded.length,
        rate: effective > 0 ? Math.round((present / effective) * 100) : 0,
        rows: items,
      };
    };
    return {
      overall: summarize(sessions),
      rehearsal: summarize(sessions.filter(({ engagement }) => engagement.type === 'rehearsal')),
      engagement: summarize(sessions.filter(({ engagement }) => engagement.type !== 'rehearsal')),
    };
  };

  const loadScholarPerformanceContext = async (scholar: UserType) => {
    setLoadingPerformanceData(true);

    const scholarId = String(scholar.id || '');
    const latestLocalEvaluation = pickHighestEvaluation(
      evaluations.filter((evaluation) => String(evaluation.traineeId) === scholarId)
        .filter((evaluation) => inferEvaluationType(evaluation) !== 'chapter')
    );

    const localScholarship = Number(latestLocalEvaluation?.scholarshipPercentage);
    const rawScholarship = Number((scholar as any).scholarshipPercentage ?? (scholar as any).scholarship_percentage);
    const fallbackScholarship = Number.isFinite(localScholarship)
      ? localScholarship
      : Number.isFinite(rawScholarship)
      ? rawScholarship
      : 0;
    setSelectedScholarCurrentScholarship(fallbackScholarship);

    try {
      // Current scholarship should come from the highest final evaluation when available.
      const backendTrainee = traineesList.find(
        (t: any) => String(t?.user_id) === scholarId
      );

      let scholarshipRows: any[] = [];
      if (backendTrainee?.id) {
        scholarshipRows = await trainingClient.getEvaluations({ trainee_id: Number(backendTrainee.id) });
      } else {
        const allEvaluations = await trainingClient.getEvaluations();
        scholarshipRows = allEvaluations.filter((row: any) => {
          const relatedUserId = row?.trainee?.user_id ?? row?.trainee?.userId ?? row?.user_id;
          return String(relatedUserId || '') === scholarId;
        });
      }

      scholarshipRows = scholarshipRows.filter((row: any) => inferEvaluationType(row) !== 'chapter');

      if (scholarshipRows.length > 0) {
        const latestEvaluation = pickHighestEvaluation(scholarshipRows as any[]);

        const latestScholarship = Number(
          latestEvaluation?.scholarshipPercentage ?? latestEvaluation?.scholarship_percentage
        );

        if (Number.isFinite(latestScholarship)) {
          setSelectedScholarCurrentScholarship(latestScholarship);
        }
      }
    } catch (err: any) {
      console.error('Failed to load scholar performance context:', err?.response?.status, err?.message);
      setSelectedScholarCurrentScholarship(fallbackScholarship);
    } finally {
      setLoadingPerformanceData(false);
    }
  };

  useEffect(() => {
    if (showPerformanceDialog && selectedScholarForPerformance) {
      void loadScholarPerformanceContext(selectedScholarForPerformance);
    }
  }, [showPerformanceDialog, selectedScholarForPerformance, trainingAttendance, engagementRequests]);

  const resolveAttendanceTraineeId = (traineeKey: string | number, sourceList?: any[]): number | null => {
    const rawKey = String(traineeKey ?? '').trim();
    if (!rawKey) return null;

    const candidateLists = [
      sourceList,
      traineesList,
      trainingRosterRows,
      allTrainees,
    ].filter((list): list is any[] => Array.isArray(list));

    for (const list of candidateLists) {
      const matched = list.find((t: any) =>
        String(t?._rawTrainee?.id ?? t?.id ?? '').trim() === rawKey
      );
      if (!matched) continue;

      const id = Number(matched?._rawTrainee?.id ?? matched?.id);
      if (Number.isFinite(id) && id > 0) return id;
    }

    for (const list of candidateLists) {
      const matched = list.find((t: any) =>
        String(t?.user_id ?? t?.userId ?? t?._rawTrainee?.user_id ?? '').trim() === rawKey
      );
      if (!matched) continue;

      const id = Number(matched?._rawTrainee?.id ?? matched?.id);
      if (Number.isFinite(id) && id > 0) return id;
    }

    const parsed = Number(rawKey);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };

  const loadTrainingAttendanceFromBackend = async (): Promise<AttendanceRecord[] | null> => {
    try {
      if (isEvaluatorAttendance && !attendanceGroup) {
        setTrainingAttendance([]);
        return [];
      }
      const sessions = await trainingClient.getAttendanceSessions(attendanceGroupParam);
      const mapped = sessions.flatMap((session) => {
        const rawDate = session.sessionDate || session.session_date || session.date || '';
        const dateKey = String(rawDate).slice(0, 10);
        if (!dateKey) return [];
        const attendees: AttendanceRecord['attendees'] = {};
        Object.entries(session.attendees || {}).forEach(([traineeId, status]) => {
          attendees[traineeId] = status === 'unmarked'
            ? 'unmarked'
            : normalizeAttendanceStatus(status);
        });
        return [{
          date: dateKey,
          attendees,
          markedAt: { ...(session.marked_at || {}) },
          noPractice: Boolean(session.noPractice ?? session.no_practice),
        }];
      });

      mapped.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      setTrainingAttendance(mapped);
      return mapped;
    } catch (err: any) {
      console.error('Failed to load attendance from backend:', err);
      toast.error(err.message || 'Failed to load attendance records');
      return null;
    }
  };

  // Re-scope the evaluator's date list whenever the picker changes group.
  useEffect(() => {
    if (isEvaluatorAttendance) {
      void loadTrainingAttendanceFromBackend();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attendanceGroup]);

  const syncAttendanceSessionToBackend = async (
    sessionDate: string,
    attendees: Record<string, any>,
    noPractice = false,
    directTraineeId?: number,
  ) => {
    if (isEvaluatorAttendance && !attendanceGroup) {
      throw new Error('Select a talent group before recording attendance.');
    }
    const records = Object.entries(attendees)
      .map(([traineeKey, status]) => {
        const backendTraineeId = directTraineeId ?? resolveAttendanceTraineeId(traineeKey);
        if (!backendTraineeId) return null;
        return {
          trainee_id: backendTraineeId,
          status: status === 'unmarked' ? 'unmarked' : normalizeAttendanceStatus(status),
        };
      })
      .filter(Boolean) as Array<{ trainee_id: number; status: 'present' | 'absent' | 'excused' | 'unmarked' }>;

    if (records.length === 0) {
      await trainingClient.saveAttendanceSession({
        session_date: sessionDate,
        no_practice: noPractice,
        talent_group: attendanceGroupParam,
      });
      return;
    }

    await trainingClient.upsertAttendanceSession({
      session_date: sessionDate,
      no_practice: noPractice,
      talent_group: attendanceGroupParam,
      records,
    });

    const savedRows = await trainingClient.getAttendance({
      date_from: sessionDate,
      date_to: sessionDate,
    });
    const savedByTraineeId = new Map(
      savedRows.map((row) => [Number(row.traineeId ?? row.trainee_id), row])
    );
    const failedSave = records.find((record) => {
      const saved = savedByTraineeId.get(record.trainee_id);
      return !saved
        || saved.status !== record.status
        || Boolean(saved.noPractice ?? saved.no_practice) !== noPractice;
    });
    if (failedSave) {
      throw new Error('Attendance was not confirmed by the server. Please refresh and try again.');
    }
  };

  // Function to fetch trainees from API
  const refetchTrainees = async () => {
    try {
      setTraineesLoading(true);
      const traineeData = await trainingClient.getTrainees({ includeScholars: true });
      const allTraineeRows = Array.isArray(traineeData)
        ? traineeData
        : [];
      const traineeRows = allTraineeRows.filter(
        (row: any) => String(row?.user?.role || row?.role || '').toLowerCase() !== 'scholar'
      );
      setTraineesList(allTraineeRows);
      
      // IMPORTANT: Populate traineeInstruments and traineeChapters with API data
      const newInstruments: {[key: string]: string} = {};
      const newVoices: {[key: string]: string} = {};
      const newChapters: {[key: string]: {[chapter: number]: boolean}} = {};
      
      traineeRows.forEach((trainee: any) => {
        const traineeId = trainee.user_id || trainee.id;
        
        // Map instrument or voice based on trainee type
        if (trainee.instrument) {
          newInstruments[traineeId] = trainee.instrument;
        }
        if (trainee.voice) {
          newVoices[traineeId] = trainee.voice;
        }
        
        // Load chapters from API or derive from completion_rate
        if (trainee.chapters_completed) {
          const chaptersData = typeof trainee.chapters_completed === 'string'
            ? JSON.parse(trainee.chapters_completed)
            : trainee.chapters_completed;
          const chapterMap: {[chapter: number]: boolean} = {};
          for (let i = 1; i <= TOTAL_TRAINING_CHAPTERS; i++) {
            chapterMap[i] = Boolean(chaptersData[i] || chaptersData[String(i)]);
          }
          newChapters[traineeId] = chapterMap;
        } else if (Number(trainee.resolved_completion_rate ?? trainee.completion_rate ?? 0) === 100) {
          // All chapters done if completion rate is 100%
          const allDone: {[chapter: number]: boolean} = {};
          for (let i = 1; i <= TOTAL_TRAINING_CHAPTERS; i++) allDone[i] = true;
          newChapters[traineeId] = allDone;
        } else {
          const defaultChapters: {[chapter: number]: boolean} = {};
          for (let i = 1; i <= TOTAL_TRAINING_CHAPTERS; i++) {
            defaultChapters[i] = false;
          }
          newChapters[traineeId] = defaultChapters;
        }
      });
      
      setTraineeInstruments(newInstruments);
      setTraineeVoices(newVoices);
      setTraineeChapters(newChapters);
      await loadTrainingAttendanceFromBackend();
      
    } catch (err: any) {
      console.error('Failed to fetch trainees:', err);
      toast.error(err.message || 'Failed to load trainees');
    } finally {
      setTraineesLoading(false);
    }
  };

  // Fetch applications from API for this director's talent group
  const refetchApplications = async () => {
    setApplicationsLoading(true);
    try {
      const response = await applicationClient.getApplications({
        talent_group: user?.talentGroup,
      });
      setFetchedApplications(response.data || []);
    } catch (err: any) {
      console.error('Failed to fetch applications:', err);
      toast.error(err.message || 'Failed to load applications');
    } finally {
      setApplicationsLoading(false);
    }
  };

  const resolveAssignedTarget = (rawAssignedTo: any): { id?: string; name?: string } => {
    if (rawAssignedTo == null) return {};

    if (typeof rawAssignedTo === 'number' || typeof rawAssignedTo === 'string') {
      const id = String(rawAssignedTo).trim();
      return id ? { id } : {};
    }

    if (typeof rawAssignedTo === 'object') {
      const idCandidate =
        rawAssignedTo.id
        ?? rawAssignedTo.user_id
        ?? rawAssignedTo.userId
        ?? rawAssignedTo.value;
      const nameCandidate =
        rawAssignedTo.name
        ?? rawAssignedTo.full_name
        ?? rawAssignedTo.display_name
        ?? rawAssignedTo.label;

      const id = idCandidate != null ? String(idCandidate).trim() : '';
      const name = typeof nameCandidate === 'string' ? nameCandidate.trim() : '';
      return {
        id: id || undefined,
        name: name || undefined,
      };
    }

    return {};
  };

  const mapApiProductToInventoryItem = (product: any) => {
    const assigned = resolveAssignedTarget(product.assigned_to);
    return {
      id: String(product.id),
      userId: assigned.id ?? '',
    talentGroup: product.talent_group ?? undefined,
    name: product.name,
    itemName: product.name,
    type: product.type,
    condition: product.condition,
    status: product.status,
    lifecycleStatus: product.lifecycle_status ?? 'active',
    sanitationStatus: product.sanitation_status ?? 'clean',
    disposalReason: product.disposal_reason ?? null,
    disposalRequestedAt: product.disposal_requested_at ?? null,
    disposedAt: product.disposed_at ?? null,
    disposalRemarks: product.disposal_remarks ?? null,
    description: product.description ?? undefined,
    serialNumber: product.serial_number ?? undefined,
    propertyTag: product.property_tag ?? undefined,
    itemNo: product.item_no ?? undefined,
    isPersonalOwned: product.is_personal_owned ?? false,
    propertyType: product.property_type ?? undefined,
    instrumentType: product.instrument_type ?? undefined,
    accessoryType: product.accessory_type ?? undefined,
    uniformSet: product.uniform_set ?? undefined,
    quantity: product.quantity,
      assignedTo: assigned.name ?? assigned.id,
    };
  };

  const loadSelectedScholarInventory = async (scholarId: string) => {
    setSelectedScholarInventoryLoadFailed(false);
    try {
      const params = user?.talentGroup ? { talent_group: user.talentGroup } : undefined;
      const response = await api.get<any[]>('products', { params });
      const rows = Array.isArray(response.data) ? response.data : [];
      const assignedItems = rows
        .filter((row) => {
          const assigned = resolveAssignedTarget(row?.assigned_to);
          return String(assigned.id || '') === String(scholarId);
        })
        .map(mapApiProductToInventoryItem);
      setSelectedScholarInventoryItems(assignedItems);
    } catch (err: any) {
      console.error('Failed to load selected scholar inventory from backend:', err?.response?.status, err?.message);
      setSelectedScholarInventoryLoadFailed(true);
      setSelectedScholarInventoryItems([]);
    }
  };

  const loadScholarProfileContext = async (scholar: UserType) => {
    const scholarId = String(scholar.id || '');
    if (!scholarId) return;

    await loadSelectedScholarInventory(scholarId);

    // Reuse cached application data if we already fetched profile context.
    if (scholarProfileApplicationsByUserId[scholarId]) return;

    setSelectedScholarProfileLoading(true);
    try {
      const response = await applicationClient.getApplications({
        talent_group: user?.talentGroup,
        search: scholar.name,
      });

      const rows = Array.isArray(response.data) ? response.data : [];
      const match = rows.find((row) => String(row.user_id || '') === scholarId)
        || rows.find((row) => String(row.applicant_student_id || '') === String(scholar.studentId || ''));

      if (match) {
        setScholarProfileApplicationsByUserId((prev) => ({
          ...prev,
          [scholarId]: match,
        }));
      }
    } catch (err: any) {
      console.error('Failed to load scholar profile context:', err?.response?.status, err?.message);
    } finally {
      setSelectedScholarProfileLoading(false);
    }
  };

  // Fetch trainees from API on component mount
  useEffect(() => {
    let isActive = true;
    const loadDashboardData = async () => {
      setIsDashboardLoading(true);
      const scholarParams = user?.talentGroup ? { talent_group: user.talentGroup } : {};

      const fetchScholars = api.get<any[]>('users', { params: scholarParams }).then((r) => {
        const raw: any[] = Array.isArray(r.data) ? r.data : [];
        const mapped: UserType[] = raw.map((u: any) => ({
          profilePhotoPath: u.profile_photo_path ?? u.profilePhotoPath ?? undefined,
          profilePhotoUrl: toAbsoluteBackendUrl(u.profile_photo_url ?? u.profilePhotoUrl),
          id: String(u.id),
          name: normalizePersonName(u.name),
          email: u.email,
          role: u.role as UserType['role'],
          studentId: u.student_id ?? undefined,
          phone: u.phone ?? undefined,
          gender: u.gender ?? u.sex ?? u.applicant_gender ?? undefined,
          birthdate: u.birthdate ?? u.date_of_birth ?? u.applicant_birthdate ?? undefined,
          dateOfBirth: u.dateOfBirth ?? u.birthdate ?? u.date_of_birth ?? u.applicant_birthdate ?? undefined,
          age: u.age != null ? String(u.age) : undefined,
          talentGroup: u.talent_group ?? undefined,
          scholarshipPercentage: u.scholarship_percentage ?? u.scholarshipPercentage ?? undefined,
          yearLevel: u.year_level ?? undefined,
          course: u.course ?? undefined,
          department: u.department ?? undefined,
          address: u.address ?? undefined,
          permanentStreet: u.permanent_street ?? undefined,
          permanentBarangay: u.permanent_barangay ?? undefined,
          permanentCity: u.permanent_city ?? undefined,
          permanentProvince: u.permanent_province ?? undefined,
          permanentRegion: u.permanent_region ?? undefined,
          residingAddress: u.residing_address ?? undefined,
          emergencyContactName: u.emergency_contact_name ?? u.guardian_name ?? undefined,
          emergencyContactRelationship: u.emergency_contact_relationship ?? u.guardian_relationship ?? undefined,
          emergencyContactPhone: u.emergency_contact_mobile ?? u.emergency_contact_phone ?? u.guardian_phone ?? undefined,
          createdAt: u.created_at ?? undefined,
          dateJoined: u.date_joined ?? u.trainee?.date_joined ?? undefined,
          becameScholarAt: u.became_scholar_at ?? u.trainee?.became_scholar_at ?? undefined,
          assignedInstrument: u.trainee?.instrument ?? undefined,
          assignedVoice: u.trainee?.voice ?? undefined,
          trainingStatus: u.trainee?.current_status ?? u.training_status ?? undefined,
          memberStatus: u.member_status ?? u.memberStatus ?? undefined,
          isActive: u.is_active ?? u.isActive ?? undefined,
          currentStatus: u.trainee?.current_status ?? u.training_status ?? undefined,
          _rawTrainee: u.trainee ?? undefined,
        }));

        if (isActive) {
          setFetchedScholars(mapped);
        }
      }).catch((err) => {
        console.error('[DirectorDashboard] Failed to fetch scholars:', err?.response?.status, err?.message);
      }).finally(() => {
        if (isActive) setScholarsLoading(false);
      });

      await Promise.allSettled([
        refetchApplications(),
        fetchScholars,
      ]);

      if (isActive) {
        setIsDashboardLoading(false);
      }
    };

    void loadDashboardData();
    return () => {
      isActive = false;
    };
  }, [user?.talentGroup]);

  useEffect(() => {
    if ((currentView === 'training' || currentView === 'member-profile' || currentView === 'scholarship') && !loadedTrainingData) {
      setLoadedTrainingData(true);
      void refetchTrainees();
    }
  }, [currentView, loadedTrainingData]);

  useEffect(() => {
    if (currentView === 'scholarship' && !loadedAcademicData) {
      setLoadedAcademicData(true);
      void refetchAcademicRecords();
      void loadRenewalGradeRequests();
    }
  }, [currentView, loadedAcademicData]);

  useEffect(() => {
    if (currentView === 'engagement' && !loadedEngagementData) {
      setLoadedEngagementData(true);
      void refetchEngagementRequests();
    }
  }, [currentView, loadedEngagementData]);

  useEffect(() => {
    if (currentView === 'documents' && !loadedLatestUpdates) {
      setLoadedLatestUpdates(true);
      void refetchLatestUpdates();
    }
  }, [currentView, loadedLatestUpdates]);

  useEffect(() => {
    if (showScholarDialog && selectedScholar) {
      void loadScholarProfileContext(selectedScholar);
    }
  }, [showScholarDialog, selectedScholar]);

  useEffect(() => {
    if (!showScholarDialog || !selectedScholar?.id) return;
    void loadSelectedScholarInventory(String(selectedScholar.id));
  }, [inventoryItems, showScholarDialog, selectedScholar?.id]);

  useEffect(() => {
    if (!selectedAccessory) {
      setAccessoryQuantityDraft('');
      setAccessoryAssignmentQuantity('1');
      return;
    }
    const quantity = Number(selectedAccessory.quantity ?? 0);
    setAccessoryQuantityDraft(Number.isFinite(quantity) && quantity > 0 ? String(quantity) : '1');
    setAccessoryAssignmentQuantity('1');
  }, [selectedAccessory]);

  // Talent group flags for conditional rendering (must be defined before inventory data)
  const directorTalentGroup = user.talentGroup || '';

  const isMarchingBand = directorTalentGroup === 'marching-band';
  const isMajorettes = directorTalentGroup === 'majorettes';
  const isGleeClub = directorTalentGroup === 'glee-club';
  const isDanceClub = directorTalentGroup === 'dance-club';
  const normalizeInventoryCondition = (value: string | null | undefined): 'good' | 'bad' => {
    const raw = String(value || '').toLowerCase().trim();
    return raw === 'excellent' || raw === 'good' ? 'good' : 'bad';
  };
  const normalizeInventoryStatus = (value: string | null | undefined): 'assigned' | 'available' => {
    const raw = String(value || '').toLowerCase().trim();
    return raw === 'assigned' ? 'assigned' : 'available';
  };
  const toBackendCondition = (value: string | null | undefined) => {
    const normalized = normalizeInventoryCondition(value);
    return normalized === 'good' ? 'good' : 'needs_repair';
  };
  const toUiCondition = (value: string | null | undefined): 'good' | 'bad' =>
    normalizeInventoryCondition(value);

  // Inventory collections derived from backend-synced inventory state.
  const uniformsData = inventoryItems.filter(item => item.type === 'uniform');
  const instrumentsData = inventoryItems.filter(item => item.type === 'instrument');
  const accessoriesData = inventoryItems.filter(item => item.type === 'accessory');

  // Apply filters to inventory data
  const filteredUniforms = uniformsData.filter(item => {
    if (uniformFilters.condition !== 'all' && normalizeInventoryCondition(item.condition) !== uniformFilters.condition) return false;
    if (uniformFilters.status !== 'all' && normalizeInventoryStatus(item.status) !== uniformFilters.status) return false;
    if (uniformFilters.uniformSet !== 'all' && item.uniformSet !== uniformFilters.uniformSet) return false;
    if (uniformFilters.serialType === 'with' && !item.serialNumber?.trim()) return false;
    if (uniformFilters.serialType === 'without' && item.serialNumber?.trim()) return false;
    return true;
  });

  const filteredInstruments = instrumentsData.filter(item => {
    if (instrumentFilters.condition !== 'all' && normalizeInventoryCondition(item.condition) !== instrumentFilters.condition) return false;
    if (instrumentFilters.propertyType !== 'all' && item.propertyType !== instrumentFilters.propertyType) return false;
    if (instrumentFilters.status !== 'all' && normalizeInventoryStatus(item.status) !== instrumentFilters.status) return false;
    if (instrumentFilters.instrumentType !== 'all' && item.instrumentType !== instrumentFilters.instrumentType) return false;
    if (instrumentFilters.serialType === 'with' && !item.serialNumber?.trim()) return false;
    if (instrumentFilters.serialType === 'without' && item.serialNumber?.trim()) return false;
    return true;
  });

  const filteredAccessories = accessoriesData.filter(item => {
    if (accessoryFilters.accessoryType !== 'all' && item.accessoryType !== accessoryFilters.accessoryType) return false;
    if (item.status === 'available' && Number(item.quantity ?? 0) <= 0) return false;
    return true;
  });

  const pendingReturnItems = inventoryItems.filter((item) => String(item?.status || '').toLowerCase() === 'return_pending');
  const returnReviewItems = inventoryItems.filter((item) =>
    item?.returnReviewRequired
    && ['assigned', 'borrowed'].includes(String(item?.status || '').toLowerCase())
  );

  // Get unique types for filter dropdowns

  const instrumentTypes = ['all', ...Array.from(new Set(instrumentsData.map(item => String(item.instrumentType || '').trim()).filter(Boolean)))];
  const accessoryTypes = ['all', ...Array.from(new Set(accessoriesData.map(item => String(item.accessoryType || '').trim()).filter(Boolean)))];
  const assignedUniformsCount = uniformsData.filter((item) => normalizeInventoryStatus(item.status) === 'assigned').length;
  const assignedInstrumentsCount = instrumentsData.filter((item) => normalizeInventoryStatus(item.status) === 'assigned').length;

  // Filter applications for this director's talent group
  const filteredApplications = (fetchedApplications || []).filter(app => 
    app.status === 'pending'
  );

  const pendingApps = filteredApplications.length;

  // Calculate additional recruitment stats
  const scheduledInterviews = interviewSchedules.filter(i => i.status === 'scheduled').length;
  
  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
  const applicationsThisWeek = (applications || []).filter(app => {
    if (app.talentGroup !== directorTalentGroup || !app.appliedAt) {
      return false;
    }
    if (
      directorTalentGroup === 'majorettes'
      && String(app.applicant_gender ?? '').trim().toLowerCase() !== 'female'
    ) {
      return false;
    }
    return new Date(app.appliedAt) >= oneWeekAgo;
  }).length;

  // Keep scholar-linked trainee rows available for renewal scheduling, but show only trainee-role rows in training roster.
  const trainingRosterRows = traineesList.filter((row: any) =>
    String(row?.user?.role || row?.role || '').toLowerCase() !== 'scholar'
  );

  // Use API-fetched trainee-role rows (from trainingClient) as the sole source for training roster.
    const allTrainees = trainingRosterRows.map((trainee: any) => {
      const app = trainee.application || {};
      return ({
        // UserType fields
        id: trainee.user_id || trainee.id,
        name: normalizePersonName(trainee.user?.name || trainee.name || app.applicant_name || app.applicantName || ''),
        email: trainee.user?.email || trainee.email || app.applicant_email || app.applicantEmail || '',
        role: 'student' as const,
        studentId: trainee.user?.student_id || trainee.student_id || app.applicant_student_id || app.applicantStudentId || '',
        phone: trainee.user?.phone || trainee.phone || app.applicant_phone || app.applicantPhone || '',
      gender:
        trainee.user?.gender
        || trainee.user?.sex
        || trainee.gender
        || trainee.sex
        || app.applicant_gender
        || app.applicantGender
        || undefined,
      age:
        trainee.user?.age
        ?? trainee.age
        ?? app.applicant_age
        ?? app.applicantAge
        ?? undefined,
      birthdate:
        trainee.user?.birthdate
        || trainee.user?.date_of_birth
        || trainee.user?.dateOfBirth
        || trainee.birthdate
        || trainee.date_of_birth
        || trainee.dateOfBirth
        || app.applicant_birthdate
        || app.applicantBirthdate
        || undefined,
      dateOfBirth:
        trainee.user?.date_of_birth
        || trainee.user?.dateOfBirth
        || trainee.user?.birthdate
        || trainee.date_of_birth
        || trainee.dateOfBirth
        || trainee.birthdate
        || app.applicant_birthdate
        || app.applicantBirthdate
        || undefined,
        yearLevel: trainee.user?.year_level || trainee.year_level || app.applicant_year_level || app.applicantYearLevel || undefined,
        course: trainee.user?.course || trainee.course || app.applicant_course || app.applicantCourse || undefined,
        department: trainee.user?.department || trainee.department || app.applicant_department || app.applicantDepartment || undefined,
        address: trainee.user?.address || trainee.address || app.applicant_address || app.applicantAddress || undefined,
      emergencyContact:
        trainee.user?.emergency_contact
        || trainee.user?.emergencyContact
        || trainee.user?.emergency_contact_name
        || trainee.user?.emergencyContactName
        || trainee.user?.guardian_name
        || trainee.user?.guardianName
        || trainee.emergency_contact
        || trainee.emergencyContact
        || trainee.emergency_contact_name
        || trainee.emergencyContactName
        || trainee.guardian_name
        || trainee.guardianName
        || app.guardian_name
        || app.guardianName
        || undefined,
      emergencyPhone:
        trainee.user?.emergency_phone
        || trainee.user?.emergencyContactPhone
        || trainee.user?.emergency_contact_phone
        || trainee.user?.guardian_phone
        || trainee.user?.guardianPhone
        || trainee.emergency_phone
        || trainee.emergencyContactPhone
        || trainee.emergency_contact_phone
        || trainee.guardian_phone
        || trainee.guardianPhone
        || app.guardian_phone
        || app.guardianPhone
        || undefined,
      emergencyContactName:
        trainee.user?.emergency_contact_name
        || trainee.user?.emergencyContactName
        || trainee.user?.guardian_name
        || trainee.user?.guardianName
        || trainee.emergency_contact_name
        || trainee.emergencyContactName
        || trainee.guardian_name
        || trainee.guardianName
        || app.guardian_name
        || app.guardianName
        || undefined,
      emergencyContactRelationship:
        trainee.user?.emergency_contact_relationship
        || trainee.user?.emergencyContactRelationship
        || trainee.user?.guardian_relationship
        || trainee.user?.guardianRelationship
        || trainee.emergency_contact_relationship
        || trainee.emergencyContactRelationship
        || trainee.guardian_relationship
        || trainee.guardianRelationship
        || app.guardian_relationship
        || app.guardianRelationship
        || undefined,
      emergencyContactPhone:
        trainee.user?.emergency_contact_mobile
        || trainee.user?.emergencyContactMobile
        || trainee.user?.emergency_contact_phone
        || trainee.user?.emergencyContactPhone
        || trainee.user?.guardian_phone
        || trainee.user?.guardianPhone
        || trainee.emergency_contact_mobile
        || trainee.emergencyContactMobile
        || trainee.emergency_contact_phone
        || trainee.emergencyContactPhone
        || trainee.guardian_phone
        || trainee.guardianPhone
        || app.guardian_phone
        || app.guardianPhone
        || undefined,
      guardianName:
        trainee.user?.guardian_name
        || trainee.user?.guardianName
        || trainee.guardian_name
        || trainee.guardianName
        || app.guardian_name
        || app.guardianName
        || undefined,
      guardianContact:
        trainee.user?.guardian_phone
        || trainee.user?.guardianPhone
        || trainee.guardian_phone
        || trainee.guardianPhone
        || app.guardian_phone
        || app.guardianPhone
        || undefined,
        applicationStatus: (trainee.user?.application_status || 'approved') as any,
        trainingStatus: trainee.current_status === 'active' ? 'in_progress' : trainee.current_status,
        talentGroup: trainee.user?.talent_group || trainee.talent_group || directorTalentGroup,
        assignedInstrument: trainee.instrument,
        assignedVoice: trainee.voice,
        dateJoined: trainee.date_joined || trainee.dateJoined,
        // Backend trainee properties (extending UserType)
        completionRate: Number(trainee.resolved_completion_rate ?? trainee.completion_rate ?? 0),
        currentStatus: trainee.current_status || 'inactive',
        instrument: trainee.instrument || '',
        voice: trainee.voice || '',
        deactivationNote: trainee.deactivation_note || '',
        chapter: trainee.chapter || '',
        totalExpectedSessions: trainee.total_expected_sessions || 0,
        finalEvaluationScheduledAt: trainee.final_evaluation_scheduled_at || trainee.finalEvaluationScheduledAt || undefined,
        finalEvaluationVenue: trainee.final_evaluation_venue || trainee.finalEvaluationVenue || undefined,
        renewalEvaluationScheduledAt: trainee.renewal_evaluation_scheduled_at || trainee.renewalEvaluationScheduledAt || undefined,
        renewalEvaluationVenue: trainee.renewal_evaluation_venue || trainee.renewalEvaluationVenue || undefined,
        // Store full trainee object for reference
        _rawTrainee: trainee,
      } as any);
    });
  
  // Keep active and in-progress trainees in the roster so assignments can be made.
  const trainees = allTrainees.filter((t: any) => {
    const status = String(t.currentStatus || '').toLowerCase();
    return status === 'active'
      || status === 'inactive'
      || status === 'in_progress'
      || status === 'in-progress'
      || status === 'in training'
      || status === 'in_training'
      || status === 'completed'
      || status === 'qualified';
  });
  const deactivatedTrainees = allTrainees.filter((t: any) =>
    ['inactive', 'dropped'].includes(String(t.currentStatus || '').toLowerCase())
  );
  
  // Training stats calculations — use traineesList from trainingClient, not users prop
  const completedTrainees = trainingRosterRows.filter((t: any) =>
    t.current_status === 'completed' || t.current_status === 'qualified'
  ).length;
  
  const totalTrainedCount = trainees.length + completedTrainees;
  const trainingCompletionRate = totalTrainedCount > 0 
    ? Math.round((completedTrainees / totalTrainedCount) * 100) 
    : 0;

  const getTraineeAttendanceKeys = (traineeId: string | number): string[] => {
    const rawKey = String(traineeId);
    const resolvedId = resolveAttendanceTraineeId(rawKey);
    if (resolvedId == null) return [rawKey];

    const resolvedKey = String(resolvedId);
    return resolvedKey === rawKey ? [resolvedKey] : [resolvedKey, rawKey];
  };

  const calculateTraineeAttendanceStats = (traineeId: string | number) => {
    const trainee = trainees.find((item: any) =>
      String(item?.id ?? '') === String(traineeId)
      || String(item?._rawTrainee?.id ?? '') === String(traineeId)
      || String(item?._rawTrainee?.user_id ?? '') === String(traineeId)
    ) || traineesList.find((item: any) =>
      String(item?.id ?? '') === String(traineeId)
      || String(item?.user_id ?? '') === String(traineeId)
    );
    const joinedAt = trainee?.dateJoined ?? trainee?.date_joined ?? trainee?._rawTrainee?.date_joined ?? trainee?._rawTrainee?.dateJoined;
    const keys = getTraineeAttendanceKeys(traineeId);
    const rows = trainingAttendance.map((record) => {
      const rawStatus = keys
        .map((key) => record.attendees?.[key])
        .find((value) => value !== undefined);
      const status = rawStatus && typeof rawStatus === 'object'
        ? rawStatus.status
        : rawStatus;

      return {
        date: record.date,
        status: typeof status === 'boolean'
          ? (status ? 'present' : 'absent')
          : String(status ?? 'unmarked').toLowerCase(),
        noPractice: Boolean(record.noPractice),
      };
    });

    const attendanceStats = calculateTrainingAttendanceStats(rows, new Date(), joinedAt);
    const joinedDate = joinedAt ? new Date(String(joinedAt).includes('T') ? joinedAt : `${joinedAt}T00:00:00`) : null;
    const joinedTime = joinedDate && !Number.isNaN(joinedDate.getTime()) ? joinedDate.getTime() : null;
    const excusedCount = rows.filter((row) => {
      if (row.noPractice || row.status !== 'excused' || !isOnOrBeforeToday(row.date)) return false;
      if (joinedTime === null) return true;
      const sessionDate = parseAttendanceDate(row.date);
      return !Number.isNaN(sessionDate.getTime()) && sessionDate.getTime() >= joinedTime;
    }).length;
    const eligibleSessions = rows
      .filter((row) => {
        if (row.noPractice || !isOnOrBeforeToday(row.date)) return false;
        if (joinedTime === null) return true;
        const sessionDate = parseAttendanceDate(row.date);
        return !Number.isNaN(sessionDate.getTime()) && sessionDate.getTime() >= joinedTime;
      })
      .map((row) => ({ date: row.date, status: row.status }))
      .sort((a, b) => parseAttendanceDate(a.date).getTime() - parseAttendanceDate(b.date).getTime());
    const totalSessions = eligibleSessions.length;
    const presentCount = eligibleSessions.filter((session) => session.status === 'present').length;
    const absentCount = eligibleSessions.filter((session) => session.status === 'absent').length;

    return {
      totalSessions,
      presentCount,
      absentCount,
      excusedCount,
      eligibleSessions,
      attendanceRate: attendanceStats.attendanceRate,
    };
  };

  const handleReactivateTrainee = async (trainee: any) => {
    const backendTraineeId = resolveBackendTraineeId(String(trainee?.id || ''));
    if (!backendTraineeId) {
      toast.error('Unable to resolve trainee record. Please refresh and try again.');
      return;
    }

    try {
      await trainingClient.updateTrainee(backendTraineeId, { current_status: 'active' });
      await refetchTrainees();
      toast.success(`${trainee.name} has been reactivated`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reactivate trainee');
    }
  };

  const getScholarLifecycleStatus = (scholar: any) =>
    getScholarMemberStatus(
      scholar?.memberStatus ?? scholar?.member_status,
      scholar?.isActive ?? scholar?.is_active,
    );

  const getScholarLatestAcademicRecord = (scholar: any) => academicRecords.find(
    (record: any) => String(record?.user_id ?? record?.user?.id ?? '') === String(scholar?.id ?? '')
  ) || null;

  const getScholarAcademicRecords = (scholar: any) => academicRecords.filter(
    (record: any) => String(record?.user_id ?? record?.user?.id ?? '') === String(scholar?.id ?? '')
  );


  const getScholarEvaluationSort = (scholar: any) => {
    const scholarId = String(scholar?.id ?? scholar?.user_id ?? '').trim();
    const scholarStudentId = String(scholar?.studentId ?? scholar?.student_id ?? '').trim();
    const scholarEmail = String(scholar?.email ?? '').trim().toLowerCase();
    const linkedTrainee = traineesList.find((trainee: any) => {
      const traineeUserId = String(trainee?.user_id ?? trainee?.user?.id ?? '').trim();
      const traineeStudentId = String(
        trainee?.user?.student_id
        ?? trainee?.student_id
        ?? trainee?.application?.applicant_student_id
        ?? trainee?.application?.applicantStudentId
        ?? ''
      ).trim();
      const traineeEmail = String(trainee?.user?.email ?? trainee?.email ?? '').trim().toLowerCase();

      return (scholarId && traineeUserId === scholarId)
        || (scholarStudentId && traineeStudentId && traineeStudentId === scholarStudentId)
        || (scholarEmail && traineeEmail && traineeEmail === scholarEmail);
    });
    const scholarEvaluationIds = new Set([
      scholarId,
      linkedTrainee?.id,
      linkedTrainee?.user_id,
      linkedTrainee?.user?.id,
    ].filter((id) => id != null && String(id).trim() !== '').map(String));
    const hasCompletedEvaluation = evaluations.some((evaluation: any) => (
      inferEvaluationType(evaluation) === 'scholar_renewal'
      && [evaluation?.traineeId, evaluation?.trainee_id, evaluation?.user_id]
        .some((id) => id != null && scholarEvaluationIds.has(String(id)))
    ));

    if (hasCompletedEvaluation) return { priority: 2, scheduledAt: Number.POSITIVE_INFINITY };

    const rawScheduledAt = scholar?.renewal_evaluation_scheduled_at
      || scholar?.renewalEvaluationScheduledAt
      || linkedTrainee?.renewal_evaluation_scheduled_at
      || linkedTrainee?.renewalEvaluationScheduledAt;
    const scheduledAt = rawScheduledAt ? new Date(rawScheduledAt).getTime() : Number.NaN;
    if (Number.isFinite(scheduledAt)) return { priority: 0, scheduledAt };

    return { priority: 1, scheduledAt: Number.POSITIVE_INFINITY };
  };
  
  const scholars = fetchedScholars
    .filter(u => u.role === 'scholar')
    .filter(u => {
      if (statusFilter === 'all') return true;
      const scholarStatus = getScholarLifecycleStatus(u);
      if (statusFilter === 'active') return scholarStatus === 'active';
      // The inactive filter also includes scholars who have graduated.
      return scholarStatus !== 'active';
    })
    .filter(u => {
      // Search filter - automatically detects name or student ID
      if (!scholarSearchTerm.trim()) return true;
      const searchLower = scholarSearchTerm.toLowerCase().trim();
      const nameMatch = u.name.toLowerCase().includes(searchLower);
      const idMatch = u.studentId?.toLowerCase().includes(searchLower);
      return nameMatch || idMatch;
    })
    .sort((a, b) => {
      const evaluationOrderA = getScholarEvaluationSort(a);
      const evaluationOrderB = getScholarEvaluationSort(b);
      if (evaluationOrderA.priority !== evaluationOrderB.priority) {
        return evaluationOrderA.priority - evaluationOrderB.priority;
      }
      if (evaluationOrderA.scheduledAt !== evaluationOrderB.scheduledAt) {
        return evaluationOrderA.scheduledAt - evaluationOrderB.scheduledAt;
      }

      // Sort by status: active first, then inactive/graduated
      const statusA = getScholarLifecycleStatus(a);
      const statusB = getScholarLifecycleStatus(b);
      if (statusA === 'active' && statusB !== 'active') return -1;
      if (statusA !== 'active' && statusB === 'active') return 1;
      return 0;
    });

  const assignableScholars = scholars.filter((s) => getScholarLifecycleStatus(s) === 'active');
  const normalizeInstrumentName = (value: unknown) =>
    String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const assignableInstrumentScholars = (instrumentType: string) => {
    const targetInstrument = normalizeInstrumentName(instrumentType);
    if (!targetInstrument) return [];
    return assignableScholars.filter((scholar) =>
      normalizeInstrumentName(scholar.assignedInstrument ?? (scholar as any).instrument) === targetInstrument
    );
  };

  // Scholar stats
  const allScholars = fetchedScholars.filter(u => u.role === 'scholar');
  
  const activeScholars = allScholars.filter(s => {
    return getScholarLifecycleStatus(s) === 'active';
  }).length;

  const selectedScholarId = String(selectedScholar?.id || '');
  const selectedScholarApplication = selectedScholarId
    ? scholarProfileApplicationsByUserId[selectedScholarId]
      || fetchedApplications.find((row) => String(row.user_id || '') === selectedScholarId)
    : undefined;
  const selectedScholarBirthdate = selectedScholar?.dateOfBirth
    || selectedScholar?.birthdate
    || selectedScholarApplication?.applicant_birthdate
    || '';
  const selectedScholarAge = calculateAgeFromBirthdate(String(selectedScholarBirthdate || ''))
    ?? selectedScholar?.age
    ?? selectedScholarApplication?.applicant_age
    ?? '';
  const selectedScholarTalentGroup = selectedScholar?.talentGroup
    || selectedScholarApplication?.talent_group
    || '';
  const composeAddressFromParts = (parts: Array<string | null | undefined>): string =>
    parts
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
  const composeAddressByPrefix = (source: any, prefix: 'perm' | 'resid'): string => {
    if (!source || typeof source !== 'object') return '';
    const street = source[`${prefix}Street`] ?? source[`${prefix}_street`];
    const barangay = source[`${prefix}Barangay`] ?? source[`${prefix}_barangay`];
    const city = source[`${prefix}City`] ?? source[`${prefix}_city`];
    const province = source[`${prefix}Province`] ?? source[`${prefix}_province`];
    const region = source[`${prefix}Region`] ?? source[`${prefix}_region`];
    return composeAddressFromParts([street, barangay, city, province, region]);
  };
  const parseCombinedAddress = (raw: string): { perm?: string; resid?: string } => {
    if (!raw) return {};
    const permanentMatch = raw.match(/Permanent:\s*([^|]+)/i);
    const residingMatch = raw.match(/Residing:\s*(.+)$/i);
    return {
      perm: permanentMatch?.[1]?.trim(),
      resid: residingMatch?.[1]?.trim(),
    };
  };
  const normalizeAddressForCompare = (value?: string) =>
    String(value || '')
      .toLowerCase()
      .replace(/\s*,\s*/g, ',')
      .replace(/\s+/g, ' ')
      .trim();
  const selectedScholarPersonalInfo =
    (selectedScholarApplication as any)?.personalInfo
    ?? (selectedScholarApplication as any)?.personal_info
    ?? {};
  const selectedScholarCombinedAddress = parseCombinedAddress(
    String(
      selectedScholar?.address
      || selectedScholarApplication?.applicant_address
      || ''
    ).trim()
  );
  const selectedScholarResidingAddress =
    selectedScholar?.residingAddress
    || (selectedScholarApplication as any)?.residing_address
    || (selectedScholarApplication as any)?.residingAddress
    || selectedScholarPersonalInfo?.residingAddress
    || selectedScholarPersonalInfo?.residing_address
    || composeAddressByPrefix(selectedScholarPersonalInfo, 'resid')
    || selectedScholarCombinedAddress.resid
    || selectedScholar?.address
    || selectedScholarApplication?.applicant_address
    || 'Not provided';
  const selectedScholarPermanentAddress =
    composeAddressFromParts([
      (selectedScholar as any)?.permanentStreet,
      (selectedScholar as any)?.permanentBarangay,
      (selectedScholar as any)?.permanentCity,
      (selectedScholar as any)?.permanentProvince,
      (selectedScholar as any)?.permanentRegion,
    ])
    || (selectedScholar as any)?.permanentAddress
    || (selectedScholarApplication as any)?.permanent_address
    || (selectedScholarApplication as any)?.permanentAddress
    || selectedScholarPersonalInfo?.permanentAddress
    || selectedScholarPersonalInfo?.permanent_address
    || composeAddressByPrefix(selectedScholarPersonalInfo, 'perm')
    || selectedScholarCombinedAddress.perm
    || selectedScholar?.address
    || selectedScholarApplication?.applicant_address
    || 'Not provided';
  const shouldShowPermanentAddress =
    selectedScholarPermanentAddress !== 'Not provided'
    && normalizeAddressForCompare(selectedScholarPermanentAddress) !== normalizeAddressForCompare(selectedScholarResidingAddress);
  const selectedScholarScholarship = (() => {
    const direct = Number(selectedScholar?.scholarshipPercentage);
    if (Number.isFinite(direct)) return direct;

    const latestEval = pickHighestEvaluation(
      evaluations
        .filter((e) => String(e.traineeId) === selectedScholarId)
        .filter((e) => inferEvaluationType(e) !== 'chapter')
    );
    const fromEval = Number(latestEval?.scholarshipPercentage);
    return Number.isFinite(fromEval) ? fromEval : 0;
  })();
  const localSelectedScholarInventoryItems = selectedScholar
    ? inventoryItems.filter((item) => String(item.userId) === String(selectedScholar.id))
    : [];
  const resolveAssignedScholarName = (item: any): string => {
    const directName = String(item?.assignedTo || '').trim();
    if (directName && directName !== '[object Object]' && !/^\d+$/.test(directName)) return directName;

    const assignedId = String(item?.userId || item?.assigned_to || item?.assignedTo || '').trim();
    if (!assignedId) return 'Not assigned';

    const scholar = scholars.find((candidate) => String(candidate?.id || '') === assignedId);
    return scholar?.name || 'Not assigned';
  };
  const parseUniformMeta = (description: unknown): { parts?: Array<{ key: string; size: string }> } | null => {
    const raw = String(description || '').trim();
    const prefix = 'TTUNC_UNIFORM_META::';
    if (!raw.startsWith(prefix)) return null;
    try {
      const parsed = JSON.parse(raw.slice(prefix.length));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };
  const resolveUniformParts = (item: any): Array<{ key: string; size: string }> => {
    if (Array.isArray(item?.parts) && item.parts.length > 0) return item.parts;
    const meta = parseUniformMeta(item?.description);
    if (Array.isArray(meta?.parts) && meta.parts.length > 0) return meta.parts;

    const fallbackParts: Array<{ key: string; size: string }> = [];
    const pushPart = (key: string, value: unknown) => {
      const size = String(value || '').trim();
      if (size) fallbackParts.push({ key, size });
    };

    pushPart('headdress', item?.headpieceSize ?? item?.headdressSize);
    pushPart('top', item?.topSize);
    pushPart('pants', item?.pantsSize);
    pushPart('shoes', item?.bandShoesSize ?? item?.shoesSize);
    pushPart('dress', item?.dressSize);

    return fallbackParts;
  };
  const toPartLabel = (value: string): string => {
    const normalized = String(value || '').replace(/_/g, ' ').trim();
    if (!normalized) return 'Part';
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
  };
  const selectedScholarAssignedInventoryItems = selectedScholarInventoryLoadFailed
    ? localSelectedScholarInventoryItems
    : selectedScholarInventoryItems;
  const selectedScholarAssignedUniforms = selectedScholarAssignedInventoryItems.filter((item) => item.type === 'uniform');
  const selectedScholarAssignedInstruments = selectedScholarAssignedInventoryItems.filter((item) => item.type === 'instrument');
  const selectedScholarTrainingInstrument =
    selectedScholar?.assignedInstrument
    || traineeInstruments[String(selectedScholar?.id || '')]
    || 'Not assigned during training';
  
  const evaluatedScholars = allScholars.filter(s => {
    const scholarUserId = String(s.id);
    return evaluations.some((e) => String(e.traineeId) === scholarUserId && e.rating >= 75 && inferEvaluationType(e) !== 'chapter');
  });
  const selectedEvaluationType: 'trainee_final' | 'scholar_renewal' = selectedTrainee?.role === 'scholar'
    ? 'scholar_renewal'
    : 'trainee_final';
  const selectedScholarAcademicRecord = selectedTrainee?.role === 'scholar'
    ? getScholarLatestAcademicRecord(selectedTrainee)
    : null;
  const selectedFinalAttemptStats = selectedTrainee
    ? getEvaluationAttemptStats(
        String(selectedTrainee.id),
        selectedEvaluationType,
        undefined,
        selectedScholarAcademicRecord?.semester,
        selectedScholarAcademicRecord ? String(selectedScholarAcademicRecord.year) : undefined,
      )
    : { attemptsUsed: 0, attemptsRemaining: MAX_EVALUATION_ATTEMPTS, highestRating: null };
  const selectedEvaluationAttemptLimit = selectedEvaluationType === 'scholar_renewal'
    ? MAX_SCHOLAR_RENEWAL_ATTEMPTS
    : MAX_EVALUATION_ATTEMPTS;
  const hasReachedFinalAttemptLimit = selectedFinalAttemptStats.attemptsUsed >= selectedEvaluationAttemptLimit;
  const isSelectedScholarRenewal = selectedTrainee?.role === 'scholar';
  const hasSelectedTraineeUnfinishedChapters = selectedTrainee && !isSelectedScholarRenewal
    ? hasUnfinishedChapters(selectedTrainee.id!)
    : false;
  const evaluationDialogDisabledReason = hasSelectedTraineeUnfinishedChapters
    ? 'Complete and evaluate all chapters before the Final Evaluation'
    : hasReachedFinalAttemptLimit
      ? `Maximum of ${selectedEvaluationAttemptLimit} attempts reached for this evaluation.`
      : undefined;
  const selectedChapterAttemptStats = selectedChapterForEval
    ? getEvaluationAttemptStats(selectedChapterForEval.traineeId, 'chapter', selectedChapterForEval.chapterNum)
    : { attemptsUsed: 0, attemptsRemaining: MAX_EVALUATION_ATTEMPTS, highestRating: null };
  const renewalRate = allScholars.length > 0 
    ? Math.round((evaluatedScholars.length / allScholars.length) * 100) 
    : 0;

  const openTraineeEvaluationFromCalendar = (payload: { traineeId?: number; userId?: number; name?: string }) => {
    const matchedTrainee = trainees.find((item: any) =>
      String(item?._rawTrainee?.id || item?.id || '') === String(payload.traineeId || '') ||
      String(item?.id || '') === String(payload.userId || '')
    );

    if (!matchedTrainee) {
      toast.error('Trainee record not found for this schedule.');
      return;
    }

    const rawScheduledAt = matchedTrainee?._rawTrainee?.final_evaluation_scheduled_at
      ?? matchedTrainee?._rawTrainee?.finalEvaluationScheduledAt
      ?? matchedTrainee?.finalEvaluationScheduledAt
      ?? matchedTrainee?.final_evaluation_scheduled_at;
    const scheduledAt = rawScheduledAt ? new Date(rawScheduledAt) : null;
    const today = new Date();
    if (
      !scheduledAt
      || Number.isNaN(scheduledAt.getTime())
      || scheduledAt.getFullYear() !== today.getFullYear()
      || scheduledAt.getMonth() !== today.getMonth()
      || scheduledAt.getDate() !== today.getDate()
    ) {
      toast.error('Final evaluation can only be opened on its scheduled date.');
      return;
    }

    const traineeId = String(matchedTrainee.id ?? '');
    const attendanceRate = calculateTraineeAttendanceStats(traineeId).attendanceRate;
    if (attendanceRate < 75) {
      toast.error(`Final evaluation requires at least 75% attendance. Current attendance: ${Math.round(attendanceRate)}%.`);
      return;
    }

    if (hasUnfinishedChapters(String(matchedTrainee.id))) {
      toast.error('Complete and pass all training chapters before the Final Evaluation.');
      return;
    }

    setCurrentView('training');
    setSelectedTrainee(matchedTrainee);
    setShowEvaluationDialog(true);
  };

  const openScholarRenewalFromCalendar = (payload: { traineeId?: number; userId?: number; name?: string; term?: { semester: string; year: number } }) => {
    const matchedScholar = fetchedScholars.find((item) =>
      item.role === 'scholar' &&
      (String(item.id || '') === String(payload.userId || '') || String(item.id || '') === String(payload.traineeId || ''))
    );

    if (!matchedScholar) {
      toast.error('Scholar record not found for this schedule.');
      return;
    }

    setScholarEvaluationFocus({ userId: Number(matchedScholar.id), nonce: Date.now(), term: payload.term });
    setCurrentView('scholarship');
  };

  const openScholarEvaluation = (userId: number) => {
    const matchedScholar = allScholars.find((item) => String(item.id) === String(userId));
    if (!matchedScholar) {
      toast.error('Scholar record not found.');
      return;
    }

    const linkedTrainee = trainees.find((trainee) =>
      String(trainee?._rawTrainee?.user_id ?? trainee?.user_id ?? '') === String(userId)
      || String(trainee?.user?.id ?? '') === String(userId)
      || String(trainee?.id ?? '') === String(userId),
    );
    const rawScheduledAt = (matchedScholar as any)?.renewal_evaluation_scheduled_at
      || matchedScholar?.renewalEvaluationScheduledAt
      || linkedTrainee?._rawTrainee?.renewal_evaluation_scheduled_at
      || linkedTrainee?._rawTrainee?.renewalEvaluationScheduledAt
      || linkedTrainee?.renewal_evaluation_scheduled_at
      || linkedTrainee?.renewalEvaluationScheduledAt;
    if (!rawScheduledAt) {
      toast.error('Set a renewal evaluation schedule before evaluating this scholar.');
      return;
    }
    const scheduledAt = new Date(rawScheduledAt);
    if (Number.isNaN(scheduledAt.getTime())) {
      toast.error('Invalid renewal evaluation schedule. Please reschedule.');
      return;
    }
    const now = new Date();
    const isScheduledDay =
      scheduledAt.getFullYear() === now.getFullYear()
      && scheduledAt.getMonth() === now.getMonth()
      && scheduledAt.getDate() === now.getDate();
    if (!isScheduledDay) {
      if (scheduledAt.getTime() < now.getTime()) {
        toast.error('This scholar has an overdue renewal evaluation schedule. Please reschedule first.');
      } else {
        toast.error('Renewal evaluation can only be opened on the scheduled date.');
      }
      return;
    }

    setSelectedTrainee(matchedScholar as any);
    setShowEvaluationDialog(true);
  };

  
  const today = new Date();
  const thirtyDaysLater = new Date();
  thirtyDaysLater.setDate(today.getDate() + 30);
  
  // Get chapter title for training modules
  const getChapterTitle = (chapterNum: number): string => {
    // Majorette-specific routine titles
    if (isMajorettes) {
      const majoretteRoutines = [
        'Basic Baton Grip & Handling', 'Body Alignment & Posture', 'Basic Twirls',
        'Figure Eight Patterns', 'Horizontal Spins', 'Vertical Tosses',
        'Single Toss Techniques', 'Double Toss Techniques', 'Triple Toss Techniques',
        'Cartwheel & Aerial Techniques', 'Illusion Tricks', 'Behind-the-Back Catches',
        'One-Hand Twirls', 'Two-Baton Coordination', 'Floor Work & Splits',
        'Dance Integration', 'Formation Transitions', 'Synchronized Routines',
        'Performance Expression', 'Stage Presence & Showmanship', 'Precision Timing',
        'Team Coordination', 'Solo Performance Skills', 'Flag Work Integration',
        'Costume & Equipment Care', 'Competition Routines', 'Show Design',
        'Leadership & Mentoring', 'Final Performance Review', 'Scholarship Evaluation'
      ];
      return majoretteRoutines[chapterNum - 1] || `Routine ${chapterNum}`;
    }
    
    // Dance Club-specific routine titles
    if (isDanceClub) {
      const danceRoutines = [
        'Basic Dance Positions & Posture', 'Body Alignment & Balance', 'Basic Steps & Footwork',
        'Rhythm & Musicality', 'Isolation Techniques', 'Coordination Drills',
        'Hip-Hop Foundations', 'Contemporary Techniques', 'Jazz Dance Basics',
        'Ballet Fundamentals', 'Modern Dance Elements', 'Flexibility & Stretching',
        'Turns & Pivots', 'Jumps & Leaps', 'Floor Work',
        'Partnering Basics', 'Formation Transitions', 'Synchronized Choreography',
        'Performance Expression', 'Stage Presence & Confidence', 'Precision Timing',
        'Team Coordination', 'Solo Performance Skills', 'Improvisation Techniques',
        'Costume & Appearance', 'Competition Choreography', 'Show Design',
        'Leadership & Mentoring', 'Final Performance Review', 'Scholarship Evaluation'
      ];
      return danceRoutines[chapterNum - 1] || `Routine ${chapterNum}`;
    }
    
    // Glee Club-specific routine titles
    if (isGleeClub) {
      const gleeRoutines = [
        'Vocal Warm-Up & Breathing', 'Posture & Vocal Health', 'Pitch & Intonation',
        'Sight-Reading Basics', 'Rhythmic Patterns', 'Dynamics & Expression',
        'Diction & Articulation', 'Vowel Shapes & Clarity', 'Blend & Balance',
        'Part Singing - Soprano', 'Part Singing - Alto', 'Part Singing - Tenor',
        'Part Singing - Bass', 'Harmony & Counterpoint', 'Choral Arrangements',
        'A Cappella Techniques', 'Vocal Runs & Riffs', 'Pop & Contemporary Styles',
        'Classical Repertoire', 'Gospel & Spiritual Songs', 'Musical Theater',
        'Stage Movement & Choreography', 'Microphone Technique', 'Performance Confidence',
        'Ensemble Cohesion', 'Solo Performance Skills', 'Competition Repertoire',
        'Concert Programming', 'Recording Techniques', 'Final Performance Review'
      ];
      return gleeRoutines[chapterNum - 1] || `Routine ${chapterNum}`;
    }
    
    // Marching Band modules
    const titles = [
      'Introduction to Basics', 'Posture and Breath Control', 'Tone Production',
      'Articulation Techniques', 'Rhythm and Timing', 'Scale Mastery',
      'Interval Training', 'Dynamic Control', 'Phrasing and Expression',
      'Sight Reading Basics', 'Ear Training', 'Music Theory Fundamentals',
      'Advanced Techniques', 'Performance Preparation', 'Stage Presence',
      'Ensemble Playing', 'Sectional Rehearsal', 'Marching Fundamentals',
      'Drill Formations', 'Precision and Timing', 'Musical Interpretation',
      'Solo Performance', 'Leadership Skills', 'Mentoring Techniques',
      'Equipment Care', 'Performance Anxiety Management', 'Competition Preparation',
      'Show Design Concepts', 'Final Performance Review', 'Scholarship Evaluation'
    ];
    return titles[chapterNum - 1] || `Module ${chapterNum}`;
  };

  // Handle set schedule (from pending applications)
  const handleSetSchedule = (app: Application) => {
    setSelectedApplication(app);
    setShowInterviewDialog(true);
  };

  // Schedule interview and send invitation email
  const handleScheduleInterview = async () => {
    // Collect missing fields
    const missingFields = [];
    if (!selectedApplication) {
      toast.error('No application selected');
      return;
    }
    if (!interviewForm.date) missingFields.push('Date');
    if (!interviewForm.time) missingFields.push('Time');

    if (missingFields.length > 0) {
      toast.error(`Please fill in: ${missingFields.join(', ')}`);
      return;
    }

    try {
      const personalInfo = selectedApplication.personalInfo;
      const applicantName = personalInfo?.name ?? selectedApplication.applicant_name ?? 'Applicant';
      const applicantEmail = personalInfo?.email ?? selectedApplication.applicant_email ?? '';

      if (!applicantEmail) {
        toast.error('Applicant email is missing. Please update applicant details first.');
        return;
      }

      // Call API to schedule the interview
      const scheduled_at = `${interviewForm.date} ${interviewForm.time}`;
      const scheduledInterviewResponse = await applicationClient.scheduleInterview(selectedApplication.id, {
        scheduled_at,
        venue: interviewForm.venue,
        notes: interviewForm.notes
      });

      const backendInterviewId = String(
        scheduledInterviewResponse?.interview?.id ??
        selectedApplication.id
      );

      const newInterview: InterviewSchedule = {
        id: backendInterviewId,
        applicationId: selectedApplication.id,
        applicantName,
        applicantEmail,
        date: interviewForm.date,
        time: interviewForm.time,
        venue: interviewForm.venue,
        status: 'scheduled',
        notes: interviewForm.notes
      };

      setInterviewSchedules([...interviewSchedules, newInterview]);

      setShowInterviewDialog(false);
      
      // Refetch applications to get updated data
      await refetchApplications();
      
      // Auto-send interview invitation email
      toast.success(`✅ Interview scheduled! Invitation email sent to ${applicantName}`);
      
      // Reset form
      setSelectedApplication(null);
      setInterviewForm({ date: '', time: '', venue: 'Music Building Room 201', notes: '' });
    } catch (err: any) {
      toast.error(err.message || 'Failed to schedule interview');
    }
  };

  // Handle approve from interview schedule
  const handleApproveInterview = async (interviewId: string) => {
    const interview = interviewSchedules.find(i => i.id === interviewId);
    if (!interview) return;

    try {
      // Call API to approve the application
      await applicationClient.approveApplication(interview.applicationId);

      // Remove interview from schedule
      setInterviewSchedules(prev => prev.filter(i => i.id !== interviewId));
      
      // Refetch applications to get updated data
      await refetchApplications();
      
      toast.success(`${interview.applicantName} has been approved and moved to Training Dashboard`);
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || 'Failed to approve application');
    }
  };

  // Handle reject from interview schedule
  const handleRejectInterview = async (interviewId: string) => {
    const interview = interviewSchedules.find(i => i.id === interviewId);
    if (!interview) return;

    try {
      // Call API to reject the application
      await applicationClient.declineApplication(interview.applicationId, 'Not meeting requirements', '');

      // Remove interview from schedule
      setInterviewSchedules(prev => prev.filter(i => i.id !== interviewId));
      
      // Refetch applications to get updated data
      await refetchApplications();
      
      toast.success(`${interview.applicantName} has been rejected`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to reject application');
    }
  };

  // View application details
  const handleViewApplication = (app: Application) => {
    setSelectedApplication(app);
    setShowApplicationDialog(true);
  };

  // Check if scholar is ready for evaluation
  const isReadyForEvaluation = (_scholarId: string) => {
    // Evaluation readiness is determined by the director
    return true;
  };

  // Helper functions for new evaluation form
  const calculateSectionATotal = () => {
    return calculateSectionTotal(evaluationForm.sectionA);
  };

  const calculateSectionAAverage = () => {
    return calculateSectionAverage(evaluationForm.sectionA).toFixed(2);
  };

  const calculateSectionBTotal = () => {
    return calculateSectionTotal(evaluationForm.sectionB);
  };

  const calculateSectionBAverage = () => {
    return calculateSectionAverage(evaluationForm.sectionB).toFixed(2);
  };

  const calculateSectionCTotal = () => {
    return calculateSectionTotal(evaluationForm.sectionC);
  };

  const calculateSectionCAverage = () => {
    return calculateSectionAverage(evaluationForm.sectionC).toFixed(2);
  };

  const calculateOverallRating = () => {
    const scores = calculateEvaluationScores({
      sectionA: evaluationForm.sectionA,
      sectionB: evaluationForm.sectionB,
      sectionC: evaluationForm.sectionC,
    });
    return scores.overallRating4.toFixed(2);
  };

  const getAdjectivalRating = () => {
    const scores = calculateEvaluationScores({
      sectionA: evaluationForm.sectionA,
      sectionB: evaluationForm.sectionB,
      sectionC: evaluationForm.sectionC,
    });
    return getOverallTalentScholarRating(scores.totalScore);
  };

  // Training handlers
  const calculateWeightedScore = () => {
    const scores = calculateEvaluationScores({
      sectionA: evaluationForm.sectionA,
      sectionB: evaluationForm.sectionB,
      sectionC: evaluationForm.sectionC,
    });
    return Math.round(scores.totalScore);
  };

  const handleSubmitEvaluation = async () => {
    if (!selectedTrainee) {
      toast.error('Please select a trainee');
      return;
    }

    const allRatings = [
      ...Object.values(evaluationForm.sectionA),
      ...Object.values(evaluationForm.sectionB),
      ...Object.values(evaluationForm.sectionC),
    ];

    if (allRatings.some((value) => Number(value) <= 0)) {
      toast.error('Please rate all criteria before submitting the final evaluation.');
      return;
    }

    try {
      // Scholar rows carry a user id, so resolve strictly to avoid matching another trainee.
      const backendTraineeId = selectedTrainee.role === 'scholar'
        ? findBackendTraineeIdFromUserId(traineesList, String(selectedTrainee.id))
        : resolveBackendTraineeId(String(selectedTrainee.id));
      if (!backendTraineeId) {
        toast.error('Unable to resolve trainee record. Please refresh and try again.');
        return;
      }

      const evaluationDate = new Date().toISOString().slice(0, 10);
      const finalScore = calculateWeightedScore();
      const autoScholarshipTier = getScholarshipPercentage(finalScore);
      const isScholarRenewal = selectedTrainee.role === 'scholar';
      const evaluationType = isScholarRenewal ? 'scholar_renewal' : 'trainee_final';
      const renewalAcademicRecord = isScholarRenewal
        ? getScholarLatestAcademicRecord(selectedTrainee)
        : null;

      const attemptStats = getEvaluationAttemptStats(
        String(selectedTrainee.id),
        evaluationType,
        undefined,
        renewalAcademicRecord?.semester,
        renewalAcademicRecord ? String(renewalAcademicRecord.year) : undefined,
      );

      const attemptLimit = evaluationType === 'scholar_renewal'
        ? MAX_SCHOLAR_RENEWAL_ATTEMPTS
        : MAX_EVALUATION_ATTEMPTS;
      if (attemptStats.attemptsUsed >= attemptLimit) {
        toast.error(`Maximum of ${attemptLimit} attempts reached for this evaluation.`);
        return;
      }

      if (isScholarRenewal && evaluationForm.recommendForRenewal === undefined) {
        toast.error('Please select a renewal recommendation before submitting the evaluation.');
        return;
      }

      const recommendForRenewalFlag = isScholarRenewal
        ? evaluationForm.recommendForRenewal === true
        : false;
      const renewalFailed = isScholarRenewal
        && (!recommendForRenewalFlag || finalScore < 75);
      if (renewalFailed && !evaluationForm.improvements.trim()) {
        toast.error('Add the reason this scholar did not qualify before submitting the evaluation.');
        return;
      }

      if (!isScholarRenewal && !evaluationForm.finalRecommendation) {
        toast.error('Please select a final recommendation before submitting the evaluation.');
        return;
      }

      const finalRecommendation = evaluationForm.finalRecommendation as 'accepted' | 'accepted_probation' | 'waitlisted' | 'not_qualified';
      if (!isScholarRenewal) {
        if (finalRecommendation === 'accepted' && finalScore < 75) {
          toast.error('Accepted as Talent Scholar requires at least 75%.');
          return;
        }
        if (finalRecommendation === 'accepted_probation' && finalScore < 75) {
          toast.error('Accepted with Probation requires at least 75%.');
          return;
        }
        if (finalRecommendation === 'waitlisted' && (finalScore < 60 || finalScore >= 75)) {
          toast.error('Waitlisted is only allowed for scores from 60% to 74%.');
          return;
        }
        if (finalRecommendation === 'not_qualified' && finalScore >= 60) {
          toast.error('Not Qualified is only allowed for scores below 60%.');
          return;
        }
      }

      const recommendation = isScholarRenewal
        ? (!recommendForRenewalFlag ? 'discontinue' : finalScore >= 75 ? 'continue' : finalScore >= 50 ? 'probation' : 'discontinue')
        : finalRecommendation === 'accepted'
        ? 'continue'
        : finalRecommendation === 'accepted_probation'
        ? 'probation'
        : finalRecommendation === 'waitlisted'
        ? 'waitlisted'
        : 'discontinue';
      const recommendForRenewalPersisted = isScholarRenewal
        ? recommendForRenewalFlag
        : finalRecommendation !== 'not_qualified';
      const shouldPromoteTrainee = !isScholarRenewal
        && finalScore >= 75
        && finalRecommendation === 'accepted';

      // Prepare evaluation data for backend (snake_case)
      const evaluationData = {
        trainee_id: backendTraineeId,
        rating: finalScore,
        recommendation,
        evaluation_date: evaluationDate,
        section_a: evaluationForm.sectionA,
        section_b: evaluationForm.sectionB,
        section_c: evaluationForm.sectionC,
        adjectival_rating: getAdjectivalRating(),
        scholarship_percentage: autoScholarshipTier,
        strengths: evaluationForm.strengths,
        improvements: evaluationForm.improvements,
        notes: renewalFailed
          ? evaluationForm.improvements.trim()
          : `Strengths: ${evaluationForm.strengths}\nAreas for Improvement: ${evaluationForm.improvements}`,
        recommend_for_renewal: recommendForRenewalPersisted,
        evaluation_type: evaluationType,
        semester: isScholarRenewal ? renewalAcademicRecord?.semester : undefined,
        academic_year: isScholarRenewal && renewalAcademicRecord ? String(renewalAcademicRecord.year) : undefined,
        rating_period: evaluationForm.ratingPeriod,
        status: 'submitted'
      };

      // Save to backend
      const savedEvaluation = await trainingClient.createEvaluation(evaluationData);

      // Create frontend object for state
      const savedEvaluationId = savedEvaluation?.id;
      if (!savedEvaluationId) {
        throw new Error('Evaluation was saved but backend did not return an ID');
      }

      const newEvaluation: Evaluation = {
        id: String(savedEvaluationId),
        traineeId: String(selectedTrainee.id),
        traineeName: selectedTrainee.name,
        date: new Date(),
        rating: finalScore,
        scholarshipPercentage: autoScholarshipTier,
        notes: renewalFailed
          ? evaluationForm.improvements.trim()
          : `Strengths: ${evaluationForm.strengths}\nAreas for Improvement: ${evaluationForm.improvements}`,
        status: 'submitted',
        // Include detailed evaluation sections
        sectionA: evaluationForm.sectionA,
        sectionB: evaluationForm.sectionB,
        sectionC: evaluationForm.sectionC,
        strengths: evaluationForm.strengths,
        improvements: evaluationForm.improvements,
        recommendForRenewal: recommendForRenewalPersisted,
        finalRecommendation: isScholarRenewal ? undefined : finalRecommendation,
        ratedBy: user.name,
        ratedDate: new Date().toLocaleDateString(),
        adjectivalRating: getAdjectivalRating(),
        overallRating: calculateOverallRating(),
        talentGroup: directorTalentGroup,
        semester: isScholarRenewal ? renewalAcademicRecord?.semester : undefined,
        academicYear: isScholarRenewal && renewalAcademicRecord ? String(renewalAcademicRecord.year) : undefined,
        evaluationType,
        attemptNo: Number(savedEvaluation?.attempt_no ?? savedEvaluation?.attemptNo ?? (attemptStats.attemptsUsed + 1)),
        attemptsUsed: Number(savedEvaluation?.attempts_used ?? savedEvaluation?.attemptsUsed ?? (attemptStats.attemptsUsed + 1)),
        attemptsRemaining: Number(savedEvaluation?.attempts_remaining ?? savedEvaluation?.attemptsRemaining ?? Math.max(0, attemptLimit - (attemptStats.attemptsUsed + 1))),
        isHighestAttempt: Boolean(savedEvaluation?.is_highest_attempt ?? savedEvaluation?.isHighestAttempt ?? true),
      };

      setEvaluations((prev) => [...prev, newEvaluation]);

      if (isScholarRenewal) {
        setRenewalRefreshKey((key) => key + 1);
      }
    
    // Send email based on pass/fail
    if (shouldPromoteTrainee) {
      try {
        await trainingClient.promoteTrainee(backendTraineeId);
      } catch (promoteErr: any) {
        throw new Error(promoteErr?.data?.message || promoteErr?.message || 'Failed to promote trainee');
      }

      toast.success(`${selectedTrainee.name} has PASSED with ${finalScore}% (${getAdjectivalRating()}). The scholarship is sent to admin for approval.`);

      await refetchTrainees();

      // Close trainee dialog; the promotion now waits for admin approval.
      setShowTraineeDialog(false);
      setSelectedTrainee(null);
    } else if (isScholarRenewal) {
      toast.success(`${selectedTrainee.name} renewal evaluation saved. Record the result from Scholarship Evaluation and Contract once the scheduled time starts.`);
    } else if (finalRecommendation === 'accepted_probation') {
      toast.warning(`${selectedTrainee.name} is accepted with probation. Keep trainee active and schedule a re-evaluation.`);
    } else if (finalRecommendation === 'waitlisted') {
      toast.warning(`${selectedTrainee.name} has been waitlisted. Evaluation saved.`);
    } else {
      toast.warning(`${selectedTrainee.name} scored ${finalScore}% and needs improvement. Evaluation saved.`);
      // Backend handles email notifications for failed evaluations
    }

    } catch (error: any) {
      const errorMessage = error.errors?.message || error.message || 'Failed to save evaluation';
      toast.error(`Error: ${errorMessage}`);
      console.error('Evaluation submission error:', error);
      return;
    }

    // Always close evaluation dialog and reset form
    setShowEvaluationDialog(false);
    setEvaluationForm(createBlankEvaluationForm(selectedTrainee?.talentGroup || directorTalentGroup || user?.talentGroup));
  };

  const handleScheduleFinalEvaluation = async (
    trainee: any,
    payload: { scheduled_at: string; venue: string }
  ) => {
    // Raw trainee rows already carry the trainee id; comparing their id to user_id would match another person's row.
    const isRawTraineeRow = trainee?.user_id !== undefined || trainee?.user !== undefined;
    const rawTraineeId = trainee?._rawTrainee?.id
      ?? (isRawTraineeRow
        ? trainee.id
        : traineesList.find((row: any) => String(row?.user_id ?? '') === String(trainee?.id ?? ''))?.id);
    const backendTraineeId = Number(rawTraineeId);
    if (!Number.isFinite(backendTraineeId) || backendTraineeId <= 0) {
      throw new Error('Unable to resolve trainee record. Please refresh and try again.');
    }

    const isScholar = trainee?.role === 'scholar'
      || trainee?.user?.role === 'scholar'
      || trainee?._rawTrainee?.user?.role === 'scholar';

    await trainingClient.updateTrainee(backendTraineeId, {
      ...(isScholar
        ? {
            renewal_evaluation_scheduled_at: payload.scheduled_at,
            renewal_evaluation_venue: payload.venue,
          }
        : {
            final_evaluation_scheduled_at: payload.scheduled_at,
            final_evaluation_venue: payload.venue,
          }),
    } as any);

    await refetchTrainees();
  };

  const handleGenerateAttendanceDates = () => {
    if (!dateGenerationForm.startDate || !dateGenerationForm.endDate) {
      toast.error('Please select both start and end dates');
      return;
    }

    if (dateGenerationForm.trainingDays.length === 0) {
      toast.error('Please select at least one training day');
      return;
    }

    let generatedDates: string[];
    try {
      generatedDates = generateTrainingDateKeys(
        dateGenerationForm.startDate,
        dateGenerationForm.endDate,
        dateGenerationForm.trainingDays,
      ).filter((date) => !trainingAttendance.some((record) => record.date === date));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to generate training dates');
      return;
    }

    if (generatedDates.length === 0) {
      toast.error('No new dates to add (dates may already exist or no matching days found)');
      return;
    }

    const saveGeneratedDates = async () => {
      try {
        const defaultAttendees = Object.fromEntries(
          trainees
            .map((t) => {
              const id = resolveAttendanceTraineeId(String(t._rawTrainee?.id || t.id));
              return id ? [String(id), 'unmarked'] : null;
            })
            .filter(Boolean) as Array<[string, 'unmarked']>
        );

        for (const date of generatedDates) {
          await syncAttendanceSessionToBackend(date, defaultAttendees, false);
        }

        await loadTrainingAttendanceFromBackend();
        toast.success(`Successfully generated ${generatedDates.length} attendance date(s)`);
        setShowAddDateDialog(false);
        setDateGenerationForm({
          startDate: '',
          endDate: '',
          frequency: 'weekly',
          trainingDays: []
        });
      } catch (err: any) {
        toast.error(err.message || 'Failed to generate attendance dates');
      }
    };

    void saveGeneratedDates();
  };

  // Chapter Locking System Helper Functions
  const isChapterLocked = (traineeId: string, chapterNum: number): boolean => {
    // Chapter 1 is always unlocked
    if (chapterNum === 1) return false;
    const previousChapter = chapterNum - 1;
    const prevDone = Boolean(chapterEvaluations[traineeId]?.[previousChapter]?.passed)
      || Boolean(getPersistedChapterEvaluation(traineeId, previousChapter)?.passed);
    return !prevDone;
  };

  function hasUnfinishedChapters(traineeId: string): boolean {
    for (let chapterNum = 1; chapterNum <= TOTAL_TRAINING_CHAPTERS; chapterNum++) {
      const localPassed = Boolean(chapterEvaluations[traineeId]?.[chapterNum]?.passed);
      const persistedPassed = Boolean(getPersistedChapterEvaluation(traineeId, chapterNum)?.passed);
      if (!localPassed && !persistedPassed) return true;
    }

    return false;
  }

  const resolveBackendTraineeId = (traineeId: string): number | null =>
    findBackendTraineeId(traineesList, traineeId);

  const buildNormalizedChapterMap = (chapters?: Record<string | number, boolean>): Record<string, boolean> => {
    const normalized: Record<string, boolean> = {};
    for (let i = 1; i <= TOTAL_TRAINING_CHAPTERS; i++) {
      normalized[String(i)] = Boolean(chapters?.[i] ?? chapters?.[String(i)]);
    }
    return normalized;
  };

  const persistTraineeTrainingState = async (
    traineeUserId: string,
    updates: {
      instrument?: string;
      voice?: string;
      chapters?: Record<string | number, boolean>;
    }
  ) => {
    const backendTraineeId = resolveBackendTraineeId(traineeUserId);
    if (!backendTraineeId) {
      toast.error('Unable to resolve trainee record. Please refresh and try again.');
      return;
    }

    const currentInstrument = updates.instrument ?? traineeInstruments[traineeUserId] ?? undefined;
    const currentVoice = updates.voice ?? traineeVoices[traineeUserId] ?? undefined;
    const normalizedChapters = buildNormalizedChapterMap(updates.chapters ?? traineeChapters[traineeUserId]);
    const latestCompletedChapter = Math.max(
      0,
      ...Object.entries(normalizedChapters)
        .filter(([, done]) => Boolean(done))
        .map(([chapter]) => Number(chapter))
        .filter((num) => Number.isFinite(num))
    );

    await trainingClient.updateTrainee(backendTraineeId, {
      instrument: currentInstrument,
      voice: currentVoice,
      chapters_completed: normalizedChapters,
      chapter: latestCompletedChapter > 0 ? `Chapter ${latestCompletedChapter}` : undefined,
    } as any);
  };

  // Handle chapter evaluation from ChapterEvaluationDialog component
  const handleChapterEvaluationComplete = async (chapterNum: number, scores: Record<string, number>, notes: string) => {
    if (!selectedChapterForEval) return;
    
    try {
      const { traineeId } = selectedChapterForEval;
      const backendTraineeId = resolveBackendTraineeId(traineeId);
      if (!backendTraineeId) {
        toast.error('Unable to resolve trainee record. Please refresh and try again.');
        return;
      }

      const chapterAttemptStats = getEvaluationAttemptStats(traineeId, 'chapter', chapterNum);
      if (chapterAttemptStats.attemptsUsed >= MAX_EVALUATION_ATTEMPTS) {
        toast.error(`Maximum of ${MAX_EVALUATION_ATTEMPTS} attempts reached for Chapter ${chapterNum}.`);
        return;
      }

      const scoreValues = Object.values(scores);
      const average = scoreValues.length > 0 ? scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length : 0;
      const passed = average >= 3.0; // Pass threshold
      const ratingOutOf100 = Math.max(1, Math.min(100, Math.round((average / 4) * 100)));
      const recommendation = passed ? 'continue' : 'probation';
      const evaluationDate = new Date().toISOString().slice(0, 10);

      const criteriaSummary = Object.entries(scores)
        .map(([criterion, value]) => `${criterion}: ${value}`)
        .join(', ');
      const chapterSummary = `Chapter ${chapterNum} | Avg: ${average.toFixed(2)}/4 | ${passed ? 'PASSED' : 'NEEDS IMPROVEMENT'} | Criteria: ${criteriaSummary}`;
      const combinedNotes = notes?.trim() ? `${notes.trim()}\n\n${chapterSummary}` : chapterSummary;
      
      // TrainingController@storeEvaluation requires rating/recommendation/evaluation_date fields.
      const chapterEvalData = {
        trainee_id: backendTraineeId,
        rating: ratingOutOf100,
        recommendation,
        evaluation_date: evaluationDate,
        evaluation_type: 'chapter',
        chapter_number: chapterNum,
        notes: combinedNotes,
        strengths: passed ? `Passed chapter ${chapterNum} evaluation.` : undefined,
        improvements: passed ? undefined : `Review chapter ${chapterNum} and re-evaluate after additional practice.`,
        status: 'submitted'
      };

      // Save to backend
      const savedChapterEvaluation = await trainingClient.createEvaluation(chapterEvalData);

      // Keep global evaluations list updated so attempt counters refresh immediately.
      const chapterEvalId = savedChapterEvaluation?.id;
      if (chapterEvalId) {
        const chapterEvaluationRow: Evaluation = {
          id: String(chapterEvalId),
          traineeId,
          traineeName: selectedTrainee?.name || '',
          date: new Date(),
          rating: ratingOutOf100,
          notes: combinedNotes,
          status: 'submitted',
          evaluationType: 'chapter',
          chapterNumber: chapterNum,
          attemptNo: Number(savedChapterEvaluation?.attempt_no ?? savedChapterEvaluation?.attemptNo ?? (chapterAttemptStats.attemptsUsed + 1)),
          attemptsUsed: Number(savedChapterEvaluation?.attempts_used ?? savedChapterEvaluation?.attemptsUsed ?? (chapterAttemptStats.attemptsUsed + 1)),
          attemptsRemaining: Number(savedChapterEvaluation?.attempts_remaining ?? savedChapterEvaluation?.attemptsRemaining ?? Math.max(0, MAX_EVALUATION_ATTEMPTS - (chapterAttemptStats.attemptsUsed + 1))),
          isHighestAttempt: Boolean(savedChapterEvaluation?.is_highest_attempt ?? savedChapterEvaluation?.isHighestAttempt ?? true),
        };

        setEvaluations((prev) => [...prev, chapterEvaluationRow]);
      }

      // If passed, auto-mark chapter as complete in traineeChapters and persist
      if (passed) {
        const previousChapters = traineeChapters[traineeId] || {};
        const nextChapters = {
          ...previousChapters,
          [chapterNum]: true,
        };
        setTraineeChapters(prev => ({
          ...prev,
          [traineeId]: nextChapters,
        }));
        try {
          await persistTraineeTrainingState(traineeId, { chapters: nextChapters });
          await refetchTrainees();
        } catch (persistErr: any) {
          // Roll back optimistic chapter completion when backend persistence fails.
          setTraineeChapters(prev => ({
            ...prev,
            [traineeId]: previousChapters,
          }));
          throw new Error(persistErr?.message || 'Failed to save chapter completion progress');
        }
      }

      // Update frontend evaluation state
      setChapterEvaluations(prev => ({
        ...prev,
        [traineeId]: {
          ...(prev[traineeId] || {}),
          [chapterNum]: {
            passed,
            score: Math.round(average * 100) / 100,
            notes,
            date: new Date()
          }
        }
      }));

      toast.success(`Chapter ${chapterNum} evaluation recorded. Average: ${average.toFixed(2)} – ${passed ? 'Passed ✓' : 'Needs Improvement ⚠'}`);
      setShowChapterEvalDialog(false);
      setSelectedChapterForEval(null);
    } catch (error: any) {
      const errorMessage = error.errors?.message || error.message || 'Failed to save chapter evaluation';
      toast.error(`Error: ${errorMessage}`);
      console.error('Chapter evaluation error:', error);
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-green-600'; // Good
    if (score >= 60) return 'text-yellow-600'; // Medium
    return 'text-red-600'; // Bad
  };

  // Form validation helpers
  const validateUpdateField = (fieldName: string, value: any) => {
    let error = '';
    switch (fieldName) {
      case 'category':
        if (!value || !value.trim()) error = 'Category is required';
        break;
      case 'date':
        if (!value) error = 'Date is required';
        break;
      case 'title':
        if (!value || !value.trim()) error = 'Title is required';
        break;
      case 'description':
        if (!value || !value.trim()) error = 'Description is required';
        break;
    }
    return error;
  };

  const handleUpdateFieldBlur = (fieldName: string) => {
    setUpdateFormTouched(prev => ({ ...prev, [fieldName]: true }));
    let value;
    switch (fieldName) {
      case 'category': value = latestUpdateForm.category; break;
      case 'date': value = latestUpdateForm.date; break;
      case 'title': value = latestUpdateForm.title; break;
      case 'description': value = latestUpdateForm.description; break;
      default: value = '';
    }
    const error = validateUpdateField(fieldName, value);
    setUpdateFormErrors(prev => ({ ...prev, [fieldName]: error }));
  };

  const handleCreateLatestUpdate = () => {
    // Prevent double submission
    if (isSubmittingUpdate) return;
    
    // Mark all fields as touched
    setUpdateFormTouched({
      category: true,
      date: true,
      title: true,
      description: true
    });
    
    // Validate all fields
    const errors = {
      category: validateUpdateField('category', latestUpdateForm.category),
      date: validateUpdateField('date', latestUpdateForm.date),
      title: validateUpdateField('title', latestUpdateForm.title),
      description: validateUpdateField('description', latestUpdateForm.description)
    };
    setUpdateFormErrors(errors);
    
    // Collect missing fields
    const missingFields = [];
    if (!latestUpdateForm.category) missingFields.push('Category');
    if (!latestUpdateForm.date) missingFields.push('Date');
    if (!latestUpdateForm.title) missingFields.push('Title');
    if (!latestUpdateForm.description) missingFields.push('Description');

    if (missingFields.length > 0) {
      toast.error(`Please fill in: ${missingFields.join(', ')}`);
      return;
    }

    // Set loading state
    setIsSubmittingUpdate(true);

    const createLatestUpdate = async () => {
      await announcementService.createAnnouncement({
        category: latestUpdateForm.category,
        date: latestUpdateForm.date,
        icon: latestUpdateForm.icon,
        title: latestUpdateForm.title,
        description: latestUpdateForm.description,
        talent_group: directorTalentGroup,
      } as any);

      await refetchLatestUpdates();

      toast.success('Latest update posted successfully!');
      setShowLatestUpdateDialog(false);
      setLatestUpdateForm({
        category: '',
        date: '',
        icon: 'trophy',
        title: '',
        description: ''
      });

      setUpdateFormTouched({
        category: false,
        date: false,
        title: false,
        description: false
      });
      setUpdateFormErrors({
        category: '',
        date: '',
        title: '',
        description: ''
      });
    };

    void createLatestUpdate()
      .catch(() => {
        toast.error('Failed to post latest update');
      })
      .finally(() => {
        setIsSubmittingUpdate(false);
      });
  };

  const deleteLatestUpdate = (updateId: string) => {
    const deleteUpdate = async () => {
      await announcementService.deleteAnnouncement(updateId);
      await refetchLatestUpdates();
    };

    void deleteUpdate().catch(() => {
      toast.error('Failed to delete update');
    });
  };

  const handleUpdateEdit = () => {
    if (!editingUpdate) return;

    // Validation
    const missingFields = [];
    if (!editingUpdate.category) missingFields.push('Category');
    if (!editingUpdate.date) missingFields.push('Date');
    if (!editingUpdate.title) missingFields.push('Title');
    if (!editingUpdate.description) missingFields.push('Description');

    if (missingFields.length > 0) {
      toast.error(`Please fill in: ${missingFields.join(', ')}`);
      return;
    }

    const saveEditedUpdate = async () => {
      await announcementService.updateAnnouncement(editingUpdate.id, {
        category: editingUpdate.category,
        date: editingUpdate.date,
        icon: editingUpdate.icon,
        title: editingUpdate.title,
        description: editingUpdate.description,
        talent_group: directorTalentGroup,
      } as any);

      await refetchLatestUpdates();
      toast.success('Update edited successfully!');
      setShowEditUpdateDialog(false);
      setEditingUpdate(null);
    };

    void saveEditedUpdate().catch(() => {
      toast.error('Failed to edit update');
    });
  };

  const handleChangeScholarStanding = async (scholarId: string, status: 'active' | 'inactive' | 'graduated') => {
    const backendTraineeId = resolveBackendTraineeId(String(scholarId));
    if (!backendTraineeId) {
      toast.error('Unable to update scholar status because the trainee record is missing.');
      return;
    }

    try {
      await trainingClient.updateTrainee(backendTraineeId, { member_status: status });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to update scholar status.');
      return;
    }

    setScholarAssignments((prev) => ({
      ...prev,
      [String(scholarId)]: {
        ...(prev[String(scholarId)] || { uniforms: [], instruments: [], accessories: [] }),
        status,
      },
    }));

    setFetchedScholars((prev) =>
      prev.map((scholar) =>
        String(scholar.id) === String(scholarId)
          ? {
              ...scholar,
              memberStatus: status,
              isActive: status === 'active',
            }
          : scholar
      )
    );
    setSelectedScholar((prev) =>
      prev && String(prev.id) === String(scholarId)
        ? {
            ...prev,
            memberStatus: status,
            isActive: status === 'active',
          }
        : prev
    );
    if (onUpdateUser) {
      onUpdateUser(String(scholarId), {
        memberStatus: status,
        isActive: status === 'active',
      });
    }

    await refetchTrainees();
    await onRefreshInventoryItems?.();
    toast.success(`Scholar standing updated to ${status}.`);
  };

  const handleAssignInstrument = async () => {
    // Collect missing fields
    const missingFields = [];
    if (!instrumentForm.instrumentType) missingFields.push('Instrument Type');
    if (!instrumentForm.serialNumber) missingFields.push('Serial Number');
    if (!instrumentForm.propertyTag.trim()) missingFields.push('Property Tag');
    if (!instrumentForm.instrumentName) missingFields.push('Brand & Model');

    if (missingFields.length > 0) {
      toast.error(`Please fill in: ${missingFields.join(', ')}`);
      return;
    }
    if (
      instrumentForm.assignedTo
      && !assignableInstrumentScholars(instrumentForm.instrumentType)
        .some((scholar) => String(scholar.id) === String(instrumentForm.assignedTo))
    ) {
      toast.error('The selected scholar must be reassigned to this instrument type before it can be issued.');
      return;
    }
    
    if (!onAddInventoryItem) {
      toast.error('Inventory creation is unavailable.');
      return;
    }

    const newItem = {
      id: '',
      userId: instrumentForm.assignedTo || '',
      itemName: instrumentForm.instrumentName,
      type: 'instrument' as const,
      condition: toBackendCondition(instrumentForm.condition),
      serialNumber: instrumentForm.serialNumber,
      propertyTag: instrumentForm.propertyTag.trim(),
      isPersonalOwned: instrumentForm.isPersonalOwned,
      instrumentType: instrumentForm.instrumentType,
      propertyType: instrumentForm.propertyType,
      assignedDate: instrumentForm.assignedTo ? new Date() : undefined,
      status: instrumentForm.assignedTo ? 'assigned' as const : 'available' as const,
    };

    try {
      await onAddInventoryItem(newItem);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Failed to add instrument.');
      return;
    }

    toast.success(`Instrument ${instrumentForm.serialNumber} created and ${instrumentForm.assignedTo ? 'assigned to scholar' : 'added to inventory'}!`);
    setShowAssignInstrumentDialog(false);
    setInstrumentForm({ 
      serialNumber: '',
      propertyTag: '',
      isPersonalOwned: false,
      instrumentName: '',
      instrumentType: '',
      condition: 'good',
      propertyType: 'unc-property',
      assignedTo: ''
    });
  };

  const handleAssignAccessory = async () => {
    // Collect missing fields
    const missingFields = [];
    if (!accessoryForm.accessoryName) missingFields.push('Accessory Name');
    if (!accessoryForm.accessoryType) missingFields.push('Accessory Type');

    if (missingFields.length > 0) {
      toast.error(`Please fill in: ${missingFields.join(', ')}`);
      return;
    }
    
    // Add to accessories data (not assigned to individual scholars)
    const newAccessory = {
      id: '',
      userId: '',
      itemName: accessoryForm.accessoryName,
      type: 'accessory' as const,
      condition: 'good' as const,
      accessoryType: accessoryForm.accessoryType,
      description: accessoryForm.description,
      quantity: accessoryForm.quantity,
      status: 'available' as const,
    };
    
    if (!onAddInventoryItem) {
      toast.error('Inventory creation is unavailable.');
      return;
    }

    try {
      await onAddInventoryItem(newAccessory);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Failed to add accessory.');
      return;
    }

    toast.success(`Accessory "${accessoryForm.accessoryName}" created successfully!`);
    setShowAssignAccessoryDialog(false);
    setAccessoryForm({ 
      accessoryName: '',
      accessoryType: '',
      quantity: 1,
      description: ''
    });
  };

  // Handler for assigning inventory items from existing inventory to scholars
  const handleAssignInventoryToScholar = async (itemType: 'uniform' | 'instrument' | 'accessory') => {
    if (!assignScholarId) {
      toast.error('Please select a scholar to assign this item to');
      return;
    }

    const scholar = assignableScholars.find(s => s.id === assignScholarId);
    if (!scholar) {
      toast.error('Selected scholar is not active or not found');
      return;
    }

    const scholarLifecycleStatus = getScholarLifecycleStatus(scholar);
    if (scholarLifecycleStatus !== 'active') {
      toast.error(`Cannot assign inventory. ${scholar.name} is ${scholarLifecycleStatus}.`);
      return;
    }

    let itemToUpdate: any = null;

    if (itemType === 'uniform') {
      itemToUpdate = selectedUniform;
    } else if (itemType === 'instrument') {
      itemToUpdate = selectedInstrument;
    } else if (itemType === 'accessory') {
      itemToUpdate = selectedAccessory;
    }

    if (!itemToUpdate) {
      toast.error('No item selected');
      return;
    }
    if (
      itemType === 'instrument'
      && normalizeInstrumentName(scholar.assignedInstrument ?? (scholar as any).instrument)
        !== normalizeInstrumentName(itemToUpdate.instrumentType)
    ) {
      toast.error('This item must match the scholar’s assigned instrument. Reassign the scholar’s instrument first.');
      return;
    }

    if (itemType === 'accessory') {
      if (!onAssignAccessory || !itemToUpdate.id) {
        toast.error('Accessory assignment is unavailable.');
        return;
      }

      const quantity = Number(accessoryAssignmentQuantity);
      if (!Number.isInteger(quantity) || quantity < 1) {
        toast.error('Enter a whole number of at least 1.');
        return;
      }
      if (quantity > Number(itemToUpdate.quantity ?? 0)) {
        toast.error('The requested quantity exceeds the available stock.');
        return;
      }

      try {
        await Promise.resolve(onAssignAccessory(String(itemToUpdate.id), assignScholarId, quantity));
        toast.success(`${quantity} ${itemToUpdate.itemName || 'accessory'} assigned to ${scholar.name}.`);
        setAssignScholarId('');
        setShowViewAccessoryDialog(false);
        setSelectedAccessory(null);
        return;
      } catch (error: any) {
        toast.error(error?.response?.data?.message || error?.message || 'Failed to assign accessory.');
        return;
      }
    }

    const updatedItem = {
      ...itemToUpdate,
      status: 'assigned' as const,
      userId: assignScholarId,
      assignedDate: new Date(),
      assignedTo: scholar.name,
    };

    try {
      if (onUpdateInventoryItem) {
        await Promise.resolve(
          onUpdateInventoryItem(updatedItem.id, {
            status: 'assigned',
            userId: assignScholarId,
          })
        );
      }

      if (itemType === 'uniform') {
        setSelectedUniform(updatedItem);
      } else if (itemType === 'instrument') {
        setSelectedInstrument(updatedItem);
      } else if (itemType === 'accessory') {
        setSelectedAccessory(updatedItem);
      }

      toast.success(`${itemType.charAt(0).toUpperCase() + itemType.slice(1)} assigned to ${scholar.name} successfully!`);

      // Reset and close dialog
      setAssignScholarId('');
      if (itemType === 'uniform') {
        setShowViewUniformDialog(false);
      } else if (itemType === 'instrument') {
        setShowViewInstrumentDialog(false);
      } else if (itemType === 'accessory') {
        setShowViewAccessoryDialog(false);
      }

      // Force re-render to show updated inventory
      setInventoryUpdateTrigger(prev => prev + 1);
      setSelectedUniform(null);
      setSelectedInstrument(null);
      setSelectedAccessory(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to assign inventory item.');
    }
  };

  const handleMarkReturnPending = async (item: any, kind: 'uniform' | 'instrument') => {
    if (!onUpdateInventoryItem || !item?.id) return;

    try {
      setInventoryActionItemId(String(item.id));
      await Promise.resolve(onUpdateInventoryItem(String(item.id), { status: 'return_pending' }));
      if (kind === 'uniform') {
        setSelectedUniform((prev: any) => (prev ? { ...prev, status: 'return_pending' } : prev));
      } else {
        setSelectedInstrument((prev: any) => (prev ? { ...prev, status: 'return_pending' } : prev));
      }
      toast.success('Item marked as return pending.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to mark item for return.');
    } finally {
      setInventoryActionItemId(null);
    }
  };

  const handleCompleteReturn = async (
    item: any,
    kind: 'uniform' | 'instrument',
    pieces?: Array<{ id: number; condition: 'excellent' | 'good' | 'fair' | 'needs_repair' | 'damaged' }>,
  ) => {
    if (!onCompleteInventoryReturn || !item?.id) return;

    try {
      setInventoryActionItemId(String(item.id));
      const result = await Promise.resolve(onCompleteInventoryReturn(String(item.id), pieces));
      const remainingStatus = (result as { status?: string } | undefined)?.status;
      if (kind === 'uniform' && (remainingStatus === 'assigned' || remainingStatus === 'return_pending')) {
        setSelectedUniform((prev: any) => (prev ? { ...prev, status: remainingStatus } : prev));
        toast.success('Marked pieces returned. The rest are still with the scholar.');
        return;
      }
      if (kind === 'uniform') {
        setSelectedUniform((prev: any) => (prev ? {
          ...prev,
          status: remainingStatus ?? 'returned',
          userId: '',
          assignedTo: '',
          sanitationStatus: 'needs_cleaning',
        } : prev));
      } else {
        setSelectedInstrument((prev: any) => (prev ? { ...prev, status: 'returned', userId: '', assignedTo: '' } : prev));
      }
      toast.success('Return completed successfully.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to complete return.');
    } finally {
      setInventoryActionItemId(null);
    }
  };

  const handleCancelReturn = async (item: any, kind: 'uniform' | 'instrument') => {
    if (!onCancelInventoryReturn || !item?.id) return;

    try {
      setInventoryActionItemId(String(item.id));
      await Promise.resolve(onCancelInventoryReturn(String(item.id)));
      if (kind === 'uniform') {
        setSelectedUniform((prev: any) => (prev ? { ...prev, status: 'assigned' } : prev));
      } else {
        setSelectedInstrument((prev: any) => (prev ? { ...prev, status: 'assigned' } : prev));
      }
      toast.success('Return request cancelled.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to cancel return request.');
    } finally {
      setInventoryActionItemId(null);
    }
  };

  const confirmPendingAction = async () => {
    if (!pendingConfirmation) return;

    try {
      setIsProcessingConfirmation(true);

      if (pendingConfirmation.kind === 'instrument-condition') {
        if (selectedInstrument && onUpdateInventoryItem) {
          const backendCondition = toBackendCondition(pendingConfirmation.value);
          setSelectedInstrument((prev: any) => (prev ? { ...prev, condition: backendCondition } : prev));
          await Promise.resolve(onUpdateInventoryItem(selectedInstrument.id, { condition: backendCondition }));
          toast.success('Instrument condition updated.');
        }
      } else if (pendingConfirmation.kind === 'uniform-reassign') {
        await handleAssignInventoryToScholar('uniform');
      } else if (pendingConfirmation.kind === 'instrument-reassign') {
        await handleAssignInventoryToScholar('instrument');
      } else if (pendingConfirmation.kind === 'instrument-return-complete') {
        if (selectedInstrument) {
          await handleCompleteReturn(selectedInstrument, 'instrument');
        }
      } else if (pendingConfirmation.kind === 'uniform-return-cancel') {
        if (selectedUniform) {
          await handleCancelReturn(selectedUniform, 'uniform');
        }
      } else if (pendingConfirmation.kind === 'instrument-return-cancel') {
        if (selectedInstrument) {
          await handleCancelReturn(selectedInstrument, 'instrument');
        }
      } else if (pendingConfirmation.kind === 'member-status') {
        await handleChangeScholarStanding(pendingConfirmation.scholarId, pendingConfirmation.status);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Action cancelled due to an unexpected error.');
    } finally {
      setIsProcessingConfirmation(false);
      setPendingConfirmation(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      {/* Skip to main content — WCAG 2.4.1 */}
      <SkipToContent />

      <div className="sticky top-0 z-50">
      <DirectorHeader
        userName={user.name}
        talentGroup={directorTalentGroup}
        talentGroups={user.talent_groups}
        unreadNotifications={unreadNotifications}
        onNotificationsClick={onNotificationsClick}
        onOpenSettings={(tab) => onViewChange?.('settings', tab)}
        onLogout={() => setShowLogoutConfirmation(true)}
      />

      {/* ── Navigation Tab Bar ── */}
      <nav className="bg-white border-b border-[#E2E8F0]" aria-label="Director dashboard sections">
        <div className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px]">
          <div className="flex gap-0 overflow-x-auto" role="tablist" aria-label="Dashboard views">
            {(
              [
                { key: 'recruitment',   icon: Users,          label: 'Application' },
                { key: 'training',      icon: GraduationCap,  label: 'Training'    },
                { key: 'member-profile',icon: User,           label: 'Members'     },
                { key: 'scholarship',   icon: Award,          label: 'Scholarship' },
                { key: 'engagement',    icon: Calendar,       label: 'Engagement'  },
                { key: 'documents',     icon: FileText,       label: 'Documents'   },
              ] as const
            ).map(({ key, icon: Icon, label }) => {
              const active = currentView === key;
              return (
                <button
                  key={key}
                  role="tab"
                  aria-selected={active}
                  aria-controls={`tab-panel-${key}`}
                  onClick={() => setCurrentView(key)}
                  className={`relative flex items-center gap-2 px-4 py-3.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 border-b-2 ${
                    active
                      ? 'border-[#7A1E1E] text-[#7A1E1E]'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A] hover:border-[#E2E8F0]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>
      </div>

      <main id="main-content" className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px] py-6">
        {/* Navigation Tabs */}
        <Tabs value={currentView} onValueChange={(v) => setCurrentView(v as any)} className="space-y-6">
          {isDashboardLoading && (
            <section className="rounded-lg border border-[#e0e0e0] bg-white p-4">
              <div className="space-y-3 animate-pulse">
                <div className="h-4 w-56 rounded bg-[#E5E7EB]" />
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div className="h-16 rounded-lg bg-[#F1F5F9]" />
                  <div className="h-16 rounded-lg bg-[#F1F5F9]" />
                  <div className="h-16 rounded-lg bg-[#F1F5F9]" />
                  <div className="h-16 rounded-lg bg-[#F1F5F9]" />
                </div>
              </div>
            </section>
          )}

          {/* RECRUITMENT TAB */}
          <DirectorRecruitmentTab
            pendingApps={pendingApps}
            scheduledInterviews={scheduledInterviews}
            applicationsThisWeek={applicationsThisWeek}
            filteredApplications={filteredApplications}
            interviewSchedules={interviewSchedules}
            handleViewApplication={handleViewApplication}
            handleSetSchedule={handleSetSchedule}
            handleApproveInterview={handleApproveInterview}
            handleRejectInterview={handleRejectInterview}
            onApprovalSuccess={refetchApplications}
            onOpenTraineeEvaluationFromCalendar={openTraineeEvaluationFromCalendar}
            onOpenScholarRenewalFromCalendar={openScholarRenewalFromCalendar}
          />

          {/* TRAINING TAB */}
          <DirectorTrainingTab
            trainees={trainees}
            deactivatedTrainees={deactivatedTrainees}
            trainingCompletionRate={trainingCompletionRate}
            traineeSearchTerm={traineeSearchTerm}
            setTraineeSearchTerm={setTraineeSearchTerm}
            traineeStatuses={traineeStatuses}
            traineeChapters={traineeChapters}
            traineeInstruments={traineeInstruments}
            traineeVoices={traineeVoices}
            showInstrumentInTraineeTables={!isMajorettes && !isDanceClub}
            assignmentColumnLabel={isGleeClub ? 'Voice Part' : 'Instrument'}
            trainingAttendance={trainingAttendance}
            selectedAttendanceDate={selectedTrainingAttendanceDate}
            setSelectedAttendanceDate={setSelectedTrainingAttendanceDate}
            isTrainingComplete={(trainee) => !hasUnfinishedChapters(String(trainee.id))}
            setTrainingAttendance={setTrainingAttendance}
            setSelectedTrainee={setSelectedTrainee}
            setShowTraineeDialog={setShowTraineeDialog}
            setSelectedTraineePerformance={setSelectedTraineePerformance}
            setShowTraineePerformanceDialog={setShowTraineePerformanceDialog}
            setShowAddDateDialog={setShowAddDateDialog}
            setShowSummaryReportDialog={setShowSummaryReportDialog}
            setShowEvaluationDialog={setShowEvaluationDialog}
            onScheduleFinalEvaluation={handleScheduleFinalEvaluation}
            onSyncAttendanceSession={async (sessionDate, attendees, noPractice, traineeId) => {
              await syncAttendanceSessionToBackend(sessionDate, attendees, noPractice, traineeId);
              await loadTrainingAttendanceFromBackend();
            }}
            evaluations={evaluations}
            onReactivateTrainee={handleReactivateTrainee}
          />

          {/* MEMBER-PROFILE TAB */}
          <DirectorMemberProfileTab
            activeScholars={activeScholars}
            renewalRate={renewalRate}
            assignedUniformsCount={assignedUniformsCount}
            assignedInstrumentsCount={assignedInstrumentsCount}
            isDanceClub={isDanceClub}
            isMarchingBand={isMarchingBand}
            isGleeClub={isGleeClub}
            isMajorettes={isMajorettes}
            scholars={scholars}
            scholarAssignments={scholarAssignments}
            traineeVoices={traineeVoices}
            evaluations={evaluations}
            isReadyForEvaluation={isReadyForEvaluation}
            setSelectedScholar={setSelectedScholar}
            setShowScholarDialog={setShowScholarDialog}
            setSelectedScholarForPerformance={setSelectedScholarForPerformance}
            setShowPerformanceDialog={setShowPerformanceDialog}
            statusFilter={statusFilter}
            setStatusFilter={(v: string) => setStatusFilter(v as 'active' | 'inactive' | 'all')}
            scholarSearchTerm={scholarSearchTerm}
            setScholarSearchTerm={setScholarSearchTerm}
            inventoryTab={inventoryTab}
            setInventoryTab={(v: string) => setInventoryTab(v as 'uniforms' | 'instruments' | 'accessories' | 'returns')}
            filteredUniforms={filteredUniforms}
            setSelectedUniform={setSelectedUniform}
            setAssignScholarId={setAssignScholarId}
            setShowViewUniformDialog={setShowViewUniformDialog}
            onAddInventoryItem={onAddInventoryItem}
            instrumentFilters={instrumentFilters}
            setInstrumentFilters={setInstrumentFilters}
            instrumentTypes={instrumentTypes}
            filteredInstruments={filteredInstruments}
            setShowAssignInstrumentDialog={setShowAssignInstrumentDialog}
            setSelectedInstrument={setSelectedInstrument}
            setShowViewInstrumentDialog={setShowViewInstrumentDialog}
            accessoryFilters={accessoryFilters}
            setAccessoryFilters={setAccessoryFilters}
            accessoryTypes={accessoryTypes}
            filteredAccessories={filteredAccessories}
            setShowAssignAccessoryDialog={setShowAssignAccessoryDialog}
            setSelectedAccessory={setSelectedAccessory}
            setShowViewAccessoryDialog={setShowViewAccessoryDialog}
            pendingReturnItems={pendingReturnItems}
            returnReviewItems={returnReviewItems}
            onUpdateInventoryItem={onUpdateInventoryItem}
            onCompleteInventoryReturn={onCompleteInventoryReturn}
          />

          {/* SCHOLARSHIP TAB */}
          <DirectorScholarshipTab
            trainees={trainees}
            allScholars={allScholars}
            evaluations={evaluations}
            getScoreColor={getScoreColor}
            isDanceClub={isDanceClub}
            isMarchingBand={isMarchingBand}
            isGleeClub={isGleeClub}
            onRenewalDataChanged={loadRenewalGradeRequests}
            onEvaluateScholar={openScholarEvaluation}
            renewalRefreshKey={renewalRefreshKey}
            focusScholar={scholarEvaluationFocus}
            keepMounted={visitedViews.scholarship}
          />

          {/* ENGAGEMENT TAB */}
          <TabsContent
            value="engagement"
            id="tab-panel-engagement"
            role="tabpanel"
            aria-label="Engagement"
            className="space-y-6"
            forceMount={visitedViews.engagement ? true : undefined}
          >
            <DirectorEngagementRehearsalView
              talentGroup={user.talentGroup || ''}
              onEventsChanged={refetchEngagementRequests}
              initialModule={initialEngagementModule}
              initialMode={initialEngagementMode}
              initialDate={initialEngagementDate}
            />
          </TabsContent>

          {/* DOCUMENTS TAB */}
          <TabsContent
            value="documents"
            id="tab-panel-documents"
            role="tabpanel"
            aria-label="Documents"
            className="space-y-6"
            forceMount={visitedViews.documents ? true : undefined}
          >
            <DocumentsDashboard 
              user={user}
              onLogout={onLogout}
              onNavigateBack={() => {}}
              contentOnly={true}
              restrictToGroup={user.talentGroup}
              showExcuseAttachments={true}
            />

            {/* Latest Updates */}
            <section className="rounded-[12px] border-[0.8px] border-[#E0E0E0] bg-white p-5 shadow-[0px_2px_8px_0px_rgba(0,0,0,0.08)]">
              <div className="mb-4 flex items-center justify-between border-b border-[#EEF2F7] pb-3">
                <h2 className="text-base font-semibold text-[#0F172A]">Latest Updates</h2>
                <Button size="sm" onClick={() => setShowLatestUpdateDialog(true)}>
                  Post Update
                </Button>
              </div>
              {latestUpdates.length === 0 ? (
                <div className="flex items-center gap-2 py-2 text-sm text-[#64748B]">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  <p>No updates posted yet.</p>
                </div>
              ) : (
                <ul className="divide-y divide-[#E2E8F0]">
                  {latestUpdates.map((update) => (
                    <li key={update.id} className="flex items-start justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0F172A] truncate">{update.title}</p>
                        <p className="text-xs text-[#64748B]">{update.category} · {update.date}</p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Edit update ${update.title}`}
                          onClick={() => {
                            setEditingUpdate(update);
                            setShowEditUpdateDialog(true);
                          }}
                        >
                          <Edit className="w-4 h-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete update ${update.title}`}
                          onClick={() => deleteLatestUpdate(update.id)}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </TabsContent>
        </Tabs>
      </main>

      {/* Application Details Dialog */}
      <ApplicationDetailsDialog
        open={showApplicationDialog}
        onOpenChange={setShowApplicationDialog}
        application={selectedApplication}
      />

      {/* Schedule Interview Dialog */}
      <Dialog open={showInterviewDialog} onOpenChange={setShowInterviewDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Interview</DialogTitle>
            <DialogDescription>
              Set interview date and time for {selectedApplication?.personalInfo?.name || selectedApplication?.applicant_name || 'selected applicant'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="interview-date">Interview Date <span className="text-red-600">*</span></Label>
              <Input
                id="interview-date"
                type="date"
                min={new Date().toLocaleDateString('en-CA')}
                value={interviewForm.date}
                onChange={(e) => setInterviewForm({ ...interviewForm, date: e.target.value })}
                className="border-[#D1D5DC] bg-white cursor-pointer"
                style={{ colorScheme: 'light' }}
                required
                aria-required="true"
              />
            </div>
            <div>
              <Label htmlFor="interview-time">Time <span className="text-red-600">*</span></Label>
              <Input
                id="interview-time"
                type="time"
                value={interviewForm.time}
                onChange={(e) => setInterviewForm({ ...interviewForm, time: e.target.value })}
                className="border-[#D1D5DC] bg-white cursor-pointer"
                style={{ colorScheme: 'light' }}
                required
                aria-required="true"
              />
            </div>
            <div>
              <Label htmlFor="interview-venue">Venue</Label>
              <Input
                id="interview-venue"
                value={interviewForm.venue}
                onChange={(e) => setInterviewForm({ ...interviewForm, venue: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="interview-notes">Notes (Optional)</Label>
              <Textarea
                id="interview-notes"
                value={interviewForm.notes}
                onChange={(e) => setInterviewForm({ ...interviewForm, notes: e.target.value })}
                placeholder="Additional notes for the interview..."
                rows={3}
                className="border border-[#E0E0E0]"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowInterviewDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleScheduleInterview}
              disabled={!interviewForm.date || !interviewForm.time}
              className="bg-[#7A1E1E] hover:bg-[#6A1919] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4 mr-2" />
              Send Schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Trainee Details Dialog */}
      <TraineeDetailsDialog
        open={showTraineeDialog}
        onOpenChange={setShowTraineeDialog}
        trainee={selectedTrainee}
        applications={fetchedApplications as any}
        trainingAttendance={trainingAttendance}
        traineeInstruments={traineeInstruments}
        traineeVoices={traineeVoices}
        isMarchingBand={isMarchingBand}
        isGleeClub={isGleeClub}
        onDeactivateClick={() => {
          setTraineeToDeactivate(selectedTrainee);
          setDeactivationReason('');
          setShowTraineeDialog(false);
          setShowDeactivateWarning(true);
        }}
        onClose={() => setShowTraineeDialog(false)}
      />


      {/* Deactivate Warning Dialog */}
      <Dialog open={showDeactivateWarning} onOpenChange={setShowDeactivateWarning}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#7A1E1E]">
              <AlertCircle className="w-5 h-5" />
              Confirm Deactivation
            </DialogTitle>
            <DialogDescription>
              You are about to deactivate {traineeToDeactivate?.name}.
            </DialogDescription>
          </DialogHeader>
          <Alert className="bg-[#7A1E1E]/5 border-[#7A1E1E]/20">
            <AlertCircle className="h-4 w-4 text-[#7A1E1E]" />
            <AlertDescription className="text-[#1A1A1A]">
              <p className="mb-2">This action will:</p>
              <ul className="list-disc list-inside space-y-1">
                <li>Remove them from the active trainees list</li>
                <li>Prevent them from appearing in training rosters</li>
                <li>Stop including them in attendance checks</li>
                <li>Mark them as deactivated in the system</li>
              </ul>
            </AlertDescription>
          </Alert>
          <p className="text-sm text-[#6c757d]">
            You can reactivate them later from the Settings → Administration → Deactivated Members section if needed.
          </p>
          <div>
            <Label htmlFor="deactivation-reason" className="text-[#6c757d] text-xs">Reason / Notes</Label>
            <Textarea
              id="deactivation-reason"
              placeholder="Add reason for deactivation..."
              value={deactivationReason}
              onChange={(e) => setDeactivationReason(e.target.value)}
              className="mt-1"
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              className="border-[#6C757D] text-[#6C757D] hover:bg-[#6C757D] hover:text-white"
              onClick={() => {
                setShowDeactivateWarning(false);
                setTraineeToDeactivate(null);
                setDeactivationReason('');
              }}
            >
              Cancel
            </Button>
            <Button
              className="bg-[#7A1E1E] hover:bg-[#6A1919] text-white"
              onClick={() => {
                const deactivateTrainee = async () => {
                  if (!traineeToDeactivate) return;

                  const backendTraineeId = resolveBackendTraineeId(String(traineeToDeactivate.id));
                  if (!backendTraineeId) {
                    toast.error('Unable to resolve trainee record. Please refresh and try again.');
                    return;
                  }

                  await trainingClient.updateTrainee(backendTraineeId, {
                    current_status: 'dropped',
                    deactivation_note: deactivationReason.trim() || null,
                  } as any);

                  await refetchTrainees();
                  toast.success(`${traineeToDeactivate.name} has been deactivated`);
                  setShowDeactivateWarning(false);
                  setTraineeToDeactivate(null);
                  setDeactivationReason('');
                  setShowTraineeDialog(false);
                };

                void deactivateTrainee().catch((err: any) => {
                  toast.error(err?.message || 'Failed to deactivate trainee');
                });
              }}
            >
              Deactivate Trainee
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Evaluation Dialog */}
      <EvaluationFormDialog
        open={showEvaluationDialog}
        onOpenChange={setShowEvaluationDialog}
        selectedTrainee={selectedTrainee!}
        evaluationMode={selectedTrainee?.role === 'scholar' ? 'scholar_renewal' : 'trainee_final'}
        evaluationForm={evaluationForm as any}
        setEvaluationForm={setEvaluationForm as any}
        onSubmit={handleSubmitEvaluation}
        calculateSectionATotal={calculateSectionATotal}
        calculateSectionAAverage={calculateSectionAAverage}
        calculateSectionBTotal={calculateSectionBTotal}
        calculateSectionBAverage={calculateSectionBAverage}
        calculateSectionCTotal={calculateSectionCTotal}
        calculateSectionCAverage={calculateSectionCAverage}
        calculateOverallRating={calculateOverallRating}
        getAdjectivalRating={getAdjectivalRating}
        currentUser={user}
        isDisabled={Boolean(selectedTrainee && (hasSelectedTraineeUnfinishedChapters || hasReachedFinalAttemptLimit))}
        disabledReason={evaluationDialogDisabledReason}
        attemptsUsed={selectedFinalAttemptStats.attemptsUsed}
        maxAttempts={selectedEvaluationAttemptLimit}
        highestScore={selectedFinalAttemptStats.highestRating}
      />

      {/* Per-Chapter Evaluation Dialog */}
      {selectedChapterForEval && (
        <ChapterEvaluationDialog
          open={showChapterEvalDialog}
          onOpenChange={setShowChapterEvalDialog}
          chapterNum={selectedChapterForEval.chapterNum}
          traineeName={selectedTrainee?.name || ''}
          onComplete={handleChapterEvaluationComplete}
          attemptsUsed={selectedChapterAttemptStats.attemptsUsed}
          maxAttempts={MAX_EVALUATION_ATTEMPTS}
          highestScore={selectedChapterAttemptStats.highestRating}
        />
      )}

      {/* Trainee Performance Dialog */}
      <Dialog open={showTraineePerformanceDialog} onOpenChange={setShowTraineePerformanceDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-[790px] h-[90vh] max-h-[900px] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle>Training Progress</DialogTitle>
            <DialogDescription>
              {isMajorettes ? 'Track majorette routines and training progress' : isDanceClub ? 'Track dance routines and training progress' : isGleeClub ? 'Track vocal routines and training progress' : 'Assign instrument and track training modules'}
            </DialogDescription>
          </DialogHeader>
          {selectedTraineePerformance && (() => {
            const traineeId = selectedTraineePerformance.id!;
            // Determine talent group from trainee data (fallback to director's group)
            const traineeTalentGroup = (
              selectedTraineePerformance.talentGroup ||
              (selectedTraineePerformance as any)._rawTrainee?.user?.talent_group ||
              directorTalentGroup
            ).toLowerCase();
            const traineeIsMarchingBand = traineeTalentGroup === 'marching-band' || isMarchingBand;
            const traineeIsGleeClub = traineeTalentGroup === 'glee-club' || isGleeClub;
            const traineeIsMajorettes = traineeTalentGroup === 'majorettes' || isMajorettes;
            const traineeIsDanceClub = traineeTalentGroup === 'dance-club' || isDanceClub;
            const rawBackendId: number | null = (() => {
              const raw = (selectedTraineePerformance as any)._rawTrainee;
              const id = Number(raw?.id);
              if (Number.isFinite(id) && id > 0) return id;
              // fallback: search traineesList
              const matched = traineesList.find((t: any) =>
                String(t?.user_id) === String(traineeId) || String(t?.id) === String(traineeId)
              );
              return matched ? Number(matched.id) : null;
            })();
            const selectedInstrument = traineeInstruments[traineeId] || '';
            const completedChapters = Array.from({ length: TOTAL_TRAINING_CHAPTERS }, (_, index) => index + 1)
              .filter((chapterNum) => chapterEvaluations[traineeId]?.[chapterNum]?.passed
                || getPersistedChapterEvaluation(traineeId, chapterNum)?.passed)
              .length;
            const totalChapters = TOTAL_TRAINING_CHAPTERS;
            const overallProgress = Math.round((completedChapters / totalChapters) * 100);

            const attendanceStats = calculateTraineeAttendanceStats(traineeId);
            const attendanceRate = attendanceStats.attendanceRate;
            const totalSessions = attendanceStats.totalSessions;
            const presentCount = attendanceStats.presentCount;
            const absentCount = attendanceStats.absentCount;

            const instruments = MARCHING_BAND_INSTRUMENT_OPTIONS;

            const voiceParts = [
              'Soprano',
              'Alto',
              'Tenor',
              'Bass'
            ];

            const selectedVoice = traineeVoices[traineeId] || '';

            const handleInstrumentChange = (instrument: string) => {
              // If same instrument selected, do nothing
              if (selectedInstrument === instrument) return;

              // Show confirmation for any assignment (first-time or re-assignment)
              setReassignmentData({
                traineeId,
                traineeBackendId: rawBackendId,
                type: 'instrument',
                newValue: instrument,
                oldValue: selectedInstrument || 'Unassigned'
              });
              setShowReassignmentConfirmation(true);
            };

            const handleVoiceChange = (voice: string) => {
              // If same voice selected, do nothing
              if (selectedVoice === voice) return;

              // Show confirmation for any assignment (first-time or re-assignment)
              setReassignmentData({
                traineeId,
                traineeBackendId: rawBackendId,
                type: 'voice',
                newValue: voice,
                oldValue: selectedVoice || 'Unassigned'
              });
              setShowReassignmentConfirmation(true);
            };

            return (
              <div className="flex-1 flex flex-col overflow-hidden px-3 sm:px-6">
                {/* Trainee Info Header - Sticky */}
                <div className="shrink-0 bg-white pb-4 border-b border-[#e0e0e0]">
                  <div className="bg-gray-50 p-4 rounded-lg">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label className="text-sm text-[#6c757d]">Trainee Name</Label>
                        <p className="font-medium">{selectedTraineePerformance.name}</p>
                      </div>
                      <div>
                        <Label className="text-sm text-[#6c757d]">Attendance Rate</Label>
                        <p className={`font-medium text-xl ${
                          attendanceRate >= 90 ? 'text-green-600' :
                          attendanceRate >= 75 ? 'text-[#7A1E1E]' :
                          'text-red-600'
                        }`}>
                          {Math.round(attendanceRate)}%
                        </p>
                      </div>
                    </div>
                  </div>

                </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 pb-6">
                <div className="space-y-6 pt-4">

                  {/* Instrument Assignment - Only for Marching Band */}
                  {traineeIsMarchingBand && (
                    <div>
                      <h3 className="text-[#7A1E1E] mb-4 flex items-center gap-2">
                        <Music className="w-5 h-5" />
                        Instrument Assignment
                      </h3>
                      <div className="bg-gray-50 p-4 rounded-lg">
                        <Label>Select Instrument</Label>
                        <Select value={selectedInstrument} onValueChange={handleInstrumentChange}>
                          <SelectTrigger className="mt-2">
                            <SelectValue placeholder="Choose an instrument..." />
                          </SelectTrigger>
                          <SelectContent>
                            {instruments.map(instrument => (
                              <SelectItem key={instrument} value={instrument}>
                                {instrument}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {/* Voice Assignment - Only for Glee Club */}
                  {traineeIsGleeClub && (
                    <div>
                      <h3 className="text-[#7A1E1E] mb-4 flex items-center gap-2">
                        <Music className="w-5 h-5" />
                        Voice Assignment
                      </h3>
                      <div className="bg-gray-50 p-4 rounded-lg">
                        <Label>Select Voice Part</Label>
                        <Select value={selectedVoice} onValueChange={handleVoiceChange}>
                          <SelectTrigger className="mt-2">
                            <SelectValue placeholder="Choose a voice part..." />
                          </SelectTrigger>
                          <SelectContent>
                            {voiceParts.map(voice => (
                              <SelectItem key={voice} value={voice}>
                                {voice}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {/* Training Modules/Routines — only show after assignment for band/glee */}
                  {((traineeIsMarchingBand && !selectedInstrument) || (traineeIsGleeClub && !selectedVoice)) ? (
                    <Alert className="border-yellow-500 bg-yellow-50">
                      <AlertCircle className="w-4 h-4 text-yellow-600" />
                      <AlertDescription className="text-yellow-800">
                        {traineeIsMarchingBand
                          ? 'Please assign an instrument above to unlock the training chapters.'
                          : 'Please assign a voice part above to unlock the training chapters.'}
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <div>
                      <h3 className="text-[#7A1E1E] mb-4 flex items-center gap-2">
                        <Trophy className="w-5 h-5" />
                        {traineeIsMajorettes ? 'Majorette Routines' : traineeIsDanceClub ? 'Dance Routines' : traineeIsGleeClub ? `Vocal Routines - ${selectedVoice}` : `Training Modules - ${selectedInstrument}`}
                      </h3>

                      {/* Progress Overview */}
                      <div className="mb-6 bg-gray-50 p-4 rounded-lg">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm text-[#6c757d]">{traineeIsMajorettes || traineeIsDanceClub ? 'Overall Routine Progress' : 'Overall Module Progress'}</span>
                          <span className="font-medium text-[#7A1E1E]">{completedChapters}/{totalChapters} {traineeIsMajorettes || traineeIsDanceClub ? 'Routines' : 'Chapters'}</span>
                        </div>
                        <Progress value={overallProgress} className="h-3" />
                      </div>

                      <Separator className="mb-6" />

                      {/* Attendance Summary */}
                      <div className="mb-6">
                        <h4 className="font-medium mb-3">Attendance Summary</h4>
                        <p className="text-xs text-[#6c757d] mb-3">
                          Attendance is calculated from sessions held on or after this trainee joined training.
                        </p>
                        {totalSessions === 0 && (
                          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mb-3">
                            No completed eligible training sessions have been recorded since this trainee joined. Future sessions do not count until they occur and attendance is marked.
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-4">
                          <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                            <div>
                              <p className="text-sm text-[#6c757d]">Sessions</p>
                              <p className="text-2xl font-bold">{totalSessions}</p>
                            </div>
                            <Calendar className="w-8 h-8 text-[#6c757d]" />
                          </div>
                          <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                            <div>
                              <p className="text-sm text-[#6c757d]">Present</p>
                              <p className="text-2xl font-bold text-green-600">{presentCount}</p>
                            </div>
                            <CheckCircle className="w-8 h-8 text-green-600" />
                          </div>
                          <div className="col-span-2 p-4 bg-gray-50 rounded-lg">
                            <div className="flex items-center justify-between mb-3">
                              <div>
                                <p className="text-sm text-[#6c757d]">Absent</p>
                                <p className="text-2xl font-bold text-red-600">{absentCount}</p>
                              </div>
                              <XCircle className="w-8 h-8 text-red-600" />
                            </div>
                            {absentCount > 0 && (
                              <ul className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                                {attendanceStats.eligibleSessions
                                  .filter((session) => session.status === 'absent')
                                  .map((session) => (
                                    <li key={session.date} className="text-xs border rounded-md px-2 py-1 text-red-700 bg-red-50 border-red-200">
                                      {parseAttendanceDate(session.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                    </li>
                                  ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      </div>

                      <Separator className="mb-6" />

                      {/* Training Chapters/Routines as Checkboxes */}
                      <div>
                        <p className="text-xs text-[#6c757d] mb-3">Complete chapters sequentially. Each chapter must pass evaluation before the next unlocks.</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {Array.from({ length: TOTAL_TRAINING_CHAPTERS }, (_, i) => i + 1).map(chapterNum => {
                            const evaluation = chapterEvaluations[traineeId]?.[chapterNum]
                              ?? getPersistedChapterEvaluation(traineeId, chapterNum);
                            const isChecked = Boolean(evaluation?.passed);
                            const isLocked = isChapterLocked(traineeId, chapterNum);
                            const hasPassed = evaluation?.passed;
                            return (
                              <div
                                key={chapterNum}
                                className={`flex items-center gap-3 p-3 border rounded-lg transition-colors ${isLocked ? 'border-[#d4d4d8] bg-gray-50 opacity-60 cursor-not-allowed' : isChecked ? 'border-[#7A1E1E] bg-[#7A1E1E]/5 cursor-pointer hover:border-[#7A1E1E] hover:shadow-sm' : 'border-[#e0e0e0] hover:border-[#7A1E1E]/30 cursor-pointer'}`}
                                onClick={() => {
                                  if (isLocked) { toast.info(`Chapter ${chapterNum} is locked. Complete and evaluate Chapter ${chapterNum - 1} first.`); return; }
                                  if (isChecked) { setSelectedChapterForEval({ traineeId, chapterNum }); setChapterEvalForm({ score: evaluation?.score || 0, notes: evaluation?.notes || '', passed: evaluation?.passed || true }); setShowChapterEvalDialog(true); }
                                }}
                              >
                                <Checkbox
                                  id={`chapter-${traineeId}-${chapterNum}`}
                                  checked={isChecked}
                                  disabled
                                  className="border-[#7A1E1E] data-[state=checked]:bg-[#7A1E1E]"
                                />
                                <div className="flex-1">
                                  <Label htmlFor={`chapter-${traineeId}-${chapterNum}`} className={`cursor-pointer flex items-center gap-2 ${isLocked ? 'text-[#999]' : isChecked ? 'text-[#7A1E1E] font-medium' : ''}`}>
                                    Chapter {chapterNum}: {getChapterTitle(chapterNum)}
                                    {isChecked && hasPassed && <CheckCircle className="w-4 h-4 text-green-600" />}
                                    {isChecked && !hasPassed && evaluation && <span className="text-xs text-yellow-600">⚠ Needs Review</span>}
                                  </Label>
                                </div>
                                {!isLocked && !isChecked && (
                                  <Button size="sm" variant="outline"
                                    className="text-xs border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white"
                                    onClick={(e) => { e.stopPropagation(); setSelectedChapterForEval({ traineeId, chapterNum }); setChapterEvalForm({ score: evaluation?.score || 0, notes: evaluation?.notes || '', passed: evaluation?.passed || true }); setShowChapterEvalDialog(true); }}
                                  >
                                    Evaluate
                                  </Button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Assignment Confirmation Dialog */}
      <Dialog open={showReassignmentConfirmation} onOpenChange={setShowReassignmentConfirmation}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#7A1E1E]">
              <AlertCircle className="w-5 h-5" />
              Confirm Assignment
            </DialogTitle>
            <DialogDescription>
              {reassignmentData?.oldValue === 'Unassigned'
                ? reassignmentData?.type === 'instrument'
                  ? `Assign instrument: ${reassignmentData.newValue}`
                  : `Assign voice: ${reassignmentData.newValue}`
                : reassignmentData?.type === 'instrument'
                ? `Change instrument from "${reassignmentData?.oldValue}" to "${reassignmentData?.newValue}"?`
                : `Change voice from "${reassignmentData?.oldValue}" to "${reassignmentData?.newValue}"?`}
            </DialogDescription>
          </DialogHeader>
          <Alert className={reassignmentData?.oldValue === 'Unassigned' ? 'bg-blue-50 border-blue-300' : 'bg-yellow-50 border-yellow-300'}>
            <AlertCircle className={reassignmentData?.oldValue === 'Unassigned' ? 'h-4 w-4 text-blue-600' : 'h-4 w-4 text-yellow-600'} />
            <AlertDescription className={reassignmentData?.oldValue === 'Unassigned' ? 'text-blue-800' : 'text-yellow-800'}>
              {reassignmentData?.oldValue === 'Unassigned'
                ? 'This will assign this trainee their first position.'
                : 'This will reassign the trainee and may affect their training progress.'}
            </AlertDescription>
          </Alert>
          <DialogFooter>
            <Button
              variant="outline"
              className="border-[#6C757D] text-[#6C757D] hover:bg-[#6C757D] hover:text-white"
              onClick={() => {
                setShowReassignmentConfirmation(false);
                setReassignmentData(null);
              }}
            >
              Cancel
            </Button>
            <Button
              className="bg-[#7A1E1E] hover:bg-[#6A1919] text-white"
              onClick={() => {
                if (!reassignmentData) return;
                const { traineeId, traineeBackendId, type, newValue } = reassignmentData;
                const currentChapters = traineeChapters[traineeId] || {};

                if (type === 'instrument') {
                  if (!traineeBackendId) {
                    toast.error('Unable to reassign this instrument because the trainee record is missing.');
                    return;
                  }
                  const previousInstrument = traineeInstruments[traineeId];
                  setTraineeInstruments(prev => ({ ...prev, [traineeId]: newValue }));
                  if (!traineeChapters[traineeId]) {
                    setTraineeChapters(prev => ({ ...prev, [traineeId]: {} }));
                  }
                  void trainingClient.updateTrainee(traineeBackendId, {
                    instrument: newValue,
                    chapters_completed: buildNormalizedChapterMap(currentChapters) as any,
                  } as any).then(async () => {
                    toast.success(`Instrument assigned: ${newValue}`);
                    try {
                      await refetchTrainees();
                      await onRefreshInventoryItems?.();
                    } catch (refreshError: any) {
                      toast.error(refreshError?.message || 'Instrument assignment saved, but inventory review flags could not be refreshed.');
                    }
                  }).catch((err: any) => {
                    setTraineeInstruments(prev => {
                      const restored = { ...prev };
                      if (previousInstrument === undefined) {
                        delete restored[traineeId];
                      } else {
                        restored[traineeId] = previousInstrument;
                      }
                      return restored;
                    });
                    toast.error(err?.message || 'Failed to save instrument assignment');
                  });
                } else {
                  setTraineeVoices(prev => ({ ...prev, [traineeId]: newValue }));
                  if (!traineeChapters[traineeId]) {
                    setTraineeChapters(prev => ({ ...prev, [traineeId]: {} }));
                  }
                  if (traineeBackendId) {
                    void trainingClient.updateTrainee(traineeBackendId, {
                      voice: newValue,
                      chapters_completed: buildNormalizedChapterMap(currentChapters) as any,
                    } as any).then(() => {
                      toast.success(`Voice assigned: ${newValue}`);
                    }).catch((err: any) => {
                      toast.error(err?.message || 'Failed to save voice assignment');
                    });
                  }
                }
                setShowReassignmentConfirmation(false);
                setReassignmentData(null);
              }}
            >
              Confirm Assignment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deactivate Warning Dialog */}
      <Dialog open={showDeactivateWarning} onOpenChange={setShowDeactivateWarning}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#7A1E1E]">
              <AlertCircle className="w-5 h-5" />
              Confirm Deactivation
            </DialogTitle>
            <DialogDescription>
              You are about to deactivate {traineeToDeactivate?.name}.
            </DialogDescription>
          </DialogHeader>
          <Alert className="bg-[#7A1E1E]/5 border-[#7A1E1E]/20">
            <AlertCircle className="h-4 w-4 text-[#7A1E1E]" />
            <AlertDescription className="text-[#1A1A1A]">
              <p className="mb-2">This action will:</p>
              <ul className="list-disc list-inside space-y-1">
                <li>Remove them from the active trainees list</li>
                <li>Prevent them from appearing in training rosters</li>
                <li>Stop including them in attendance checks</li>
                <li>Mark them as deactivated in the system</li>
              </ul>
            </AlertDescription>
          </Alert>
          <p className="text-sm text-[#6c757d]">
            You can reactivate them later from the Settings → Administration → Deactivated Members section if needed.
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              className="border-[#6C757D] text-[#6C757D] hover:bg-[#6C757D] hover:text-white"
              onClick={() => {
                setShowDeactivateWarning(false);
                setTraineeToDeactivate(null);
              }}
            >
              Cancel
            </Button>
            <Button
              className="bg-[#7A1E1E] hover:bg-[#6A1919] text-white"
              onClick={async () => {
                if (!traineeToDeactivate) return;

                try {
                  const backendTraineeId = resolveBackendTraineeId(String(traineeToDeactivate.id));
                  if (!backendTraineeId) {
                    toast.error('Unable to resolve trainee record. Please refresh and try again.');
                    return;
                  }

                  await trainingClient.updateTrainee(backendTraineeId, {
                    current_status: 'dropped',
                    deactivation_note: deactivationReason.trim() || null,
                  } as any);
                  await refetchTrainees();
                  toast.success(`${traineeToDeactivate.name} has been deactivated`);
                  setShowDeactivateWarning(false);
                  setTraineeToDeactivate(null);
                  setShowTraineeDialog(false);
                } catch (error: any) {
                  toast.error(error?.message || 'Failed to deactivate trainee');
                }
              }}
            >
              Deactivate Trainee
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Evaluation Dialog */}
      <EvaluationFormDialog
        open={showEvaluationDialog}
        onOpenChange={setShowEvaluationDialog}
        selectedTrainee={selectedTrainee!}
        evaluationMode={selectedTrainee?.role === 'scholar' ? 'scholar_renewal' : 'trainee_final'}
        evaluationForm={evaluationForm as any}
        setEvaluationForm={setEvaluationForm as any}
        onSubmit={handleSubmitEvaluation}
        calculateSectionATotal={calculateSectionATotal}
        calculateSectionAAverage={calculateSectionAAverage}
        calculateSectionBTotal={calculateSectionBTotal}
        calculateSectionBAverage={calculateSectionBAverage}
        calculateSectionCTotal={calculateSectionCTotal}
        calculateSectionCAverage={calculateSectionCAverage}
        calculateOverallRating={calculateOverallRating}
        getAdjectivalRating={getAdjectivalRating}
        currentUser={user}
        isDisabled={Boolean(selectedTrainee && (hasSelectedTraineeUnfinishedChapters || hasReachedFinalAttemptLimit))}
        disabledReason={evaluationDialogDisabledReason}
        attemptsUsed={selectedFinalAttemptStats.attemptsUsed}
        maxAttempts={selectedEvaluationAttemptLimit}
        highestScore={selectedFinalAttemptStats.highestRating}
      />

      {/* Assign Instrument Dialog */}
      <Dialog open={showAssignInstrumentDialog} onOpenChange={setShowAssignInstrumentDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create Instrument Template</DialogTitle>
            <DialogDescription>Create a new instrument with tracking information</DialogDescription>
          </DialogHeader>
          <div className="space-y-6">
            {/* Required Information */}
            <div className="space-y-4">
              <h4 className="font-medium text-[#7A1E1E]">Required Information</h4>
              <div className="space-y-4">
                <div>
                  <Label>Instrument Type <span className="text-red-600">*</span></Label>
                  <Select
                    value={instrumentForm.instrumentType}
                    onValueChange={(val) => setInstrumentForm({
                      ...instrumentForm,
                      instrumentType: val,
                      assignedTo: assignableInstrumentScholars(val)
                        .some((scholar) => String(scholar.id) === String(instrumentForm.assignedTo))
                        ? instrumentForm.assignedTo
                        : '',
                    })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select instrument type" />
                    </SelectTrigger>
                    <SelectContent>
                      {MARCHING_BAND_INSTRUMENT_OPTIONS.map((instrument) => (
                        <SelectItem key={instrument} value={instrument}>{instrument}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Brand & Model <span className="text-red-600">*</span></Label>
                  <Input
                    value={instrumentForm.instrumentName}
                    onChange={(e) => setInstrumentForm({ ...instrumentForm, instrumentName: e.target.value })}
                    placeholder="e.g., Yamaha YTR-2330"
                  />
                </div>
                <div>
                  <Label>Serial Number <span className="text-red-600">*</span></Label>
                  <Input
                    value={instrumentForm.serialNumber}
                    onChange={(e) => setInstrumentForm({ ...instrumentForm, serialNumber: e.target.value })}
                    placeholder="e.g., INS-TRPT-001"
                  />
                </div>
                <div>
                  <Label>Property Tag <span className="text-red-600">*</span></Label>
                  <Input
                    value={instrumentForm.propertyTag}
                    onChange={(e) => setInstrumentForm({ ...instrumentForm, propertyTag: e.target.value })}
                    placeholder="e.g., PT-2024-0001"
                  />
                </div>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="instrument-personal-owned"
                    checked={instrumentForm.isPersonalOwned}
                    onCheckedChange={(checked) => setInstrumentForm({ ...instrumentForm, isPersonalOwned: checked === true })}
                  />
                  <Label htmlFor="instrument-personal-owned">Personal owned</Label>
                </div>
                <div>
                  <Label>Condition</Label>
                  <Input
                    value="Good"
                    disabled
                    className="bg-gray-50 cursor-not-allowed"
                  />
                  <p className="text-xs text-gray-500 mt-1">Automatically set to good condition for new instruments</p>
                </div>
                <div>
                  <Label>Property Type <span className="text-red-600">*</span></Label>
                  <Select value={instrumentForm.propertyType} onValueChange={(val) => setInstrumentForm({ ...instrumentForm, propertyType: val as any })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unc-property">UNC Property</SelectItem>
                      <SelectItem value="own-property">Personal Owned</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Assigned Scholar (Optional)</Label>
                  <Select
                    value={instrumentForm.assignedTo}
                    onValueChange={(val) => setInstrumentForm({ ...instrumentForm, assignedTo: val })}
                    disabled={!instrumentForm.instrumentType}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select scholar" />
                    </SelectTrigger>
                    <SelectContent>
                      {assignableInstrumentScholars(instrumentForm.instrumentType).map((scholar) => (
                        <SelectItem key={scholar.id} value={scholar.id!}>
                          {scholar.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleAssignInstrument} className="bg-[#7A1E1E] hover:bg-[#6A1919] w-full">
              <Music className="w-4 h-4 mr-2" />
              Create Instrument
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Accessory Dialog */}
      <Dialog open={showAssignAccessoryDialog} onOpenChange={setShowAssignAccessoryDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create Accessory Template</DialogTitle>
            <DialogDescription>Create a new accessory with tracking information</DialogDescription>
          </DialogHeader>
          <div className="space-y-6">
            {/* Required Information */}
            <div className="space-y-4">
              <h4 className="font-medium text-[#7A1E1E]">Required Information</h4>
              <div className="space-y-4">
                <div>
                  <Label>Accessory Name <span className="text-red-600">*</span></Label>
                  <Input
                    value={accessoryForm.accessoryName}
                    onChange={(e) => setAccessoryForm({ ...accessoryForm, accessoryName: e.target.value })}
                    placeholder={isMajorettes ? "e.g., Performance Baton" : "e.g., Ceremonial Plume"}
                  />
                </div>
                <div>
                  <Label>Accessory Type <span className="text-red-600">*</span></Label>
                  <Input
                    value={accessoryForm.accessoryType}
                    onChange={(e) => setAccessoryForm({ ...accessoryForm, accessoryType: e.target.value })}
                    placeholder={isMajorettes ? "e.g., Baton" : "e.g., Plume"}
                  />
                </div>
                <div>
                  <Label>Description</Label>
                  <Input
                    value={accessoryForm.description}
                    onChange={(e) => setAccessoryForm({ ...accessoryForm, description: e.target.value })}
                    placeholder={isMajorettes ? "e.g., Professional 26-inch performance baton" : "e.g., Red and gold feather plume"}
                  />
                </div>
                <div>
                  <Label>Quantity <span className="text-red-600">*</span></Label>
                  <Input
                    type="number"
                    min="1"
                    max="9999"
                    step="1"
                    inputMode="numeric"
                    value={accessoryForm.quantity}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '');
                      const parsed = parseInt(digitsOnly, 10);
                      setAccessoryForm({ ...accessoryForm, quantity: Number.isNaN(parsed) ? 1 : Math.min(9999, Math.max(1, parsed)) });
                    }}
                    placeholder="e.g., 10"
                  />
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleAssignAccessory} className="bg-[#7A1E1E] hover:bg-[#6A1919] w-full">
              <Package className="w-4 h-4 mr-2" />
              Create Accessory
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Engagement Attendance Dialog - Landscape */}
      <Dialog open={showEngagementAttendanceDialog} onOpenChange={setShowEngagementAttendanceDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <div>
                <DialogTitle>Manage Event Attendance</DialogTitle>
                <DialogDescription>
                  Track scholar attendance for {selectedEngagement?.eventName}
                </DialogDescription>
              </div>
              <Button onClick={() => {
                void handleSaveEngagementAttendance();
              }} className="bg-[#7A1E1E] hover:bg-[#6A1919] mr-12">
                Save Attendance
              </Button>
            </div>
          </DialogHeader>
          <div className="space-y-6">
            {/* Event Information */}
            <div className="bg-gray-50 rounded-lg p-4">
              <h4 className="text-sm text-[#7A1E1E] mb-3">Event Information</h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-3">
                <div>
                  <p className="text-xs text-[#6c757d] mb-1">Event Name</p>
                  <p className="text-sm">{selectedEngagement?.eventName || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#6c757d] mb-1">Date</p>
                  <p className="text-sm">{selectedEngagement?.date?.toLocaleDateString() || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#6c757d] mb-1">Time</p>
                  <p className="text-sm">{selectedEngagement?.time || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#6c757d] mb-1">Location</p>
                  <p className="text-sm">{selectedEngagement?.venue || 'N/A'}</p>
                </div>
              </div>
            </div>

            {/* Scholar Attendance */}
            <div>
              <h4 className="text-sm text-[#7A1E1E] mb-3">Scholar Attendance</h4>
              <div className="border border-[#e0e0e0] rounded-lg overflow-auto max-h-[420px]">
                  <Table className="min-w-max">
                    <TableHeader className="sticky top-0 z-10">
                      <TableRow className="bg-gray-50">
                        <TableHead className="text-[#6c757d] bg-gray-50">Scholar Name</TableHead>
                        <TableHead className="text-[#6c757d] bg-gray-50">Student ID</TableHead>
                        <TableHead className="text-center text-[#6c757d] bg-gray-50">Mark as Present</TableHead>
                        <TableHead className="text-center text-[#6c757d] bg-gray-50">Status</TableHead>
                        <TableHead className="text-[#6c757d] bg-gray-50">Timestamp</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {scholars.length > 0 ? (
                        scholars.map((scholar) => {
                          const attendeeData = selectedEngagement?.attendanceRecords?.[0]?.attendees[scholar.id!];
                          const isPresent = typeof attendeeData === 'object' ? attendeeData.status : (typeof attendeeData === 'string' ? attendeeData === 'present' : (attendeeData || false));
                          const timestamp = typeof attendeeData === 'object' ? attendeeData.timestamp : undefined;
                          const isEligible = isScholarEligibleForEvent(scholar, selectedEngagement?.date);
                          return (
                            <TableRow key={scholar.id} className={`border-b border-[#f0f0f0] ${!isEligible ? 'opacity-60' : ''}`}>
                              <TableCell>{scholar.name}</TableCell>
                              <TableCell className="text-[#6c757d]">{scholar.studentId}</TableCell>
                              <TableCell className="text-center">
                                <div className="flex justify-center">
                                  <Checkbox
                                    checked={isPresent}
                                    disabled={!isEligible}
                                    onCheckedChange={() => {
                                      if (isEligible && selectedEngagement?.attendanceRecords) {
                                        const newAttendees = { ...selectedEngagement.attendanceRecords[0].attendees };
                                        const currentTimestamp = new Date().toLocaleString('en-US', {
                                          month: 'short',
                                          day: 'numeric',
                                          year: 'numeric',
                                          hour: 'numeric',
                                          minute: '2-digit',
                                          hour12: true
                                        });
                                        
                                        if (isPresent) {
                                          // If currently present, mark as absent (remove timestamp)
                                          newAttendees[scholar.id!] = { status: false };
                                        } else {
                                          // If currently absent, mark as present with timestamp
                                          newAttendees[scholar.id!] = { status: true, timestamp: currentTimestamp };
                                        }
                                        
                                        setEngagementRequests(prev => prev.map(e =>
                                          e.id === selectedEngagement.id
                                            ? { ...e, attendanceRecords: [{ ...e.attendanceRecords![0], attendees: newAttendees }] }
                                            : e
                                        ));
                                        setSelectedEngagement({
                                          ...selectedEngagement,
                                          attendanceRecords: [{ ...selectedEngagement.attendanceRecords[0], attendees: newAttendees }]
                                        });
                                      }
                                    }}
                                  />
                                </div>
                              </TableCell>
                              <TableCell className="text-center">
                                <span className="text-sm text-[#6c757d]">
                                  {!isEligible ? 'Not eligible yet' : isPresent ? 'Present' : 'Absent'}
                                </span>
                              </TableCell>
                              <TableCell className="text-sm text-[#6c757d]">
                                {timestamp || '-'}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      ) : (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-[#6c757d] py-8">
                            No scholars found for this talent group
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Generate Attendance Matrix Dialog - Landscape */}
      <Dialog open={showAddDateDialog} onOpenChange={setShowAddDateDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-[85vw] h-[90vh] max-h-[900px] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
            <DialogTitle>Manage Training Dates</DialogTitle>
            <DialogDescription>
              {trainingAttendance.length === 0 
                ? 'Generate training dates to start tracking attendance' 
                : 'Manage existing training dates or clear all to generate new dates'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto custom-scrollbar px-3 sm:px-6 pb-6">
            <div className="space-y-6">
              {isEvaluatorAttendance && (
                <div className="border border-[#e0e0e0] rounded-lg p-6 bg-white space-y-2">
                  <Label className="text-[#6c757d]">Talent Group for attendance</Label>
                  <Select value={attendanceGroup} onValueChange={setAttendanceGroup}>
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Select a talent group" />
                    </SelectTrigger>
                    <SelectContent>
                      {(user.talent_groups ?? []).map((group) => (
                        <SelectItem key={group} value={group}>
                          {group}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-sm text-[#6c757d]">
                    Attendance dates, saves, and removals apply only to the selected talent group.
                  </p>
                </div>
              )}
              {/* Auto-generate dates section - Only show when no dates exist */}
              {trainingAttendance.length === 0 && (
              <div className="border border-[#e0e0e0] rounded-lg p-6 space-y-4 bg-white">
                <h4 className="font-medium text-[#7A1E1E]">Generate New Training Dates</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-[#6c757d]">Start Date</Label>
                    <Input
                      type="date"
                      value={dateGenerationForm.startDate}
                      onChange={(e) => setDateGenerationForm({ ...dateGenerationForm, startDate: e.target.value })}
                      className="border-[#D1D5DC] bg-white cursor-pointer mt-1"
                      style={{ colorScheme: 'light' }}
                    />
                  </div>
                  <div>
                    <Label className="text-[#6c757d]">End Date</Label>
                    <Input
                      type="date"
                      value={dateGenerationForm.endDate}
                      onChange={(e) => setDateGenerationForm({ ...dateGenerationForm, endDate: e.target.value })}
                      className="border-[#D1D5DC] bg-white cursor-pointer mt-1"
                      style={{ colorScheme: 'light' }}
                      min={dateGenerationForm.startDate || getLocalDateKey()}
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-[#6c757d]">Select Training Days</Label>
                  <div className="grid grid-cols-3 sm:grid-cols-7 gap-3 mt-2">
                    {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => (
                      <div key={day} className="flex items-center space-x-2">
                        <Checkbox
                          id={day}
                          checked={dateGenerationForm.trainingDays.includes(day)}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setDateGenerationForm({
                                ...dateGenerationForm,
                                trainingDays: [...dateGenerationForm.trainingDays, day]
                              });
                            } else {
                              setDateGenerationForm({
                                ...dateGenerationForm,
                                trainingDays: dateGenerationForm.trainingDays.filter(d => d !== day)
                              });
                            }
                          }}
                        />
                        <Label htmlFor={day} className="text-sm cursor-pointer text-[#6c757d]">{day.slice(0, 3)}</Label>
                      </div>
                    ))}
                  </div>
                </div>
                <Button 
                  onClick={handleGenerateAttendanceDates}
                  className="w-full bg-[#7A1E1E] hover:bg-[#6A1919]"
                  disabled={!dateGenerationForm.startDate || !dateGenerationForm.endDate || dateGenerationForm.trainingDays.length === 0 || (isEvaluatorAttendance && !attendanceGroup)}
                >
                  <Calendar className="w-4 h-4 mr-2" />
                  Generate Dates
                </Button>
              </div>
              )}

              {/* Current dates management */}
              {trainingAttendance.length > 0 && (
                <>
                  {/* Add New Dates Section */}
                  <div className="border border-[#e0e0e0] rounded-lg p-6 bg-white space-y-4">
                    <h4 className="font-medium text-[#7A1E1E]">Add New Training Dates</h4>
                    <div className="space-y-3">
                      <div className="flex gap-3 items-end">
                        <div className="flex-1">
                          <Label className="text-[#6c757d]">Select Date from Calendar</Label>
                          <Input
                            type="date"
                            value={newAttendanceDate}
                            onChange={(e) => {
                              const selectedDate = e.target.value;
                              if (selectedDate && !selectedDatesToAdd.includes(selectedDate)) {
                                setSelectedDatesToAdd([...selectedDatesToAdd, selectedDate]);
                                setNewAttendanceDate('');
                              } else if (selectedDatesToAdd.includes(selectedDate)) {
                                toast.error('Date already selected');
                              }
                            }}
                            className="border-[#D1D5DC] bg-white cursor-pointer mt-1"
                            style={{ colorScheme: 'light' }}
                          />
                        </div>
                      </div>
                      
                      {/* Selected dates to add */}
                      {selectedDatesToAdd.length > 0 && (
                        <div className="space-y-2">
                          <Label className="text-[#6c757d]">Selected Dates ({selectedDatesToAdd.length})</Label>
                          <div className="flex flex-wrap gap-2">
                            {selectedDatesToAdd.map((date) => (
                              <div key={date} className="flex items-center gap-2 px-3 py-1.5 bg-[#7A1E1E]/10 rounded-md border border-[#7A1E1E]/20">
                                <span className="text-sm text-[#7A1E1E]">
                                  {formatTrainingDate(date, { month: 'short', day: 'numeric', year: 'numeric' })}
                                </span>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setSelectedDatesToAdd(selectedDatesToAdd.filter(d => d !== date));
                                  }}
                                  className="h-5 w-5 p-0 hover:bg-[#7A1E1E]/20"
                                >
                                  <X className="w-3 h-3 text-[#7A1E1E]" />
                                </Button>
                              </div>
                            ))}
                          </div>
                          <div className="flex gap-2">
                            <Button
                              onClick={() => {
                                const saveSelectedDates = async () => {
                                  const newDates = selectedDatesToAdd.filter(date =>
                                    !trainingAttendance.some(r => r.date === date)
                                  );

                                  if (newDates.length === 0) {
                                    toast.error('All selected dates already exist');
                                    return;
                                  }

                                  const defaultAttendees = Object.fromEntries(
                                    trainees
                                      .map((t) => {
                                        const id = resolveAttendanceTraineeId(String(t._rawTrainee?.id || t.id));
                                        return id ? [String(id), 'unmarked'] : null;
                                      })
                                      .filter(Boolean) as Array<[string, 'unmarked']>
                                  );

                                  for (const date of newDates) {
                                    await syncAttendanceSessionToBackend(date, defaultAttendees, false);
                                  }

                                  await loadTrainingAttendanceFromBackend();
                                  toast.success(`${newDates.length} training date(s) added`);
                                  setSelectedDatesToAdd([]);
                                };

                                void saveSelectedDates().catch((err: any) => {
                                  toast.error(err?.message || 'Failed to add selected dates');
                                });
                              }}
                              className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                            >
                              <CalendarPlus className="w-4 h-4 mr-2" />
                              Add {selectedDatesToAdd.length} Date(s)
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() => setSelectedDatesToAdd([])}
                              className="border-gray-300"
                            >
                              Clear Selection
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Existing Dates List */}
                  <div className="border border-[#e0e0e0] rounded-lg p-6 bg-white">
                    <div className="flex items-center justify-between mb-4">
                      <h4 className="font-medium text-[#7A1E1E]">Existing Training Dates ({trainingAttendance.length})</h4>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          if (!confirm('Are you sure you want to clear all training dates? This will remove all attendance records.')) {
                            return;
                          }

                          const clearAllAttendance = async () => {
                            await trainingClient.clearAttendance(attendanceGroupParam);
                            await loadTrainingAttendanceFromBackend();
                            toast.success('All training dates cleared');
                          };

                          void clearAllAttendance().catch((err: any) => {
                            toast.error(err?.message || 'Failed to clear training dates');
                          });
                        }}
                        className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
                        disabled={isEvaluatorAttendance && !attendanceGroup}
                      >
                        <XCircle className="w-4 h-4 mr-2" />
                        Clear All
                      </Button>
                    </div>
                    <div className="max-h-[420px] overflow-y-auto custom-scrollbar">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {trainingAttendance.map((record) => (
                          <div key={record.date} className="flex items-center justify-between px-3 py-2 bg-gray-50 rounded border border-gray-200 hover:border-[#7A1E1E] transition-colors">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedTrainingAttendanceDate(record.date);
                                setShowAddDateDialog(false);
                              }}
                              className="h-auto p-0 text-sm text-[#6c757d] hover:text-[#7A1E1E]"
                            >
                              {formatTrainingDate(record.date, { month: 'short', day: 'numeric', year: 'numeric' })}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={deletingAttendanceDate === record.date || (isEvaluatorAttendance && !attendanceGroup)}
                              aria-label={`Remove attendance date ${formatTrainingDate(record.date, { month: 'long', day: 'numeric', year: 'numeric' })}`}
                              onClick={() => {
                                const deleteAttendanceDate = async () => {
                                  setDeletingAttendanceDate(record.date);
                                  try {
                                    const result = await trainingClient.deleteAttendanceSession(record.date, attendanceGroupParam);
                                    if (
                                      typeof result?.deleted !== 'number'
                                      || result.deleted < 0
                                      || (typeof result?.session_deleted !== 'boolean'
                                        && typeof result?.sessionDeleted !== 'boolean')
                                    ) {
                                      throw new Error('The server returned an invalid delete result. Refresh the attendance list and try again.');
                                    }

                                    if (
                                      result.deleted === 0
                                      && !(result.session_deleted ?? result.sessionDeleted)
                                    ) {
                                      const refreshed = await loadTrainingAttendanceFromBackend();
                                      toast.error(
                                        refreshed !== null
                                          ? 'The server found no attendance records to delete. The date list has been refreshed from the server.'
                                          : 'No attendance records were deleted, and the date list could not be refreshed. Please reload and try again.'
                                      );
                                      return;
                                    }

                                    const refreshed = await loadTrainingAttendanceFromBackend();
                                    if (refreshed === null) {
                                      toast.error('The server deleted attendance records, but the list could not be refreshed. Please reload to verify.');
                                      return;
                                    }
                                    if (refreshed.some((attendance) => attendance.date === record.date)) {
                                      toast.error('The server reported a deletion, but this date still has attendance records. Refresh the page and contact support if it remains.');
                                      return;
                                    }

                                    toast.success('Training date and its attendance records removed');
                                  } catch (error: unknown) {
                                    const message = error instanceof Error ? error.message : 'Failed to remove training date';
                                    toast.error(message);
                                  } finally {
                                    setDeletingAttendanceDate(null);
                                  }
                                };

                                void deleteAttendanceDate();
                              }}
                              className="h-6 w-6 p-0 hover:bg-red-100 hover:text-red-600"
                            >
                              <XCircle className="w-4 h-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Summary Report Dialog - Landscape */}
      <Dialog open={showSummaryReportDialog} onOpenChange={setShowSummaryReportDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Training Attendance Summary Report</DialogTitle>
            <DialogDescription>
              Today's attendance for {getTalentGroupName(directorTalentGroup)}
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="flex-1 pr-4">
            {(() => {
              const today = new Date();
              const todayRecord = trainingAttendance.find((record) =>
                !record.noPractice && parseAttendanceDate(record.date).toDateString() === today.toDateString()
              );
              const rows = trainees.map((trainee) => {
                const keys = getTraineeAttendanceKeys(trainee.id!);
                const rawStatus = todayRecord
                  ? keys.map((key) => todayRecord.attendees?.[key]).find((value) => value !== undefined)
                  : undefined;
                const hasStatus = rawStatus !== undefined && rawStatus !== null;
                const status = todayRecord && hasStatus ? normalizeAttendanceStatus(rawStatus) : 'unmarked';
                return { trainee, status };
              });
              const countOf = (status: string) => rows.filter((row) => row.status === status).length;
              const absentTrainees = rows.filter((row) => row.status === 'absent');

              return (
                <div className="space-y-6">
                  <div className="border border-[#e0e0e0] rounded-lg p-6 bg-white">
                    <p className="text-sm text-[#6c757d] mb-1">Attendance for</p>
                    <p className="font-medium text-[#1A1A1A] mb-4">
                      {today.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                    </p>
                    {!todayRecord ? (
                      <p className="text-sm text-[#6c757d]">No training session is scheduled for today.</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        <div className="text-center">
                          <p className="text-sm text-[#6c757d] mb-2">Present</p>
                          <p className="text-3xl text-green-600">{countOf('present')}</p>
                        </div>
                        <div className="text-center">
                          <p className="text-sm text-[#6c757d] mb-2">Absent</p>
                          <p className="text-3xl text-red-600">{countOf('absent')}</p>
                        </div>
                        <div className="text-center">
                          <p className="text-sm text-[#6c757d] mb-2">Excused</p>
                          <p className="text-3xl text-amber-600">{countOf('excused')}</p>
                        </div>
                        <div className="text-center">
                          <p className="text-sm text-[#6c757d] mb-2">Not marked</p>
                          <p className="text-3xl text-[#6c757d]">{countOf('unmarked')}</p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="border border-[#e0e0e0] rounded-lg p-6 bg-white">
                    <h3 className="text-[#7A1E1E] mb-4">Absent Today</h3>
                    {!todayRecord ? (
                      <p className="text-sm text-[#6c757d]">No attendance to show.</p>
                    ) : absentTrainees.length === 0 ? (
                      <p className="text-sm text-[#6c757d]">No trainees are marked absent today.</p>
                    ) : (
                      <div className="space-y-3">
                        {absentTrainees.map(({ trainee }) => (
                          <div key={trainee.id} className="flex items-center justify-between p-3 border border-[#e0e0e0] rounded-lg">
                            <div>
                              <p className="font-medium text-[#1A1A1A]">{trainee.name}</p>
                              <p className="text-sm text-[#6c757d]">Student ID: {trainee.studentId}</p>
                            </div>
                            <span className="text-xs px-2 py-1 rounded-md bg-red-50 text-red-700 border border-red-200">Absent</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </ScrollArea>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSummaryReportDialog(false)}>
              Close
            </Button>
            <Button onClick={() => {
              toast.success('Report exported successfully');
            }} className="bg-[#7A1E1E] hover:bg-[#6A1919]">
              <FileText className="w-4 h-4 mr-2" />
              Export Report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Latest Update Dialog */}
      <Dialog open={showLatestUpdateDialog} onOpenChange={setShowLatestUpdateDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Post Latest Update</DialogTitle>
            <DialogDescription>
              Share news, achievements, and important announcements that will appear on the landing page
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="updateCategory">Category *</Label>
                <select
                  id="updateCategory"
                  value={latestUpdateForm.category}
                  onChange={(e) => {
                    setLatestUpdateForm({ ...latestUpdateForm, category: e.target.value });
                    if (updateFormTouched.category) {
                      const error = validateUpdateField('category', e.target.value);
                      setUpdateFormErrors(prev => ({ ...prev, category: error }));
                    }
                  }}
                  onBlur={() => handleUpdateFieldBlur('category')}
                  className={`w-full h-10 px-3 rounded-md bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#7A1E1E] focus:border-transparent ${
                    updateFormTouched.category && updateFormErrors.category ? 'border-red-600 border-2' : 'border border-[#D1D5DC]'
                  }`}
                >
                  <option value="">Select category</option>
                  <option value="Achievement">Achievement</option>
                  <option value="Application Open">Application Open</option>
                  <option value="Event">Event</option>
                  <option value="Announcement">Announcement</option>
                  <option value="Training">Training</option>
                </select>
                {updateFormTouched.category && updateFormErrors.category && (
                  <p className="text-red-600 text-sm mt-1">{updateFormErrors.category}</p>
                )}
              </div>
              <div>
                <Label htmlFor="updateDate">Date *</Label>
                <Input
                  id="updateDate"
                  type="date"
                  value={latestUpdateForm.date}
                  onChange={(e) => {
                    setLatestUpdateForm({ ...latestUpdateForm, date: e.target.value });
                    if (updateFormTouched.date) {
                      const error = validateUpdateField('date', e.target.value);
                      setUpdateFormErrors(prev => ({ ...prev, date: error }));
                    }
                  }}
                  onBlur={() => handleUpdateFieldBlur('date')}
                  className={`bg-white cursor-pointer ${
                    updateFormTouched.date && updateFormErrors.date ? 'border-red-600 border-2' : 'border-[#D1D5DC]'
                  }`}
                  style={{ colorScheme: 'light' }}
                />
                {updateFormTouched.date && updateFormErrors.date && (
                  <p className="text-red-600 text-sm mt-1">{updateFormErrors.date}</p>
                )}
              </div>
            </div>

            <div>
              <Label htmlFor="updateTitle">Title *</Label>
              <Input
                id="updateTitle"
                value={latestUpdateForm.title}
                onChange={(e) => {
                  setLatestUpdateForm({ ...latestUpdateForm, title: e.target.value });
                  if (updateFormTouched.title) {
                    const error = validateUpdateField('title', e.target.value);
                    setUpdateFormErrors(prev => ({ ...prev, title: error }));
                  }
                }}
                onBlur={() => handleUpdateFieldBlur('title')}
                placeholder="e.g., UNC Band Wins Peñafrancia Exhibition"
                maxLength={80}
                className={updateFormTouched.title && updateFormErrors.title ? 'border-red-600 border-2' : ''}
              />
              {updateFormTouched.title && updateFormErrors.title ? (
                <p className="text-red-600 text-sm mt-1">{updateFormErrors.title}</p>
              ) : (
                <p className="text-xs text-[#6c757d] mt-1">{latestUpdateForm.title.length}/80 characters</p>
              )}
            </div>

            <div>
              <Label htmlFor="updateDescription">Description *</Label>
              <Textarea
                id="updateDescription"
                value={latestUpdateForm.description}
                onChange={(e) => {
                  setLatestUpdateForm({ ...latestUpdateForm, description: e.target.value });
                  if (updateFormTouched.description) {
                    const error = validateUpdateField('description', e.target.value);
                    setUpdateFormErrors(prev => ({ ...prev, description: error }));
                  }
                }}
                onBlur={() => handleUpdateFieldBlur('description')}
                placeholder="Provide details about the update. This will be displayed on the landing page..."
                rows={4}
                maxLength={250}
                className={updateFormTouched.description && updateFormErrors.description ? 'border-red-600 border-2' : ''}
              />
              {updateFormTouched.description && updateFormErrors.description ? (
                <p className="text-red-600 text-sm mt-1">{updateFormErrors.description}</p>
              ) : (
                <p className="text-xs text-[#6c757d] mt-1">{latestUpdateForm.description.length}/250 characters</p>
              )}
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
              <p className="text-sm text-amber-800">
                <strong>Note:</strong> This update will be immediately visible on the public landing page and represents your talent group: {getTalentGroupName(directorTalentGroup)}.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => setShowLatestUpdateDialog(false)}
              disabled={isSubmittingUpdate}
            >
              Cancel
            </Button>
            <Button 
              onClick={handleCreateLatestUpdate} 
              className="bg-[#7A1E1E] hover:bg-[#6A1919]"
              disabled={isSubmittingUpdate}
            >
              <FileText className="w-4 h-4 mr-2" />
              {isSubmittingUpdate ? 'Posting...' : 'Post Update'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Latest Update Dialog */}
      <Dialog open={showEditUpdateDialog} onOpenChange={setShowEditUpdateDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Latest Update</DialogTitle>
            <DialogDescription>
              Update the information for this announcement
            </DialogDescription>
          </DialogHeader>
          {editingUpdate && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="editUpdateCategory">Category *</Label>
                  <select
                    id="editUpdateCategory"
                    value={editingUpdate.category}
                    onChange={(e) => setEditingUpdate({ ...editingUpdate, category: e.target.value })}
                    className="w-full h-10 px-3 rounded-md bg-white text-sm border border-[#D1D5DC] focus:outline-none focus:ring-2 focus:ring-[#7A1E1E] focus:border-transparent"
                  >
                    <option value="">Select category</option>
                    <option value="Achievement">Achievement</option>
                    <option value="Application Open">Application Open</option>
                    <option value="Event">Event</option>
                    <option value="Announcement">Announcement</option>
                    <option value="Training">Training</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="editUpdateDate">Date *</Label>
                  <Input
                    id="editUpdateDate"
                    type="date"
                    value={editingUpdate.date}
                    onChange={(e) => setEditingUpdate({ ...editingUpdate, date: e.target.value })}
                    className="bg-white cursor-pointer border-[#D1D5DC]"
                    style={{ colorScheme: 'light' }}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="editUpdateTitle">Title *</Label>
                <Input
                  id="editUpdateTitle"
                  value={editingUpdate.title}
                  onChange={(e) => setEditingUpdate({ ...editingUpdate, title: e.target.value })}
                  placeholder="e.g., UNC Band Wins Peñafrancia Exhibition"
                  maxLength={80}
                />
                <p className="text-xs text-[#6c757d] mt-1">{editingUpdate.title.length}/80 characters</p>
              </div>

              <div>
                <Label htmlFor="editUpdateDescription">Description *</Label>
                <Textarea
                  id="editUpdateDescription"
                  value={editingUpdate.description}
                  onChange={(e) => setEditingUpdate({ ...editingUpdate, description: e.target.value })}
                  placeholder="Provide details about the update..."
                  rows={4}
                  maxLength={250}
                />
                <p className="text-xs text-[#6c757d] mt-1">{editingUpdate.description.length}/250 characters</p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => {
                setShowEditUpdateDialog(false);
                setEditingUpdate(null);
              }}
            >
              Cancel
            </Button>
            <Button 
              onClick={handleUpdateEdit} 
              className="bg-[#7A1E1E] hover:bg-[#6A1919]"
            >
              <Edit className="w-4 h-4 mr-2" />
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Scholar Details Dialog */}
      <Dialog open={showScholarDialog} onOpenChange={setShowScholarDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-[860px] max-h-[90vh] flex flex-col overflow-hidden" hideCloseButton>
          <DialogHeader>
            <DialogTitle className="text-[#7A1E1E] text-[18px] font-bold">Scholar Profile</DialogTitle>
            <DialogDescription className="text-[#6C757D] text-[13px]">
              Complete scholar information
            </DialogDescription>
          </DialogHeader>
            {selectedScholarProfileLoading && (
              <div className="text-sm text-[#6c757d] px-1">Loading scholar profile details from backend...</div>
            )}
          {selectedScholar && (
            <ScrollArea className="flex-1 overflow-y-auto pr-3">
              <div className="space-y-8 pb-4">
                <div className="flex items-center gap-4 pb-4 border-b border-[#E0E0E0]">
                  <div className="w-24 h-24 rounded-lg bg-[#7A1E1E]/10 border-2 border-[#7A1E1E]/30 flex items-center justify-center flex-shrink-0 overflow-hidden">
                    {getScholarPhotoSrc(selectedScholar) ? (
                      <img src={getScholarPhotoSrc(selectedScholar)} alt={selectedScholar.name || 'Scholar'} className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-10 h-10 text-[#7A1E1E]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[#1A1A1A] text-[18px] font-bold truncate">{selectedScholar.name}</h3>
                    <p className="text-[#6C757D] text-[13px] mt-0.5">{selectedScholar.studentId || 'No student ID'}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    className="border-transparent text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white"
                    onClick={() => setShowScholarDialog(false)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-10">
                  {/* Personal Information */}
                  <div>
                  <h3 className="text-[#7A1E1E] text-[15px] font-bold mb-3 pb-1 border-b border-[#F0E0E0] flex items-center gap-2">
                    <User className="w-5 h-5" />
                    Personal Information
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                    <div>
                      <Label className="text-sm text-[#6c757d] font-bold">Full Name</Label>
                      <p className="font-medium break-words">{selectedScholar.name}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Student ID</Label>
                      <p className="font-medium">{selectedScholar.studentId}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-sm text-[#6c757d]">Email Address</Label>
                      <p className="font-medium break-words">{selectedScholar.email}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Contact Number</Label>
                      <p className="font-medium">{selectedScholar.phone || 'Not provided'}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Gender</Label>
                      <p className="font-medium">{selectedScholar.gender || selectedScholarApplication?.applicant_gender || 'Not provided'}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Birthdate</Label>
                      <p className="font-medium">{selectedScholarBirthdate ? formatProfileDate(String(selectedScholarBirthdate)) : 'Not provided'}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Age</Label>
                      <p className="font-medium">{selectedScholarAge ? `${selectedScholarAge} years old` : 'Not provided'}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-sm text-[#6c757d]">Residing Address</Label>
                      <p className="font-medium">{selectedScholarResidingAddress}</p>
                    </div>
                    {shouldShowPermanentAddress && (
                      <div className="sm:col-span-2">
                        <Label className="text-sm text-[#6c757d]">Permanent Address</Label>
                        <p className="font-medium">{selectedScholarPermanentAddress}</p>
                      </div>
                    )}
                  </div>
                  </div>

                  {/* Academic Information */}
                  <div>
                  <h3 className="text-[#7A1E1E] text-[15px] font-bold mb-3 pb-1 border-b border-[#F0E0E0] flex items-center gap-2">
                    <GraduationCap className="w-5 h-5" />
                    Academic Information
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                    <div>
                      <Label className="text-sm text-[#6c757d]">Year Level</Label>
                      <p className="font-medium">{selectedScholar.yearLevel || selectedScholarApplication?.applicant_year_level || 'Not provided'}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Course/Program</Label>
                      <p className="font-medium">{selectedScholar.course || selectedScholarApplication?.applicant_course || 'Not provided'}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Department</Label>
                      <p className="font-medium">{selectedScholar.department || selectedScholarApplication?.applicant_department || 'Not provided'}</p>
                    </div>
                  </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-10">
                  {/* Scholarship Information */}
                  <div>
                  <h3 className="text-[#7A1E1E] text-[15px] font-bold mb-3 pb-1 border-b border-[#F0E0E0] flex items-center gap-2">
                    <Star className="w-5 h-5" />
                    Scholarship Information
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                    <div>
                      <Label className="text-sm text-[#6c757d]">Talent Group</Label>
                      <p className="font-medium">{getTalentGroupName(selectedScholar.talentGroup || '')}</p>
                    </div>
                    {selectedScholarTalentGroup === 'glee-club' && (
                      <div>
                        <Label className="text-sm text-[#6c757d]">Assigned Voice</Label>
                        <p className="font-medium">{traineeVoices[selectedScholar.id!] || 'Not assigned'}</p>
                      </div>
                    )}
                    {selectedScholarTalentGroup === 'marching-band' && (
                      <div className="sm:col-span-2">
                        <Label className="text-sm text-[#6c757d]">Instrument Used</Label>
                        <p className="font-medium">{selectedScholarTrainingInstrument}</p>
                      </div>
                    )}
                    <div>
                      <Label className="text-sm text-[#6c757d]">Scholarship Percentage</Label>
                      <p className="font-medium text-[#7A1E1E] text-xl">{selectedScholarScholarship}%</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Account Role</Label>
                      <Badge variant="outline" className="border-[#7A1E1E] text-[#7A1E1E]">Scholar</Badge>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Member Status</Label>
                      <div className="space-y-2">
                        <Badge className={
                          getScholarLifecycleStatus(selectedScholar) === 'active'
                            ? 'bg-green-600'
                            : getScholarLifecycleStatus(selectedScholar) === 'graduated'
                              ? 'bg-slate-600'
                              : 'bg-rose-600'
                        }>
                          {getScholarLifecycleStatus(selectedScholar) === 'active'
                            ? 'Active'
                            : getScholarLifecycleStatus(selectedScholar) === 'graduated'
                              ? 'Graduated'
                              : 'Inactive'}
                        </Badge>
                        <Select
                          value={getScholarLifecycleStatus(selectedScholar)}
                          onValueChange={(async (value: 'active' | 'inactive' | 'graduated') => {
                            const currentStatus = getScholarLifecycleStatus(selectedScholar);
                            if (value === currentStatus) return;
                            setPendingConfirmation({
                              kind: 'member-status',
                              scholarId: String(selectedScholar.id),
                              status: value,
                            });
                          })}
                        >
                          <SelectTrigger className="h-8 w-full max-w-[180px] text-xs">
                            <SelectValue placeholder="Standing" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="active">Active</SelectItem>
                            <SelectItem value="inactive">Inactive</SelectItem>
                            <SelectItem value="graduated">Graduated</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          Inactive and graduated scholar accounts cannot sign in.
                        </p>
                      </div>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Join Date</Label>
                      <p className="font-medium">{(selectedScholar as any).dateJoined || (selectedScholar as any)._rawTrainee?.date_joined
                        ? formatProfileDate(String((selectedScholar as any).dateJoined ?? (selectedScholar as any)._rawTrainee?.date_joined).slice(0, 10))
                        : (selectedScholarApplication?.applied_at ? formatProfileDate(selectedScholarApplication.applied_at) : 'Not provided')}</p>
                      <Label className="mt-3 block text-sm text-[#6c757d]">Became Scholar</Label>
                      <p className="font-medium">{(selectedScholar as any).becameScholarAt || (selectedScholar as any)._rawTrainee?.became_scholar_at
                        ? new Date(String((selectedScholar as any).becameScholarAt ?? (selectedScholar as any)._rawTrainee?.became_scholar_at)).toLocaleDateString()
                        : 'Not provided'}</p>
                    </div>
                  </div>
                  </div>

                  {/* Emergency Contact Information */}
                  <div>
                  <h3 className="text-[#7A1E1E] text-[15px] font-bold mb-3 pb-1 border-b border-[#F0E0E0] flex items-center gap-2">
                    <Phone className="w-5 h-5" />
                    Emergency Contact Information
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                    <div>
                      <Label className="text-sm text-[#6c757d]">Emergency Contact Name</Label>
                      <p className="font-medium">{selectedScholar.emergencyContactName || selectedScholarApplication?.guardian_name || 'Not provided'}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Relationship</Label>
                      <p className="font-medium">{selectedScholar.emergencyContactRelationship || selectedScholarApplication?.guardian_relationship || 'Not provided'}</p>
                    </div>
                    <div>
                      <Label className="text-sm text-[#6c757d]">Emergency Contact Number</Label>
                      <p className="font-medium">{selectedScholar.emergencyContactPhone || selectedScholarApplication?.guardian_phone || 'Not provided'}</p>
                    </div>
                  </div>
                  </div>
                </div>

                {!isDanceClub && <Separator />}

                {/* Assigned Uniforms */}
                {!isDanceClub && (
                  <div>
                    <h3 className="text-[#7A1E1E] mb-3 flex items-center gap-2">
                      <Shirt className="w-5 h-5" />
                      Assigned Uniforms
                    </h3>
                    {selectedScholarAssignedUniforms.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {selectedScholarAssignedUniforms.map((uniform) => (
                          <div key={uniform.id} className="border rounded-lg p-4 bg-white shadow-sm min-w-0">
                            <p className="font-medium">{uniform.itemName || uniform.name}</p>
                            <div className="text-sm text-[#6c757d] mt-2 space-y-1">
                              <div>S/N: <strong>{uniform.serialNumber}</strong></div>
                              <div>Condition: <strong className={
                                uniform.condition === 'excellent' ? 'text-green-600' :
                                uniform.condition === 'good' ? 'text-blue-600' :
                                uniform.condition === 'fair' ? 'text-yellow-600' :
                                'text-red-600'
                              }>{uniform.condition}</strong></div>
                              {uniform.assignedDate && (
                                <div>{new Date(uniform.assignedDate).toLocaleDateString()}</div>
                              )}
                            </div>
                            <Badge variant="outline" className="border-green-500 text-green-700 mt-2">
                              {uniform.status || 'Issued'}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center text-[#6c757d] py-6 bg-gray-50 rounded-lg">
                        No uniforms assigned yet
                      </div>
                    )}
                  </div>
                )}

                {!isDanceClub && <Separator />}

                {/* Assigned Instruments (Inventory-Based) */}
                {selectedScholarTalentGroup === 'marching-band' && (
                  <div>
                    <h3 className="text-[#7A1E1E] mb-3 flex items-center gap-2">
                      <Music className="w-5 h-5" />
                      Assigned Instruments
                    </h3>
                    {selectedScholarAssignedInstruments.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {selectedScholarAssignedInstruments.map((instrument) => (
                          <div key={instrument.id} className="border rounded-lg p-4 bg-white shadow-sm min-w-0">
                            <p className="font-medium">{instrument.itemName || instrument.name || '-'}</p>
                            <div className="text-sm text-[#6c757d] mt-2 space-y-1">
                              <div>S/N: <strong>{instrument.serialNumber || '-'}</strong></div>
                              <div><strong>{String(instrument.condition || '-')}</strong></div>
                            </div>
                            <Badge variant="outline" className="border-blue-500 text-blue-700 mt-2">
                              {instrument.status || 'assigned'}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center text-[#6c757d] py-6 bg-gray-50 rounded-lg">
                        No instruments assigned from inventory yet
                      </div>
                    )}
                  </div>
                )}

              </div>
            </ScrollArea>
          )}
          <DialogFooter>
            <Button 
              onClick={() => {
                toast.success('Profile exported successfully');
              }}
              className="bg-[#7A1E1E] hover:bg-[#6A1919]"
            >
              <FileText className="w-4 h-4 mr-2" />
              Export Profile
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View/Assign Uniform Dialog */}
      <Dialog open={showViewUniformDialog} onOpenChange={setShowViewUniformDialog}>
        <DialogContent className="flex max-h-[90vh] max-w-[96vw] flex-col overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="shrink-0 border-b bg-[#fcfcfd] px-6 pb-4 pt-5 sm:px-7 sm:pt-6">
            <DialogTitle>{selectedUniform?.uniformSet || selectedUniform?.itemName || selectedUniform?.name || 'Uniform Set'}</DialogTitle>
            <DialogDescription className="sr-only">Uniform set details and assignment</DialogDescription>
          </DialogHeader>
          {selectedUniform && (
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">
              {(() => {
                const uniformParts = resolveUniformParts(selectedUniform);

                return (
              <>
              <UniformPieceList
                product={selectedUniform}
                onSetStatusChange={(status) => setSelectedUniform((prev: any) => (prev ? { ...prev, status } : prev))}
                legacyContent={uniformParts.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {uniformParts.map((part, index) => (
                      <span key={`${part.key}-${part.size}-${index}`} className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-1 text-xs text-slate-700">
                        {toPartLabel(part.key)}: {part.size}
                      </span>
                    ))}
                  </div>
                ) : <p className="font-medium">-</p>}
              />
              <ProductLifecycleControls product={selectedUniform} onAction={onUpdateProductLifecycle} />
              <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
                <div>
                  <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Serial Number</Label>
                  <p className="mt-1 break-words text-base font-semibold sm:text-lg">{selectedUniform.serialNumber}</p>
                </div>
                <div className="col-span-full grid gap-4 border-t border-[#eef2f7] pt-4 sm:grid-cols-2">
                  {(selectedUniform?.status === 'assigned' || selectedUniform?.status === 'borrowed' || selectedUniform?.status === 'return_pending') && (
                  <div className="min-w-0">
                    <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Return Management</Label>
                    <div className="mt-2 flex min-h-10 flex-wrap items-center gap-2">
                      {(selectedUniform?.status === 'assigned' || selectedUniform?.status === 'borrowed') && (
                        <Button
                          type="button"
                          variant="outline"
                          className="border-amber-500 text-amber-700 hover:bg-amber-50"
                          disabled={inventoryActionItemId === String(selectedUniform.id)}
                          onClick={() => void handleMarkReturnPending(selectedUniform, 'uniform')}
                        >
                          Mark Return Pending
                        </Button>
                      )}
                      {selectedUniform?.status === 'return_pending' && onCompleteInventoryReturn && (
                        <>
                          {onCancelInventoryReturn && (
                            <Button
                              type="button"
                              variant="outline"
                              className="border-slate-400 text-slate-700 hover:bg-slate-50"
                              disabled={inventoryActionItemId === String(selectedUniform.id)}
                              onClick={() => setPendingConfirmation({ kind: 'uniform-return-cancel' })}
                            >
                              Cancel Return
                            </Button>
                          )}
                          <Button
                            type="button"
                            className="bg-green-700 hover:bg-green-800 text-white"
                            disabled={inventoryActionItemId === String(selectedUniform.id)}
                            onClick={() => setShowCompleteReturnDialog(true)}
                          >
                            Complete Return
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                  )}
                </div>
                {selectedUniform.status === 'assigned' && (
                  <div className="col-span-full pt-1">
                    <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Currently Assigned To</Label>
                    <p className="font-semibold text-lg mt-1">{resolveAssignedScholarName(selectedUniform)}</p>
                  </div>
                )}
              </div>
              </>
                );
              })()}
              
              {/* Assignment Section - Always show for both assigned and available */}
              <div className="pt-4 border-t border-[#e5e7eb]">
                <Label>
                  {selectedUniform.status === 'assigned' ? 'Re-assign To Scholar' : 'Assign To Scholar'}
                </Label>
                <Select value={assignScholarId} onValueChange={setAssignScholarId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a scholar" />
                  </SelectTrigger>
                  <SelectContent>
                    {assignableScholars.map((scholar) => (
                      <SelectItem key={scholar.id} value={scholar.id!}>
                        {scholar.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
            </div>
          )}
          <DialogFooter className="shrink-0 border-t bg-white px-5 py-4 sm:px-7">
            <Button 
              onClick={() => setPendingConfirmation({ kind: 'uniform-reassign' })}
              className="bg-[#7A1E1E] hover:bg-[#6A1919] w-full"
            >
              {selectedUniform?.status === 'assigned' ? 'Update Assignment' : 'Assign Uniform Set'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View/Assign Instrument Dialog */}
      <Dialog open={showViewInstrumentDialog} onOpenChange={setShowViewInstrumentDialog}>
        <DialogContent className="flex max-h-[90vh] max-w-[96vw] flex-col overflow-hidden p-0 sm:max-w-2xl">
          <DialogHeader className="shrink-0 border-b bg-[#fcfcfd] px-5 py-4 sm:px-6">
            <DialogTitle>{selectedInstrument?.status === 'assigned' ? 'View Instrument Details' : 'Assign Instrument'}</DialogTitle>
            <DialogDescription>
              {selectedInstrument?.status === 'assigned' ? 'Complete instrument information' : 'Assign this instrument to a scholar'}
            </DialogDescription>
          </DialogHeader>
          {selectedInstrument && (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Serial Number</Label>
                  <p className="mt-1 break-words font-semibold">{selectedInstrument.serialNumber}</p>
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Instrument Type</Label>
                  <p className="mt-1 font-semibold">{selectedInstrument.instrumentType}</p>
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Brand</Label>
                  <p className="mt-1 break-words font-semibold">{selectedInstrument.itemName || selectedInstrument.name || '-'}</p>
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Model</Label>
                  <p className="mt-1 font-semibold">{selectedInstrument.model || '-'}</p>
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Return Management</Label>
                  <div className="mt-2 flex min-h-10 flex-wrap items-center gap-2">
                    {(selectedInstrument?.status === 'assigned' || selectedInstrument?.status === 'borrowed') && (
                      <Button
                        type="button"
                        variant="outline"
                        className="border-amber-500 text-amber-700 hover:bg-amber-50"
                        disabled={inventoryActionItemId === String(selectedInstrument.id)}
                        onClick={() => void handleMarkReturnPending(selectedInstrument, 'instrument')}
                      >
                        Mark Return Pending
                      </Button>
                    )}
                    {selectedInstrument?.status === 'return_pending' && onCompleteInventoryReturn && (
                      <>
                        {onCancelInventoryReturn && (
                          <Button
                            type="button"
                            variant="outline"
                            className="border-slate-400 text-slate-700 hover:bg-slate-50"
                            disabled={inventoryActionItemId === String(selectedInstrument.id)}
                            onClick={() => setPendingConfirmation({ kind: 'instrument-return-cancel' })}
                          >
                            Cancel Return
                          </Button>
                        )}
                        <Button
                          type="button"
                          className="bg-green-700 hover:bg-green-800 text-white"
                          disabled={inventoryActionItemId === String(selectedInstrument.id)}
                          onClick={() => setPendingConfirmation({ kind: 'instrument-return-complete' })}
                        >
                          Complete Return
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Condition</Label>
                  <Select
                    value={toUiCondition(selectedInstrument.condition)}
                    onValueChange={(value: 'good' | 'bad') => {
                      if (value === toUiCondition(selectedInstrument.condition)) return;
                      setPendingConfirmation({ kind: 'instrument-condition', value });
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="good">Good</SelectItem>
                      <SelectItem value="bad">Bad</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Property Type</Label>
                  <div className="mt-2">
                    {selectedInstrument.propertyType === 'unc-property' ? (
                      <Badge variant="outline" className="border-[#7A1E1E] text-[#7A1E1E]">UNC Property</Badge>
                    ) : (
                      <Badge variant="secondary" className="border border-gray-300 bg-gray-100 text-[#6c757d]">Own Property</Badge>
                    )}
                  </div>
                </div>
                {selectedInstrument.status === 'assigned' && (
                  <div className="col-span-full border-t border-[#eef2f7] pt-3">
                    <Label className="text-xs uppercase tracking-wide text-[#6c757d]">Currently Assigned To</Label>
                    <p className="mt-1 font-semibold">{resolveAssignedScholarName(selectedInstrument)}</p>
                  </div>
                )}
              </div>
              
              {/* Assignment Section - Always show for both assigned and available */}
              <div className="border-t border-[#e5e7eb] pt-4">
                <Label>
                  {selectedInstrument.status === 'assigned' ? 'Return before reassignment' : 'Assign To Scholar'}
                </Label>
                {['assigned', 'borrowed', 'return_pending'].includes(String(selectedInstrument.status)) ? (
                  <p className="mt-2 text-sm text-amber-800">
                    Complete the current return before assigning this instrument to another scholar.
                  </p>
                ) : (
                <Select value={assignScholarId} onValueChange={setAssignScholarId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a scholar" />
                  </SelectTrigger>
                  <SelectContent>
                    {assignableInstrumentScholars(String(selectedInstrument.instrumentType || '')).map((scholar) => (
                      <SelectItem key={scholar.id} value={scholar.id!}>
                        {scholar.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                )}
              </div>

              <ProductLifecycleControls product={selectedInstrument} onAction={onUpdateProductLifecycle} />

            </div>
          )}
          <DialogFooter className="shrink-0 border-t bg-white px-5 py-4 sm:px-6">
            <Button 
              disabled={['assigned', 'borrowed', 'return_pending'].includes(String(selectedInstrument?.status))}
              onClick={() => setPendingConfirmation({ kind: 'instrument-reassign' })}
              className="bg-[#7A1E1E] hover:bg-[#6A1919] w-full"
            >
              {['assigned', 'borrowed', 'return_pending'].includes(String(selectedInstrument?.status))
                ? 'Return Instrument First'
                : 'Assign Instrument'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CompleteReturnDialog
        open={showCompleteReturnDialog}
        onOpenChange={setShowCompleteReturnDialog}
        productId={selectedUniform ? Number(selectedUniform.id) : null}
        productName={selectedUniform?.itemName || selectedUniform?.name || 'Uniform set'}
        onConfirm={(pieces) => handleCompleteReturn(selectedUniform, 'uniform', pieces)}
      />
      <Dialog open={pendingConfirmation !== null} onOpenChange={(open) => { if (!open) setPendingConfirmation(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Action</DialogTitle>
            <DialogDescription>
              {pendingConfirmation?.kind === 'instrument-condition' && 'Change instrument condition? This will update the inventory record.'}
              {pendingConfirmation?.kind === 'uniform-reassign' && (
                `Reassign this uniform to ${assignableScholars.find((s) => String(s.id) === String(assignScholarId))?.name || 'the selected scholar'}?`
              )}
              {pendingConfirmation?.kind === 'instrument-reassign' && (
                `Reassign this instrument to ${assignableScholars.find((s) => String(s.id) === String(assignScholarId))?.name || 'the selected scholar'}?`
              )}
              {pendingConfirmation?.kind === 'instrument-return-complete' && 'Mark this instrument as returned? This will clear assignment.'}
              {pendingConfirmation?.kind === 'uniform-return-cancel' && 'Cancel this uniform return request and restore it to assigned status?'}
              {pendingConfirmation?.kind === 'instrument-return-cancel' && 'Cancel this instrument return request and restore it to assigned status?'}
              {pendingConfirmation?.kind === 'member-status' && (
                `${selectedScholar?.name || 'This scholar'} will be marked ${pendingConfirmation.status}. `
                + `${pendingConfirmation.status === 'active' ? 'They can sign in again after logging in.' : 'Their sign-in will be disabled.'} `
                + 'New assignments will be blocked when not active, and current assignments will be flagged for return.'
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingConfirmation(null)} disabled={isProcessingConfirmation}>
              Cancel
            </Button>
            <Button type="button" className="bg-[#7A1E1E] hover:bg-[#6A1919]" onClick={() => void confirmPendingAction()} disabled={isProcessingConfirmation}>
              {isProcessingConfirmation ? 'Processing...' : 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View/Manage Accessory Dialog */}
      <Dialog open={showViewAccessoryDialog} onOpenChange={setShowViewAccessoryDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Accessory</DialogTitle>
            <DialogDescription>View and edit accessory details</DialogDescription>
          </DialogHeader>
          {selectedAccessory && (
            <div className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <Label className="text-sm text-[#6c757d]">Accessory Name</Label>
                  <p className="font-medium">{selectedAccessory.accessoryName || selectedAccessory.description}</p>
                </div>
                <div>
                  <Label className="text-sm text-[#6c757d]">Accessory Type</Label>
                  <p className="font-medium">{selectedAccessory.accessoryType}</p>
                </div>
                <div>
                  <Label className="text-sm text-[#6c757d]">Current Quantity</Label>
                  <p className="font-medium">{selectedAccessory.quantity}</p>
                </div>
                <div className="md:col-span-2">
                  <Label className="text-sm text-[#6c757d]">Description</Label>
                  <p className="font-medium">{selectedAccessory.description}</p>
                </div>
              </div>
              <div className="pt-4 border-t">
                <Label>Update Quantity</Label>
                <div className="flex gap-2 mt-2">
                  <Input
                    type="number"
                    min="1"
                    max="9999"
                    step="1"
                    inputMode="numeric"
                    placeholder="Enter new quantity"
                    className="flex-1"
                    value={accessoryQuantityDraft}
                    onChange={(e) => setAccessoryQuantityDraft(e.target.value)}
                  />
                  <Button
                    className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                    onClick={async () => {
                      if (!selectedAccessory?.id) {
                        toast.error('No accessory selected');
                        return;
                      }

                      const parsed = Number(accessoryQuantityDraft);
                      if (!Number.isFinite(parsed) || parsed < 1) {
                        toast.error('Quantity must be at least 1');
                        return;
                      }

                      const quantity = Math.floor(parsed);
                      if (!onUpdateInventoryItem) {
                        toast.error('Accessory updates are unavailable.');
                        return;
                      }

                      try {
                        await Promise.resolve(onUpdateInventoryItem(String(selectedAccessory.id), { quantity }));
                        setSelectedAccessory((current: any) => current ? { ...current, quantity } : current);
                        toast.success('Accessory quantity updated');
                      } catch (error: any) {
                        toast.error(error?.response?.data?.message || error?.message || 'Failed to update accessory quantity.');
                      }
                    }}
                  >
                    Update
                  </Button>
                </div>
              </div>
              {!selectedAccessory.userId
                && ['available', 'returned'].includes(String(selectedAccessory.status || '').toLowerCase())
                && Number(selectedAccessory.quantity ?? 0) > 0 && (
                <div className="space-y-2 border-t pt-4">
                  <Label>Assign to Majorette</Label>
                  <div className="space-y-1">
                    <Label htmlFor="accessory-assignment-quantity">Quantity to assign (available: {Number(selectedAccessory.quantity ?? 0)})</Label>
                    <Input
                      id="accessory-assignment-quantity"
                      type="number"
                      min="1"
                      max={Number(selectedAccessory.quantity ?? 0)}
                      step="1"
                      inputMode="numeric"
                      value={accessoryAssignmentQuantity}
                      onChange={(event) => setAccessoryAssignmentQuantity(event.target.value)}
                    />
                  </div>
                  <Select value={assignScholarId} onValueChange={setAssignScholarId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select an active member" />
                    </SelectTrigger>
                    <SelectContent>
                      {assignableScholars.map((scholar) => (
                        <SelectItem key={scholar.id} value={scholar.id!}>
                          {scholar.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    className="w-full bg-[#7A1E1E] hover:bg-[#6A1919]"
                    disabled={!assignScholarId || Number(selectedAccessory.quantity ?? 0) <= 0}
                    onClick={() => void handleAssignInventoryToScholar('accessory')}
                  >
                    Assign Accessory
                  </Button>
                </div>
              )}
              <ProductLifecycleControls product={selectedAccessory} onAction={onUpdateProductLifecycle} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Performance Dialog */}
      <Dialog open={showPerformanceDialog} onOpenChange={setShowPerformanceDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-[700px] max-h-[90vh] flex flex-col p-0 overflow-hidden" hideCloseButton>
          {/* Sticky Header */}
          <DialogHeader className="px-4 sm:px-6 py-4 border-b border-[#E0E0E0] shrink-0">
            <DialogTitle className="text-[#7A1E1E] text-base sm:text-lg">Scholar Performance Review</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Track attendance and grade submissions to determine evaluation readiness
            </DialogDescription>
          </DialogHeader>

          {/* Scrollable body */}
          {selectedScholarForPerformance && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
              <div className="space-y-5">

                {/* Scholar Info */}
                <div className="bg-gray-50 p-3 sm:p-4 rounded-lg">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs text-[#6c757d]">Scholar Name</p>
                      <p className="text-sm font-medium truncate">{selectedScholarForPerformance.name}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#6c757d]">Student ID</p>
                      <p className="text-sm font-medium">{selectedScholarForPerformance.studentId}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#6c757d]">Current Scholarship</p>
                      <p className="text-sm font-medium text-[#7A1E1E]">{selectedScholarCurrentScholarship}%</p>
                    </div>
                  </div>
                </div>

                {/* Attendance */}
                <div>
                  <h3 className="text-[#7A1E1E] text-sm font-semibold mb-3 flex items-center gap-2">
                    <Calendar className="w-4 h-4" />
                    Attendance
                  </h3>
                  {(() => {
                    const breakdown = getScholarAttendanceBreakdown(selectedScholarForPerformance);
                    const overall = breakdown.overall;
                    const requirement = 75;
                    const rateTone = (rate: number) =>
                      rate >= requirement ? 'text-green-600' : rate >= 60 ? 'text-yellow-600' : 'text-red-600';
                    const statusBadgeClass = (status: string | null) =>
                      status === 'present' ? 'bg-green-100 text-green-700' :
                      status === 'absent' ? 'bg-red-100 text-red-700' :
                      status === 'excused' ? 'bg-yellow-100 text-yellow-700' :
                      'bg-gray-100 text-gray-700';
                    const groups = [
                      { key: 'rehearsal', title: 'Rehearsal / Practice', group: breakdown.rehearsal, empty: 'No rehearsals have happened since this scholar joined.' },
                      { key: 'engagement', title: 'Engagements', group: breakdown.engagement, empty: 'No engagements have happened since this scholar joined.' },
                    ];
                    return (
                      <div className="bg-white border border-[#e0e0e0] rounded-lg p-3 sm:p-4 space-y-4">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-[#6c757d]">Sessions</p>
                            <p className="text-lg font-bold">{overall.total}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-[#6c757d]">Present</p>
                            <p className="text-lg font-bold text-green-600">{overall.present}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-[#6c757d]">Absent</p>
                            <p className="text-lg font-bold text-red-600">{overall.absent}</p>
                          </div>
                          <div className="p-3 bg-gray-50 rounded-lg">
                            <p className="text-xs text-[#6c757d]">Excused / Not recorded</p>
                            <p className="text-lg font-bold">{overall.excused} / {overall.notRecorded}</p>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-xs text-[#6c757d] mb-1">
                            <span>Overall rate (excused sessions not counted)</span>
                            <span className={`font-bold ${rateTone(overall.rate)}`}>{overall.rate}%</span>
                          </div>
                          <div className="relative w-full bg-gray-200 rounded-full h-2.5">
                            <div
                              className="bg-[#7A1E1E] h-2.5 rounded-full"
                              style={{ width: `${Math.max(0, Math.min(100, overall.rate))}%` }}
                            />
                            <div
                              className="absolute -top-1 h-4 w-0.5 bg-gray-700"
                              style={{ left: `${requirement}%` }}
                              title={`${requirement}% requirement`}
                            />
                          </div>
                          <p className="text-[11px] text-[#6c757d] mt-1">Renewal requires at least {requirement}% attendance.</p>
                        </div>

                        {groups.map(({ key, title, group, empty }) => (
                          <div key={key} className="border border-gray-100 rounded-lg overflow-hidden">
                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-gray-50">
                              <p className="text-sm font-medium">{title}</p>
                              <div className="flex items-center gap-2 text-xs text-[#6c757d]">
                                <span>{group.present} present · {group.absent} absent · {group.excused} excused · {group.notRecorded} not recorded</span>
                                <span className={`font-bold ${rateTone(group.rate)}`}>{group.rate}%</span>
                              </div>
                            </div>
                            {group.total === 0 ? (
                              <p className="px-3 py-4 text-center text-sm text-[#6c757d]">{empty}</p>
                            ) : (
                              <div className="max-h-48 overflow-y-auto divide-y divide-gray-100">
                                {group.rows.map(({ engagement, status }) => (
                                  <div
                                    key={`${engagement.id}:${engagement.occurrenceDate || engagement.date.toISOString()}`}
                                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate font-medium">{engagement.eventName}</p>
                                      <p className="text-xs text-[#6c757d]">
                                        {parseAttendanceDate(engagement.occurrenceDate || engagement.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                      </p>
                                    </div>
                                    <Badge className={`shrink-0 text-xs ${statusBadgeClass(status)}`}>
                                      {status === null ? 'Not recorded' : status}
                                    </Badge>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                <Separator />

                {/* Grades per semester, collapsible by term */}
                <div>
                  <h3 className="text-[#7A1E1E] text-sm font-semibold mb-3 flex items-center gap-2">
                    <Star className="w-4 h-4" />
                    Grades per Semester
                  </h3>
                  <ScholarGradeHistory
                    records={selectedScholarForPerformance ? getScholarAcademicRecords(selectedScholarForPerformance) : []}
                  />
                </div>

              </div>
            </div>
          )}

          {selectedScholarForPerformance && (
            <ScholarRenewalFooter
              renewal={scholarRenewal}
            />
          )}

        </DialogContent>
      </Dialog>

      {/* Attachment Preview Dialog */}
      <Dialog open={showAttachmentPreview} onOpenChange={setShowAttachmentPreview}>
        <DialogContent className="max-w-[95vw] sm:max-w-7xl h-[90vh] flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-[#E0E0E0]">
            <DialogTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#7A1E1E]" />
              Document Preview
            </DialogTitle>
            <DialogDescription>
              {selectedAttachment?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-hidden">
            {selectedAttachment && (
              <div className="h-full bg-[#F8F9FA]">
                {selectedAttachment.url ? (
                  <div className="w-full h-full bg-white">
                    {String(selectedAttachment.type || '').toLowerCase() === 'pdf' ? (
                      <object
                        data={`${selectedAttachment.url}#view=FitH&zoom=page-width`}
                        type="application/pdf"
                        className="w-full h-full"
                      >
                        <iframe
                          src={`${selectedAttachment.url}#view=FitH&zoom=page-width`}
                          title={selectedAttachment.name}
                          className="w-full h-full border-0"
                        />
                      </object>
                    ) : (
                      <iframe
                        src={selectedAttachment.url}
                        title={selectedAttachment.name}
                        className="w-full h-full border-0"
                      />
                    )}
                  </div>
                ) : (
                  <div className="text-center p-8">
                    <FileText className="w-16 h-16 mx-auto mb-4 text-[#7A1E1E]" />
                    <h3 className="text-lg font-medium mb-2">Preview Unavailable</h3>
                    <p className="text-sm text-[#6C757D]">{selectedAttachment.name}</p>
                    <p className="text-xs text-[#6C757D] mt-4">
                      This renewal record does not include a resolvable file path from backend.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="px-6 py-4 border-t border-[#E0E0E0] flex justify-end items-center shrink-0">
            <Button
              onClick={() => {
                if (!selectedAttachment?.url) {
                  toast.error('No downloadable file URL found for this document.');
                  return;
                }
                window.open(selectedAttachment.url, '_blank', 'noopener,noreferrer');
                toast.success(`Opening ${selectedAttachment.name}`);
              }}
              className="bg-[#7A1E1E] hover:bg-[#6A1919]"
            >
              <Download className="w-4 h-4 mr-2" />
              Download
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Logout Confirmation Dialog */}
      <Dialog open={showLogoutConfirmation} onOpenChange={setShowLogoutConfirmation}>
        <DialogContent className="border-[#E0E0E0]">
          <DialogHeader>
            <DialogTitle className="text-[#1A1A1A]">Confirm Logout</DialogTitle>
            <DialogDescription className="text-[#6C757D]">
              Are you sure you want to logout? You will be redirected to the login page.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end space-x-2 mt-4">
            <Button variant="outline" className="min-h-[44px]" onClick={() => setShowLogoutConfirmation(false)}>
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
              <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
              Logout
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
