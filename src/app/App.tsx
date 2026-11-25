import { useState, useEffect, useCallback, lazy, Suspense, useTransition, useRef } from "react";
import { useAuth } from './context/AuthContext';
import { TalentTrackLanding } from "./components/TalentTrackLanding";
import { TalentTrackLogin } from "./components/TalentTrackLogin";
import { ForcedPasswordChange } from "./components/ForcedPasswordChange";
import { AccountRecovery } from "./components/AccountRecovery";
import { ResetPassword } from "./components/ResetPassword";
import { RequirementsPage } from "./components/RequirementsPage";
import { AuthPage } from "./components/AuthPage";
import {
  PublicApplicationForm,
  ApplicationFormData,
} from "./components/PublicApplicationForm";
import { AuthUser, authService } from "./services/authService";
import { isAdminLikeRole } from "./constants/roles";
import { toast } from "sonner";

// Lazy load heavy dashboard components for better performance
const StudentDashboard = lazy(() => import("./components/StudentDashboard").then(module => ({ default: module.StudentDashboard })));
const TraineeProgressDashboard = lazy(() => import("./components/TraineeProgressDashboard").then(module => ({ default: module.TraineeProgressDashboard })));
const MemberProfileDashboard = lazy(() => import("./components/MemberProfileDashboard").then(module => ({ default: module.MemberProfileDashboard })));
const EngagementDashboard = lazy(() => import("./components/EngagementDashboard").then(module => ({ default: module.EngagementDashboard })));
const ScholarshipDashboard = lazy(() => import("./components/ScholarshipDashboard").then(module => ({ default: module.ScholarshipDashboard })));
const AdminDashboard = lazy(() => import("./components/AdminDashboard").then(module => ({ default: module.AdminDashboard })));
const RegistrarDashboard = lazy(() => import("./components/RegistrarDashboard").then(module => ({ default: module.RegistrarDashboard })));
const DirectorDashboard = lazy(() => import("./components/DirectorDashboardEnhanced").then(module => ({ default: module.DirectorDashboardEnhanced })));
const Settings = lazy(() => import("./components/Settings").then(module => ({ default: module.Settings })));

const preloadDashboardBundle = (role: AuthUser['role'], trainingStatus?: AuthUser['trainingStatus']) => {
  switch (role) {
    case 'ssfgo':
    case 'cultural_arts_head':
      void import('./components/AdminDashboard');
      break;
    case 'registrar':
      void import('./components/RegistrarDashboard');
      break;
    case 'director':
      void import('./components/DirectorDashboardEnhanced');
      break;
    case 'scholar':
      void import('./components/MemberProfileDashboard');
      break;
    case 'trainee':
      void import('./components/TraineeProgressDashboard');
      break;
    case 'student':
      if (isTrainingActiveStatus(trainingStatus)) {
        void import('./components/TraineeProgressDashboard');
      } else {
        void import('./components/StudentDashboard');
      }
      break;
    default:
      void import('./components/StudentDashboard');
      break;
  }
};

const rawApiUrl = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
const backendOrigin = rawApiUrl.replace(/\/api\/v1$/i, '');

const toAbsoluteBackendUrl = (value?: string | null): string | undefined => {
  const raw = String(value || '').trim();
  if (!raw) return undefined;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('/')) return `${backendOrigin}${raw}`;
  return `${backendOrigin}/${raw}`;
};

const mapSelfProfileResponse = (data: any) => {
  const profilePhotoPath = data.profilePhotoPath ?? data.profile_photo_path ?? data.photoPath ?? data.photo_path;
  const profilePhotoUrlRaw = data.profilePhotoUrl ?? data.profile_photo_url ?? data.photoUrl ?? data.photo_url;
  const rawScholarshipPercentage = data.scholarshipPercentage ?? data.scholarship_percentage;
  const scholarshipPercentage =
    rawScholarshipPercentage == null || rawScholarshipPercentage === ''
      ? undefined
      : Number(rawScholarshipPercentage);
  const profilePhotoUrl =
    toAbsoluteBackendUrl(profilePhotoUrlRaw) ??
    (profilePhotoPath ? toAbsoluteBackendUrl(`/storage/${String(profilePhotoPath).replace(/^\/+/, '')}`) : undefined);
  const firstName = data.firstName ?? data.first_name;
  const middleName = data.middleName ?? data.middle_name;
  const lastName = data.lastName ?? data.last_name;

  return {
    id: String(data.id),
    name: normalizePersonName(data.name),
    firstName: firstName == null ? undefined : normalizePersonName(firstName),
    middleName: middleName == null ? undefined : normalizePersonName(middleName),
    lastName: lastName == null ? undefined : normalizePersonName(lastName),
    email: data.email,
    role: data.role,
    talentGroup: data.talentGroup ?? data.talent_group,
    talent_groups: data.talent_groups,
    must_change_password: data.must_change_password === true,
    suffix: data.suffix ?? undefined,
    display_name: data.display_name ?? undefined,
    studentId: data.studentId ?? data.student_id,
    birthdate: data.birthdate ?? data.date_of_birth,
    dateOfBirth: data.dateOfBirth ?? data.birthdate ?? data.date_of_birth,
    age: data.age != null ? String(data.age) : undefined,
    gender: data.gender ?? data.sex ?? data.applicant_gender,
    phone: data.phone,
    yearLevel: data.yearLevel ?? data.year_level,
    course: data.course,
    department: data.department,
    address: data.address ?? data.applicant_address,
    permanentStreet: data.permanentStreet ?? data.permanent_street,
    permanentBarangay: data.permanentBarangay ?? data.permanent_barangay,
    permanentCity: data.permanentCity ?? data.permanent_city,
    permanentProvince: data.permanentProvince ?? data.permanent_province,
    permanentRegion: data.permanentRegion ?? data.permanent_region,
    residingAddress: data.residingAddress ?? data.residing_address,
    emergencyContactName: data.emergencyContactName ?? data.emergency_contact_name,
    emergencyContactRelationship: data.emergencyContactRelationship ?? data.emergency_contact_relationship,
    emergencyContactPhone: data.emergencyContactPhone ?? data.emergency_contact_mobile ?? data.emergency_contact_phone,
    scholarshipPercentage: Number.isFinite(scholarshipPercentage) ? scholarshipPercentage : undefined,
    profilePhotoPath,
    profilePhotoUrl,
    applicationStatus: data.applicationStatus ?? data.application_status,
    trainingStatus: data.trainingStatus ?? data.training_status,
    memberStatus: data.memberStatus ?? data.member_status,
    isActive: data.isActive ?? data.is_active,
    renewalEvaluationScheduledAt: data.renewalEvaluationScheduledAt ?? data.renewal_evaluation_scheduled_at,
    renewalEvaluationVenue: data.renewalEvaluationVenue ?? data.renewal_evaluation_venue,
    createdAt: data.createdAt ?? data.created_at,
    dateJoined: data.dateJoined ?? data.date_joined,
    becameScholarAt: data.becameScholarAt ?? data.became_scholar_at,
  };
};

import { NotificationPanel } from "./components/NotificationPanel";
import { Toaster } from "./components/ui/sonner";
import { initKeyboardNavigation } from "./utils/keyboardNavigation";
import { SkipToContent } from "./components/accessibility/SkipToContent";
import { recruitmentService } from "./services/recruitmentService";
import scholarshipService from "./services/scholarshipService";
import notificationService, { type NotificationPageMeta } from "./services/notificationService";
import announcementService from "./services/announcementService";
import productService from "./services/productService";
import trainingClient from "../api/trainingClient";
import { api } from "./services/api";
import { loadAcademicTerm } from "./services/SemesterService";
import { hasTrainingAccessStatus, isTrainingActiveStatus } from "./utils/status";
import { normalizePersonName } from "./utils/nameNormalization";

export interface Evaluation {
  id: string;
  traineeId: string;
  traineeName: string;
  evaluatorId?: string;
  evaluatorName?: string;
  scholarId?: string;
  scholarName?: string;
  talentGroup?: string;
  semester?: string;
  academicYear?: string;
  date: Date;
  evaluationDate?: Date;
  rating: number;
  notes: string;
  status: 'draft' | 'submitted' | 'confirmed' | 'finalized';
  performanceMetrics?: {
    skillDemonstration: number;
    rehearsalAttendance: number;
    eventParticipation: number;
    teamwork: number;
    leadership: number;
  };
  overallRating?: string;
  scholarshipPercentage?: number;
  recommendation?: "continue" | "probation" | "waitlisted" | "discontinue";
  evaluationType?: 'chapter' | 'trainee_final' | 'scholar_renewal';
  chapterNumber?: number;
  attemptNo?: number;
  attemptsUsed?: number;
  attemptsRemaining?: number;
  isHighestAttempt?: boolean;
  strengths?: string;
  improvements?: string;
  additionalNotes?: string;
  recommendForRenewal?: boolean;
  ratedBy?: string;
  ratedDate?: string;
  adjectivalRating?: string;
  sectionA?: Record<string, number>;
  sectionB?: Record<string, number>;
  sectionC?: Record<string, number>;
}

export interface User {
  id: string;
  name: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  /** Post-nominal credentials for officer roles, e.g. "LPT". */
  suffix?: string | null;
  /** "Name, Suffix" when a suffix is set, otherwise the name. */
  display_name?: string;
  email: string;
  role: "student" | "trainee" | "scholar" | "ssfgo" | "cultural_arts_head" | "director" | "registrar";
  isActive?: boolean;
  memberStatus?: "active" | "inactive" | "dropped" | "graduated";
  traineeId?: string;
  studentId?: string;
  phone?: string;
  talentGroup?: string;
  /** Groups a director may switch between (server field name). */
  talent_groups?: string[];
  applicationStatus?:
    | "pending"
    | "approved"
    | "disapproved"
    | "qualified"
    | "not_qualified";
  yearLevel?: string;
  course?: string;
  trainingStatus?:
    | "not_started"
    | "in_progress"
    | "active"
    | "completed"
    | "failed"
    | "dropped"
    | "inactive"
    | "graduated";
  address?: string;
  emergencyContact?: string;
  emergencyPhone?: string;
  assignedInstrument?: string;
  assignedVoice?: string;
  scholarshipPercentage?: number;
  gender?: string;
  dateOfBirth?: string;
  birthdate?: string;
  age?: string;
  socialMedia?: string;
  department?: string;
  permanentStreet?: string;
  permanentBarangay?: string;
  permanentCity?: string;
  permanentProvince?: string;
  permanentRegion?: string;
  residingAddress?: string;
  emergencyContactName?: string;
  emergencyContactRelationship?: string;
  emergencyContactPhone?: string;
  profilePhotoPath?: string;
  profilePhotoUrl?: string;
  guardianName?: string;
  guardianContact?: string;
  allergies?: string;
  medicalConditions?: string;
  renewalEvaluationScheduledAt?: string;
  renewalEvaluationVenue?: string;
  dateJoined?: string;
  becameScholarAt?: string;
  createdAt?: string;
}

