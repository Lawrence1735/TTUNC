import { useState, useEffect, useCallback, type ChangeEvent } from 'react';

interface PsgcItem { code: string; name: string; }
import engagementService from '../services/engagementService';
import { api } from '../services/api';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { SearchField, FilterSelect } from './ui/search-filter';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { ScrollArea } from './ui/scroll-area';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Textarea } from './ui/textarea';
import { Checkbox } from './ui/checkbox';
import { formatTermLabel } from '../services/SemesterService';
import { toast } from 'sonner';
import { 
  LogOut, 
  Users, 
  FileText, 
  Calendar,
  User,
  X,
  Plus,
  Clock,
  MapPin,
  CheckCircle,
  XCircle,
  GraduationCap,
  Download,
  Upload,
  AlertCircle,
  Send,
  Lock,
  Shield,
  ChevronDown,
  ChevronUp
} from './ui/icons';
import type { User as UserType } from '../App';
import { getTalentGroupColor, getTalentGroupName } from './ui/unc-colors';
import { DocumentsDashboard } from './DocumentsDashboardTabs';
import { Field, Section } from './TraineeDetailsDialog';
import { Evaluation } from './DirectorDashboardEnhanced';
import { DashboardQuickStatCard } from './ui/DashboardQuickStatCard';
import { formatProfileDate } from '../utils/profileDates';
import { ScholarshipRenewalReportsPanel } from './ScholarshipRenewalReportsPanel';
import { 
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from './ui/dropdown-menu';
// ── Accessibility components (WCAG 2.1 AA / ISO 9241 / ISO 25010) ──────────────
import { SkipToContent, EmptyState } from './accessibility';
import { DashboardTopBar } from './DashboardTopBar';

const isInteractiveTarget = (target: EventTarget) =>
  target instanceof Element && target.closest('button, a') !== null;

const REPORT_EXCLUDED_STATUSES = ['rejected', 'cancelled'];

const getLocalDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const getReportStatus = (event: any, todayKey: string) => {
  const status = String(event.status ?? '');
  if (status === 'completed') return { kind: 'completed', label: 'Completed', className: 'bg-[#00C950]' };
  if (status.startsWith('pending_')) return { kind: 'awaiting', label: 'Awaiting approval', className: 'bg-amber-500' };
  if (status === 'upcoming' && String(event.dateKey ?? '') < todayKey) {
    return { kind: 'followUp', label: 'Needs follow-up', className: 'bg-red-600' };
  }
  if (status === 'upcoming') return { kind: 'upcoming', label: 'Upcoming', className: 'bg-[#7A1E1E]' };
  return { kind: 'other', label: status || 'Unknown', className: 'bg-gray-500' };
};

const summarizeEngagements = (events: any[], todayKey: string) => {
  const active = events.filter((e) => !REPORT_EXCLUDED_STATUSES.includes(String(e.status ?? '')));
  const kinds = active.map((e) => getReportStatus(e, todayKey).kind);
  const completed = kinds.filter((k) => k === 'completed').length;
  const upcoming = kinds.filter((k) => k === 'upcoming').length;
  const needsFollowUp = kinds.filter((k) => k === 'followUp').length;
  const awaitingApproval = kinds.filter((k) => k === 'awaiting').length;
  const due = completed + needsFollowUp;
  return {
    total: active.length,
    completed,
    upcoming,
    needsFollowUp,
    awaitingApproval,
    completionRate: due > 0 ? Math.round((completed / due) * 100) : null,
  };
};

const ExpandableEngagementAttachment = ({
  engagementId,
  attachmentIndex,
  name,
}: {
  engagementId?: number;
  attachmentIndex?: number;
  name: string;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const isPdf = name.toLowerCase().endsWith('.pdf');
  const isImage = /\.(png|jpe?g|gif|webp)$/i.test(name);

  useEffect(() => {
    if (!isOpen || previewUrl || hasFailed || engagementId === undefined || attachmentIndex === undefined) {
      return;
    }
    let active = true;
    setIsLoading(true);
    engagementService.downloadAttachment(engagementId, attachmentIndex)
      .then((blob) => {
        if (active) setPreviewUrl(URL.createObjectURL(blob));
      })
      .catch(() => {
        if (active) setHasFailed(true);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, previewUrl, hasFailed, engagementId, attachmentIndex]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  return (
    <div className="mt-3 rounded border border-[#E0E0E0] bg-gray-50">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-label={`${isOpen ? 'Collapse' : 'Expand'} attachment: ${name}`}
        className="w-full flex items-center justify-between gap-2 p-2 min-h-[44px] text-left rounded hover:bg-gray-100"
      >
        <span className="flex items-center gap-2 min-w-0">
          <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span className="text-xs truncate">{name}</span>
        </span>
        {isOpen
          ? <ChevronUp className="w-3 h-3 shrink-0" aria-hidden="true" />
          : <ChevronDown className="w-3 h-3 shrink-0" aria-hidden="true" />}
      </button>
      {isOpen && (
        <div className="p-2 border-t border-[#E0E0E0] space-y-2">
          {isLoading && <p className="text-xs text-[#6C757D]">Loading attachment...</p>}
          {hasFailed && <p className="text-xs text-[#6C757D]">Unable to load this attachment.</p>}
          {previewUrl && isPdf && (
            <iframe src={previewUrl} title={name} className="w-full h-72 bg-white border border-[#E0E0E0] rounded" />
          )}
          {previewUrl && isImage && (
            <img src={previewUrl} alt={name} className="max-h-72 mx-auto rounded" />
          )}
          {previewUrl && !isPdf && !isImage && (
            <p className="text-xs text-[#6C757D]">Preview is not available for this file type. Use Download to view it.</p>
          )}
          {previewUrl && (
            <a
              href={previewUrl}
              download={name}
              className="inline-flex items-center gap-1 text-xs text-[#7A1E1E] underline min-h-[44px]"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              Download {name}
            </a>
          )}
        </div>
      )}
    </div>
  );
};

const stripAttireLine = (description?: string | null): string =>
  String(description ?? '')
    .split('\n')
    .filter((line) => !/^\s*Attire:/i.test(line))
    .join('\n')
    .trim();

interface AdminDashboardProps {
  user: UserType;
  onLogout: () => void;
  users: UserType[];
  evaluations?: Evaluation[];
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  onViewChange?: (view: 'overview' | 'applications' | 'roster' | 'events' | 'documents' | 'reports' | 'settings', tab?: 'account' | 'security' | 'administration' | 'academic-term' | 'logout') => void;
  initialSection?: 'member-profile' | 'engagement' | 'scholarship' | 'documents';
}


export function AdminDashboard({ 
  user, 
  onLogout, 
  users, 
  evaluations: _evaluations = [],
  unreadNotifications = 0,
  onNotificationsClick,
  onViewChange,
  initialSection
}: AdminDashboardProps) {
  const [currentView, setCurrentView] = useState<'member-profile' | 'engagement' | 'scholarship' | 'documents'>(initialSection ?? 'member-profile');
  const canManageEngagements = user.role === 'cultural_arts_head';
  const roleDisplayName = user.role === 'ssfgo' ? 'SSFGO' : 'Cultural Arts Head';
  const [engagementTab, setEngagementTab] = useState<'create' | 'requests' | 'events' | 'reports'>(canManageEngagements ? 'create' : 'events');
  const [searchTerm, setSearchTerm] = useState('');
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [selectedScholar, setSelectedScholar] = useState<UserType | null>(null);
  const [showScholarProfile, setShowScholarProfile] = useState(false);
  const [scholarProfileLoading, setScholarProfileLoading] = useState(false);
  const [selectedEvent] = useState<any | null>(null);
  const [showEventDetails, setShowEventDetails] = useState(false);
  const [reportGroupFilter, setReportGroupFilter] = useState<string>('all');
  const [reportDateOrder, setReportDateOrder] = useState<'nearest' | 'farthest'>('nearest');
  const [eventListFilter, setEventListFilter] = useState<'upcoming' | 'completed'>('upcoming');

  useEffect(() => {
    if (initialSection) {
      setCurrentView(initialSection);
    }
  }, [initialSection]);
  
  // Form submission loading state
  const [isCreatingEngagement, setIsCreatingEngagement] = useState(false);
  
  // Attachment preview state
  const [showAttachmentPreview, setShowAttachmentPreview] = useState(false);
  const [selectedAttachment] = useState<{
    name: string;
    type: string;
    engagementId?: number;
    attachmentIndex?: number;
  } | null>(null);
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);
  const [isAttachmentPreviewLoading, setIsAttachmentPreviewLoading] = useState(false);
  const [scholarConnections, setScholarConnections] = useState<{
    traineeProfile: any | null;
    evaluations: any[];
    scholarshipRenewals: any[];
    documents: any[];
    engagements: any[];
  }>({
    traineeProfile: null,
    evaluations: [],
    scholarshipRenewals: [],
    documents: [],
    engagements: [],
  });

  const formatDateLabel = (value?: string | null) => {
    if (!value) return 'N/A';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? 'N/A' : parsed.toLocaleDateString();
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
  const getScholarPhotoSrc = (scholar?: Partial<UserType> | null): string => {
    const rawUrl = (scholar as any)?.profilePhotoUrl ?? (scholar as any)?.profile_photo_url;
    const rawPath = (scholar as any)?.profilePhotoPath ?? (scholar as any)?.profile_photo_path;
    return (
      toAbsoluteBackendUrl(rawUrl) ||
      (rawPath ? toAbsoluteBackendUrl(`/storage/${String(rawPath).replace(/^\/+/, '')}`) : '') ||
      ''
    );
  };

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setAttachmentPreviewUrl(null);

    if (!showAttachmentPreview
      || !selectedAttachment?.engagementId
      || selectedAttachment.attachmentIndex === undefined) {
      setIsAttachmentPreviewLoading(false);
      return;
    }

    setIsAttachmentPreviewLoading(true);
    engagementService.downloadAttachment(
      selectedAttachment.engagementId,
      selectedAttachment.attachmentIndex,
    )
      .then((blob) => {
        const previewUrl = URL.createObjectURL(blob);
        if (active) {
          objectUrl = previewUrl;
          setAttachmentPreviewUrl(previewUrl);
        } else {
          URL.revokeObjectURL(previewUrl);
        }
      })
      .catch(() => {
        if (active) {
          toast.error('Unable to load the event attachment.');
        }
      })
      .finally(() => {
        if (active) {
          setIsAttachmentPreviewLoading(false);
        }
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [showAttachmentPreview, selectedAttachment]);

  const getAgeFromBirthdate = (value?: string | null): number | null => {
    if (!value) return null;
    const birth = new Date(String(value).includes('T') ? String(value) : `${value}T00:00:00`);
    if (Number.isNaN(birth.getTime())) return null;
    const today = new Date();
    if (birth > today) return null;
    const hadBirthdayThisYear = today.getMonth() > birth.getMonth()
      || (today.getMonth() === birth.getMonth() && today.getDate() >= birth.getDate());
    return today.getFullYear() - birth.getFullYear() - (hadBirthdayThisYear ? 0 : 1);
  };

  const isAdminVisibleEvaluation = (evaluation: any): boolean => {
    const evaluationType = String(evaluation?.evaluation_type ?? evaluation?.evaluationType ?? '').toLowerCase().trim();
    const chapterNumber = Number(evaluation?.chapter_number ?? evaluation?.chapterNumber ?? 0);
    const notes = String(evaluation?.notes ?? '').trim();

    if (evaluationType === 'chapter' || chapterNumber > 0 || /\bchapter\s+\d+\b/i.test(notes)) return false;
    return evaluationType === 'trainee_final'
      || evaluationType === 'scholar_renewal'
      || evaluationType === '';
  };

  // Fetch scholar profile data from backend
  const fetchScholarProfile = async (scholarId: string | number) => {
    setScholarProfileLoading(true);
    setScholarConnections({
      traineeProfile: null,
      evaluations: [],
      scholarshipRenewals: [],
      documents: [],
      engagements: [],
    });
    try {
      const response = await api.get<any>(`users/${scholarId}`);
      const data = response?.data?.data || response?.data;
      if (data) {
        const connections = data.connections || {};
        setSelectedScholar((prev) => ({
          ...(prev || {}),
          id: String(data.id ?? prev?.id ?? ''),
          name: data.name ?? prev?.name,
          email: data.email ?? prev?.email,
          role: data.role ?? prev?.role,
          studentId: data.student_id ?? prev?.studentId,
          phone: data.phone ?? prev?.phone,
          talentGroup: data.talent_group ?? prev?.talentGroup,
          yearLevel: data.year_level ?? prev?.yearLevel,
          course: data.course ?? prev?.course,
          department: data.department ?? prev?.department,
          address: data.address ?? prev?.address,
          createdAt: data.created_at ?? prev?.createdAt,
          profilePhotoPath: data.profile_photo_path ?? data.profilePhotoPath ?? (prev as any)?.profilePhotoPath,
          profilePhotoUrl:
            toAbsoluteBackendUrl(data.profile_photo_url ?? data.profilePhotoUrl) ??
            ((data.profile_photo_path ?? data.profilePhotoPath)
              ? toAbsoluteBackendUrl(`/storage/${String(data.profile_photo_path ?? data.profilePhotoPath).replace(/^\/+/, '')}`)
              : (prev as any)?.profilePhotoUrl),
        } as UserType));
        setScholarConnections({
          traineeProfile: connections.trainee_profile ?? null,
          evaluations: Array.isArray(connections.evaluations)
            ? connections.evaluations.filter(isAdminVisibleEvaluation)
            : [],
          scholarshipRenewals: Array.isArray(connections.scholarship_renewals) ? connections.scholarship_renewals : [],
          documents: Array.isArray(connections.documents) ? connections.documents : [],
          engagements: Array.isArray(connections.engagements) ? connections.engagements : [],
        });
      }
    } catch (err: any) {
      console.error('Failed to fetch scholar profile:', err);
    } finally {
      setScholarProfileLoading(false);
    }
  };

  // Engagement form state
  const [eventName, setEventName] = useState('');
  const [eventType, setEventType] = useState<'performance' | 'workshop' | 'competition' | 'rehearsal'>('performance');
  const [venue, setVenue] = useState('');
  // PSGC venue address state
  const [venueAddress, setVenueAddress] = useState({ region: '', province: '', city: '', barangay: '', street: '' });
  const [regionOptions, setRegionOptions] = useState<PsgcItem[]>([]);
  const [provinceOptions, setProvinceOptions] = useState<PsgcItem[]>([]);
  const [cityOptions, setCityOptions] = useState<PsgcItem[]>([]);
  const [barangayOptions, setBarangayOptions] = useState<PsgcItem[]>([]);
  const [isLoadingVenueOptions, setIsLoadingVenueOptions] = useState(false);
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState(() => {
    const now = new Date();
    return now.toTimeString().slice(0, 5);
  });
  const [eventEndTime, setEventEndTime] = useState('');
  const [description, setDescription] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<Array<{ name: string; size: number; type: string; file: File }>>([]);

  const getTodayDateValue = () => {
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  };

  const fetchLocationItems = useCallback(async (endpoint: string, params?: Record<string, string>) => {
    const response = await api.get<{ data?: any[] }>(endpoint, { params });
    const rows = response.data?.data ?? [];
    if (!Array.isArray(rows)) return [] as PsgcItem[];
    return rows
      .map((row: any) => ({ code: String(row.code ?? ''), name: String(row.name ?? '') }))
      .filter((r: PsgcItem) => r.code && r.name)
      .sort((a: PsgcItem, b: PsgcItem) => a.name.localeCompare(b.name));
  }, []);

  // Load regions on mount
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        setIsLoadingVenueOptions(true);
        const rows = await fetchLocationItems('/locations/regions');
        if (!cancelled) setRegionOptions(rows);
      } catch { /* silent */ } finally {
        if (!cancelled) setIsLoadingVenueOptions(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [fetchLocationItems]);

  // Load provinces when region changes
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!venueAddress.region) { setProvinceOptions([]); setCityOptions([]); setBarangayOptions([]); return; }
      try {
        setIsLoadingVenueOptions(true);
        const selectedRegion = regionOptions.find(r => r.name === venueAddress.region);
        if (!selectedRegion) return;
        const provinces = await fetchLocationItems('/locations/provinces', { region_code: selectedRegion.code });
        if (cancelled) return;
        setProvinceOptions(provinces);
        setCityOptions([]);
        setBarangayOptions([]);
        if (provinces.length === 0) {
          const regionCities = await fetchLocationItems('/locations/cities', { region_code: selectedRegion.code });
          if (!cancelled) setCityOptions(regionCities);
        }
      } catch { /* silent */ } finally {
        if (!cancelled) setIsLoadingVenueOptions(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [venueAddress.region, fetchLocationItems, regionOptions]);

  // Load cities when province changes
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!venueAddress.region || !venueAddress.province) {
        if (provinceOptions.length > 0) setCityOptions([]);
        setBarangayOptions([]);
        return;
      }
      try {
        setIsLoadingVenueOptions(true);
        const selectedProvince = provinceOptions.find(p => p.name === venueAddress.province);
        if (!selectedProvince) return;
        const cities = await fetchLocationItems('/locations/cities', { province_code: selectedProvince.code });
        if (!cancelled) { setCityOptions(cities); setBarangayOptions([]); }
      } catch { /* silent */ } finally {
        if (!cancelled) setIsLoadingVenueOptions(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [venueAddress.region, venueAddress.province, fetchLocationItems, provinceOptions]);

  // Load barangays when city changes
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!venueAddress.city) { setBarangayOptions([]); return; }
      try {
        setIsLoadingVenueOptions(true);
        const selectedCity = cityOptions.find(c => c.name === venueAddress.city);
        if (!selectedCity) return;
        const barangays = await fetchLocationItems('/locations/barangays', { city_code: selectedCity.code });
        if (!cancelled) setBarangayOptions(barangays);
      } catch { /* silent */ } finally {
        if (!cancelled) setIsLoadingVenueOptions(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [venueAddress.city, fetchLocationItems, cityOptions]);

  // Compose venue string from address parts
  useEffect(() => {
    const parts = [venueAddress.street.trim(), venueAddress.barangay, venueAddress.city, venueAddress.province, venueAddress.region].filter(Boolean);
    const composed = parts.join(', ');
    setVenue(prev => (prev === composed ? prev : composed));
  }, [venueAddress]);

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleAttachmentUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    const supported = files.filter((file) => {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      return ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'].includes(ext);
    });

    if (supported.length !== files.length) {
      toast.error('Some files were skipped. Allowed types: PDF, DOC, DOCX, JPG, JPEG, PNG.');
    }

    const mapped = supported.map((file) => ({
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      file,
    }));

    setAttachments((prev) => [...prev, ...mapped]);
    event.target.value = '';
  };

  const removeAttachmentAt = (index: number) => {
    setAttachments((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Engagement form validation state
  const [engagementFormTouched, setEngagementFormTouched] = useState({
    eventName: false,
    venue: false,
    eventDate: false,
    eventTime: false,
    description: false,
    organizationName: false,
    contactEmail: false,
    contactPhone: false,
    selectedGroups: false
  });
  const [engagementFormErrors, setEngagementFormErrors] = useState({
    eventName: '',
    venue: '',
    eventDate: '',
    eventTime: '',
    description: '',
    organizationName: '',
    contactEmail: '',
    contactPhone: '',
    selectedGroups: ''
  });

  const validateEngagementField = (fieldName: string, value: any) => {
    let error = '';
    switch (fieldName) {
      case 'eventName':
        if (!value.trim()) error = 'Event Name is required';
        break;
      case 'venue':
        if (!value.trim()) error = 'Venue is required';
        break;
      case 'eventDate':
        if (!value) error = 'Date is required';
        if (value && value < getTodayDateValue()) error = 'Date cannot be in the past';
        break;
      case 'eventTime':
        if (!value) error = 'Time is required';
        break;
      case 'organizationName':
        if (!value.trim()) error = 'Organization Name is required';
        break;
      case 'contactEmail':
        if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
          error = 'Enter a valid email address';
        }
        break;
      case 'contactPhone':
        if (value && !/^\+?[\d\s-]{7,20}$/.test(value.trim())) {
          error = 'Enter a valid contact phone number';
        }
        break;
      case 'selectedGroups':
        if (value.length === 0) error = 'At least one Talent Group must be selected';
        break;
    }
    return error;
  };

  const engagementEndTimeError = eventEndTime && eventTime && eventEndTime <= eventTime
    ? 'End time must be after start time'
    : '';

  const handleEngagementFieldBlur = (fieldName: string) => {
    setEngagementFormTouched(prev => ({ ...prev, [fieldName]: true }));
    let value;
    switch (fieldName) {
      case 'eventName': value = eventName; break;
      case 'venue': value = venue; break;
      case 'eventDate': value = eventDate; break;
      case 'eventTime': value = eventTime; break;
      case 'description': value = description; break;
      case 'organizationName': value = organizationName; break;
      case 'contactEmail': value = contactEmail; break;
      case 'contactPhone': value = contactPhone; break;
      case 'selectedGroups': value = selectedGroups; break;
      default: value = '';
    }
    const error = validateEngagementField(fieldName, value);
    setEngagementFormErrors(prev => ({ ...prev, [fieldName]: error }));
  };

  // Events and engagement requests loaded from API
  const [createdEvents, setCreatedEvents] = useState<any[]>([]);

  // Engagement requests from directors
  const [engagementRequests, setEngagementRequests] = useState<any[]>([]);
  const [selectedEngagementRequest, setSelectedEngagementRequest] = useState<any | null>(null);
  const [engagementAttendance, setEngagementAttendance] = useState<any[]>([]);
  const [engagementAttendanceLoading, setEngagementAttendanceLoading] = useState(false);

  useEffect(() => {
    if (!selectedEngagementRequest) {
      setEngagementAttendance([]);
      return;
    }
    let cancelled = false;
    setEngagementAttendanceLoading(true);
    engagementService.getAttendance({ engagement_id: selectedEngagementRequest.id })
      .then((rows) => { if (!cancelled) setEngagementAttendance(rows); })
      .catch(() => { if (!cancelled) setEngagementAttendance([]); })
      .finally(() => { if (!cancelled) setEngagementAttendanceLoading(false); });
    return () => { cancelled = true; };
  }, [selectedEngagementRequest]);

  const loadEngagementData = async () => {
    const data = await engagementService.getEngagements();
    const events = data.map((e: any) => ({
      id: String(e.id),
      eventName: e.event_name ?? e.title ?? '',
      dateKey: String(e.date ?? '').slice(0, 10),
      date: e.date ? new Date(e.date).toLocaleDateString() : '',
      time: String(e.time ?? '').slice(0, 5),
      endTime: String(e.end_time ?? '').slice(0, 5),
      venue: e.venue ?? '',
      organization: e.organization_name ?? e.requester_org ?? '',
      groups: e.talent_groups ?? [],
      description: e.description ?? '',
      status: e.status === 'scheduled' ? 'upcoming' : (e.status ?? 'upcoming'),
      availabilityConflict: e.availability_conflict ?? null,
      attachment: Array.isArray(e.attachments) && e.attachments.length > 0
        ? (typeof e.attachments[0] === 'string'
          ? String(e.attachments[0]).split('/').pop() || String(e.attachments[0])
          : e.attachments[0]?.name)
        : undefined,
      attachmentEngagementId: Array.isArray(e.attachments) && e.attachments.length > 0 ? Number(e.id) : undefined,
      attachmentIndex: Array.isArray(e.attachments) && e.attachments.length > 0
        ? Number(e.attachments[0]?.attachment_index ?? 0)
        : undefined,
      attachmentList: Array.isArray(e.attachments)
        ? e.attachments.map((a: any, i: number) => ({
          name: typeof a === 'string' ? String(a).split('/').pop() || String(a) : String(a?.name ?? `Attachment ${i + 1}`),
          index: Number(a?.attachment_index ?? i),
        }))
        : [],
      requestedBy: e.contact_person ?? '',
      eventType: e.type ?? '',
      contactPerson: e.contact_person ?? '',
      contactEmail: e.contact_email ?? '',
      contactPhone: e.contact_phone ?? '',
    }));

    setCreatedEvents(events.filter((e: any) => e.status !== 'pending_admin_approval'));
    setEngagementRequests(events.filter((e: any) => e.status === 'pending_admin_approval'));
  };

  const adminCreatedForDirectorDecision = createdEvents.filter(
    (event: any) => event.status === 'pending_director_approval'
  );
  const [approvalGroupFilter, setApprovalGroupFilter] = useState<string>('all');
  const [approvalDateOrder, setApprovalDateOrder] = useState<'nearest' | 'farthest'>('nearest');
  const approvalTalentGroups = [
    { key: 'marching-band', label: 'Marching Band' },
    { key: 'majorettes', label: 'Majorettes' },
    { key: 'glee-club', label: 'Glee Club' },
    { key: 'dance-club', label: 'Dance Club' },
  ];
  const sortedAdminCreatedForDirectorDecision = adminCreatedForDirectorDecision
    .filter((event: any) => approvalGroupFilter === 'all' || (event.groups ?? []).includes(approvalGroupFilter))
    .sort((a: any, b: any) => {
      const diff = String(a.dateKey).localeCompare(String(b.dateKey));
      return approvalDateOrder === 'nearest' ? diff : -diff;
    });

  const reportTalentGroups = [
    { key: 'marching-band', label: 'Marching Band' },
    { key: 'majorettes',    label: 'Majorettes' },
    { key: 'glee-club',     label: 'Glee Club' },
    { key: 'dance-club',    label: 'Dance Club' },
  ];

  useEffect(() => {
    loadEngagementData().catch(() => {
      toast.error('Failed to load engagements');
    });
    // Poll so director status changes (e.g. marked completed) appear without a manual refresh.
    const refreshTimer = window.setInterval(() => {
      loadEngagementData().catch(() => {});
    }, 30000);
    return () => window.clearInterval(refreshTimer);
  }, []);


  // Filter scholars
  const scholars = users.filter(u => u.role === 'scholar');
  const filteredScholars = scholars.filter(scholar => {
    const matchesSearch = scholar.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         scholar.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         scholar.studentId?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesGroup = groupFilter === 'all' || scholar.talentGroup === groupFilter;
    return matchesSearch && matchesGroup;
  });

  // Group scholars by talent group
  const scholarsByGroup = filteredScholars.reduce((acc, scholar) => {
    const group = scholar.talentGroup || 'unassigned';
    if (!acc[group]) acc[group] = [];
    acc[group].push(scholar);
    return acc;
  }, {} as Record<string, UserType[]>);

  const directorCardClass = 'bg-white border-[1.6px] border-[#E0E0E0] shadow-md rounded-lg';
  const directorInteractiveCardClass = 'bg-white border-[1.6px] border-[#E0E0E0] shadow-md rounded-lg cursor-pointer hover:shadow-lg hover:border-[#7A1E1E] transition-all focus:outline-none focus:ring-2 focus:ring-[#7A1E1E]';

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      {/* Skip to main content — WCAG 2.4.1 Bypass Blocks */}
      <SkipToContent />

      {/* ── Header ────────────────────────────────────────────────────────────── */}
      <DashboardTopBar
        subtitle={`${roleDisplayName} Dashboard`}
        userName={user.display_name ?? user.name}
        userRoleLabel={roleDisplayName}
        unreadNotifications={unreadNotifications}
        onNotificationsClick={onNotificationsClick}
        menuContent={
          <>
            <DropdownMenuLabel>Settings</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onViewChange?.('settings', 'account')}>
              <User className="w-4 h-4 mr-2" aria-hidden="true" />Account Settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onViewChange?.('settings', 'security')}>
              <Lock className="w-4 h-4 mr-2" aria-hidden="true" />Security
            </DropdownMenuItem>
            {user.role === 'ssfgo' && (
              <DropdownMenuItem onClick={() => onViewChange?.('settings', 'academic-term')}>
                <Calendar className="w-4 h-4 mr-2" aria-hidden="true" />Academic Term
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => onViewChange?.('settings', 'administration')}>
              <Shield className="w-4 h-4 mr-2" aria-hidden="true" />Administration
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setShowLogoutConfirmation(true)} variant="destructive">
              <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />Logout
            </DropdownMenuItem>
          </>
        }
      />

      {/* ── Dashboard Navigation ───────────────────────────────────────────────── */}
      <nav className="bg-white border-b border-[#E2E8F0]" aria-label="Admin dashboard sections">
        <div className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px]">
          <div className="flex gap-0 overflow-x-auto" role="tablist" aria-label="Dashboard views">
            {(
              [
                { key: 'member-profile', icon: Users, label: 'Members' },
                { key: 'engagement', icon: Calendar, label: 'Engagement' },
                { key: 'scholarship', icon: GraduationCap, label: 'Scholarship' },
                { key: 'documents', icon: FileText, label: 'Documents' },
              ] as const
            ).map(({ key, icon: Icon, label }) => {
              const active = currentView === key;
              return (
                <button
                  key={key}
                  role="tab"
                  aria-selected={active}
                  aria-controls={`${key}-panel`}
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

      {/* ── Main Content ──────────────────────────────────────────────────────── */}
      <main id="main-content" className="container mx-auto px-4 sm:px-8 lg:px-16 py-8">

        {/* ══ Member Profile View ══════════════════════════════════════════════ */}
        {currentView === 'member-profile' && (
          <section
            id="member-profile-panel"
            role="tabpanel"
            aria-labelledby="member-profile-heading"
            className="space-y-4"
          >
            <h2 id="member-profile-heading" className="sr-only">Member Profile Dashboard</h2>

            {/* Stats Cards — Scholars by Talent Group */}
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full"
              role="list"
              aria-label="Scholars count by talent group"
            >
              {[
                { key: 'marching-band', label: 'Marching Band' },
                { key: 'majorettes',    label: 'Majorettes' },
                { key: 'glee-club',     label: 'Glee Club' },
                { key: 'dance-club',    label: 'Dance Club' },
              ].map(({ key, label }) => {
                const count = scholars.filter(s => s.talentGroup === key).length;
                return (
                  <DashboardQuickStatCard
                    key={key}
                    label={label}
                    value={count}
                    active={groupFilter === key}
                    onClick={() => {
                      const nextGroup = groupFilter === key ? 'all' : key;
                      setGroupFilter(nextGroup);
                      document.getElementById('scholars-list-heading')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  />
                );
              })}
            </div>

            {/* Scholars List */}
            <Card className={directorCardClass}>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Users className="w-5 h-5" aria-hidden="true" />
                  <span id="scholars-list-heading" className="text-[#1A1A1A] text-[20px] leading-[20px] font-bold">Scholars List</span>
                </CardTitle>
                <CardDescription className="text-[#6C757D] text-[16px] leading-[25.6px]">
                  View and manage scholar information
                </CardDescription>
                
                {/* Search and Filter */}
                <div className="flex flex-col sm:flex-row gap-2 mt-4">
                  <SearchField
                    id="scholars-search"
                    value={searchTerm}
                    onChange={setSearchTerm}
                    placeholder="Search scholars..."
                    ariaLabel="Search scholars by name, email, or student ID"
                  />
                  <FilterSelect
                    id="scholars-group-filter"
                    label="Filter by Group:"
                    value={groupFilter}
                    onChange={setGroupFilter}
                    options={[
                      { value: 'all', label: 'All Groups' },
                      { value: 'marching-band', label: 'Marching Band' },
                      { value: 'majorettes', label: 'Majorettes' },
                      { value: 'glee-club', label: 'Glee Club' },
                      { value: 'dance-club', label: 'Dance Club' },
                    ]}
                  />
                </div>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[500px]" aria-label="Scholars list">
                  {Object.entries(scholarsByGroup).map(([group, groupScholars]) => (
                    <div key={group} className="mb-6 last:mb-0">
                      <div className="flex items-center space-x-2 mb-3">
                        <Badge 
                          className="text-white text-[16px] leading-[20px] px-3 py-1" 
                          style={{ backgroundColor: getTalentGroupColor(group) }}
                        >
                          {getTalentGroupName(group)}
                        </Badge>
                        <span className="text-[#6C757D] text-[14px] leading-[20px]">
                          ({groupScholars.length} members)
                        </span>
                      </div>
                      
                      <ul className="space-y-2" aria-label={`${getTalentGroupName(group)} scholars`}>
                        {groupScholars.map((scholar) => (
                          <li key={scholar.id}>
                            <div
                              className="p-3 bg-white border border-[#E0E0E0] rounded-lg hover:bg-[#F8F9FA] cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#7A1E1E] min-h-[44px] flex items-center"
                              onClick={() => {
                                setSelectedScholar(scholar);
                                setShowScholarProfile(true);
                                if (scholar.id) {
                                  void fetchScholarProfile(scholar.id);
                                }
                              }}
                              tabIndex={0}
                              role="button"
                              aria-label={`View profile of ${scholar.name}${scholar.studentId ? `, ID: ${scholar.studentId}` : ''}${scholar.course ? `, ${scholar.course}` : ''}`}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setSelectedScholar(scholar);
                                  setShowScholarProfile(true);
                                  if (scholar.id) {
                                    void fetchScholarProfile(scholar.id);
                                  }
                                }
                              }}
                            >
                              <div className="flex items-center space-x-3">
                                <div className="w-10 h-10 bg-[#7A1E1E]/10 rounded-full flex items-center justify-center" aria-hidden="true">
                                  <User className="w-5 h-5 text-[#7A1E1E]" />
                                </div>
                                <div>
                                  <p className="text-[#1A1A1A] text-[14px] font-medium">{scholar.name}</p>
                                  <p className="text-[#6C757D] text-[12px]">{scholar.studentId}</p>
                                  <p className="text-[#6C757D] text-[12px]">{scholar.course}</p>
                                </div>
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  
                  {filteredScholars.length === 0 && (
                    <EmptyState
                      icon={<Users className="w-12 h-12" />}
                      title="No scholars found"
                      description="No scholars match your current search or filter. Try adjusting your search term or group filter."
                    />
                  )}
                </ScrollArea>
              </CardContent>
            </Card>
          </section>
        )}

        {/* ══ Engagement View ══════════════════════════════════════════════════ */}
        {currentView === 'engagement' && (
          <section
            id="engagement-panel"
            role="tabpanel"
            aria-labelledby="engagement-heading"
            className="space-y-4"
          >
            <h2 id="engagement-heading" className="sr-only">Engagement Dashboard</h2>

            {/* Stats Cards */}
            <div
              className="grid gap-4 w-full"
              style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
              role="list"
              aria-label="Engagement statistics"
            >
              <DashboardQuickStatCard
                label="Upcoming Events"
                value={createdEvents.filter(e => e.status === 'upcoming').length}
                onClick={() => {
                  setEngagementTab('events');
                  setEventListFilter('upcoming');
                }}
              />
              {canManageEngagements && (
                <DashboardQuickStatCard
                  label="Pending Requests"
                  value={engagementRequests.length}
                  onClick={() => setEngagementTab('requests')}
                />
              )}
              <DashboardQuickStatCard
                label="Completed Events"
                value={createdEvents.filter(e => e.status === 'completed').length}
                onClick={() => {
                  setEngagementTab('events');
                  setEventListFilter('completed');
                }}
              />
            </div>

            {/* Engagement Sub-Tabs */}
            <div
              className="flex overflow-x-auto scrollbar-hide gap-2 pb-1"
              role="tablist"
              aria-label="Engagement sections"
            >
              {[
                { key: 'create',   label: 'Create Engagement',    Icon: Plus },
                { key: 'requests', label: 'Approval Queues',      Icon: Clock },
                { key: 'events',   label: 'List of Engagements',  Icon: Calendar },
                { key: 'reports',  label: 'Engagement Reports',   Icon: FileText },
              ]
                .filter(({ key }) => canManageEngagements || (key !== 'create' && key !== 'requests'))
                .map(({ key, label, Icon }) => (
                <Button
                  key={key}
                  role="tab"
                  variant={engagementTab === key ? 'default' : 'outline'}
                  onClick={() => setEngagementTab(key as any)}
                  className={`shrink-0 whitespace-nowrap ${
                    engagementTab === key
                      ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]'
                      : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'
                  }`}
                  aria-selected={engagementTab === key}
                  aria-controls={`engagement-${key}-panel`}
                >
                  <Icon className="w-4 h-4 mr-2" aria-hidden="true" />
                  <span>{label}</span>
                </Button>
              ))}
            </div>

            {/* ── Create Engagement Form ─────────────────────────────────────── */}
            {engagementTab === 'create' && (
              <Card
                id="engagement-create-panel"
                role="tabpanel"
                className="border-[#e0e0e0]"
              >
                <CardHeader>
                  <CardTitle className="text-[#7A1E1E]">Create Engagement Request</CardTitle>
                  <CardDescription>Submit a new performance opportunity for admin approval</CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    aria-label="Create engagement event"
                    onSubmit={(e) => e.preventDefault()}
                    noValidate
                  >
                    <div className="space-y-5">
                      {/* Event Name */}
                      <div className="space-y-2">
                        <Label htmlFor="event-name">
                          Event Name <span aria-hidden="true">*</span>
                          <span className="sr-only">(required)</span>
                        </Label>
                        <Input
                          id="event-name"
                          placeholder="e.g., Regional Arts Competition"
                          className={
                            engagementFormTouched.eventName && engagementFormErrors.eventName
                              ? 'border-red-600 ring-1 ring-red-500/30'
                              : ''
                          }
                          value={eventName}
                          onChange={(e) => {
                            setEventName(e.target.value);
                            if (engagementFormTouched.eventName) {
                              setEngagementFormErrors(prev => ({ ...prev, eventName: validateEngagementField('eventName', e.target.value) }));
                            }
                          }}
                          onBlur={() => handleEngagementFieldBlur('eventName')}
                          required
                          aria-required="true"
                          aria-invalid={(engagementFormTouched.eventName && !!engagementFormErrors.eventName) || undefined}
                          aria-describedby={engagementFormErrors.eventName ? 'event-name-error' : undefined}
                        />
                        {engagementFormTouched.eventName && engagementFormErrors.eventName && (
                          <p id="event-name-error" role="alert" className="text-red-500 text-xs">{engagementFormErrors.eventName}</p>
                        )}
                      </div>

                      {/* Event Type */}
                      <div className="space-y-2">
                        <Label htmlFor="event-type">
                          Event Type <span aria-hidden="true">*</span>
                        </Label>
                        <Select
                          value={eventType}
                          onValueChange={(value) => setEventType(value as 'performance' | 'workshop' | 'competition' | 'rehearsal')}
                        >
                          <SelectTrigger id="event-type" className="h-10 text-sm border-2 border-gray-200" aria-required="true">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="performance">Performance</SelectItem>
                            <SelectItem value="workshop">Workshop</SelectItem>
                            <SelectItem value="competition">Competition</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Venue — PSGC cascading picker */}
                      <div className="space-y-2">
                        <Label>
                          Venue <span aria-hidden="true">*</span>
                        </Label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {/* Region */}
                          <div className="space-y-1">
                            <label htmlFor="venue-region" className="text-xs text-muted-foreground">Region</label>
                            <Select
                              value={venueAddress.region || undefined}
                              onValueChange={(v) => setVenueAddress(prev => ({ ...prev, region: v, province: '', city: '', barangay: '' }))}
                            >
                              <SelectTrigger id="venue-region" className={`h-10 text-sm border-2 ${engagementFormTouched.venue && engagementFormErrors.venue ? 'border-red-600' : 'border-gray-200'}`} onBlur={() => handleEngagementFieldBlur('venue')}>
                                <SelectValue placeholder="Select region" />
                              </SelectTrigger>
                              <SelectContent>
                                {regionOptions.map(r => <SelectItem key={r.code} value={r.name}>{r.name}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          {/* Province */}
                          <div className="space-y-1">
                            <label htmlFor="venue-province" className="text-xs text-muted-foreground">Province</label>
                            <Select
                              value={venueAddress.province || undefined}
                              onValueChange={(v) => setVenueAddress(prev => ({ ...prev, province: v, city: '', barangay: '' }))}
                              disabled={!venueAddress.region || provinceOptions.length === 0}
                            >
                              <SelectTrigger id="venue-province" className={`h-10 text-sm border-2 ${engagementFormTouched.venue && engagementFormErrors.venue ? 'border-red-600' : 'border-gray-200'}`}>
                                <SelectValue placeholder="Select province" />
                              </SelectTrigger>
                              <SelectContent>
                                {provinceOptions.map(p => <SelectItem key={p.code} value={p.name}>{p.name}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          {/* City / Municipality */}
                          <div className="space-y-1">
                            <label htmlFor="venue-city" className="text-xs text-muted-foreground">City / Municipality</label>
                            <Select
                              value={venueAddress.city || undefined}
                              onValueChange={(v) => setVenueAddress(prev => ({ ...prev, city: v, barangay: '' }))}
                              disabled={!venueAddress.region || (provinceOptions.length > 0 && !venueAddress.province)}
                            >
                              <SelectTrigger id="venue-city" className={`h-10 text-sm border-2 ${engagementFormTouched.venue && engagementFormErrors.venue ? 'border-red-600' : 'border-gray-200'}`}>
                                <SelectValue placeholder="Select city" />
                              </SelectTrigger>
                              <SelectContent>
                                {cityOptions.map(c => <SelectItem key={c.code} value={c.name}>{c.name}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          {/* Barangay */}
                          <div className="space-y-1">
                            <label htmlFor="venue-barangay" className="text-xs text-muted-foreground">Barangay</label>
                            <Select
                              value={venueAddress.barangay || undefined}
                              onValueChange={(v) => setVenueAddress(prev => ({ ...prev, barangay: v }))}
                              disabled={!venueAddress.city}
                            >
                              <SelectTrigger id="venue-barangay" className={`h-10 text-sm border-2 ${engagementFormTouched.venue && engagementFormErrors.venue ? 'border-red-600' : 'border-gray-200'}`}>
                                <SelectValue placeholder="Select barangay" />
                              </SelectTrigger>
                              <SelectContent>
                                {barangayOptions.map(b => <SelectItem key={b.code} value={b.name}>{b.name}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        {/* Street */}
                        <div className="mt-3">
                          <Input
                            id="venue-street"
                            placeholder="Street / Building / Landmark"
                            value={venueAddress.street}
                            onChange={(e) => setVenueAddress(prev => ({ ...prev, street: e.target.value }))}
                            onBlur={() => handleEngagementFieldBlur('venue')}
                            className={engagementFormTouched.venue && engagementFormErrors.venue ? 'border-red-600' : ''}
                          />
                        </div>
                        {isLoadingVenueOptions && <p className="text-xs text-muted-foreground mt-1">Loading locations…</p>}
                        {venue && <p className="text-xs text-muted-foreground mt-1">Full venue: {venue}</p>}
                        {engagementFormTouched.venue && engagementFormErrors.venue && (
                          <p id="venue-error" role="alert" className="text-red-600 text-[12px] mt-1">{engagementFormErrors.venue}</p>
                        )}
                      </div>

                      {/* Date + Start Time + End Time */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="event-date">
                            Date <span aria-hidden="true">*</span>
                          </Label>
                          <Input
                            id="event-date"
                            type="date"
                            min={getTodayDateValue()}
                            value={eventDate}
                            onChange={(e) => {
                              setEventDate(e.target.value);
                              if (engagementFormTouched.eventDate) {
                                setEngagementFormErrors(prev => ({ ...prev, eventDate: validateEngagementField('eventDate', e.target.value) }));
                              }
                            }}
                            onBlur={() => handleEngagementFieldBlur('eventDate')}
                            className={engagementFormTouched.eventDate && engagementFormErrors.eventDate ? 'border-red-600 ring-1 ring-red-500/30' : ''}
                            required
                            aria-required="true"
                            aria-invalid={(engagementFormTouched.eventDate && !!engagementFormErrors.eventDate) || undefined}
                            aria-describedby={engagementFormErrors.eventDate ? 'event-date-error' : undefined}
                          />
                          {engagementFormTouched.eventDate && engagementFormErrors.eventDate && (
                            <p id="event-date-error" role="alert" className="text-red-500 text-xs">{engagementFormErrors.eventDate}</p>
                          )}
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="event-time">
                            Start Time <span aria-hidden="true">*</span>
                          </Label>
                          <Input
                            id="event-time"
                            type="time"
                            value={eventTime}
                            onChange={(e) => {
                              setEventTime(e.target.value);
                              if (engagementFormTouched.eventTime) {
                                setEngagementFormErrors(prev => ({ ...prev, eventTime: validateEngagementField('eventTime', e.target.value) }));
                              }
                            }}
                            onBlur={() => handleEngagementFieldBlur('eventTime')}
                            className={engagementFormTouched.eventTime && engagementFormErrors.eventTime ? 'border-red-600 ring-1 ring-red-500/30' : ''}
                            aria-invalid={(engagementFormTouched.eventTime && !!engagementFormErrors.eventTime) || undefined}
                            aria-describedby={engagementFormErrors.eventTime ? 'event-time-error' : undefined}
                          />
                          {engagementFormTouched.eventTime && engagementFormErrors.eventTime && (
                            <p id="event-time-error" role="alert" className="text-red-500 text-xs">{engagementFormErrors.eventTime}</p>
                          )}
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="event-end-time">
                            End Time <span className="text-muted-foreground font-normal">(optional)</span>
                          </Label>
                          <Input
                            id="event-end-time"
                            type="time"
                            className={engagementEndTimeError ? 'border-red-600 ring-1 ring-red-500/30' : ''}
                            value={eventEndTime}
                            onChange={(e) => setEventEndTime(e.target.value)}
                            aria-invalid={!!engagementEndTimeError || undefined}
                            aria-describedby={engagementEndTimeError ? 'event-end-time-error' : undefined}
                          />
                          {engagementEndTimeError && (
                            <p id="event-end-time-error" role="alert" className="text-red-500 text-xs">{engagementEndTimeError}</p>
                          )}
                        </div>
                      </div>

                      {/* Description */}
                      <div className="space-y-2">
                        <Label htmlFor="event-description">
                          Description <span className="text-muted-foreground font-normal">(optional)</span>
                        </Label>
                        <Textarea
                          id="event-description"
                          placeholder="Brief description of the event"
                          rows={3}
                          className={engagementFormTouched.description && engagementFormErrors.description ? 'border-red-600 ring-1 ring-red-500/30' : ''}
                          value={description}
                          onChange={(e) => {
                            setDescription(e.target.value);
                            if (engagementFormTouched.description) {
                              setEngagementFormErrors(prev => ({ ...prev, description: validateEngagementField('description', e.target.value) }));
                            }
                          }}
                          onBlur={() => handleEngagementFieldBlur('description')}
                          aria-invalid={(engagementFormTouched.description && !!engagementFormErrors.description) || undefined}
                          aria-describedby={engagementFormErrors.description ? 'event-description-error' : undefined}
                        />
                        {engagementFormTouched.description && engagementFormErrors.description && (
                          <p id="event-description-error" role="alert" className="text-red-500 text-xs">{engagementFormErrors.description}</p>
                        )}
                      </div>

                      {/* Organizer Information */}
                      <div className="space-y-4 pt-4 border-t">
                        <h4 className="font-medium">Organizer Information</h4>

                        <div className="space-y-2">
                          <Label htmlFor="event-organization">
                            Organization Name <span aria-hidden="true">*</span>
                            <span className="sr-only">(required)</span>
                          </Label>
                          <Input
                            id="event-organization"
                            placeholder="e.g., Bicol Arts Council"
                            className={engagementFormTouched.organizationName && engagementFormErrors.organizationName ? 'border-red-600 ring-1 ring-red-500/30' : ''}

                            value={organizationName}
                            onChange={(e) => {
                              setOrganizationName(e.target.value);
                              if (engagementFormTouched.organizationName) {
                                setEngagementFormErrors(prev => ({ ...prev, organizationName: validateEngagementField('organizationName', e.target.value) }));
                              }
                            }}
                            onBlur={() => handleEngagementFieldBlur('organizationName')}
                            required
                            aria-required="true"
                            aria-invalid={(engagementFormTouched.organizationName && !!engagementFormErrors.organizationName) || undefined}
                            aria-describedby={engagementFormErrors.organizationName ? 'event-organization-error' : undefined}
                          />
                          {engagementFormTouched.organizationName && engagementFormErrors.organizationName && (
                            <p id="event-organization-error" role="alert" className="text-red-500 text-xs">{engagementFormErrors.organizationName}</p>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label htmlFor="event-contact-person">Contact Person</Label>
                            <Input
                              id="event-contact-person"
                              placeholder="e.g., Juan Dela Cruz"
                              value={contactPerson}
                              onChange={(e) => setContactPerson(e.target.value)}
                            />
                          </div>

                          <div className="space-y-2">
                            <Label htmlFor="event-contact-email">Contact Email</Label>
                            <Input
                              id="event-contact-email"
                              type="email"
                              placeholder="email@example.com"
                              className={engagementFormTouched.contactEmail && engagementFormErrors.contactEmail ? 'border-red-600 ring-1 ring-red-500/30' : ''}
                              value={contactEmail}
                              onChange={(e) => {
                                setContactEmail(e.target.value);
                                if (engagementFormTouched.contactEmail) {
                                  setEngagementFormErrors(prev => ({ ...prev, contactEmail: validateEngagementField('contactEmail', e.target.value) }));
                                }
                              }}
                              onBlur={() => handleEngagementFieldBlur('contactEmail')}
                              aria-invalid={(engagementFormTouched.contactEmail && !!engagementFormErrors.contactEmail) || undefined}
                              aria-describedby={engagementFormErrors.contactEmail ? 'event-contact-email-error' : undefined}
                            />
                            {engagementFormTouched.contactEmail && engagementFormErrors.contactEmail && (
                              <p id="event-contact-email-error" role="alert" className="text-red-500 text-xs">{engagementFormErrors.contactEmail}</p>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="event-contact-phone">Contact Phone</Label>
                          <Input
                            id="event-contact-phone"
                            placeholder="+63 XXX XXX XXXX"
                            className={engagementFormTouched.contactPhone && engagementFormErrors.contactPhone ? 'border-red-600 ring-1 ring-red-500/30' : ''}
                            value={contactPhone}
                            onChange={(e) => {
                              setContactPhone(e.target.value);
                              if (engagementFormTouched.contactPhone) {
                                setEngagementFormErrors(prev => ({ ...prev, contactPhone: validateEngagementField('contactPhone', e.target.value) }));
                              }
                            }}
                            onBlur={() => handleEngagementFieldBlur('contactPhone')}
                            aria-invalid={(engagementFormTouched.contactPhone && !!engagementFormErrors.contactPhone) || undefined}
                            aria-describedby={engagementFormErrors.contactPhone ? 'event-contact-phone-error' : undefined}
                          />
                          {engagementFormTouched.contactPhone && engagementFormErrors.contactPhone && (
                            <p id="event-contact-phone-error" role="alert" className="text-red-500 text-xs">{engagementFormErrors.contactPhone}</p>
                          )}
                        </div>
                      </div>

                      {/* Attachment */}
                      <div className="space-y-2 pt-4 border-t border-[#E0E0E0]">
                        <label className="text-[#1A1A1A] text-[14px] mb-2 block">Attachments</label>
                        <p className="text-xs text-[#6C757D]">Upload supporting documents (PDF, DOC, DOCX, JPG, PNG - Max 5MB each)</p>
                        <div className="border-2 border-dashed rounded-lg p-4">
                          <input
                            type="file"
                            multiple
                            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                            onChange={handleAttachmentUpload}
                            className="hidden"
                            id="event-attachments-upload"
                          />
                          <label htmlFor="event-attachments-upload" className="cursor-pointer">
                            <div className="flex flex-col items-center">
                              <Upload className="w-8 h-8 text-[#6c757d] mb-2" aria-hidden="true" />
                              <p className="text-sm text-[#6c757d]">Click to upload files</p>
                            </div>
                          </label>
                        </div>

                        {attachments.length > 0 && (
                          <div className="space-y-2 mt-3">
                            {attachments.map((file, idx) => (
                              <div key={`${file.name}-${idx}`} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                                <div className="flex items-center space-x-2">
                                  <FileText className="w-4 h-4" aria-hidden="true" />
                                  <div>
                                    <p className="text-sm">{file.name}</p>
                                    <p className="text-xs text-[#6c757d]">{formatFileSize(file.size)}</p>
                                  </div>
                                </div>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => removeAttachmentAt(idx)}
                                  aria-label={`Remove attachment ${file.name}`}
                                >
                                  <XCircle className="w-4 h-4 text-red-500" aria-hidden="true" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Talent Groups */}
                      <fieldset>
                        <legend className="text-[#1A1A1A] text-[14px] mb-3 block">
                          Select Talent Groups{' '}
                          <span className="text-red-600" aria-hidden="true">*</span>
                          <span className="sr-only">(required — select at least one)</span>
                        </legend>
                        <div
                          className={`space-y-2 p-3 rounded-md ${
                            engagementFormTouched.selectedGroups && engagementFormErrors.selectedGroups
                              ? 'border-2 border-red-600 bg-red-50'
                              : 'border border-transparent'
                          }`}
                          onBlur={() => handleEngagementFieldBlur('selectedGroups')}
                        >
                          {[
                            { id: 'marching-band', label: 'Marching Band' },
                            { id: 'majorettes',    label: 'Majorettes' },
                            { id: 'glee-club',     label: 'Glee Club' },
                            { id: 'dance-club',    label: 'Dance Club' },
                          ].map(({ id, label }) => (
                            <div key={id} className="flex items-center space-x-2">
                              <Checkbox
                                id={`group-${id}`}
                                checked={selectedGroups.includes(id)}
                                onCheckedChange={(checked) => {
                                  const newGroups = checked
                                    ? [...selectedGroups, id]
                                    : selectedGroups.filter(g => g !== id);
                                  setSelectedGroups(newGroups);
                                  if (engagementFormTouched.selectedGroups) {
                                    setEngagementFormErrors(prev => ({ ...prev, selectedGroups: validateEngagementField('selectedGroups', newGroups) }));
                                  }
                                }}
                              />
                              <label htmlFor={`group-${id}`} className="text-[14px] cursor-pointer">
                                {label}
                              </label>
                            </div>
                          ))}
                        </div>
                        {engagementFormTouched.selectedGroups && engagementFormErrors.selectedGroups && (
                          <p id="groups-error" role="alert" className="text-red-600 text-[12px] mt-1">{engagementFormErrors.selectedGroups}</p>
                        )}
                      </fieldset>

                      <div className="p-3 bg-orange-50 rounded flex items-start space-x-2">
                        <AlertCircle className="w-4 h-4 text-orange-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <p className="text-xs text-orange-800">
                          This request will be sent to directors for review and approval before being finalized.
                          You will be notified once a decision is made.
                        </p>
                      </div>

                      {/* Submit */}
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                          disabled={isCreatingEngagement}
                          aria-busy={isCreatingEngagement}
                          onClick={() => {
                          if (isCreatingEngagement) return;
                          
                          setEngagementFormTouched({
                            eventName: true,
                            venue: true,
                            eventDate: true,
                            eventTime: true,
                            description: true,
                            organizationName: true,
                            contactEmail: true,
                            contactPhone: true,
                            selectedGroups: true
                          });

                          const errors = {
                            eventName:     validateEngagementField('eventName', eventName),
                            venue:         validateEngagementField('venue', venue),
                            eventDate:     validateEngagementField('eventDate', eventDate),
                            eventTime:     validateEngagementField('eventTime', eventTime),
                            description:   validateEngagementField('description', description),
                            organizationName: validateEngagementField('organizationName', organizationName),
                            contactEmail:  validateEngagementField('contactEmail', contactEmail),
                            contactPhone:  validateEngagementField('contactPhone', contactPhone),
                            selectedGroups:validateEngagementField('selectedGroups', selectedGroups)
                          };
                          setEngagementFormErrors(errors);

                          const missingFields = [];
                          if (!eventName.trim())      missingFields.push('Event Name');
                          if (!venue.trim())           missingFields.push('Venue');
                          if (!eventDate)              missingFields.push('Date');
                          if (!eventTime)              missingFields.push('Start Time');
                          if (!organizationName.trim())missingFields.push('Organization Name');
                          if (selectedGroups.length === 0) missingFields.push('Talent Groups');

                          const hasFormatErrors = Object.values(errors).some(Boolean) || !!engagementEndTimeError;
                          if (missingFields.length > 0 || hasFormatErrors) {
                            if (missingFields.length > 0) {
                              toast.error(`Please fill in the following required fields: ${missingFields.join(', ')}`);
                            } else if (engagementEndTimeError) {
                              toast.error(engagementEndTimeError);
                            } else {
                              toast.error('Please fix the highlighted fields before submitting.');
                            }
                            return;
                          }
                          
                          setIsCreatingEngagement(true);

                          const createEngagement = async () => {
                            await engagementService.createEngagement({
                              event_name: eventName,
                              description: description.trim() || null,
                              venue,
                              date: eventDate,
                              time: eventTime,
                              end_time: eventEndTime || null,
                              organization_name: organizationName,
                              contact_person: contactPerson || null,
                              contact_email: contactEmail || null,
                              contact_phone: contactPhone || null,
                              attachments: undefined,
                              talent_groups: selectedGroups,
                              type: eventType,
                              status: 'pending_director_approval' as any,
                            }, attachments.map((file) => file.file));

                            await loadEngagementData();
                            toast.success('Engagement sent for director approval');

                            setEventName(''); setVenue(''); setEventDate(''); setEventTime(''); setEventEndTime('');
                            setEventType('performance');
                            setVenueAddress({ region: '', province: '', city: '', barangay: '', street: '' });
                            setDescription(''); setOrganizationName(''); setContactPerson(''); setContactEmail(''); setContactPhone('');
                            setSelectedGroups([]); setAttachments([]);
                            setEngagementFormTouched({
                              eventName: false,
                              venue: false,
                              eventDate: false,
                              eventTime: false,
                              description: false,
                              organizationName: false,
                              contactEmail: false,
                              contactPhone: false,
                              selectedGroups: false
                            });
                            setEngagementFormErrors({
                              eventName: '',
                              venue: '',
                              eventDate: '',
                              eventTime: '',
                              description: '',
                              organizationName: '',
                              contactEmail: '',
                              contactPhone: '',
                              selectedGroups: ''
                            });
                          };

                          void createEngagement()
                            .catch((error: any) => {
                              const message = String(error?.response?.data?.message || '').trim();
                              toast.error(message || 'Failed to create engagement event');
                            })
                            .finally(() => {
                              setIsCreatingEngagement(false);
                            });
                          }}
                        >
                          <Send className="w-4 h-4 mr-2" aria-hidden="true" />
                          {isCreatingEngagement ? 'Submitting…' : 'Submit for Approval'}
                        </Button>
                      </div>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* ── Engagement Requests ───────────────────────────────────────── */}
            {engagementTab === 'requests' && (
              <div id="engagement-requests-panel" role="tabpanel" className="grid grid-cols-1 gap-4">
                    <Card id="section-awaiting-director" className="border-orange-200 bg-orange-50/50">
                      <CardHeader>
                        <CardTitle className="text-orange-700 flex items-center">
                          <Send className="w-5 h-5 mr-2" aria-hidden="true" />
                          Cultural Arts Head Requests (Waiting Director Approval)
                        </CardTitle>
                        <CardDescription>
                          These requests were created by the Cultural Arts Head and are waiting for directors to accept or reject
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-4 p-3 rounded-lg bg-white border border-orange-200">
                          <div className="flex flex-col gap-1">
                            <label htmlFor="approval-group-filter" className="text-xs font-medium text-[#6C757D] uppercase tracking-wide">Talent group</label>
                            <Select value={approvalGroupFilter} onValueChange={setApprovalGroupFilter}>
                              <SelectTrigger id="approval-group-filter" className="w-full sm:w-[200px] bg-white" aria-label="Filter requests by talent group">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">All talent groups</SelectItem>
                                {approvalTalentGroups.map((group) => (
                                  <SelectItem key={group.key} value={group.key}>{group.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="approval-date-order" className="text-xs font-medium text-[#6C757D] uppercase tracking-wide">Date</label>
                            <Select value={approvalDateOrder} onValueChange={(value) => setApprovalDateOrder(value as 'nearest' | 'farthest')}>
                              <SelectTrigger id="approval-date-order" className="w-full sm:w-[200px] bg-white" aria-label="Sort requests by date">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="nearest">Nearest to today</SelectItem>
                                <SelectItem value="farthest">Farthest from today</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div className="h-[500px] overflow-y-auto overflow-x-hidden pr-4">
                          {adminCreatedForDirectorDecision.length > 0 ? (
                            <div className="space-y-4" aria-live="polite" aria-label="Cultural Arts Head requests waiting director approval">
                              {sortedAdminCreatedForDirectorDecision.map((request) => (
                                <article
                                  key={request.id}
                                  className="border border-orange-200 rounded-lg p-4 bg-white cursor-pointer hover:shadow-md transition-shadow"
                                  onClick={(e) => {
                                    if (isInteractiveTarget(e.target)) return;
                                    setSelectedEngagementRequest(request);
                                  }}
                                >
                                  <div className="flex items-start justify-between mb-3 gap-3">
                                    <div className="flex-1 min-w-0">
                                      <h4 className="font-medium break-words">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedEngagementRequest(request)}
                                          className="text-left hover:underline"
                                          aria-label={`View full details: ${request.eventName}`}
                                        >
                                          {request.eventName}
                                        </button>
                                      </h4>
                                      {stripAttireLine(request.description) && <p className="text-sm text-[#6C757D] mt-1 break-words whitespace-pre-line">{stripAttireLine(request.description)}</p>}
                                    </div>
                                    <Badge className="bg-orange-500 text-white">Pending Director</Badge>
                                  </div>

                                  <div className="flex flex-col gap-1 mt-3">
                                    <span className="text-xs font-medium text-[#6C757D] uppercase tracking-wide">Talent groups involved</span>
                                    <div className="flex flex-wrap gap-1">
                                      {request.groups?.length > 0 ? request.groups.map((group: string) => (
                                        <Badge
                                          key={group}
                                          className="text-white text-[11px]"
                                          style={{ backgroundColor: getTalentGroupColor(group) }}
                                        >
                                          {getTalentGroupName(group)}
                                        </Badge>
                                      )) : (
                                        <span className="text-sm text-[#6C757D]">None</span>
                                      )}
                                    </div>
                                  </div>

                                  <div
                                    role="status"
                                    className={`mt-3 flex items-start gap-2 rounded-md border p-2 text-xs ${request.availabilityConflict ? 'border-red-200 bg-red-50 text-red-700' : 'border-green-200 bg-green-50 text-green-700'}`}
                                  >
                                    {request.availabilityConflict
                                      ? <AlertCircle className="w-4 h-4 mt-px shrink-0" aria-hidden="true" />
                                      : <CheckCircle className="w-4 h-4 mt-px shrink-0" aria-hidden="true" />}
                                    <span>
                                      {request.availabilityConflict
                                        ? `Schedule conflict: ${request.availabilityConflict}`
                                        : 'Availability clear: no scholar or venue conflicts.'}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3 text-sm text-[#6C757D]">
                                    <div className="flex items-center">
                                      <Calendar className="w-4 h-4 mr-1" aria-hidden="true" />
                                      {request.date}
                                    </div>
                                    {request.time && (
                                      <div className="flex items-center">
                                        <Clock className="w-4 h-4 mr-1" aria-hidden="true" />
                                        {request.endTime ? `${request.time} – ${request.endTime}` : request.time}
                                      </div>
                                    )}
                                    <div className="flex items-start min-w-0 basis-full">
                                      <MapPin className="w-4 h-4 mr-1 mt-0.5 shrink-0" aria-hidden="true" />
                                      <span className="break-words min-w-0">{request.venue}</span>
                                    </div>
                                  </div>

                                  {(request.attachmentList ?? []).map((att: { name: string; index: number }) => (
                                    <ExpandableEngagementAttachment
                                      key={`${request.id}-${att.index}`}
                                      engagementId={request.attachmentEngagementId}
                                      attachmentIndex={att.index}
                                      name={att.name}
                                    />
                                  ))}
                                </article>
                              ))}
                            </div>
                          ) : (
                            <div className="text-center py-8 text-muted-foreground">
                              <Send className="w-12 h-12 mx-auto mb-3 opacity-50" aria-hidden="true" />
                              <p>No Cultural Arts Head requests waiting for directors</p>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
            )}

            {/* ── List of Engagements ───────────────────────────────────────── */}
            {engagementTab === 'events' && (
              <div id="engagement-events-panel" role="tabpanel" className="space-y-4">
                <Card className={directorCardClass}>
                  <CardHeader>
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex-1">
                        <CardTitle className="text-[#7A1E1E]">List of Engagements</CardTitle>
                        <CardDescription className="text-[#6C757D] text-[13px] leading-[20px] mt-1">
                        {eventListFilter === 'upcoming' && 'Events scheduled for the future'}
                        {eventListFilter === 'completed' && 'Past engagement events'}
                        </CardDescription>
                      </div>
                      <div
                        className="flex space-x-1 bg-[#F1F3F4] p-1 rounded-lg"
                        role="group"
                        aria-label="Filter events by status"
                      >
                        <Button
                          variant={eventListFilter === 'upcoming' ? 'default' : 'ghost'}
                          size="sm"
                          onClick={() => setEventListFilter('upcoming')}
                          className={`text-[12px] min-h-[44px] rounded-[10px] border ${eventListFilter === 'upcoming' ? 'bg-[#7A1E1E] text-white border-[#7A1E1E] hover:bg-[#7A1E1E]' : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F1F5F9] hover:border-[#94A3B8]'}`}
                          aria-pressed={eventListFilter === 'upcoming'}
                        >
                          Upcoming
                        </Button>
                        <Button
                          variant={eventListFilter === 'completed' ? 'default' : 'ghost'}
                          size="sm"
                          onClick={() => setEventListFilter('completed')}
                          className={`text-[12px] min-h-[44px] rounded-[10px] border ${eventListFilter === 'completed' ? 'bg-[#7A1E1E] text-white border-[#7A1E1E] hover:bg-[#7A1E1E]' : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F1F5F9] hover:border-[#94A3B8]'}`}
                          aria-pressed={eventListFilter === 'completed'}
                        >
                          Completed
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="max-h-[640px] overflow-y-auto pr-1">
                      <div className="space-y-3">
                        {createdEvents.filter(e => e.status === eventListFilter).map(event => (
                          <article
                            key={event.id}
                            className="p-4 bg-white border border-[#E0E0E0] rounded-lg hover:bg-[#F8F9FA] transition-colors cursor-pointer"
                            aria-label={`${event.eventName} — ${event.status}`}
                            onClick={(e) => {
                              if (isInteractiveTarget(e.target)) return;
                              setSelectedEngagementRequest(event);
                            }}
                          >
                            <div className="flex items-start min-w-0">
                              <div className="flex items-start space-x-3 min-w-0 flex-1">
                                <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                                  event.status === 'completed' ? 'bg-[#00C950]/10' : 'bg-[#7A1E1E]/10'
                                }`} aria-hidden="true">
                                  {event.status === 'completed' ? (
                                    <CheckCircle className="w-5 h-5 text-[#00C950]" />
                                  ) : (
                                    <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-[#7A1E1E]" />
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedEngagementRequest(event)}
                                    className="text-left text-[#1A1A1A] text-[14px] font-medium mb-1 hover:text-[#7A1E1E] hover:underline break-words"
                                    aria-label={`View full details for ${event.eventName}`}
                                  >
                                    {event.eventName}
                                  </button>
                                  <div className="flex flex-wrap gap-2 mb-2">
                                    {event.groups.map((group: string) => (
                                      <Badge 
                                        key={group}
                                        className="text-white text-[11px]" 
                                        style={{ backgroundColor: getTalentGroupColor(group) }}
                                      >
                                        {getTalentGroupName(group)}
                                      </Badge>
                                    ))}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6C757D]">
                                    <div className="flex items-center gap-1">
                                      <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span>{event.date}</span>
                                    </div>
                                    <div className="flex items-center gap-1 min-w-0 max-w-[180px]">
                                      <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span className="truncate">{event.venue}</span>
                                    </div>
                                  </div>
                                  {stripAttireLine(event.description) && (
                                    <p className="text-[12px] text-[#6C757D] mt-2 break-words whitespace-pre-line">{stripAttireLine(event.description)}</p>
                                  )}
                                  {(event.attachmentList ?? []).map((att: { name: string; index: number }) => (
                                    <ExpandableEngagementAttachment
                                      key={`${event.id}-${att.index}`}
                                      engagementId={event.attachmentEngagementId}
                                      attachmentIndex={att.index}
                                      name={att.name}
                                    />
                                  ))}
                                </div>
                              </div>
                            </div>
                          </article>
                        ))}
                      
                        {createdEvents.filter(e => e.status === eventListFilter).length === 0 && (
                          <EmptyState
                            icon={<Calendar className="w-12 h-12" />}
                            title={eventListFilter === 'upcoming' ? 'No upcoming engagements' : 'No completed engagements'}
                            description={
                              eventListFilter === 'upcoming'
                                ? 'No upcoming engagements are scheduled yet.'
                                : 'No completed engagements found.'
                            }
                          />
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* ── Engagement Reports ────────────────────────────────────────── */}
            {engagementTab === 'reports' && (
              <Card
                id="engagement-reports-panel"
                role="tabpanel"
                className={directorCardClass}
              >
                <CardHeader>
                  <CardTitle className="text-[#7A1E1E]">Engagement Reports</CardTitle>
                  <CardDescription className="text-[#6C757D] text-[13px] leading-[20px]">
                    Performance and participation reports for engagements
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-6">
                    {(() => {
                      const todayKey = getLocalDateKey(new Date());
                      const selectedGroupLabel = reportGroupFilter === 'all'
                        ? 'all talent groups'
                        : reportTalentGroups.find((g) => g.key === reportGroupFilter)?.label ?? reportGroupFilter;
                      const filteredEvents = createdEvents.filter((e: any) =>
                        reportGroupFilter === 'all' || (Array.isArray(e.groups) && e.groups.includes(reportGroupFilter))
                      );
                      const listEvents = filteredEvents
                        .filter((e: any) => !REPORT_EXCLUDED_STATUSES.includes(String(e.status ?? '')))
                        .sort((a: any, b: any) => {
                          const diff = String(a.dateKey).localeCompare(String(b.dateKey));
                          return reportDateOrder === 'nearest' ? diff : -diff;
                        });
                      const overall = summarizeEngagements(createdEvents, todayKey);
                      const summary = summarizeEngagements(filteredEvents, todayKey);
                      const groupRows = reportTalentGroups.map((g) => ({
                        id: g.key,
                        label: g.label,
                        ...summarizeEngagements(createdEvents.filter((e: any) => Array.isArray(e.groups) && e.groups.includes(g.key)), todayKey),
                      }));
                      const rowsWithRate = groupRows.filter((r) => r.completionRate !== null);
                      const lowestRate = rowsWithRate.length > 1
                        ? rowsWithRate.reduce((min, r) => (r.completionRate! < min.completionRate! ? r : min))
                        : null;
                      const mostActive = groupRows.reduce((max, r) => (r.total > max.total ? r : max), groupRows[0]);
                      const insights: string[] = [];
                      if (overall.total === 0) {
                        insights.push('No active engagements yet. Figures will appear once events are created.');
                      } else {
                        if (overall.needsFollowUp > 0) {
                          insights.push(`${overall.needsFollowUp} past ${overall.needsFollowUp === 1 ? 'event is' : 'events are'} still marked upcoming. Mark them completed so the completion rate is accurate.`);
                        }
                        if (overall.awaitingApproval > 0) {
                          insights.push(`${overall.awaitingApproval} ${overall.awaitingApproval === 1 ? 'event is' : 'events are'} waiting for approval.`);
                        }
                        if (mostActive.total > 0) {
                          insights.push(`${mostActive.label} has the most engagements (${mostActive.total}).`);
                        }
                        if (lowestRate && lowestRate.completionRate! < 100) {
                          insights.push(`${lowestRate.label} has the lowest completion rate (${lowestRate.completionRate}% of due events).`);
                        }
                        const idleGroups = groupRows.filter((r) => r.total === 0).map((r) => r.label);
                        if (idleGroups.length > 0) {
                          insights.push(`No engagements yet for ${idleGroups.join(', ')}.`);
                        }
                      }
                      return (
                        <>
                          <section aria-labelledby="engagement-summary-heading">
                            <h3 id="engagement-summary-heading" className="text-[#7A1E1E] text-[14px] font-medium mb-1">Engagement Summary</h3>
                            <p className="text-[12px] text-[#6C757D] mb-3">Showing {selectedGroupLabel}. Rejected and cancelled events are excluded.</p>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4">
                              {[
                                { label: 'Events', value: summary.total, tone: 'text-[#1A1A1A]' },
                                { label: 'Completed', value: summary.completed, tone: 'text-[#00C950]' },
                                { label: 'Upcoming', value: summary.upcoming, tone: 'text-[#7A1E1E]' },
                                { label: 'Completion Rate', value: summary.completionRate === null ? '—' : `${summary.completionRate}%`, tone: 'text-[#1A1A1A]' },
                              ].map((card) => (
                                <div key={card.label} className="p-3 sm:p-4 bg-[#F8F9FA] rounded-lg border border-[#E2E8F0]">
                                  <p className="text-sm text-[#6C757D] leading-tight">{card.label}</p>
                                  <p className={`text-xl sm:text-2xl font-bold leading-tight ${card.tone}`}>{card.value}</p>
                                </div>
                              ))}
                            </div>
                          </section>

                          <section aria-labelledby="report-insights-heading" className="p-4 bg-[#FFF8F0] border border-[#F5D0A9] rounded-lg">
                            <h3 id="report-insights-heading" className="text-[#7A1E1E] text-[14px] font-medium mb-2">What this means</h3>
                            <ul className="list-disc pl-5 space-y-1 text-[13px] text-[#1A1A1A]">
                              {insights.map((text) => (
                                <li key={text}>{text}</li>
                              ))}
                            </ul>
                          </section>

                          <section aria-labelledby="group-comparison-heading">
                            <h3 id="group-comparison-heading" className="text-[#7A1E1E] text-[14px] font-medium mb-1">Comparison by Talent Group</h3>
                            <p className="text-[12px] text-[#6C757D] mb-3">An event tagged with several groups counts toward each of them.</p>
                            <div className="border border-[#E0E0E0] rounded-lg overflow-hidden">
                              <table className="w-full text-sm" aria-label="Engagement counts and completion by talent group">
                                <thead className="bg-[#F8F9FA] text-[#6C757D] text-[12px]">
                                  <tr>
                                    <th scope="col" className="text-left font-medium px-3 py-2">Talent Group</th>
                                    <th scope="col" className="text-right font-medium px-3 py-2">Events</th>
                                    <th scope="col" className="text-right font-medium px-3 py-2">Completed</th>
                                    <th scope="col" className="text-right font-medium px-3 py-2">Completion</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {groupRows.map((row) => (
                                    <tr key={row.id} className="border-t border-[#E0E0E0]">
                                      <td className="px-3 py-2">
                                        <span className="inline-flex items-center gap-2 text-[#1A1A1A]">
                                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: getTalentGroupColor(row.id) }} aria-hidden="true" />
                                          {row.label}
                                        </span>
                                      </td>
                                      <td className="px-3 py-2 text-right text-[#1A1A1A]">{row.total}</td>
                                      <td className="px-3 py-2 text-right text-[#1A1A1A]">{row.completed}</td>
                                      <td className="px-3 py-2 text-right font-medium text-[#1A1A1A]">
                                        {row.completionRate === null ? '—' : `${row.completionRate}%`}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </section>

                          <section aria-labelledby="participation-heading">
                            <h3 id="participation-heading" className="text-[#7A1E1E] text-[14px] font-medium mb-3">
                              Engagement Details
                            </h3>
                            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-4 p-3 rounded-lg bg-white border border-[#E0E0E0]">
                              <div className="flex flex-col gap-1">
                                <label htmlFor="report-group-filter" className="text-xs font-medium text-[#6C757D] uppercase tracking-wide">Talent group</label>
                                <Select value={reportGroupFilter} onValueChange={setReportGroupFilter}>
                                  <SelectTrigger id="report-group-filter" className="w-full sm:w-[200px] bg-white" aria-label="Filter engagement details by talent group">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="all">All talent groups</SelectItem>
                                    {reportTalentGroups.map((g) => (
                                      <SelectItem key={g.key} value={g.key}>{g.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="flex flex-col gap-1">
                                <label htmlFor="report-date-order" className="text-xs font-medium text-[#6C757D] uppercase tracking-wide">Date</label>
                                <Select value={reportDateOrder} onValueChange={(value) => setReportDateOrder(value as 'nearest' | 'farthest')}>
                                  <SelectTrigger id="report-date-order" className="w-full sm:w-[200px] bg-white" aria-label="Sort engagement details by date">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="nearest">Nearest to today</SelectItem>
                                    <SelectItem value="farthest">Farthest from today</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            {listEvents.length > 0 ? (
                              <ul className="divide-y divide-[#E0E0E0] border border-[#E0E0E0] rounded-lg" aria-label="Engagement events for the selected talent group">
                                {listEvents.map((event: any) => {
                                  const status = getReportStatus(event, todayKey);
                                  return (
                                    <li key={event.id} className="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                                      <div className="flex-1 min-w-0">
                                        <p className="text-[14px] font-medium text-[#1A1A1A] truncate">{event.eventName}</p>
                                        <p className="text-[12px] text-[#6C757D] truncate">{event.date}{event.venue ? ` · ${event.venue}` : ''}</p>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2">
                                        {(event.groups ?? []).map((group: string) => (
                                          <Badge key={group} className="text-white text-[11px]" style={{ backgroundColor: getTalentGroupColor(group) }}>
                                            {getTalentGroupName(group)}
                                          </Badge>
                                        ))}
                                        <Badge className={`text-white text-[11px] ${status.className}`}>{status.label}</Badge>
                                      </div>
                                    </li>
                                  );
                                })}
                              </ul>
                            ) : (
                              <EmptyState
                                icon={<Calendar className="w-12 h-12" />}
                                title="No events found"
                                description="No events match the selected filter. Try selecting a different talent group."
                              />
                            )}
                          </section>
                        </>
                      );
                    })()}
                  </div>
                </CardContent>
              </Card>
            )}
          </section>
        )}

        {/* ══ Scholarship View ═════════════════════════════════════════════════ */}
        {currentView === 'scholarship' && (
          <section
            id="scholarship-panel"
            role="tabpanel"
            aria-labelledby="scholarship-heading"
            className="space-y-4"
          >
            <h2 id="scholarship-heading" className="sr-only">Scholarship Dashboard</h2>

            <ScholarshipRenewalReportsPanel
              role={user.role === 'cultural_arts_head' ? 'cultural_arts_head' : 'ssfgo'}
            />
          </section>
        )}

        {/* ══ Documents View ═══════════════════════════════════════════════════ */}
        {currentView === 'documents' && (
          <section id="documents-panel" role="tabpanel" aria-labelledby="documents-heading">
            <h2 id="documents-heading" className="sr-only">Documents</h2>
            <DocumentsDashboard 
              user={user}
              onLogout={onLogout}
              onNavigateBack={() => setCurrentView('member-profile')}
              contentOnly={true}
            />
          </section>
        )}
      </main>

      {/* ── Scholar Profile Dialog ────────────────────────────────────────────── */}
      <Dialog open={showScholarProfile} onOpenChange={setShowScholarProfile}>
        <DialogContent className="max-w-[95vw] sm:max-w-[680px] max-h-[90vh] flex flex-col overflow-hidden" hideCloseButton>
          <DialogHeader>
            <DialogTitle className="text-[#7A1E1E] text-[18px] font-bold">Scholar Profile</DialogTitle>
            <DialogDescription className="text-[#6C757D] text-[13px]">Complete scholar information</DialogDescription>
          </DialogHeader>
          
          <ScrollArea className="flex-1 overflow-y-auto pr-3">
            {scholarProfileLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="text-center">
                  <div className="inline-block animate-spin h-8 w-8 border-4 border-[#7A1E1E] border-t-transparent rounded-full mb-3"></div>
                  <p className="text-[#6C757D]">Loading scholar profile...</p>
                </div>
              </div>
            ) : selectedScholar ? (
              <div className="space-y-6 pb-4">
                <div className="flex items-center gap-4 pb-4 border-b border-[#E0E0E0]">
                  <div className="w-28 h-28 rounded-lg bg-[#7A1E1E]/10 border-2 border-[#7A1E1E]/30 flex items-center justify-center flex-shrink-0 overflow-hidden">
                    {getScholarPhotoSrc(selectedScholar) ? (
                      <img src={getScholarPhotoSrc(selectedScholar)} alt={selectedScholar.name || 'Scholar'} className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-12 h-12 text-[#7A1E1E]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[#1A1A1A] text-[18px] font-bold truncate">{selectedScholar.name || '—'}</h3>
                    <p className="text-[#6C757D] text-[13px] mt-0.5">{selectedScholar.studentId || '—'}</p>
                  </div>
                  <Badge className="text-white text-[12px]" style={{ backgroundColor: getTalentGroupColor(selectedScholar.talentGroup || '') }}>
                    {getTalentGroupName(selectedScholar.talentGroup || '')}
                  </Badge>
                  <Button
                    variant="outline"
                    size="icon"
                    className="border-transparent text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white"
                    onClick={() => setShowScholarProfile(false)}
                    aria-label="Close"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-6">
                  <div className="space-y-6">
                    <Section title="Personal Information">
                      <Field label="Full Name" value={selectedScholar.name} />
                      <Field label="Gender" value={selectedScholar.gender} />
                      <Field label="Birthdate" value={selectedScholar.birthdate ? formatProfileDate(selectedScholar.birthdate) : null} />
                      <Field label="Age" value={getAgeFromBirthdate(selectedScholar.birthdate) !== null ? `${getAgeFromBirthdate(selectedScholar.birthdate)} years old` : null} />
                      <Field label="Date Joined" value={scholarConnections.traineeProfile?.date_joined ? formatProfileDate(scholarConnections.traineeProfile.date_joined) : null} />
                      <Field label="Address" value={selectedScholar.address} />
                    </Section>

                    <Section title="Contact Information">
                      <Field label="Phone Number" value={selectedScholar.phone} />
                      <Field label="Email Address" value={selectedScholar.email} />
                    </Section>

                    <Section title="In Case of Emergency">
                      <Field label="Parent / Guardian Name" value={selectedScholar.emergencyContactName ?? selectedScholar.guardianName ?? selectedScholar.emergencyContact} />
                      <Field label="Relationship" value={selectedScholar.emergencyContactRelationship} />
                      <Field label="Contact Number" value={selectedScholar.emergencyContactPhone ?? selectedScholar.guardianContact ?? selectedScholar.emergencyPhone} />
                    </Section>
                  </div>

                  <div className="space-y-6">
                    <Section title="Academic Information">
                      <Field label="Student ID" value={selectedScholar.studentId} />
                      <Field label="Year Level" value={selectedScholar.yearLevel} />
                      <Field label="Course / Strand" value={selectedScholar.course} />
                      <Field label="Department / School" value={selectedScholar.department} />
                    </Section>

                    {selectedScholar.talentGroup === 'marching-band' && (
                      <Section title="Training Assignment">
                        <Field label="Assigned Instrument" value={selectedScholar.assignedInstrument ?? selectedScholar.assignedVoice ?? scholarConnections.traineeProfile?.instrument} />
                      </Section>
                    )}
                  </div>
                </div>

                {/* Connected Records */}
                <Section title="Connected Records">
                  {[
                    {
                      key: 'evaluations',
                      label: 'Final Evaluation',
                      items: scholarConnections.evaluations,
                      render: (evaluation: any) => ({
                        title: `Rating: ${evaluation.rating ?? 'N/A'}`,
                        detail: `${evaluation.adjectival_rating || 'No adjectival rating'} • ${formatDateLabel(evaluation.evaluation_date || evaluation.created_at)}`,
                      }),
                    },
                    {
                      key: 'renewals',
                      label: 'Scholarship Renewals',
                      items: scholarConnections.scholarshipRenewals,
                      render: (renewal: any) => ({
                        title: renewal.semester && renewal.year
                          ? formatTermLabel(String(renewal.semester), Number(renewal.year))
                          : 'Semester N/A',
                        detail: `Status: ${renewal.status || 'pending'} • Submitted: ${formatDateLabel(renewal.created_at)}`,
                      }),
                    },
                    {
                      key: 'engagements',
                      label: 'Completed Engagements',
                      items: scholarConnections.engagements,
                      render: (engagement: any) => ({
                        title: engagement.event_name || 'Untitled event',
                        detail: `${engagement.venue || 'Venue N/A'} • ${engagement.status || 'N/A'} • ${formatDateLabel(engagement.date)}`,
                      }),
                    },
                  ].map((group) => (
                    <div key={group.key} className="rounded-xl border border-[#F0E0E0] bg-white overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-3 bg-[#FBF7F7] border-b border-[#F0E0E0]">
                        <p className="text-[#7A1E1E] text-[14px] font-semibold">{group.label}</p>
                        <span className="min-w-[28px] text-center rounded-full bg-[#7A1E1E] px-2 py-0.5 text-[12px] font-bold text-white">
                          {group.items.length}
                        </span>
                      </div>
                      {group.items.length > 0 ? (
                        <ul className="divide-y divide-[#F0E0E0] max-h-48 overflow-y-auto">
                          {group.items.map((item: any, index: number) => {
                            const row = group.render(item);
                            return (
                              <li key={item.id ?? index} className="px-4 py-3">
                                <p className="text-[#1A1A1A] text-[14px] font-medium">{row.title}</p>
                                <p className="text-[#6C757D] text-[12px] mt-0.5">{row.detail}</p>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="px-4 py-3 text-[#6C757D] text-[13px]">No records yet.</p>
                      )}
                    </div>
                  ))}
                </Section>



              </div>
            ) : null}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* ── Event Details Dialog ──────────────────────────────────────────────── */}
      <Dialog open={showEventDetails} onOpenChange={setShowEventDetails}>
        <DialogContent className="max-w-[95vw] sm:max-w-2xl max-h-[90vh] overflow-y-auto border-[1.6px] border-[#E0E0E0] shadow-xl rounded-xl">
          <DialogHeader>
            <DialogTitle className="text-[#7A1E1E] text-[20px] font-bold">Event Participation Details</DialogTitle>
            <DialogDescription className="text-[#6C757D] text-[14px]">
              View scholars who attended this event
            </DialogDescription>
          </DialogHeader>
          
          {selectedEvent && (
            <div className="space-y-4">
              <div className="p-4 bg-[#F8F9FA] rounded-lg border border-[#E0E0E0]">
                <h3 className="text-[#1A1A1A] text-[16px] font-bold mb-2">{selectedEvent.eventName}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[14px]">
                  <div>
                    <Calendar className="w-4 h-4 text-[#6C757D]" aria-hidden="true" />
                    <span className="text-[#6C757D]">{selectedEvent.date}</span>
                  </div>
                  <div>
                    <MapPin className="w-4 h-4 text-[#6C757D]" aria-hidden="true" />
                    <span className="text-[#6C757D]">{selectedEvent.venue}</span>
                  </div>
                </div>
                {selectedEvent.description && (
                  <p className="text-[#6C757D] text-[14px] mt-2">{selectedEvent.description}</p>
                )}
              </div>

              <section aria-labelledby="attending-groups-heading">
                <h4 id="attending-groups-heading" className="text-[#7A1E1E] text-[14px] font-medium mb-3">Attending Talent Groups</h4>
                <div className="space-y-3">
                  {selectedEvent.groups.map((group: string) => {
                    const groupScholars = scholars.filter(s => s.talentGroup === group);
                    return (
                      <div key={group} className="p-3 bg-white rounded-lg border border-[#E0E0E0]">
                        <div className="flex items-center justify-between mb-2">
                          <Badge 
                            style={{ backgroundColor: getTalentGroupColor(group) }} 
                            className="text-white text-[16px] px-3 py-1"
                          >
                            {getTalentGroupName(group)}
                          </Badge>
                          <span className="text-[12px] text-[#6C757D]">
                            {groupScholars.length} scholars
                          </span>
                        </div>
                        <ScrollArea className="max-h-[150px]">
                          <ul className="space-y-1" aria-label={`${getTalentGroupName(group)} attending scholars`}>
                            {groupScholars.map(scholar => (
                              <li 
                                key={scholar.id}
                                className="flex items-center space-x-2 p-2 hover:bg-[#F8F9FA] rounded"
                              >
                                <CheckCircle className="w-3 h-3 text-[#00C950]" aria-hidden="true" />
                                <span className="text-[13px] text-[#1A1A1A]">{scholar.name}</span>
                              </li>
                            ))}
                          </ul>
                        </ScrollArea>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Attachment Preview Dialog ─────────────────────────────────────────── */}
      <Dialog
        open={Boolean(selectedEngagementRequest)}
        onOpenChange={(open) => {
          if (!open) setSelectedEngagementRequest(null);
        }}
      >
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
          {selectedEngagementRequest && (
            <>
              <DialogHeader className="pb-0">
                <DialogTitle className="text-[#7A1E1E] text-lg font-semibold break-words">
                  {selectedEngagementRequest.eventName}
                </DialogTitle>
                <DialogDescription className="text-sm text-[#6C757D]">
                  Full details of this engagement request
                </DialogDescription>
              </DialogHeader>

              <div className="py-3 border-b border-[#E0E0E0]">
                <p className="font-semibold text-[#3D3D3D] leading-tight capitalize">
                  {selectedEngagementRequest.eventType || 'Event'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 py-4">
                <div className="space-y-4">
                  <h3 className="text-[#7A1E1E] font-semibold text-sm border-b border-[#E0E0E0] pb-1">Event Information</h3>
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs text-[#9E9E9E]">Date</p>
                      <p className="text-sm text-[#3D3D3D]">{selectedEngagementRequest.date || 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9E9E9E]">Time</p>
                      <p className="text-sm text-[#3D3D3D]">
                        {selectedEngagementRequest.time
                          ? (selectedEngagementRequest.endTime
                            ? `${selectedEngagementRequest.time} – ${selectedEngagementRequest.endTime}`
                            : selectedEngagementRequest.time)
                          : 'N/A'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9E9E9E]">Venue</p>
                      <p className="text-sm text-[#3D3D3D] break-words">{selectedEngagementRequest.venue || 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9E9E9E]">Description</p>
                      <p className="text-sm text-[#3D3D3D] leading-relaxed break-words whitespace-pre-line">
                        {stripAttireLine(selectedEngagementRequest.description) || '—'}
                      </p>
                    </div>
                    {selectedEngagementRequest.groups?.length > 0 && (
                      <div>
                        <p className="text-xs text-[#9E9E9E] mb-1">Talent groups</p>
                        <div className="flex flex-wrap gap-1">
                          {selectedEngagementRequest.groups.map((group: string) => (
                            <Badge
                              key={group}
                              className="text-white text-[11px]"
                              style={{ backgroundColor: getTalentGroupColor(group) }}
                            >
                              {getTalentGroupName(group)}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="text-[#7A1E1E] font-semibold text-sm border-b border-[#E0E0E0] pb-1">Organizer Information</h3>
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs text-[#9E9E9E]">Requested by</p>
                      <p className="text-sm text-[#3D3D3D] break-words">
                        {selectedEngagementRequest.requestedBy || 'Unknown'}
                        {selectedEngagementRequest.organization ? ` (${selectedEngagementRequest.organization})` : ''}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9E9E9E]">Organization Name</p>
                      <p className="text-sm text-[#3D3D3D] break-words">{selectedEngagementRequest.organization || 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9E9E9E]">Contact Person</p>
                      <p className="text-sm text-[#3D3D3D] break-words">{selectedEngagementRequest.contactPerson || 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9E9E9E]">Contact Email</p>
                      <p className="text-sm text-[#3D3D3D] break-all">{selectedEngagementRequest.contactEmail || 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9E9E9E]">Contact Phone</p>
                      <p className="text-sm text-[#3D3D3D] break-words">{selectedEngagementRequest.contactPhone || 'N/A'}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-[#E0E0E0] pt-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[#7A1E1E] font-semibold text-sm">Attendance (view only)</h3>
                  <Badge variant="outline" className="shrink-0">
                    {selectedEngagementRequest.status === 'completed' ? 'Completed' : 'Not yet marked completed'}
                  </Badge>
                </div>
                {engagementAttendanceLoading ? (
                  <p className="text-sm text-[#6C757D]">Loading attendance...</p>
                ) : engagementAttendance.length === 0 ? (
                  <p className="text-sm text-[#9E9E9E]">No attendance recorded yet.</p>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <Badge className="bg-green-600">Present: {engagementAttendance.filter(r => r.status === 'present').length}</Badge>
                      <Badge className="bg-red-600">Absent: {engagementAttendance.filter(r => r.status === 'absent').length}</Badge>
                      <Badge className="bg-amber-500">Excused: {engagementAttendance.filter(r => r.status === 'excused').length}</Badge>
                    </div>
                    <ul className="space-y-1 max-h-[180px] overflow-y-auto text-sm">
                      {engagementAttendance.map((row) => (
                        <li key={row.id} className="flex justify-between gap-2 px-3 py-2 border border-[#E0E0E0] rounded-lg bg-white">
                          <span className="truncate">{row.user?.name ?? `Scholar #${row.user_id}`}</span>
                          <span className="capitalize text-[#6C757D] shrink-0">{row.status}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>

              <div className="space-y-3 border-t border-[#E0E0E0] pt-4">
                <h3 className="text-[#7A1E1E] font-semibold text-sm">Attachments</h3>
                {(selectedEngagementRequest.attachmentList ?? []).length > 0 ? (
                  <div className="space-y-2">
                    {selectedEngagementRequest.attachmentList.map((att: { name: string; index: number }) => (
                      <ExpandableEngagementAttachment
                        key={`${selectedEngagementRequest.id}-${att.index}`}
                        engagementId={selectedEngagementRequest.attachmentEngagementId}
                        attachmentIndex={att.index}
                        name={att.name}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[#9E9E9E]">No attachments uploaded.</p>
                )}
              </div>

              <DialogFooter className="pt-2">
                <Button
                  variant="outline"
                  className="border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white"
                  onClick={() => setSelectedEngagementRequest(null)}
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={showAttachmentPreview} onOpenChange={setShowAttachmentPreview}>
        <DialogContent className="max-w-[95vw] sm:max-w-7xl h-[90vh] flex flex-col p-0 border-[1.6px] border-[#E0E0E0] shadow-xl rounded-xl overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-[#E0E0E0]">
            <DialogTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#7A1E1E]" aria-hidden="true" />
              Document Preview
            </DialogTitle>
            <DialogDescription>
              {selectedAttachment?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-hidden">
            {selectedAttachment && (
              <div className="h-full bg-[#F8F9FA] flex items-center justify-center">
                {selectedAttachment.type === 'pdf' ? (
                  <div className="w-full h-full bg-white p-8 overflow-auto">
                    <div className="max-w-5xl mx-auto space-y-4">
                      <div className="border-2 border-dashed border-[#E0E0E0] rounded-lg p-12 text-center">
                        <FileText className="w-16 h-16 mx-auto mb-4 text-[#7A1E1E]" aria-hidden="true" />
                        <h3 className="text-lg font-medium mb-2">PDF Document</h3>
                        <p className="text-sm text-[#6C757D] mb-4">{selectedAttachment.name}</p>
                        {attachmentPreviewUrl ? (
                          <iframe
                            src={attachmentPreviewUrl}
                            title={selectedAttachment.name}
                            className="w-full h-[62vh] border border-[#E0E0E0] rounded-lg"
                          />
                        ) : (
                          <p className="text-xs text-[#6C757D] mb-6">
                            {isAttachmentPreviewLoading ? 'Loading event attachment...' : 'The event attachment could not be previewed.'}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center p-8">
                    <FileText className="w-16 h-16 mx-auto mb-4 text-[#7A1E1E]" aria-hidden="true" />
                    <h3 className="text-lg font-medium mb-2">Document Preview</h3>
                    <p className="text-sm text-[#6C757D]">{selectedAttachment.name}</p>
                    <p className="text-xs text-[#6C757D] mt-4">
                      {isAttachmentPreviewLoading
                        ? 'Loading event attachment...'
                        : 'Use Download to save the authorized file.'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="px-6 py-4 border-t border-[#E0E0E0] flex justify-end items-center shrink-0">
            <Button
              onClick={() => {
                if (attachmentPreviewUrl && selectedAttachment) {
                  const link = window.document.createElement('a');
                  link.href = attachmentPreviewUrl;
                  link.download = selectedAttachment.name || 'event-attachment';
                  window.document.body.appendChild(link);
                  link.click();
                  window.document.body.removeChild(link);
                  toast.success(`Downloaded ${selectedAttachment.name}.`);
                  return;
                }
                toast.info('The event attachment is not available to download.');
              }}
              className="border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F1F5F9] hover:border-[#94A3B8] min-h-[44px] rounded-[10px]"
              aria-label={`Download ${selectedAttachment?.name}`}
            >
              <Download className="w-4 h-4 sm:mr-2" aria-hidden="true" /><span className="hidden sm:inline">Download</span>            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Logout Confirmation Dialog ────────────────────────────────────────── */}
      <Dialog open={showLogoutConfirmation} onOpenChange={setShowLogoutConfirmation}>
        <DialogContent className="max-w-[95vw] sm:max-w-md border-[1.6px] border-[#E0E0E0] shadow-xl rounded-xl">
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