export interface Application {
  id: string;
  // Flat API fields (from backend)
  talent_group?: string;
  applicant_name?: string;
  applicant_email?: string;
  applicant_student_id?: string;
  applicant_phone?: string;
  applicant_birthdate?: string;
  applicant_age?: string;
  applicant_address?: string;
  applicant_gender?: string;
  applicant_year_level?: string;
  applicant_course?: string;
  applicant_department?: string;
  guardian_name?: string;
  guardian_phone?: string;
  guardian_relationship?: string;
  social_media?: string;
  photo_path?: string;
  status?: "pending" | "scheduled" | "approved" | "rejected" | "disapproved";
  applied_at?: string;
  // Talent-group specific flat fields
  has_band_experience?: boolean;
  vocal_range?: string;
  previous_singing_experience?: string;
  musical_background?: string;
  primary_dance_genre?: string;
  years_of_experience?: string;
  performed_on_stage?: string;
  willing_to_attend_rehearsals?: string;
  previous_majorette_team?: string;
  previous_organization?: string;
  can_perform_basic_routines?: string;
  willing_to_attend_rehearsals_majorettes?: string;
  // Legacy nested shape (kept for backwards compatibility with older code)
  userId?: string;
  talentGroup?: string;
  personalInfo?: {
    name?: string;
    email?: string;
    studentId?: string;
    phone?: string;
    birthdate?: string;
    age?: string;
    address?: string;
    gender?: string;
    socialMedia?: string;
    yearLevel?: string;
    course?: string;
    department?: string;
    guardianName?: string;
    guardianContactNo?: string;
    guardianRelationship?: string;
    hasBandExperience?: boolean;
    vocalRange?: string;
    previousSingingExperience?: string;
    musicalBackground?: string;
    primaryDanceGenre?: string;
    yearsOfExperience?: string;
    performedOnStage?: string;
    willingToAttendRehearsals?: string;
    previousMajoretteTeam?: string;
    previousOrganization?: string;
    canPerformBasicRoutines?: string;
    willingToAttendRehearsalsMajorettes?: string;
  };
  experience?: string;
  motivation?: string;
  documents?: string[];
  appliedAt?: Date;
}

export interface TrainingRecord {
  id: string;
  userId: string;
  talentGroup: string;
  practices: {
    date: Date;
    attended: boolean;
    duration: number;
    activities: string[];
    techniques: string[];
    chaptersCompleted: number;
    totalChapters: number;
    performanceNotes: string;
  }[];
  overallProgress: number;
  evaluation: "qualified" | "not_qualified" | "pending";
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  author: string;
  publishedAt: Date;
  priority: "low" | "medium" | "high";
  targetAudience: "all" | "students" | "scholars";
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: "interview" | "acceptance" | "evaluation" | "general" | "application" | "engagement" | "inventory" | "attendance" | "document" | "instrument" | "endorsement" | "request";
  read: boolean;
  createdAt: Date;
  actionUrl?: string; // Optional URL to navigate to when clicking notification
  relatedId?: string; // ID of related entity (engagement, application, etc.)
}

export interface InventoryItem {
  id: string;
  userId: string;
  talentGroup?: string;
  itemName?: string;
  name?: string;
  type: "uniform" | "instrument" | "accessory";
  condition: "excellent" | "good" | "fair" | "needs_repair";
  lifecycleStatus?: "active" | "damaged" | "for_disposal" | "disposed";
  sanitationStatus?: "clean" | "needs_cleaning";
  disposalReason?: string | null;
  disposalRequestedAt?: string | null;
  disposedAt?: string | null;
  disposalRemarks?: string | null;
  returnReviewRequired?: boolean;
  returnReviewReason?: string | null;
  serialNumber?: string;
  propertyTag?: string;
  itemNo?: number;
  isPersonalOwned?: boolean;
  propertyType?: string;
  instrumentType?: string;
  accessoryType?: string;
  uniformSet?: string;
  quantity?: number;
  description?: string;
  notes?: string;
  assignedTo?: string;
  headpieceSize?: string;
  topSize?: string;
  pantsSize?: string;
  bandShoesSize?: string;
  dressSize?: string;
  shoesSize?: string;
  assignedDate?: Date;
  borrowedDate?: Date;
  returnDate?: Date;
  status:
    | "available"
    | "borrowed"
    | "return_pending"
    | "returned"
    | "lost"
    | "damaged"
    | "assigned";
}

export interface Benefit {
  id: string;
  name: string;
  type: "stipend" | "allowance" | "privilege" | "discount";
  amount?: number;
  description: string;
  frequency: "monthly" | "semester" | "annual" | "one-time";
  status: "active" | "pending" | "expired";
}

export interface ScholarshipRenewal {
  id: string;
  userId: string;
  semester: string;
  year: number;
  gpa: number;
  documents: Array<string | { name?: string; path?: string; url?: string; mime?: string; size?: number }>;
  status: "pending" | "approved" | "rejected";
  submittedAt: Date;
  reviewedAt?: Date;
  reviewNotes?: string;
  renewalScheduledAt?: string;
  renewalVenue?: string;
}

// Loading fallback component for lazy-loaded dashboards
const DashboardLoader = () => (
  <div className="flex min-h-[40vh] items-center justify-center p-6">
    <div className="w-full max-w-3xl space-y-3 animate-pulse">
      <div className="h-6 w-48 rounded bg-[#E5E7EB]" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="h-28 rounded-lg bg-[#F1F5F9]" />
        <div className="h-28 rounded-lg bg-[#F1F5F9]" />
      </div>
      <div className="h-40 rounded-lg bg-[#F8FAFC]" />
    </div>
  </div>
);

function AppContent() {
  const { user, logout, login, refreshUser } = useAuth();
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(user || null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);

  // Cast AuthUser to User for component compatibility
  const userAsComponentUser = currentUser ? (currentUser as unknown as User) : null as unknown as User;

  // Helper to get initial page based on query/auth state
  const getInitialPage = () => {
    const queryPage = new URLSearchParams(window.location.search).get('page');
    if (queryPage === 'reset-password') {
      return 'reset-password' as const;
    }

    return user ? 'dashboard' : 'landing';
  };

  const [currentPage, setCurrentPage] = useState<
    | "landing"
    | "requirements"
    | "public-application"
    | "auth"
    | "login"
    | "forgot-password"
    | "reset-password"
    | "dashboard"
  >(getInitialPage());

  const [currentView, setCurrentView] = useState<
    | "student"
    | "training"
    | "scholar"
    | "member-profile"
    | "engagement"
    | "scholarship"
    | "admin"
    | "director"
    | "settings"
  >("student");

  const parseDashboardViewFromUrl = (): string | null => {
    try {
      const view = new URLSearchParams(window.location.search).get('view');
      return view ? String(view).toLowerCase() : null;
    } catch {
      return null;
    }
  };

  const [settingsTab, setSettingsTab] = useState<
    "account" | "security" | "administration" | "academic-term" | "logout"
  >("account");
  const [directorSectionHint, setDirectorSectionHint] = useState<
    'recruitment' | 'training' | 'member-profile' | 'engagement' | 'documents' | null
  >(null);
  const [directorEngagementModuleHint, setDirectorEngagementModuleHint] = useState<'engagements' | 'rehearsals' | null>(null);
  const [directorEngagementModeHint, setDirectorEngagementModeHint] = useState<'list' | 'calendar' | null>(null);
  const [directorEngagementDateHint, setDirectorEngagementDateHint] = useState<string | null>(null);
  const [adminSectionHint, setAdminSectionHint] = useState<
    'member-profile' | 'engagement' | 'scholarship' | 'documents' | null
  >(null);
  const [engagementSectionHint, setEngagementSectionHint] = useState<'engagements' | 'rehearsals' | null>(null);
  const [engagementModeHint, setEngagementModeHint] = useState<'list' | 'calendar' | null>(null);
  const [engagementDateHint, setEngagementDateHint] = useState<string | null>(null);

  const [selectedTalentGroup, setSelectedTalentGroup] = useState<string>("");

  const [, startTransition] = useTransition();

  useEffect(() => {
    initKeyboardNavigation();
  }, []);

  // Helper navigation utility to change views smoothly
  const navigateTo = (view: typeof currentView | 'settings', tab?: "account" | "security" | "administration" | "academic-term" | "logout") => {
    startTransition(() => {
      if (view === 'settings') {
        setCurrentView('settings');
        if (tab) setSettingsTab(tab);
      } else {
        setCurrentView(view as any);
        if (tab) setSettingsTab(tab);
      }
    });
  };

  // Sync currentUser with auth context user on changes
  useEffect(() => {
    if (user) {
      setCurrentUser(mapSelfProfileResponse(user) as AuthUser);
      return;
    }

    setCurrentUser(null);
    setCurrentPage((page) => page === 'reset-password' || page === 'login' ? page : 'landing');
    setCurrentView('student');
  }, [user]);

  // Semester helpers read a cache, so bump this counter to re-render once the term is loaded.
  const [, setAcademicTermVersion] = useState(0);
  useEffect(() => {
    if (!user) return;
    loadAcademicTerm()
      .then(() => setAcademicTermVersion((version) => version + 1))
      .catch((error) => console.error('Failed to load academic term', error));
  }, [user]);

  useEffect(() => {
    if (!user) return;

    // On hard refresh, restore authenticated users to dashboard instead of landing/auth pages.
    if (currentPage !== 'dashboard' && currentPage !== 'reset-password') {
      setCurrentPage('dashboard');
    }

    const requestedView = parseDashboardViewFromUrl();

    if (requestedView) {
      if (requestedView === 'settings') {
        setCurrentView('settings');
        return;
      }

      if (requestedView === 'director' && user.role === 'director') {
        setCurrentView('director');
        return;
      }

      if (requestedView === 'admin' && isAdminLikeRole(user.role)) {
        setCurrentView('admin');
        return;
      }

      if (['member-profile', 'training', 'engagement', 'scholarship'].includes(requestedView) && user.role === 'scholar') {
        setCurrentView(requestedView as any);
        return;
      }
    }

    if (isAdminLikeRole(user.role)) {
      setCurrentView('admin');
    } else if (user.role === 'director') {
      setCurrentView('director');
    } else if (user.role === 'scholar') {
      setCurrentView('member-profile');
    } else if (user.role === 'trainee' || isTrainingActiveStatus(user.trainingStatus)) {
      setCurrentView('training');
    } else {
      setCurrentView('student');
    }
  }, [user, currentPage]);

  const [users, setUsers] = useState<User[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [trainingRecords] = useState<TrainingRecord[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notificationPage, setNotificationPage] = useState(1);
  const [notificationPageMeta, setNotificationPageMeta] = useState<NotificationPageMeta | null>(null);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [renewals, setRenewals] = useState<ScholarshipRenewal[]>([]);
  const notificationsInFlightRef = useRef(false);
  const notificationPageRef = useRef(1);

  const fetchNotifications = useCallback(async (page = notificationPageRef.current) => {
    if (!user) return;
    if (notificationsInFlightRef.current) return;
    notificationsInFlightRef.current = true;
    setNotificationsLoading(true);

    try {
      const response = await notificationService.getNotifications(page);
      setNotifications(response.data.map(n => ({
        id: String(n.id),
        userId: String(n.user_id),
        title: n.title,
        message: n.message,
        type: n.type as Notification['type'],
        read: n.read,
        createdAt: new Date(n.created_at),
        relatedId: n.related_id ?? undefined,
        actionUrl: n.action_url ?? undefined,
      })));
      setNotificationPageMeta(response.meta);
      if (response.meta) {
        notificationPageRef.current = response.meta.current_page;
        setNotificationPage(response.meta.current_page);
      } else {
        notificationPageRef.current = page;
        setNotificationPage(page);
      }
    } catch (err: any) {
      console.error('✗ Notifications fetch failed:', err?.response?.status, err?.message);
    } finally {
      notificationsInFlightRef.current = false;
      setNotificationsLoading(false);
    }
  }, [user]);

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

  const UNIFORM_META_PREFIX = 'TTUNC_UNIFORM_META::';

  const parseUniformMetaDescription = (description: unknown): Record<string, string> | null => {
    const raw = String(description || '').trim();
    if (!raw.startsWith(UNIFORM_META_PREFIX)) return null;

    try {
      const parsed = JSON.parse(raw.slice(UNIFORM_META_PREFIX.length));
      const parts = Array.isArray(parsed?.parts) ? parsed.parts : [];
      const byKey: Record<string, string> = {};

      parts.forEach((part: any) => {
        const key = String(part?.key || '').trim().toLowerCase();
        const size = String(part?.size || '').trim();
        if (key && size) byKey[key] = size;
      });

      return byKey;
    } catch {
      return null;
    }
  };

  const mapApiProductToInventoryItem = (p: any): InventoryItem => {
    const assigned = resolveAssignedTarget(p.assigned_to);
    const uniformMeta = parseUniformMetaDescription(p.description);
    const assignedDateRaw = p.assigned_at ?? p.assignedAt ?? p.created_at ?? p.createdAt;
    const assignedDate = assignedDateRaw ? new Date(assignedDateRaw) : undefined;
    return {
      id: String(p.id),
      userId: assigned.id ?? '',
      talentGroup: p.talent_group ?? undefined,
      returnReviewRequired: Boolean(p.return_review_required),
      returnReviewReason: p.return_review_reason ?? null,
      name: p.name,
      itemName: p.name,
      type: p.type,
      condition: p.condition,
      status: p.status as InventoryItem['status'],
      lifecycleStatus: p.lifecycle_status ?? 'active',
      sanitationStatus: p.sanitation_status ?? 'clean',
      disposalReason: p.disposal_reason ?? null,
      disposalRequestedAt: p.disposal_requested_at ?? null,
      disposedAt: p.disposed_at ?? null,
      disposalRemarks: p.disposal_remarks ?? null,
      // Keep raw description so downstream views can parse TTUNC_UNIFORM_META parts.
      description: p.description ?? undefined,
      serialNumber: p.serial_number ?? undefined,
      propertyTag: p.property_tag ?? undefined,
      itemNo: p.item_no ?? undefined,
      isPersonalOwned: p.is_personal_owned ?? false,
      propertyType: p.property_type ?? undefined,
      instrumentType: p.instrument_type ?? undefined,
      accessoryType: p.accessory_type ?? undefined,
      uniformSet: p.uniform_set ?? undefined,
      headpieceSize: uniformMeta?.headdress,
      topSize: uniformMeta?.top,
      pantsSize: uniformMeta?.pants,
      bandShoesSize: uniformMeta?.shoes,
      dressSize: uniformMeta?.dress,
      shoesSize: uniformMeta?.shoes,
      quantity: p.quantity,
      assignedTo: assigned.name ?? assigned.id,
      assignedDate: assignedDate && !Number.isNaN(assignedDate.getTime()) ? assignedDate : undefined,
    };
  };

  const refreshInventoryItems = useCallback(async () => {
    const apiProducts = await productService.getProducts();
    setInventoryItems(apiProducts.map(mapApiProductToInventoryItem));
  }, []);

  // Fetch user-specific data from the API once logged in
  // Use `user` directly from AuthContext (not the copy `currentUser`) to avoid stale-state timing gaps
  useEffect(() => {
    if (!user) return;

    const role = user.role;
    const group = user.talentGroup;

    // Fetch inventory for all authenticated users
    refreshInventoryItems().catch((err) => {
      console.error('✗ Inventory fetch failed:', err?.response?.status, err?.message);
    });

    announcementService.getAnnouncements().then(rows => {
      setAnnouncements(rows.map(a => ({
        id: String(a.id),
        title: a.title,
        content: a.description,
        author: a.creator?.name ?? 'System',
        publishedAt: a.created_at ? new Date(a.created_at) : new Date(a.date),
        priority: a.category?.toLowerCase().includes('urgent') || a.category?.toLowerCase().includes('important')
          ? 'high'
          : a.category?.toLowerCase().includes('notice')
            ? 'low'
            : 'medium',
        targetAudience: 'all',
      })));
    }).catch((err) => {
      console.error('✗ Announcements fetch failed:', err?.response?.status, err?.message);
    });

    if (role === 'director' || isAdminLikeRole(role)) {
      if (role !== 'director') {
        // Fetch users list for admin roles.
        api.get<any[]>('users').then(r => {
          const allUsers = r.data.map(u => ({
            // Support both snake_case and camelCase payloads from different endpoints.
            profilePhotoPath: u.profile_photo_path ?? u.profilePhotoPath ?? u.photo_path ?? u.photoPath ?? undefined,
            profilePhotoUrl:
              toAbsoluteBackendUrl(u.profile_photo_url ?? u.profilePhotoUrl ?? u.photo_url ?? u.photoUrl) ??
              ((u.profile_photo_path ?? u.profilePhotoPath ?? u.photo_path ?? u.photoPath)
                ? toAbsoluteBackendUrl(`/storage/${String(u.profile_photo_path ?? u.profilePhotoPath ?? u.photo_path ?? u.photoPath).replace(/^\/+/, '')}`)
                : undefined),
            id: String(u.id),
            name: normalizePersonName(u.name),
            email: u.email,
            role: u.role,
            isActive: u.is_active ?? u.isActive,
            memberStatus: u.member_status ?? u.memberStatus,
            traineeId: u.trainee?.id != null ? String(u.trainee.id) : undefined,
            studentId: u.student_id ?? undefined,
            phone: u.phone ?? undefined,
            gender: u.gender ?? undefined,
            birthdate: u.birthdate ?? u.date_of_birth ?? u.dateOfBirth ?? undefined,
            dateOfBirth: u.date_of_birth ?? u.dateOfBirth ?? u.birthdate ?? undefined,
            age: u.age != null ? String(u.age) : undefined,
            talentGroup: u.talent_group ?? undefined,
            yearLevel: u.year_level ?? undefined,
            course: u.course ?? undefined,
            department: u.department ?? undefined,
            address: u.address ?? undefined,
            emergencyContact:
              u.emergency_contact
              ?? u.emergencyContact
              ?? u.guardian_name
              ?? u.guardianName
              ?? undefined,
            emergencyPhone:
              u.emergency_phone
              ?? u.emergencyPhone
              ?? u.guardian_phone
              ?? u.guardianPhone
              ?? undefined,
            emergencyContactName:
              u.emergency_contact_name
              ?? u.emergencyContactName
              ?? u.guardian_name
              ?? u.guardianName
              ?? undefined,
            emergencyContactRelationship:
              u.emergency_contact_relationship
              ?? u.emergencyContactRelationship
              ?? u.guardian_relationship
              ?? u.guardianRelationship
              ?? undefined,
            emergencyContactPhone:
              u.emergency_contact_phone
              ?? u.emergencyContactPhone
              ?? u.guardian_phone
              ?? u.guardianPhone
              ?? undefined,
            guardianName: u.guardian_name ?? u.guardianName ?? undefined,
            guardianContact: u.guardian_phone ?? u.guardianPhone ?? undefined,
            createdAt: u.created_at ?? undefined,
            assignedInstrument: u.trainee?.instrument ?? undefined,
            assignedVoice: u.trainee?.voice ?? undefined,
            trainingStatus: u.trainee?.current_status ?? u.training_status ?? undefined,
            applicationStatus: u.application_status ?? u.applicationStatus ?? undefined,
          }));
          setUsers(allUsers);
        }).catch((err) => {
          console.error('✗ Users fetch failed:', err?.response?.status, err?.message);
        });

        // Fetch applications for admin roles.
        recruitmentService.listApplications({ page: 1 }).then(resp => {
          setApplications(resp.data.map((a: any) => ({
            id: String(a.id),
            userId: '',
            talentGroup: a.talent_group,
            personalInfo: {
              name: normalizePersonName(a.applicant_name ?? a.personal_info?.name ?? ''),
              email: a.applicant_email ?? a.personal_info?.email ?? '',
              studentId: a.applicant_student_id ?? a.personal_info?.student_id ?? '',
              phone: a.applicant_phone ?? a.personal_info?.phone ?? '',
              birthdate: a.applicant_birthdate ?? a.personal_info?.birthdate ?? '',
              yearLevel: a.applicant_year_level ?? a.personal_info?.year_level ?? '',
              course: a.applicant_course ?? a.personal_info?.course ?? '',
            },
            experience: a.experience ?? '',
            motivation: a.motivation ?? '',
            documents: [],
            status: (a.status === 'interview_scheduled' ? 'pending' : a.status) as Application['status'],
            appliedAt: new Date(a.applied_at),
          })));
        }).catch((err) => {
          console.error('✗ Applications fetch failed:', err?.response?.status, err?.message);
        });
      }

      const parseEvaluationSection = (section: any): any => {
        if (!section) return undefined;
        if (typeof section === 'string') {
          try {
            const parsed = JSON.parse(section);
            return typeof parsed === 'object' ? parsed : undefined;
          } catch {
            return undefined;
          }
        }
        if (typeof section === 'object') return section;
        return undefined;
      };

      // Fetch historical evaluations so scholarship percentages are available immediately in Members views.
      // Evaluations are automatically scoped by backend based on user role and talent group.
      trainingClient.getEvaluations().then((rows) => {
        const mappedEvaluations: Evaluation[] = rows.map((e: any) => ({
          id: String(e.id),
          traineeId: String(e?.trainee?.user_id ?? e?.trainee?.userId ?? e?.trainee_id ?? e?.traineeId ?? e?.user_id ?? e?.userId ?? ''),
          traineeName: normalizePersonName(e?.trainee?.user?.name ?? e?.trainee?.name ?? e?.trainee_name ?? e?.traineeName ?? e?.user?.name ?? e?.name ?? ''),
          semester: e?.semester,
          academicYear: String(e?.academic_year ?? e?.academicYear ?? ''),
          date: new Date(e?.evaluation_date ?? e?.evaluationDate ?? e?.created_at ?? Date.now()),
          rating: Number(e?.rating ?? 0),
          notes: String(e?.notes ?? ''),
          status: (e?.status ?? 'submitted') as Evaluation['status'],
          scholarshipPercentage: Number(e?.scholarship_percentage ?? e?.scholarshipPercentage ?? 0),
          recommendation: e?.recommendation,
          strengths: e?.strengths,
          improvements: e?.improvements,
          ratedBy: e?.rated_by,
          ratedDate: String(e?.ratedDate ?? e?.rated_date ?? e?.evaluation_date ?? e?.created_at ?? ''),
          adjectivalRating: e?.adjectival_rating ?? e?.adjectivalRating,
          overallRating: e?.overall_rating ?? e?.overallRating,
          recommendForRenewal: e?.recommend_for_renewal ?? e?.recommendForRenewal,
          sectionA: parseEvaluationSection(e?.section_a ?? e?.sectionA),
          sectionB: parseEvaluationSection(e?.section_b ?? e?.sectionB),
          sectionC: parseEvaluationSection(e?.section_c ?? e?.sectionC),
          evaluationType: e?.evaluation_type ?? e?.evaluationType,
          chapterNumber: Number(e?.chapter_number ?? e?.chapterNumber ?? 0) || undefined,
          attemptNo: Number(e?.attempt_no ?? e?.attemptNo ?? 0) || undefined,
          attemptsUsed: Number(e?.attempts_used ?? e?.attemptsUsed ?? 0) || undefined,
          attemptsRemaining: Number(e?.attempts_remaining ?? e?.attemptsRemaining ?? 0) || undefined,
          isHighestAttempt: Boolean(e?.is_highest_attempt ?? e?.isHighestAttempt),
        }));

        setEvaluations(mappedEvaluations);
      }).catch((err) => {
        console.error('✗ Evaluations fetch failed:', err?.response?.status, err?.message);
      });
    }

    // Scholars also need benefits and renewals
    if (role === 'scholar') {
      const parseEvaluationSection = (section: any): any => {
        if (!section) return undefined;
        if (typeof section === 'string') {
          try {
            const parsed = JSON.parse(section);
            return typeof parsed === 'object' ? parsed : undefined;
          } catch {
            return undefined;
          }
        }
        if (typeof section === 'object') return section;
        return undefined;
      };

      trainingClient.getEvaluations().then((rows) => {
        const mappedEvaluations: Evaluation[] = rows.map((e: any) => ({
          id: String(e.id),
          traineeId: String(e?.trainee?.user_id ?? e?.trainee?.userId ?? e?.trainee_id ?? e?.traineeId ?? e?.user_id ?? e?.userId ?? ''),
          traineeName: normalizePersonName(e?.trainee?.user?.name ?? e?.trainee?.name ?? e?.trainee_name ?? e?.traineeName ?? e?.user?.name ?? e?.name ?? ''),
          semester: e?.semester,
          academicYear: String(e?.academic_year ?? e?.academicYear ?? ''),
          date: new Date(e?.evaluation_date ?? e?.evaluationDate ?? e?.created_at ?? Date.now()),
          rating: Number(e?.rating ?? 0),
          notes: String(e?.notes ?? ''),
          status: (e?.status ?? 'submitted') as Evaluation['status'],
          scholarshipPercentage: Number(e?.scholarship_percentage ?? e?.scholarshipPercentage ?? 0),
          recommendation: e?.recommendation,
          strengths: e?.strengths,
          improvements: e?.improvements,
          ratedBy: e?.rated_by,
          ratedDate: String(e?.ratedDate ?? e?.rated_date ?? e?.evaluation_date ?? e?.created_at ?? ''),
          adjectivalRating: e?.adjectival_rating ?? e?.adjectivalRating,
          overallRating: e?.overall_rating ?? e?.overallRating,
          recommendForRenewal: e?.recommend_for_renewal ?? e?.recommendForRenewal,
          sectionA: parseEvaluationSection(e?.section_a ?? e?.sectionA),
          sectionB: parseEvaluationSection(e?.section_b ?? e?.sectionB),
          sectionC: parseEvaluationSection(e?.section_c ?? e?.sectionC),
          evaluationType: e?.evaluation_type ?? e?.evaluationType,
          chapterNumber: Number(e?.chapter_number ?? e?.chapterNumber ?? 0) || undefined,
          attemptNo: Number(e?.attempt_no ?? e?.attemptNo ?? 0) || undefined,
          attemptsUsed: Number(e?.attempts_used ?? e?.attemptsUsed ?? 0) || undefined,
          attemptsRemaining: Number(e?.attempts_remaining ?? e?.attemptsRemaining ?? 0) || undefined,
          isHighestAttempt: Boolean(e?.is_highest_attempt ?? e?.isHighestAttempt),
        }));

        setEvaluations(mappedEvaluations);
      }).catch((err) => {
        console.error('✗ Evaluations fetch failed:', err?.response?.status, err?.message);
      });

      scholarshipService.getRenewals().then(apiR => {
        setRenewals(apiR.map(r => ({
          id: String(r.id),
          userId: String(r.user_id),
          semester: r.semester,
          year: r.year,
          gpa: r.gpa,
          documents: Array.isArray((r as any).documents_resolved)
            ? (r as any).documents_resolved
            : (r.documents ?? []),
          status: r.status,
          submittedAt: new Date(r.created_at),
          reviewedAt: r.reviewed_at ? new Date(r.reviewed_at) : undefined,
          reviewNotes: r.review_notes ?? undefined,
          renewalScheduledAt:
            (r as any).renewal_scheduled_at
            ?? (r as any).renewalScheduledAt
            ?? (r as any).evaluation_scheduled_at
            ?? (r as any).evaluationScheduledAt
            ?? (r as any).scheduled_at
            ?? (r as any).scheduledAt
            ?? undefined,
          renewalVenue:
            (r as any).renewal_venue
            ?? (r as any).renewalVenue
            ?? (r as any).evaluation_venue
            ?? (r as any).evaluationVenue
            ?? (r as any).venue
            ?? undefined,
        })));
      }).catch((err) => {
        console.error('✗ Renewals fetch failed:', err?.response?.status, err?.message);
      });
    }
  }, [user, refreshInventoryItems]);

  const requestInventoryReturn = async (itemId: string) => {
    const numericId = Number(itemId);
    if (!Number.isFinite(numericId)) {
      throw new Error('Invalid inventory item id.');
    }

    await productService.requestReturn(numericId);
    await refreshInventoryItems();
  };

  const cancelInventoryReturn = async (itemId: string) => {
    const numericId = Number(itemId);
    if (!Number.isFinite(numericId)) {
      throw new Error('Invalid inventory item id.');
    }

    await productService.cancelReturn(numericId);
    await refreshInventoryItems();
  };

  const completeInventoryReturn = async (itemId: string) => {
    const numericId = Number(itemId);
    if (!Number.isFinite(numericId)) {
      throw new Error('Invalid inventory item id.');
    }

    await productService.completeReturn(numericId);
    await refreshInventoryItems();
  };

  const updateProductLifecycle = async (itemId: string, payload: {
    action: 'mark_damaged' | 'request_disposal' | 'dispose' | 'mark_clean';
    reason?: string;
    remarks?: string;
    quantity?: number;
  }) => {
    const numericId = Number(itemId);
    if (!Number.isFinite(numericId)) {
      throw new Error('Invalid inventory item id.');
    }

    await productService.updateLifecycle(numericId, payload);
    await refreshInventoryItems();
  };

  useEffect(() => {
    if (!user) return;

    notificationPageRef.current = 1;
    setNotificationPage(1);
    void fetchNotifications(1);
    const intervalId = window.setInterval(() => {
      void fetchNotifications(notificationPageRef.current);
    }, 60000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [user, fetchNotifications]);


  // Notification Panel State
  const [showNotificationPanel, setShowNotificationPanel] = useState(false);
  const currentUserId = currentUser ? String(currentUser.id) : null;

  const handleNotificationPageChange = (page: number) => {
    if (
      notificationsLoading ||
      notificationsInFlightRef.current ||
      page < 1 ||
      page > (notificationPageMeta?.last_page ?? 1) ||
      page === notificationPage ||
      page === notificationPageRef.current
    ) {
      return;
    }

    void fetchNotifications(page);
  };

  // Helper function to mark notification as read
  const markNotificationAsRead = async (notificationId: string) => {
    const numericId = Number(notificationId);
    const wasUnread = notifications.some(n => n.id === notificationId && !n.read);

    // Locally-generated notifications do not exist in backend.
    if (!Number.isFinite(numericId)) {
      setNotifications(prev =>
        prev.map(n => (n.id === notificationId ? { ...n, read: true } : n))
      );
      return;
    }

    try {
      await notificationService.markRead(numericId);
      setNotifications(prev =>
        prev.map(n => (n.id === notificationId ? { ...n, read: true } : n))
      );
      if (wasUnread) {
        setNotificationPageMeta(prev => prev
          ? { ...prev, unread_count: Math.max(0, prev.unread_count - 1) }
          : prev);
      }
    } catch {
      toast.error('Failed to mark notification as read');
    }
  };

  const handleNotificationRead = (notificationId: string) => {
    void markNotificationAsRead(notificationId);
  };

  const handleNotificationClick = (notification: Notification) => {
    const url = String(notification.actionUrl || '').trim();
    if (url) {
      try {
        const parsed = new URL(url, window.location.origin);
        const view = parsed.searchParams.get('view');
        const tab = parsed.searchParams.get('tab');
        const section = parsed.searchParams.get('section');
        const module = parsed.searchParams.get('module');
        const mode = parsed.searchParams.get('mode');
        const date = parsed.searchParams.get('date');
        if (view) {
          const lowerView = String(view).toLowerCase();
          if (lowerView === 'settings') {
            const normalizedTab = (tab ? String(tab).toLowerCase() : '') as 'account' | 'security' | 'administration' | 'academic-term' | 'logout' | '';
            if (normalizedTab === 'account' || normalizedTab === 'security' || normalizedTab === 'administration' || normalizedTab === 'academic-term' || normalizedTab === 'logout') {
              navigateTo('settings', normalizedTab);
            } else {
              navigateTo('settings');
            }
          } else if (['member-profile', 'training', 'engagement', 'scholarship', 'director', 'admin', 'student'].includes(lowerView)) {
            if (lowerView === 'director') {
              setDirectorSectionHint(null);
              setDirectorEngagementModuleHint(null);
              setDirectorEngagementModeHint(null);
              setDirectorEngagementDateHint(null);

              const normalized = String(section || '').toLowerCase();
              if (['recruitment', 'training', 'member-profile', 'engagement', 'documents'].includes(normalized)) {
                setDirectorSectionHint(normalized as any);
              }

              if (normalized === 'engagement') {
                const normalizedModule = String(module || '').toLowerCase();
                const normalizedMode = String(mode || '').toLowerCase();
                const normalizedDate = String(date || '').trim();
                if (normalizedModule === 'engagements' || normalizedModule === 'rehearsals') {
                  setDirectorEngagementModuleHint(normalizedModule);
                }
                if (normalizedMode === 'list' || normalizedMode === 'calendar') {
                  setDirectorEngagementModeHint(normalizedMode);
                }
                if (/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
                  setDirectorEngagementDateHint(normalizedDate);
                }
              }
            }

            if (lowerView === 'admin') {
              setAdminSectionHint(null);

              const normalized = String(section || '').toLowerCase();
              if (['member-profile', 'engagement', 'scholarship', 'documents'].includes(normalized)) {
                setAdminSectionHint(normalized as any);
              }
            }

            if (lowerView === 'engagement') {
              setEngagementSectionHint(null);
              setEngagementModeHint(null);
              setEngagementDateHint(null);

              const normalizedSection = String(section || '').toLowerCase();
              const normalizedMode = String(mode || '').toLowerCase();
              const normalizedDate = String(date || '').trim();
              if (normalizedSection === 'engagements' || normalizedSection === 'rehearsals') {
                setEngagementSectionHint(normalizedSection);
              }
              if (normalizedMode === 'list' || normalizedMode === 'calendar') {
                setEngagementModeHint(normalizedMode);
              }
              if (/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
                setEngagementDateHint(normalizedDate);
              }
            }

            navigateTo(lowerView as any);
          }
          setShowNotificationPanel(false);
          return;
        }
      } catch {
        // fall through to type-based fallback
      }
    }

    if (currentUser?.role === 'scholar') {
      if (notification.type === 'engagement' || notification.type === 'request') navigateTo('engagement');
      else if (notification.type === 'attendance' || notification.type === 'evaluation') navigateTo('training');
      else if (notification.type === 'acceptance') navigateTo('member-profile');
      else if (notification.type === 'application') navigateTo('scholarship');
    } else if (currentUser?.role === 'director') {
      navigateTo('director');
    } else if (isAdminLikeRole(currentUser?.role)) {
      navigateTo('admin');
    }

    setShowNotificationPanel(false);
  };

  // Helper function to mark all notifications as read
  const markAllNotificationsAsRead = async () => {
    if (!currentUserId) return;
    try {
      await notificationService.markAllRead();
      setNotifications(prev =>
        prev.map(n => (String(n.userId) === currentUserId ? { ...n, read: true } : n))
      );
      setNotificationPageMeta(prev => prev ? { ...prev, unread_count: 0 } : prev);
    } catch {
      toast.error('Failed to mark all notifications as read');
    }
  };

  // Helper function to delete notification
  const deleteNotification = async (notificationId: string) => {
    const existing = notifications.find(n => n.id === notificationId);

    // Optimistically remove from UI for immediate feedback.
    setNotifications(prev => prev.filter(n => n.id !== notificationId));

    const numericId = Number(notificationId);

    // Locally-generated notifications can only be removed in UI state.
    if (!Number.isFinite(numericId)) {
      return;
    }

    try {
      await notificationService.deleteNotification(numericId);
      setNotificationPageMeta(prev => prev
        ? {
            ...prev,
            total: Math.max(0, prev.total - 1),
            unread_count: Math.max(0, prev.unread_count - (existing && !existing.read ? 1 : 0)),
          }
        : prev);
      if (notifications.length === 1 && notificationPage > 1) {
        handleNotificationPageChange(notificationPage - 1);
      }
    } catch {
      if (existing) {
        setNotifications(prev => [existing, ...prev].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()));
      }
      toast.error('Failed to delete notification');
    }
  };

  // Get notifications for current user
  const isAdminAllowedNotification = (notification: Notification): boolean => {
    const type = String(notification.type || '').toLowerCase();
    const text = `${notification.title || ''} ${notification.message || ''}`.toLowerCase();

    // Explicitly block categories managed by directors/recruitment flow.
    if (
      type === 'interview' ||
      type === 'inventory' ||
      type === 'instrument' ||
      text.includes('interview') ||
      text.includes('applicant') ||
      text.includes('application') ||
      text.includes('inventory')
    ) {
      return false;
    }

    const isEngagementType = type === 'engagement' || type === 'request';
    const hasEngagementKeyword = text.includes('engagement') || text.includes('event');
    const hasScholarshipKeyword = text.includes('scholarship') || text.includes('renewal');

    let targetsEngagementOrScholarship = false;
    const url = String(notification.actionUrl || '').trim();
    if (url) {
      try {
        const parsed = new URL(url, window.location.origin);
        const view = String(parsed.searchParams.get('view') || '').toLowerCase();
        const section = String(parsed.searchParams.get('section') || '').toLowerCase();

        targetsEngagementOrScholarship =
          view === 'engagement' ||
          view === 'scholarship' ||
          (view === 'admin' && (section === 'engagement' || section === 'scholarship'));
      } catch {
        // Ignore malformed URLs and fallback to type/text checks.
      }
    }

    return targetsEngagementOrScholarship || isEngagementType || hasEngagementKeyword || hasScholarshipKeyword;
  };

  const isTraineeAllowedNotification = (notification: Notification): boolean => {
    const type = String(notification.type || '').toLowerCase();
    // Engagement/request notifications are for scholars and staff only.
    if (type === 'engagement' || type === 'request') return false;
    return true;
  };

  const isScholarAllowedNotification = (notification: Notification): boolean => {
    const type = String(notification.type || '').toLowerCase();
    const text = `${notification.title || ''} ${notification.message || ''}`.toLowerCase();
    const actionUrl = String(notification.actionUrl || '').toLowerCase();

    // Legacy trainee notifications can remain after promotion; they are no longer
    // part of the scholar's workflow.
    if (
      type === 'evaluation'
      && actionUrl.includes('view=training')
      && (text.includes('final evaluation') || text.includes('training module'))
    ) {
      return false;
    }

    return true;
  };

  const userNotifications = currentUserId
    ? notifications
        .filter(n => String(n.userId) === currentUserId)
        .filter(n => {
          if (isAdminLikeRole(currentUser?.role)) return isAdminAllowedNotification(n);
          if (currentUser?.role === 'trainee') return isTraineeAllowedNotification(n);
          if (currentUser?.role === 'scholar') return isScholarAllowedNotification(n);
          return true;
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    : [];

  const unreadNotificationsCount = notificationPageMeta?.unread_count
    ?? userNotifications.filter(n => !n.read).length;
  const notificationPagination = notificationPageMeta ? {
    currentPage: notificationPageMeta.current_page,
    lastPage: notificationPageMeta.last_page,
    disabled: notificationsLoading,
    onPageChange: handleNotificationPageChange,
  } : undefined;

  const handleLogin = async (email: string, password: string, selectedRole?: string) => {
    setLoginNotice(null);
    const result = await login(email, password, selectedRole);
    if (result.success) {
      const loggedInUser = result.user ?? user;
      if (loggedInUser) {
        preloadDashboardBundle(loggedInUser.role, loggedInUser.trainingStatus);
        setCurrentUser(loggedInUser);
        startTransition(() => {
          setCurrentPage("dashboard");
          if (isAdminLikeRole(loggedInUser.role)) {
            setCurrentView('admin');
          } else if (loggedInUser.role === 'director') {
            setCurrentView('director');
          } else if (loggedInUser.role === 'scholar') {
            setCurrentView('member-profile');
          } else if (loggedInUser.role === 'trainee' || isTrainingActiveStatus(loggedInUser.trainingStatus)) {
            setCurrentView('training');
          } else {
            setCurrentView('student');
          }
        });
        toast.success(`Welcome back, ${loggedInUser.name}!`);
      }
    }
    return result;
  };

  // The backend has already revoked the token, so this only clears local state and shows the login page.
  const handleTurnoverSignOut = async (message: string) => {
    await logout();
    setCurrentUser(null);
    setLoginNotice(message);
    startTransition(() => {
      setCurrentPage("login");
      setCurrentView("student");
    });
  };

  const handleChangeTemporaryPassword = async (currentPassword: string, newPassword: string) => {
    await authService.changePassword(currentPassword, newPassword);
    await refreshUser();
  };

  const handleLogout = async () => {
    await logout();
    setCurrentUser(null);
    startTransition(() => {
      setCurrentPage("landing");
      setCurrentView("student");
    });
    toast.success("Logged out successfully");
  };

  const handleUpdateUser = async (userId: string, updates: Partial<User>) => {
    const targetId = String(userId);
    const isSelfUpdate = currentUser != null && String(currentUser.id) === targetId;

    if (isSelfUpdate) {
      const payload: Record<string, unknown> = {};
      if (updates.name !== undefined) payload.name = updates.name;
      if (updates.firstName !== undefined) payload.first_name = updates.firstName;
      if (updates.middleName !== undefined) payload.middle_name = updates.middleName;
      if (updates.lastName !== undefined) payload.last_name = updates.lastName;
      if (updates.suffix !== undefined) payload.suffix = updates.suffix;

      if (Object.keys(payload).length > 0) {
        const { data } = await api.patch('me', payload);
        const normalized = mapSelfProfileResponse(data);
        setCurrentUser((prev) => (prev ? { ...prev, ...normalized } : prev));
        setUsers((prev) => prev.map((u) => (String(u.id) === targetId ? { ...u, ...normalized } : u)));
        return;
      }
    }

    if (updates.role !== undefined) {
      throw new Error('Role changes are handled by the promotion workflow, not Settings.');
    }

    setUsers((prev) => prev.map((u) => (String(u.id) === targetId ? { ...u, ...updates } : u)));
    setCurrentUser((prev) => (prev && String(prev.id) === targetId ? { ...prev, ...updates } : prev));
  };

  const handleActivateUser = async (targetUser: User) => {
    if (!targetUser.traineeId) {
      throw new Error('Unable to resolve the training record for this account.');
    }

    const updatedTrainee = await trainingClient.updateTrainee(Number(targetUser.traineeId), {
      current_status: 'active',
    });
    const trainingStatus = updatedTrainee.current_status;
    setUsers((prev) => prev.map((u) => String(u.id) === String(targetUser.id) ? { ...u, trainingStatus } : u));
    setCurrentUser((prev) => prev && String(prev.id) === String(targetUser.id) ? { ...prev, trainingStatus } : prev);
  };

  const handleUpdatePassword = async (_userId: string, currentPassword: string, newPassword: string): Promise<{ success: boolean; error?: string }> => {
    if (!currentPassword) {
      return { success: false, error: "Current password is required" };
    }
    if (!newPassword) {
      return { success: false, error: "New password is required" };
    }

    try {
      await api.post('auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirmation: newPassword,
      });
      return { success: true };
    } catch (error: any) {
      const message =
        error?.response?.data?.message
        || error?.response?.data?.errors?.current_password?.[0]
        || error?.response?.data?.errors?.new_password?.[0]
        || error?.message
        || 'Failed to update password.';
      return { success: false, error: message };
    }
  };

  const handlePublicApplicationSubmit = async (formData: ApplicationFormData) => {
    const fd = new FormData();
    const formatAddress = (parts: string[]) =>
      parts
        .map((part) => part?.trim())
        .filter((part) => Boolean(part))
        .join(', ');

    const residingAddress = formatAddress([
      formData.residStreet,
      formData.residBarangay,
      formData.residCity,
      formData.residProvince,
      formData.residRegion,
    ]);
    const permanentAddress = formatAddress([
      formData.permStreet,
      formData.permBarangay,
      formData.permCity,
      formData.permProvince,
      formData.permRegion,
    ]);
    const applicantAddress = (() => {
      const manualAddress = (formData.address || '').trim();
      if (manualAddress) return manualAddress;

      if (permanentAddress && residingAddress) {
        if (permanentAddress === residingAddress) return permanentAddress;
        return `Permanent: ${permanentAddress} | Residing: ${residingAddress}`;
      }

      return (residingAddress || permanentAddress || '').trim();
    })();

    fd.append('talent_group', formData.talentGroup);
    fd.append('applicant_name', `${formData.firstName} ${formData.lastName}`.trim());
    fd.append('applicant_email', formData.email);
    if (formData.studentId)         fd.append('applicant_student_id', formData.studentId);
    if (formData.mobileNo)          fd.append('applicant_phone', formData.mobileNo);
    if (formData.yearLevel)         fd.append('applicant_year_level', formData.yearLevel);
    if (formData.course)            fd.append('applicant_course', formData.course);
    if (formData.department)        fd.append('applicant_department', formData.department);
    if (applicantAddress)           fd.append('applicant_address', applicantAddress);
    if (formData.gender)            fd.append('applicant_gender', formData.gender);
    if (formData.birthdate)         fd.append('applicant_birthdate', formData.birthdate);
    if (formData.age)               fd.append('applicant_age', formData.age);
    const guardianName = `${formData.guardianLastName ?? ''} ${formData.guardianFirstName ?? ''}`.trim();
    if (guardianName)               fd.append('guardian_name', guardianName);
    if (formData.guardianContactNo) fd.append('guardian_phone', formData.guardianContactNo);
    if (formData.guardianRelationship) fd.append('guardian_relationship', formData.guardianRelationship);
    if (formData.socialMedia)          fd.append('social_media', formData.socialMedia);
    if (formData.photo)                fd.append('photo', formData.photo);

    return await recruitmentService.submitApplicationForm(fd);
  };

  const renderCurrentPage = () => {
    if (currentUser?.must_change_password === true) {
      return (
        <ForcedPasswordChange
          userName={currentUser.name}
          onChangePassword={handleChangeTemporaryPassword}
          onLogout={handleLogout}
        />
      );
    }

    switch (currentPage) {
      case "landing":
        return (
          <TalentTrackLanding
            onNavigate={(page) => {
              if (page === "requirements") {
                setCurrentPage("requirements");
              } else if (page === "auth") {
                setCurrentPage("auth");
              } else if (page === "login") {
                setCurrentPage("login");
              }
            }}
          />
        );
      case "requirements":
        return (
          <RequirementsPage
            onBack={() => setCurrentPage("landing")}
            onApplyNow={(talentGroup) => {
              setSelectedTalentGroup(talentGroup);
              setCurrentPage("public-application");
            }}
          />
        );
      case "public-application":
        return (
          <PublicApplicationForm
            talentGroup={selectedTalentGroup}
            onSubmit={handlePublicApplicationSubmit}
            onBack={() => setCurrentPage("requirements")}
            onSelectGroup={(group) => setSelectedTalentGroup(group)}
          />
        );
      case "auth":
        return (
          <AuthPage
            onLogin={handleLogin}
            onBack={() => setCurrentPage("landing")}
          />
        );
      case "login":
        return (
          <TalentTrackLogin
            notice={loginNotice}
            onLogin={handleLogin}
            onBack={() => setCurrentPage("landing")}
            onNavigate={(page) => {
              if (page === "public-application") {
                setCurrentPage("public-application");
              } else if (page === "support") {
                // Handle support navigation - could open a modal or navigate to a support page
              } else if (page === "forgot-password") {
                setCurrentPage("forgot-password");
              }
            }}
          />
        );
      case "forgot-password":
        return (
          <AccountRecovery
            onBack={() => setCurrentPage("login")}
            onBackToLogin={() => setCurrentPage("login")}
          />
        );
      case "reset-password":
        return (
          <ResetPassword
            onBackToLogin={() => setCurrentPage("login")}
          />
        );
      case "dashboard":
        if (!currentUser) return null;

        switch (currentUser.role) {
          case "student":
          case "trainee": {
            // Some existing trainee accounts are still stored as role=student in backend.
            // Treat approved students (or students already assigned to a talent group) as trainees for dashboard routing.
            const hasApprovedTrainingAccess =
              currentUser.role === 'trainee'
              || currentUser.applicationStatus === 'approved'
              || Boolean(currentUser.talentGroup)
                || hasTrainingAccessStatus(currentUser.trainingStatus);

            if (hasApprovedTrainingAccess) {
              if (currentView === "settings") {
                return (
                  <Suspense fallback={<DashboardLoader />}>
                    <Settings
                      user={userAsComponentUser}
                      onLogout={handleLogout}
                      onSignedOut={handleTurnoverSignOut}
                      allUsers={users}
                      onUpdateUser={handleUpdateUser}
                      onActivateUser={handleActivateUser}
                      onUpdatePassword={handleUpdatePassword}
                      unreadNotifications={unreadNotificationsCount}
                      onNotificationsClick={() => setShowNotificationPanel(!showNotificationPanel)}
                      onNavigateBack={() => navigateTo('training')}
                      initialTab={settingsTab}
                    />
                  </Suspense>
                );
              }

              return (
                <Suspense fallback={<DashboardLoader />}>
                  <TraineeProgressDashboard
                    user={userAsComponentUser}
                    onLogout={handleLogout}
                    trainingRecord={trainingRecords.find((tr) => tr.userId === currentUser.id) || null}
                    evaluations={evaluations.filter((e: any) => e.traineeId === currentUser?.id)}
                    unreadNotifications={unreadNotificationsCount}
                    onNotificationsClick={() => setShowNotificationPanel(!showNotificationPanel)}
                    onNavigateToSettings={(tab) => {
                      navigateTo('settings', tab ?? undefined);
                    }}
                  />
                </Suspense>
              );
            }

            return (
              <Suspense fallback={<DashboardLoader />}>
                <StudentDashboard
                  user={userAsComponentUser}
                  onLogout={handleLogout}
                  applications={applications.filter((app) => app.userId === currentUser.id)}
                  announcements={announcements}
                  notifications={notifications.filter((n) => String(n.userId) === String(currentUser.id))}
                  onMarkNotificationRead={handleNotificationRead}
                  unreadNotifications={unreadNotificationsCount}
                  onNotificationsClick={() => setShowNotificationPanel(!showNotificationPanel)}
                />
              </Suspense>
            );
          }

          case "scholar":
            if (currentView === "settings") {
              return (
                <Suspense fallback={<DashboardLoader />}>
                  <Settings
                    user={userAsComponentUser}
                    onLogout={handleLogout}
                    onSignedOut={handleTurnoverSignOut}
                    allUsers={users}
                    onUpdateUser={handleUpdateUser}
                    onActivateUser={handleActivateUser}
                    onUpdatePassword={handleUpdatePassword}
                    unreadNotifications={unreadNotificationsCount}
                    onNotificationsClick={() => setShowNotificationPanel(!showNotificationPanel)}
                    onNavigateBack={() => navigateTo('member-profile')}
                    initialTab={settingsTab}
                  />
                </Suspense>
              );
            }

            if (currentView === "training") {
              return (
                <Suspense fallback={<DashboardLoader />}>
                  <TraineeProgressDashboard
                    user={userAsComponentUser}
                    onLogout={handleLogout}
                    trainingRecord={trainingRecords.find((tr) => tr.userId === currentUser.id) || null}
                    evaluations={evaluations.filter((e: any) => e.traineeId === currentUser?.id)}
                    unreadNotifications={unreadNotificationsCount}
                    onNotificationsClick={() => setShowNotificationPanel(!showNotificationPanel)}
                    onNavigateToSettings={(tab) => {
                      navigateTo('settings', tab ?? undefined);
                    }}
                    onNavigate={(view) => {
                      navigateTo(view as any);
                    }}
                  />
                </Suspense>
              );
            }

            if (currentView === "member-profile") {
              return (
                <Suspense fallback={<DashboardLoader />}>
                  <MemberProfileDashboard
                    user={userAsComponentUser}
                    onLogout={handleLogout}
                    onNavigate={(view, tab) => {
                      navigateTo(view as any, tab ?? undefined);
                    }}
                    inventory={inventoryItems}
                    onRequestInventoryReturn={requestInventoryReturn}
                    onCancelInventoryReturn={cancelInventoryReturn}
                    evaluations={evaluations}
                    notifications={notifications.filter((n) => String(n.userId) === String(currentUser.id))}
                    unreadNotificationCount={unreadNotificationsCount}
                    notificationPagination={notificationPagination}
                    onMarkNotificationRead={handleNotificationRead}
                    onDeleteNotification={deleteNotification}
                    onMarkAllNotificationsRead={markAllNotificationsAsRead}
                    onUpdateProfile={async (updatedData) => {
                      try {
                        const payload = {
                          name: updatedData.name,
                          first_name: updatedData.firstName,
                          middle_name: updatedData.middleName,
                          last_name: updatedData.lastName,
                          phone: updatedData.phone,
                          birthdate: updatedData.birthdate ?? updatedData.dateOfBirth,
                          age: updatedData.age ? Number(updatedData.age) : null,
                          gender: updatedData.gender,
                          address: updatedData.address,
                          permanent_street: updatedData.permanentStreet,
                          permanent_barangay: updatedData.permanentBarangay,
                          permanent_city: updatedData.permanentCity,
                          permanent_province: updatedData.permanentProvince,
                          permanent_region: updatedData.permanentRegion,
                          residing_address: updatedData.residingAddress,
                          course: updatedData.course,
                          year_level: updatedData.yearLevel,
                          department: updatedData.department,
                          emergency_contact_name: updatedData.emergencyContactName,
                          emergency_contact_relationship: updatedData.emergencyContactRelationship,
                          emergency_contact_mobile: updatedData.emergencyContactPhone,
                        };

                        const photoFile = (updatedData as any).photoFile as File | null | undefined;
                        const photoUpdatedAt = Date.now();
                        const { data } = photoFile
                          ? await api.post('me', (() => {
                              const form = new FormData();
                              form.append('_method', 'PATCH');
                              Object.entries(payload).forEach(([key, value]) => {
                                if (value !== undefined && value !== null) {
                                  form.append(key, String(value));
                                }
                              });
                              form.append('photo', photoFile);
                              return form;
                            })(), {
                              headers: { 'Content-Type': 'multipart/form-data' },
                            })
                          : await api.patch('me', payload);

                        const normalized = mapSelfProfileResponse(data);
                        if (photoFile && normalized.profilePhotoUrl) {
                          normalized.profilePhotoUrl = `${normalized.profilePhotoUrl}${normalized.profilePhotoUrl.includes('?') ? '&' : '?'}t=${photoUpdatedAt}`;
                        }

                        setCurrentUser((prev) => (prev ? { ...prev, ...normalized } : prev));
                        setUsers((prev) => prev.map((u) => (String(u.id) === String(data.id) ? { ...u, ...normalized } : u)));
                      } catch (err: any) {
                        const message = err?.response?.data?.message || err?.message || 'Failed to update profile. Please try again.';
                        toast.error(message);
                        throw new Error('Profile update failed');
                      }
                    }}
                  />
                </Suspense>
              );
            }

            if (currentView === "engagement") {
              return (
                <Suspense fallback={<DashboardLoader />}>
                  <EngagementDashboard
                    user={userAsComponentUser}
                    onLogout={handleLogout}
                    initialSection={engagementSectionHint ?? undefined}
                    initialRehearsalMode={engagementModeHint ?? undefined}
                    initialRehearsalDate={engagementDateHint ?? undefined}
                    onNavigate={(view, tab) => {
                      navigateTo(view as any, tab ?? undefined);
                    }}
                    notifications={notifications.filter((n) => String(n.userId) === String(currentUser.id))}
                    unreadNotificationCount={unreadNotificationsCount}
                    notificationPagination={notificationPagination}
                    onMarkNotificationRead={handleNotificationRead}
                    onDeleteNotification={deleteNotification}
                    onMarkAllNotificationsRead={markAllNotificationsAsRead}
                  />
                </Suspense>
              );
            }

            if (currentView === "scholarship") {
              return (
                <Suspense fallback={<DashboardLoader />}>
                  <ScholarshipDashboard
                    user={userAsComponentUser}
                    onLogout={handleLogout}
                    onNavigate={(view, tab) => {
                      navigateTo(view as any, tab ?? undefined);
                    }}
                    renewals={renewals}
                    evaluations={evaluations.filter((e: any) => e.traineeId === currentUser?.id)}
                    notifications={notifications.filter((n) => String(n.userId) === String(currentUser?.id))}
                    unreadNotificationCount={unreadNotificationsCount}
                    notificationPagination={notificationPagination}
                    onMarkNotificationRead={handleNotificationRead}
                    onDeleteNotification={deleteNotification}
                    onMarkAllNotificationsRead={markAllNotificationsAsRead}
                  />
                </Suspense>
              );
            }

            return (
              <Suspense fallback={<DashboardLoader />}>
                <MemberProfileDashboard
                  user={userAsComponentUser}
                  onLogout={handleLogout}
                  onNavigate={(view) => navigateTo(view as any)}
                  inventory={inventoryItems}
                  onRequestInventoryReturn={requestInventoryReturn}
                  onCancelInventoryReturn={cancelInventoryReturn}
                  evaluations={evaluations}
                  notifications={notifications.filter((n) => String(n.userId) === String(currentUser.id))}
                  unreadNotificationCount={unreadNotificationsCount}
                  notificationPagination={notificationPagination}
                  onMarkNotificationRead={handleNotificationRead}
                  onDeleteNotification={deleteNotification}
                  onMarkAllNotificationsRead={markAllNotificationsAsRead}
                  onUpdateProfile={async (updatedData) => {
                    try {
                      const payload = {
                        name: updatedData.name,
                        first_name: updatedData.firstName,
                        middle_name: updatedData.middleName,
                        last_name: updatedData.lastName,
                        phone: updatedData.phone,
                        birthdate: updatedData.birthdate ?? updatedData.dateOfBirth,
                        age: updatedData.age ? Number(updatedData.age) : null,
                        gender: updatedData.gender,
                        address: updatedData.address,
                        permanent_street: updatedData.permanentStreet,
                        permanent_barangay: updatedData.permanentBarangay,
                        permanent_city: updatedData.permanentCity,
                        permanent_province: updatedData.permanentProvince,
                        permanent_region: updatedData.permanentRegion,
                        residing_address: updatedData.residingAddress,
                        course: updatedData.course,
                        year_level: updatedData.yearLevel,
                        department: updatedData.department,
                        emergency_contact_name: updatedData.emergencyContactName,
                        emergency_contact_relationship: updatedData.emergencyContactRelationship,
                        emergency_contact_mobile: updatedData.emergencyContactPhone,
                      };

                      const photoFile = (updatedData as any).photoFile as File | null | undefined;
                      const photoUpdatedAt = Date.now();
                      const { data } = photoFile
                        ? await api.post('me', (() => {
                            const form = new FormData();
                            form.append('_method', 'PATCH');
                            Object.entries(payload).forEach(([key, value]) => {
                              if (value !== undefined && value !== null) {
                                form.append(key, String(value));
                              }
                            });
                            form.append('photo', photoFile);
                            return form;
                          })(), {
                            headers: { 'Content-Type': 'multipart/form-data' },
                          })
                        : await api.patch('me', payload);

                      const normalized = mapSelfProfileResponse(data);
                      if (photoFile && normalized.profilePhotoUrl) {
                        normalized.profilePhotoUrl = `${normalized.profilePhotoUrl}${normalized.profilePhotoUrl.includes('?') ? '&' : '?'}t=${photoUpdatedAt}`;
                      }

                      setCurrentUser((prev) => (prev ? { ...prev, ...normalized } : prev));
                      setUsers((prev) => prev.map((u) => (String(u.id) === String(data.id) ? { ...u, ...normalized } : u)));
                    } catch (err: any) {
                      const message = err?.response?.data?.message || err?.message || 'Failed to update profile. Please try again.';
                      toast.error(message);
                      throw new Error('Profile update failed');
                    }
                  }}
                />
              </Suspense>
            );

          case "registrar":
            return (
              <Suspense fallback={<DashboardLoader />}>
                <RegistrarDashboard user={userAsComponentUser} onLogout={handleLogout} />
              </Suspense>
            );

          case "ssfgo":
          case "cultural_arts_head":
            if (currentView === "settings") {
              return (
                <Suspense fallback={<DashboardLoader />}>
                  <Settings
                    user={userAsComponentUser}
                    onLogout={handleLogout}
                    onSignedOut={handleTurnoverSignOut}
                    allUsers={users}
                    onUpdateUser={handleUpdateUser}
                    onActivateUser={handleActivateUser}
                    onUpdatePassword={handleUpdatePassword}
                    unreadNotifications={unreadNotificationsCount}
                    onNotificationsClick={() => setShowNotificationPanel(!showNotificationPanel)}
                    onNavigateBack={() => navigateTo('admin')}
                    initialTab={settingsTab}
                  />
                </Suspense>
              );
            }

            return (
              <Suspense fallback={<DashboardLoader />}>
                <AdminDashboard
                  user={userAsComponentUser}
                  onLogout={handleLogout}
                  users={users}
                  evaluations={evaluations}
                initialSection={adminSectionHint ?? undefined}
                unreadNotifications={unreadNotificationsCount}
                onNotificationsClick={() => setShowNotificationPanel(!showNotificationPanel)}
                onViewChange={(view, tab) => {
                  if (view === 'settings') {
                    navigateTo('settings', tab ?? undefined);
                  }
                }}
              />
              </Suspense>
            );

          case "director":
            if (currentView === "settings") {
              return (
                <Suspense fallback={<DashboardLoader />}>
                  <Settings
                  user={userAsComponentUser}
                  onLogout={handleLogout}
                  onSignedOut={handleTurnoverSignOut}
                  allUsers={users}
                  onUpdateUser={handleUpdateUser}
                  onActivateUser={handleActivateUser}
                  onUpdatePassword={handleUpdatePassword}
                  unreadNotifications={unreadNotificationsCount}
                  onNotificationsClick={() => setShowNotificationPanel(!showNotificationPanel)}
                  onNavigateBack={() => navigateTo('director')}
                  initialTab={settingsTab}
                />
                </Suspense>
              );
            }

            return (
              <Suspense fallback={<DashboardLoader />}>
                <DirectorDashboard
                user={userAsComponentUser}
                onLogout={handleLogout}
                applications={applications}
                evaluations={evaluations}
                setEvaluations={(evals) => setEvaluations(evals as any)}
                initialSection={directorSectionHint ?? undefined}
                initialEngagementModule={directorEngagementModuleHint ?? undefined}
                initialEngagementMode={directorEngagementModeHint ?? undefined}
                initialEngagementDate={directorEngagementDateHint ?? undefined}
                onUpdateUser={handleUpdateUser}
                onRefreshInventoryItems={refreshInventoryItems}
                onCompleteInventoryReturn={completeInventoryReturn}
                onCancelInventoryReturn={cancelInventoryReturn}
                onUpdateProductLifecycle={updateProductLifecycle}
                onAssignAccessory={async (itemId, userId, quantity) => {
                  const numericId = Number(itemId);
                  const assignedTo = Number(userId);
                  if (!Number.isInteger(numericId) || numericId <= 0 || !Number.isInteger(assignedTo) || assignedTo <= 0) {
                    throw new Error('Invalid accessory or member selected.');
                  }
                  await productService.assignAccessory(numericId, {
                    assigned_to: assignedTo,
                    quantity,
                  });
                  await refreshInventoryItems();
                }}
                onNotificationsClick={() => setShowNotificationPanel(!showNotificationPanel)}
                onViewChange={(view, tab) => {
                  if (view === 'settings') {
                    navigateTo('settings', tab ?? undefined);
                  }
                }}
                inventoryItems={inventoryItems}
                onAddInventoryItem={(item) => {
                  return (async () => {
                    await productService.createProduct({
                      name: item.itemName || item.name || 'Inventory Item',
                      type: item.type,
                      quantity: item.quantity ?? 1,
                      condition: item.condition ?? 'good',
                      status: item.status ?? 'available',
                      description: item.description ?? null,
                      serial_number: item.serialNumber ?? null,
                      property_tag: item.propertyTag ?? null,
                      is_personal_owned: item.isPersonalOwned ?? false,
                      property_type: item.propertyType ?? null,
                      instrument_type: item.instrumentType ?? null,
                      accessory_type: item.accessoryType ?? null,
                      uniform_set: item.uniformSet ?? null,
                      assigned_to: item.userId ? Number(item.userId) : null,
                    } as any);
                    await refreshInventoryItems();
                  })();
                }}
                onUpdateInventoryItem={(itemId, updates) => {
                  const updateItem = async () => {
                    const numericId = Number(itemId);
                    if (!Number.isFinite(numericId)) {
                      throw new Error('Invalid inventory item id');
                    }

                    const hasUserIdUpdate = Object.prototype.hasOwnProperty.call(updates, 'userId');
                    let normalizedAssignedTo: number | null | undefined = undefined;
                    if (hasUserIdUpdate) {
                      const rawUserId = updates.userId;
                      const parsedAssignedTo = rawUserId ? Number(rawUserId) : null;

                      if (parsedAssignedTo !== null && (!Number.isFinite(parsedAssignedTo) || parsedAssignedTo <= 0)) {
                        throw new Error('Invalid scholar selected for assignment.');
                      }

                      normalizedAssignedTo = parsedAssignedTo;
                    }

                    const payload: any = {};

                    const name = updates.itemName || updates.name;
                    if (name !== undefined && name !== null && String(name).trim() !== '') {
                      payload.name = String(name).trim();
                    }

                    if (Object.prototype.hasOwnProperty.call(updates, 'quantity')) {
                      const parsedQuantity = Number(updates.quantity);
                      if (Number.isFinite(parsedQuantity) && parsedQuantity >= 0) {
                        payload.quantity = Math.floor(parsedQuantity);
                      }
                    }

                    if (Object.prototype.hasOwnProperty.call(updates, 'condition') && updates.condition) {
                      payload.condition = updates.condition;
                    }
                    if (Object.prototype.hasOwnProperty.call(updates, 'status') && updates.status) {
                      payload.status = updates.status;
                    }

                    if (Object.prototype.hasOwnProperty.call(updates, 'description')) {
                      payload.description = updates.description ?? null;
                    }
                    if (Object.prototype.hasOwnProperty.call(updates, 'serialNumber')) {
                      payload.serial_number = updates.serialNumber ?? null;
                    }
                    if (Object.prototype.hasOwnProperty.call(updates, 'propertyType')) {
                      payload.property_type = updates.propertyType ?? null;
                    }
                    if (Object.prototype.hasOwnProperty.call(updates, 'instrumentType')) {
                      payload.instrument_type = updates.instrumentType ?? null;
                    }
                    if (Object.prototype.hasOwnProperty.call(updates, 'accessoryType')) {
                      payload.accessory_type = updates.accessoryType ?? null;
                    }
                    if (Object.prototype.hasOwnProperty.call(updates, 'uniformSet')) {
                      payload.uniform_set = updates.uniformSet ?? null;
                    }
                    if (hasUserIdUpdate) {
                      payload.assigned_to = normalizedAssignedTo;
                    }

                    await productService.updateProduct(numericId, payload as any);
                    await refreshInventoryItems();

                    toast.success('Inventory item updated!');
                  };

                  return updateItem().catch((err: any) => {
                    const validationErrors = err?.response?.data?.errors;
                    const firstValidationError = validationErrors
                      ? (Object.values(validationErrors).flat().find(Boolean) as string | undefined)
                      : undefined;
                    const apiMessage = err?.response?.data?.message;

                    toast.error(firstValidationError || apiMessage || err?.message || 'Failed to update inventory item');
                    throw err;
                  });
                }}
              />
              </Suspense>
            );

          default:
            return null;
        }

      default:
        return null;
    }
  };

  return (
    <>
      <SkipToContent targetId="main-content" />
      <div className="min-h-screen bg-background">
        <main id="main-content" className="focus:outline-none" tabIndex={-1}>
          {renderCurrentPage()}
        </main>
        <Toaster position="top-center" />

        {/* Global Notification Panel */}
        {showNotificationPanel && currentUser && (
          <NotificationPanel
            notifications={userNotifications}
            onMarkAsRead={markNotificationAsRead}
            onMarkAllAsRead={markAllNotificationsAsRead}
            onDeleteNotification={deleteNotification}
            onNotificationClick={handleNotificationClick}
            pagination={notificationPagination}
            onClose={() => setShowNotificationPanel(false)}
          />
        )}
      </div>
    </>
  );
}

export default function App() {
  return (
    <>
      {/* Wrap app with AuthProvider for auth context */}
      <AppContent />
    </>
  );
}