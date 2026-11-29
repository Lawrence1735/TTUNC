import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Label } from './ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { DashboardTopBar } from './DashboardTopBar';
import { toast } from 'sonner';
import { 
  User as UserIcon, 
  LogOut, 
  Package, 
  Calendar,
  GraduationCap,
  Award,
  Lock
} from './ui/icons';
import type { User, InventoryItem, Evaluation } from '../App';
import { getTalentGroupName } from './ui/unc-colors';
import { 
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from './ui/dropdown-menu';
// ── Accessibility components (WCAG 2.1 AA / ISO 9241 / ISO 25010) ──────────────
import { SkipToContent } from './accessibility';
import { isTrainingActiveStatus } from '../utils/status';
import { getAdminLikeRoleLabel, isAdminLikeRole } from '../constants/roles';
import {
  PH_REGIONS,
  PH_PROVINCES_BY_REGION,
  PH_CITIES_BY_PROVINCE,
  PH_BARANGAYS_BY_CITY,
} from './PhilippineAddressData';
import { COUNTRY_CODES } from '../constants/phoneCountryCodes';
import {
  calculateAgeFromBirthdate,
  formatProfileDate,
  toProfileDateInputValue,
} from '../utils/profileDates';

interface MemberProfileDashboardProps {
  user: User;
  onLogout: () => void;
  inventory: InventoryItem[];
  onRequestInventoryReturn?: (itemId: string) => Promise<void> | void;
  onCancelInventoryReturn?: (itemId: string) => Promise<void> | void;
  evaluations: Evaluation[];
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  onNavigate?: (view: 'scholar' | 'member-profile' | 'training' | 'engagement' | 'scholarship' | 'settings', tab?: 'account' | 'security' | 'administration' | 'logout') => void;
  onUpdateProfile?: (updatedUser: Partial<User>) => Promise<void> | void;
}

const RELATIONSHIP_OPTIONS = [
  'Mother',
  'Father',
  'Aunt',
  'Uncle',
  'Sibling',
  'Grandparent',
  'Spouse',
];
const DEPARTMENTS = [
  { value: 'cea', label: 'College of Engineering and Architecture (CEA)' },
  { value: 'sba', label: 'School of Business and Accountancy (SBA)' },
  { value: 'scis', label: 'School of Computer and Information Sciences (SCIS)' },
  { value: 'sted', label: 'School of Teacher Education (STEd)' },
  { value: 'ssns', label: 'School of Social and Natural Sciences (SSNS)' },
  { value: 'ccje', label: 'College of Criminal Justice Education (CCJE)' },
  { value: 'shs', label: 'Senior High School (SHS)' },
];

const COURSES: Record<string, string[]> = {
  cea: ['Bachelor of Science in Architecture (BSA)', 'Bachelor of Science in Civil Engineering (BSCE)', 'Bachelor of Science in Computer Engineering (BSCpE)', 'Bachelor of Science in Electrical Engineering (BSEE)', 'Bachelor of Science in Electronics Engineering (BSECE)', 'Bachelor of Science in Mechanical Engineering (BSME)'],
  sba: ['Bachelor of Science in Accountancy (BSA)', 'Bachelor of Science in Management Accounting (BSMA)', 'Bachelor of Science in Business Administration - Human Resource Management (BSBA-HRM)', 'Bachelor of Science in Business Administration - Marketing Management (BSBA-MM)', 'Bachelor of Science in Business Administration - Financial Management (BSBA-FM)', 'Bachelor of Science in Business Administration - Operations Management (BSBA-OM)', 'Bachelor of Science in Hospitality Management (BSHM)', 'Bachelor of Science in Tourism Management (BSTM)'],
  scis: ['Bachelor of Science in Computer Science (BSCS)', 'Bachelor of Science in Information Technology (BSIT)', 'Bachelor of Library and Information Science (BLIS)', 'Associate in Computer Technology (ACT)'],
  sted: ['Bachelor of Elementary Education (BEEd)', 'Bachelor of Early Childhood Education (BECEd)', 'Bachelor of Secondary Education - English (BSEd-English)', 'Bachelor of Secondary Education - Filipino (BSEd-Filipino)', 'Bachelor of Secondary Education - Mathematics (BSEd-Mathematics)', 'Bachelor of Secondary Education - Science (BSEd-Science)'],
  ssns: ['Bachelor of Arts in Political Science (BAPS)', 'Bachelor of Arts in Psychology (BAPsy)', 'Bachelor of Science in Biology (BSBio)'],
  ccje: ['Bachelor of Science in Criminology (BSCrim)'],
  shs: ['Academic Track - STEM Engineering', 'Academic Track - STEM Sciences', 'Academic Track - ABM (Accountancy, Business, and Management)', 'Academic Track - HUMSS (Humanities and Social Sciences)', 'Academic Track - GAS (General Academic Strand)', 'TVL Track - ICT Strand (Information and Communications Technology)', 'TVL Track - HE Strand (Home Economics)'],
};

const getMaxBirthdate = (): string => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 15);
  return toProfileDateInputValue(d);
};

const parseEmergencyName = (value?: string) => {
  const raw = String(value || '').trim();
  if (!raw) return { last: '', first: '', middle: '' };

  const commaParts = raw.split(',').map((part) => part.trim()).filter(Boolean);
  if (commaParts.length >= 2) {
    const [first = '', middle = ''] = commaParts[1].split(/\s+/);
    return { last: commaParts[0] || '', first, middle };
  }

  const parts = raw.split(/\s+/).filter(Boolean);
  return {
    first: parts[0] || '',
    middle: parts.length > 2 ? parts.slice(1, -1).join(' ') : '',
    last: parts.length > 1 ? parts[parts.length - 1] : '',
  };
};

const phoneCodeMatchers = COUNTRY_CODES
  .map((item) => ({
    ...item,
    compact: item.value.replace(/-/g, ''),
  }))
  .sort((a, b) => b.compact.length - a.compact.length);

const splitPhone = (value?: string) => {
  const raw = String(value || '').trim();
  if (!raw) return { cc: '+63', local: '' };

  if (raw.startsWith('+')) {
    const matched = phoneCodeMatchers.find((item) => raw.startsWith(item.value) || raw.startsWith(item.compact));
    if (matched) {
      const remainder = raw.startsWith(matched.value)
        ? raw.slice(matched.value.length)
        : raw.slice(matched.compact.length);
      return { cc: matched.value, local: remainder.replace(/[^\d]/g, '') };
    }
  }

  if (raw.startsWith('0')) return { cc: '+63', local: raw.slice(1).replace(/[^\d]/g, '') };
  return { cc: '+63', local: raw.replace(/[^\d]/g, '') };
};

const extractDigits = (value?: string) => String(value || '').replace(/\D/g, '');

const formatLocalPhone = (digits: string, countryCode: string) => {
  const clean = extractDigits(digits);
  if (countryCode === '+63') {
    const d = clean.slice(0, 10);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
    return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6, 10)}`;
  }

  const d = clean.slice(0, 15);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length <= 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6, 10)}-${d.slice(10)}`;
};

const getPhoneRule = (countryCode: string) => {
  const label = COUNTRY_CODES.find((item) => item.value === countryCode)?.label || countryCode;
  if (countryCode === '+63') {
    return {
      label,
      hint: 'PH (+63): must start with 9, exactly 10 digits, typed as 9XX-XXX-XXXX.',
      min: 10,
      max: 10,
      startsWith: '9',
    };
  }

  if (countryCode.startsWith('+1')) {
    return {
      label,
      hint: `${label}: NANP format, 10 digits, typed as XXX-XXX-XXXX.`,
      min: 10,
      max: 10,
      startsWith: undefined,
    };
  }

  return {
    label,
    hint: `${label}: international format, 6 to 15 digits.`,
    min: 6,
    max: 15,
    startsWith: undefined,
  };
};

const validateLocalPhone = (localValue: string, countryCode: string) => {
  const digits = extractDigits(localValue);
  const rule = getPhoneRule(countryCode);

  if (!digits) return { valid: true, digits, message: '' };
  if (digits.length < rule.min || digits.length > rule.max) {
    return { valid: false, digits, message: rule.hint };
  }
  if (rule.startsWith && !digits.startsWith(rule.startsWith)) {
    return { valid: false, digits, message: rule.hint };
  }

  return { valid: true, digits, message: '' };
};

const composeAddress = (street?: string, barangay?: string, city?: string, province?: string, region?: string): string => {
  return [street, barangay, city, province, region].map((part) => String(part || '').trim()).filter(Boolean).join(', ');
};

const parseAddress = (value?: string) => {
  const parts = String(value || '').split(',').map((part) => part.trim()).filter(Boolean);
  return {
    street: parts[0] || '',
    barangay: parts[1] || '',
    city: parts[2] || '',
    province: parts[3] || '',
    region: parts[4] || '',
  };
};

type ProfileDraft = Partial<User> & {
  emergencyLastName?: string;
  emergencyFirstName?: string;
  emergencyMiddleName?: string;
  phoneCountryCode?: string;
  phoneLocal?: string;
  emergencyPhoneCountryCode?: string;
  emergencyPhoneLocal?: string;
  residingStreet?: string;
  residingBarangay?: string;
  residingCity?: string;
  residingProvince?: string;
  residingRegion?: string;
  photoFile?: File | null;
  photoPreview?: string;
};

export function MemberProfileDashboard({ 
  user, 
  onLogout, 
  inventory,
  onRequestInventoryReturn,
  onCancelInventoryReturn,
  evaluations: _evaluations,
  unreadNotifications = 0,
  onNotificationsClick,
  onNavigate,
  onUpdateProfile
}: MemberProfileDashboardProps) {
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [submittingReturnId, setSubmittingReturnId] = useState<string | null>(null);
  const [profileDraft, setProfileDraft] = useState<ProfileDraft>({});
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});

  const getDisplayName = (profile: Partial<User>) => {
    const first = String(profile.firstName || '').trim();
    const middle = String(profile.middleName || '').trim();
    const last = String(profile.lastName || '').trim();
    if (last || first || middle) {
      return `${last}${last ? ', ' : ''}${first}${middle ? ` ${middle}` : ''}`.trim();
    }
    return String(profile.name || '').trim();
  };

  const buildDraftFromUser = (source: User): ProfileDraft => {
    const emergency = parseEmergencyName(source.emergencyContactName);
    const phone = splitPhone(source.phone);
    const emergencyPhone = splitPhone(source.emergencyContactPhone);
    const residing = parseAddress(source.residingAddress);
    const permanent = parseAddress(source.address);
    const normalizedBirthdate = toProfileDateInputValue(source.birthdate || source.dateOfBirth);

    return {
      name: source.name,
      firstName: source.firstName || '',
      middleName: source.middleName || '',
      lastName: source.lastName || '',
      birthdate: normalizedBirthdate,
      age: calculateAgeFromBirthdate(normalizedBirthdate)?.toString() || '',
      gender: source.gender || '',
      phone: source.phone || '',
      phoneCountryCode: phone.cc,
      phoneLocal: formatLocalPhone(phone.local, phone.cc),
      address: source.address || '',
      permanentStreet: source.permanentStreet || permanent.street,
      permanentBarangay: source.permanentBarangay || permanent.barangay,
      permanentCity: source.permanentCity || permanent.city,
      permanentProvince: source.permanentProvince || permanent.province,
      permanentRegion: source.permanentRegion || permanent.region,
      residingAddress: source.residingAddress || '',
      residingStreet: residing.street,
      residingBarangay: residing.barangay,
      residingCity: residing.city,
      residingProvince: residing.province,
      residingRegion: residing.region,
      course: source.course || '',
      yearLevel: source.yearLevel || '',
      department: source.department || '',
      emergencyContactName: source.emergencyContactName || '',
      emergencyLastName: emergency.last,
      emergencyFirstName: emergency.first,
      emergencyMiddleName: emergency.middle,
      emergencyContactRelationship: source.emergencyContactRelationship || '',
      emergencyContactPhone: source.emergencyContactPhone || '',
      emergencyPhoneCountryCode: emergencyPhone.cc,
      emergencyPhoneLocal: formatLocalPhone(emergencyPhone.local, emergencyPhone.cc),
      photoFile: null,
      photoPreview: '',
    };
  };

  useEffect(() => {
    setProfileDraft(buildDraftFromUser(user));
  }, [user]);

  const currentProfile: User = {
    ...user,
    ...profileDraft,
  } as User;

  const backendBaseUrl = String(import.meta.env.VITE_API_URL || 'http://localhost:8000')
    .replace(/\/+$/, '')
    .replace(/\/api\/v1$/i, '');
  const rawProfilePhoto = String(
    (profileDraft as any).photoPreview
    || (user as any).profilePhotoUrl
    || (user as any).profile_photo_url
    || (user as any).photo
    || (user as any).photo_url
    || (user as any).profilePhotoPath
    || (user as any).profile_photo_path
    || (user as any).photo_path
    || ''
  ).trim();
  const resolvedProfilePhoto = rawProfilePhoto
    ? (/^https?:\/\//i.test(rawProfilePhoto)
      ? rawProfilePhoto
      : rawProfilePhoto.startsWith('/')
        ? `${backendBaseUrl}${rawProfilePhoto}`
        : `${backendBaseUrl}/storage/${rawProfilePhoto.replace(/^\/+/, '')}`)
    : '';


  // Assigned items data - categorized based on talent group using REAL inventory data
  const isMarchingBand = user.talentGroup === 'marching-band';
  const isDanceClub = user.talentGroup === 'dance-club';
  const isMajorettes = user.talentGroup === 'majorettes';

  // Scholars should see all items linked to their account, even if legacy rows have non-standard status values.
  const myInventory = inventory.filter((item) => {
    const itemUserId = String(item.userId || '').trim();
    const currentUserId = String(user.id || '').trim();
    if (!itemUserId || !currentUserId) return false;
    return itemUserId === currentUserId;
  });

  // Assigned items by type
  const assignedInstruments = myInventory.filter(item => item.type === 'instrument');
  const assignedInstrument = assignedInstruments
    .slice()
    .sort((a, b) => {
      const aTime = a.assignedDate ? new Date(a.assignedDate).getTime() : 0;
      const bTime = b.assignedDate ? new Date(b.assignedDate).getTime() : 0;
      return bTime - aTime;
    })[0] ?? null;
  const assignedUniforms = myInventory.filter(item => item.type === 'uniform');
  const assignedAccessories = isMajorettes
    ? myInventory.filter(item => item.type === 'accessory')
    : [];

  const getConditionColor = (condition: string) => {
    switch (condition) {
      case 'excellent': return 'text-green-600';
      case 'good': return 'text-blue-600';
      case 'fair': return 'text-yellow-600';
      case 'needs_repair': return 'text-red-600';
      default: return 'text-gray-600';
    }
  };

  const permanentAddressDisplay = composeAddress(currentProfile.permanentStreet, currentProfile.permanentBarangay, currentProfile.permanentCity, currentProfile.permanentProvince, currentProfile.permanentRegion) || currentProfile.address || 'Not provided';
  const residingAddressDisplay = currentProfile.residingAddress || 'Not provided';
  const selectedDepartment = String(profileDraft.department || '').trim();
  const dateJoinedDisplay = formatProfileDate(
    currentProfile.dateJoined
      || (user as any)._rawTrainee?.date_joined
      || (user as any)._rawTrainee?.dateJoined,
  );
  const becameScholarDisplay = formatProfileDate(
    currentProfile.becameScholarAt
      || (user as any)._rawTrainee?.became_scholar_at
      || (user as any)._rawTrainee?.becameScholarAt,
  );
  const availableCourses = selectedDepartment ? (COURSES[selectedDepartment] || []) : [];
  const permanentProvinceOptions = PH_PROVINCES_BY_REGION[String(profileDraft.permanentRegion || '')] || [];
  const permanentCityOptions = PH_CITIES_BY_PROVINCE[String(profileDraft.permanentProvince || '')] || [];
  const permanentBarangayOptions = PH_BARANGAYS_BY_CITY[String(profileDraft.permanentCity || '')] || [];
  const residingProvinceOptions = PH_PROVINCES_BY_REGION[String(profileDraft.residingRegion || '')] || [];
  const residingCityOptions = PH_CITIES_BY_PROVINCE[String(profileDraft.residingProvince || '')] || [];
  const residingBarangayOptions = PH_BARANGAYS_BY_CITY[String(profileDraft.residingCity || '')] || [];
  const hasResidingAddress = Boolean(String(currentProfile.residingAddress || '').trim());
  const selectedPhoneCode = String(profileDraft.phoneCountryCode || '+63');
  const selectedEmergencyPhoneCode = String(profileDraft.emergencyPhoneCountryCode || '+63');
  const nativeSelectClass = 'mt-2 w-full h-12 rounded-lg border border-[#D1D5DC] bg-white px-4 pr-10 text-sm leading-6 appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 12 12\'%3E%3Cpath fill=\'%23475569\' d=\'M2 4.25 6 8.25 10 4.25\'/%3E%3C/svg%3E")] bg-no-repeat bg-[right_0.75rem_center]';
  const nativeInputClass = 'mt-2 w-full h-12 rounded-lg border border-[#D1D5DC] bg-white px-4 text-sm';
  const phoneCodeSelectClass = 'h-12 rounded-lg border border-[#D1D5DC] bg-white px-4 pr-8 text-sm leading-6 w-full appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'12\' viewBox=\'0 0 12 12\'%3E%3Cpath fill=\'%23475569\' d=\'M2 4.25 6 8.25 10 4.25\'/%3E%3C/svg%3E")] bg-no-repeat bg-[right_0.5rem_center]';
  const editableTextInputClass = 'mt-2 w-full h-12 rounded-lg border border-[#D1D5DC] bg-white px-4 text-sm';
  const readOnlyFieldClass = 'mt-2 w-full h-12 rounded-lg border border-[#E5E7EB] bg-[#FAFAFB] px-4 text-sm text-[#374151] flex items-center';
  const isSystemMetaDescription = (value?: string): boolean =>
    String(value || '').trim().startsWith('TTUNC_UNIFORM_META::');
  const getVisibleDescription = (value?: string): string => {
    const raw = String(value || '').trim();
    if (!raw || isSystemMetaDescription(raw)) return '';
    return raw;
  };

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#f4f4f5_0%,#f8fafc_42%,#f1f5f9_100%)]">
      {/* Skip to main content — WCAG 2.4.1 */}
      <SkipToContent />

      {/* Header */}
      <div className="sticky top-0 z-50">
      <DashboardTopBar
        subtitle={isAdminLikeRole(user.role) ? (user.role === "ssfgo" ? "SSFGO Dashboard" : "Cultural Arts Head Dashboard")
          : user.role === "director"
            ? "Director Dashboard"
            : user.role === "trainee" || isTrainingActiveStatus(user.trainingStatus)
              ? "Trainee Dashboard"
              : user.role === "student"
                ? "Student Dashboard"
                : "Scholar Dashboard"}
        userName={currentProfile.name}
        userRoleLabel={user.talentGroup
          ? getTalentGroupName(user.talentGroup)
          : isAdminLikeRole(user.role)
            ? getAdminLikeRoleLabel(user.role)
            : user.role === 'director'
              ? 'Director'
              : user.role === 'scholar'
                ? 'Scholar'
                : user.role === 'trainee' || isTrainingActiveStatus(user.trainingStatus)
                  ? 'Trainee'
                  : 'Student'}
        unreadNotifications={unreadNotifications}
        onNotificationsClick={onNotificationsClick}
        menuContent={(
          <>
            <DropdownMenuLabel>My Account</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onNavigate?.('settings', 'account')}>
              <UserIcon className="w-4 h-4 mr-2" aria-hidden="true" />Account Settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onNavigate?.('settings', 'security')}>
              <Lock className="w-4 h-4 mr-2" aria-hidden="true" />Security
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setShowLogoutConfirmation(true)} variant="destructive">
              <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />Logout
            </DropdownMenuItem>
          </>
        )}
      />

      {/* Dashboard Navigation */}
      {onNavigate && (
        <nav className="bg-white border-b border-[#E2E8F0]" aria-label="Dashboard sections">
          <div className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px]">
            <div className="flex gap-0 overflow-x-auto" role="tablist" aria-label="Dashboard views">
              {([
                { key: 'member-profile', label: 'Member Profile', active: true,  cb: undefined,                        Icon: UserIcon },
                { key: 'training',       label: 'Training',       active: false, cb: () => onNavigate?.('training'), Icon: GraduationCap },
                { key: 'engagement',     label: 'Engagement',     active: false, cb: () => onNavigate('engagement'),   Icon: Calendar },
                { key: 'scholarship',    label: 'Scholarship',    active: false, cb: () => onNavigate('scholarship'),  Icon: Award },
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

      <main id="main-content" className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px] py-8 space-y-6">
        {/* Member Header */}
        <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_10px_35px_rgba(15,23,42,0.08)]">
          <div className="px-5 py-6 sm:px-7 bg-[linear-gradient(180deg,#ffffff_0%,#fafbff_100%)]">
            <div className="flex flex-col sm:flex-row gap-6 items-start">
              {/* Profile Picture Section */}
              <div className="flex-shrink-0">
                <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#7A1E1E] to-[#5a1515] flex items-center justify-center overflow-hidden border-4 border-[#E2E8F0] shadow-md">
                  {resolvedProfilePhoto ? (
                    <img src={resolvedProfilePhoto} alt={getDisplayName(currentProfile) || currentProfile.name} className="w-full h-full object-cover" />
                  ) : (
                    <svg className="w-12 h-12 text-white" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                    </svg>
                  )}
                </div>
              </div>
              
              {/* Profile Info Section */}
              <div className="flex-1 min-w-0">
                <h2 className="text-[18px] leading-tight font-semibold text-[#111827]">{getDisplayName(currentProfile) || currentProfile.name}</h2>
                <p className="text-[14px] text-[#6B7280] mt-1">Student ID: {currentProfile.studentId || '—'}</p>
              </div>
            </div>
          </div>


          {/* Personal Information */}
          <div id="personal-information" className="border-t border-[#EEF2F7]">
            <CardHeader className="border-b border-[#EEF2F7] bg-[#FCFCFD]">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="text-[#7A1E1E] flex items-center text-xl">
                    <UserIcon className="w-5 h-5 mr-2 shrink-0" />
                    Personal Information
                  </CardTitle>
                  <CardDescription className="text-[#6B7280]">Manage your profile information</CardDescription>
                </div>
                {!isEditingProfile ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px] rounded-lg border-[#D1D5DB] hover:border-[#7A1E1E] hover:text-[#7A1E1E]"
                    onClick={() => {
                      setProfileErrors({});
                      setIsEditingProfile(true);
                    }}
                  >
                    Edit Details
                  </Button>
                ) : (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-[44px] rounded-lg border-[#D1D5DB]"
                      onClick={() => {
                        setProfileDraft(buildDraftFromUser(user));
                        setProfileErrors({});
                        setIsEditingProfile(false);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      className="min-h-[44px] rounded-lg bg-[#7A1E1E] hover:bg-[#651717] text-white"
                      disabled={isSavingProfile}
                      onClick={async () => {
                        const nextErrors: Record<string, string> = {};
                        const birthdate = String(profileDraft.birthdate || '').trim();
                        const birthAge = calculateAgeFromBirthdate(birthdate);
                        const phoneLocal = String(profileDraft.phoneLocal || '').trim();
                        const emergencyPhoneLocal = String(profileDraft.emergencyPhoneLocal || '').trim();
                        const phoneValidation = validateLocalPhone(phoneLocal, selectedPhoneCode);
                        const emergencyPhoneValidation = validateLocalPhone(emergencyPhoneLocal, selectedEmergencyPhoneCode);

                        if (birthdate && (birthAge === null || birthAge < 15)) nextErrors.birthdate = 'Age must be at least 15 years old.';
                        if (!phoneValidation.valid) nextErrors.phone = phoneValidation.message;
                        if (!emergencyPhoneValidation.valid) nextErrors.emergencyPhone = emergencyPhoneValidation.message;
                        if (String(profileDraft.department || '').trim() && availableCourses.length > 0 && !availableCourses.includes(String(profileDraft.course || '').trim())) {
                          nextErrors.course = 'Please select a valid course/strand from the list.';
                        }

                        if (Object.keys(nextErrors).length > 0) {
                          setProfileErrors(nextErrors);
                          toast.error('Please fix highlighted fields before saving.');
                          return;
                        }

                        try {
                          setIsSavingProfile(true);
                          setProfileErrors({});
                          const first = String(profileDraft.firstName || '').trim();
                          const middle = String(profileDraft.middleName || '').trim();
                          const last = String(profileDraft.lastName || '').trim();
                          const composedName = `${last}${last ? ', ' : ''}${first}${middle ? ` ${middle}` : ''}`.trim();
                          const emergencyFirst = String(profileDraft.emergencyFirstName || '').trim();
                          const emergencyMiddle = String(profileDraft.emergencyMiddleName || '').trim();
                          const emergencyLast = String(profileDraft.emergencyLastName || '').trim();
                          const emergencyName = `${emergencyLast}${emergencyLast ? ', ' : ''}${emergencyFirst}${emergencyMiddle ? ` ${emergencyMiddle}` : ''}`.trim();
                          const permanentAddress = composeAddress(
                            String(profileDraft.permanentStreet || '').trim(),
                            String(profileDraft.permanentBarangay || '').trim(),
                            String(profileDraft.permanentCity || '').trim(),
                            String(profileDraft.permanentProvince || '').trim(),
                            String(profileDraft.permanentRegion || '').trim(),
                          );
                          const residingAddress = composeAddress(
                            String(profileDraft.residingStreet || '').trim(),
                            String(profileDraft.residingBarangay || '').trim(),
                            String(profileDraft.residingCity || '').trim(),
                            String(profileDraft.residingProvince || '').trim(),
                            String(profileDraft.residingRegion || '').trim(),
                          );

                          await onUpdateProfile?.({
                            name: composedName || String(profileDraft.name || '').trim(),
                            firstName: first,
                            middleName: middle,
                            lastName: last,
                            birthdate,
                            dateOfBirth: birthdate,
                            age: birthAge?.toString() || '',
                            gender: String(user.gender || profileDraft.gender || '').trim(),
                            phone: phoneValidation.digits ? `${selectedPhoneCode}${phoneValidation.digits}` : '',
                            address: permanentAddress,
                            permanentStreet: String(profileDraft.permanentStreet || '').trim(),
                            permanentBarangay: String(profileDraft.permanentBarangay || '').trim(),
                            permanentCity: String(profileDraft.permanentCity || '').trim(),
                            permanentProvince: String(profileDraft.permanentProvince || '').trim(),
                            permanentRegion: String(profileDraft.permanentRegion || '').trim(),
                            residingAddress,
                            course: String(profileDraft.course || '').trim(),
                            yearLevel: String(profileDraft.yearLevel || '').trim(),
                            department: String(profileDraft.department || '').trim(),
                            emergencyContactName: emergencyName,
                            emergencyContactRelationship: String(profileDraft.emergencyContactRelationship || '').trim(),
                            emergencyContactPhone: emergencyPhoneValidation.digits ? `${selectedEmergencyPhoneCode}${emergencyPhoneValidation.digits}` : '',
                            photoFile: profileDraft.photoFile || null,
                          } as Partial<User> & { photoFile?: File | null });
                          setIsEditingProfile(false);
                          toast.success('Profile details updated');
                        } catch {
                          // Error toast is handled by caller to avoid duplicate messages.
                        } finally {
                          setIsSavingProfile(false);
                        }
                      }}
                    >
                      {isSavingProfile ? 'Saving...' : 'Save'}
                    </Button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-6 space-y-7">

              <section className="space-y-4">
                {isEditingProfile && (
                  <div className="mb-6 pb-6 border-b border-[#EEF2F7]">
                    <Label className="text-[#111827] font-semibold block mb-3">Profile Picture</Label>
                    <div className="flex items-center gap-4">
                      <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#7A1E1E] to-[#5a1515] flex items-center justify-center overflow-hidden border-4 border-[#E2E8F0] shadow-md flex-shrink-0">
                        {profileDraft.photoFile || resolvedProfilePhoto ? (
                          <img 
                            src={profileDraft.photoFile ? URL.createObjectURL(profileDraft.photoFile) : resolvedProfilePhoto} 
                            alt="Profile preview" 
                            className="w-full h-full object-cover" 
                          />
                        ) : (
                          <svg className="w-12 h-12 text-white" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                          </svg>
                        )}
                      </div>
                      <div className="flex-1">
                        <input
                          id="photoUpload"
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setProfileDraft((prev) => ({ ...prev, photoFile: file }));
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="border-[#D1D5DB] hover:border-[#7A1E1E] hover:text-[#7A1E1E]"
                          onClick={() => document.getElementById('photoUpload')?.click()}
                        >
                          Choose Photo
                        </Button>
                        <p className="text-xs text-[#6B7280] mt-2">JPG, PNG, or WebP - Max 5MB</p>
                      </div>
                    </div>
                  </div>
                )}
                {isEditingProfile && (
                  <div className="grid md:grid-cols-3 gap-4">
                    <div>
                      <Label htmlFor="lastName" className="text-[#111827] font-semibold">Last Name</Label>
                      <input id="lastName" className={editableTextInputClass} value={String(profileDraft.lastName || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, lastName: e.target.value }))} />
                    </div>
                    <div>
                      <Label htmlFor="firstName" className="text-[#111827] font-semibold">First Name</Label>
                      <input id="firstName" className={editableTextInputClass} value={String(profileDraft.firstName || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, firstName: e.target.value }))} />
                    </div>
                    <div>
                      <Label htmlFor="middleName" className="text-[#111827] font-semibold">Middle Name</Label>
                      <input id="middleName" className={editableTextInputClass} value={String(profileDraft.middleName || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, middleName: e.target.value }))} />
                    </div>
                  </div>
                )}
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-[#111827] font-semibold">Scholar Name</Label>
                    <p className={readOnlyFieldClass}>{getDisplayName(currentProfile) || 'Not provided'}</p>
                  </div>
                  <div>
                    <Label htmlFor="studentIdLocked" className="text-[#111827] font-semibold">Student ID</Label>
                    <p id="studentIdLocked" className={readOnlyFieldClass}>{currentProfile.studentId || 'Not provided'}</p>
                  </div>
                  <div>
                    <Label htmlFor="birthdate" className="text-[#111827] font-semibold">Birthdate</Label>
                    {isEditingProfile ? (
                      <input id="birthdate" type="date" max={getMaxBirthdate()} className={editableTextInputClass} value={toProfileDateInputValue(String(profileDraft.birthdate || ''))} onChange={(e) => setProfileDraft((prev) => ({ ...prev, birthdate: e.target.value, age: calculateAgeFromBirthdate(e.target.value)?.toString() || '' }))} />
                    ) : (
                      <p className={readOnlyFieldClass}>{formatProfileDate(currentProfile.birthdate || currentProfile.dateOfBirth) || 'Not provided'}</p>
                    )}
                    {profileErrors.birthdate && <p className="mt-1 text-xs text-red-600">{profileErrors.birthdate}</p>}
                  </div>
                  <div>
                    <Label htmlFor="age" className="text-[#111827] font-semibold">Age</Label>
                    <p id="age" className={readOnlyFieldClass}>{calculateAgeFromBirthdate(currentProfile.birthdate || currentProfile.dateOfBirth)?.toString() || 'Auto-computed'}</p>
                  </div>
                  <div>
                    <Label htmlFor="gender" className="text-[#111827] font-semibold">Gender</Label>
                    {isEditingProfile ? (
                      <p id="gender" className={readOnlyFieldClass}>{String(user.gender || profileDraft.gender || 'Not provided')}</p>
                    ) : (
                      <p className={readOnlyFieldClass}>{currentProfile.gender || 'Not provided'}</p>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="dateJoined" className="text-[#111827] font-semibold">Date Joined</Label>
                    <p id="dateJoined" className={readOnlyFieldClass}>{dateJoinedDisplay || 'Not provided'}</p>
                  </div>
                  {user.role === 'scholar' && (
                    <div>
                      <Label htmlFor="becameScholarAt" className="text-[#111827] font-semibold">Became Scholar</Label>
                      <p id="becameScholarAt" className={readOnlyFieldClass}>{becameScholarDisplay || 'Not provided'}</p>
                    </div>
                  )}
                </div>
              </section>

              <section className="space-y-4 border-t border-[#EEF2F7] pt-6">
                <h4 className="text-sm font-semibold text-[#7A1E1E] uppercase tracking-wide">Contact Information</h4>
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="emailLocked" className="text-[#111827] font-semibold">Email</Label>
                    <p id="emailLocked" className={readOnlyFieldClass}>{currentProfile.email || 'Not provided'}</p>
                  </div>
                  <div>
                    <Label htmlFor="phoneLocal" className="text-[#111827] font-semibold">Mobile Number</Label>
                    {isEditingProfile ? (
                      <div className="mt-2 grid grid-cols-1 sm:grid-cols-[11rem_minmax(0,1fr)] gap-2">
                        <select
                          className={phoneCodeSelectClass}
                          value={selectedPhoneCode}
                          onChange={(e) => {
                            const nextCode = e.target.value;
                            const currentDigits = extractDigits(String(profileDraft.phoneLocal || ''));
                            setProfileDraft((prev) => ({
                              ...prev,
                              phoneCountryCode: nextCode,
                              phoneLocal: formatLocalPhone(currentDigits, nextCode),
                            }));
                          }}
                        >
                          {COUNTRY_CODES.map((item, index) => (
                            <option key={`${item.value}-${item.label}-${index}`} value={item.value}>{item.label}</option>
                          ))}
                        </select>
                        <input
                          id="phoneLocal"
                          autoComplete="off"
                          inputMode="numeric"
                          className="w-full min-w-0 h-12 rounded-lg border border-[#D1D5DC] bg-white px-4 text-sm"
                          maxLength={selectedPhoneCode === '+63' ? 12 : 19}
                          value={String(profileDraft.phoneLocal || '')}
                          onChange={(e) => {
                            const formatted = formatLocalPhone(e.target.value, selectedPhoneCode);
                            setProfileDraft((prev) => ({ ...prev, phoneLocal: formatted }));
                          }}
                          placeholder={selectedPhoneCode === '+63' ? '9XX-XXX-XXXX' : 'XXX-XXX-XXXX'}
                        />
                      </div>
                    ) : (
                      <p className={readOnlyFieldClass}>{currentProfile.phone || 'Not provided'}</p>
                    )}
                    {profileErrors.phone && <p className="mt-1 text-xs text-red-600">{profileErrors.phone}</p>}
                  </div>
                </div>
              </section>

              <section className="space-y-4 border-t border-[#EEF2F7] pt-6">
                <h4 className="text-sm font-semibold text-[#7A1E1E] uppercase tracking-wide">Address</h4>
                {!isEditingProfile ? (
                  <p className="mt-2 min-h-12 rounded-lg border border-[#E5E7EB] bg-[#FAFAFB] px-4 py-2 text-sm text-[#374151]">{permanentAddressDisplay}</p>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-[#111827] font-semibold">Region</Label>
                      <select className={nativeSelectClass} value={String(profileDraft.permanentRegion || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, permanentRegion: e.target.value, permanentProvince: '', permanentCity: '', permanentBarangay: '' }))}>
                        <option value="">Select region</option>
                        {PH_REGIONS.map((region) => <option key={region.value} value={region.value}>{region.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">Province</Label>
                      <select className={nativeSelectClass} value={String(profileDraft.permanentProvince || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, permanentProvince: e.target.value, permanentCity: '', permanentBarangay: '' }))}>
                        <option value="">Select province</option>
                        {permanentProvinceOptions.map((item) => <option key={item} value={item}>{item}</option>)}
                      </select>
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">City/Municipality</Label>
                      <select className={nativeSelectClass} value={String(profileDraft.permanentCity || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, permanentCity: e.target.value, permanentBarangay: '' }))}>
                        <option value="">Select city/municipality</option>
                        {permanentCityOptions.map((item) => <option key={item} value={item}>{item}</option>)}
                      </select>
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">Barangay</Label>
                      <select className={nativeSelectClass} value={String(profileDraft.permanentBarangay || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, permanentBarangay: e.target.value }))}>
                        <option value="">Select barangay</option>
                        {permanentBarangayOptions.map((item) => <option key={item} value={item}>{item}</option>)}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <Label className="text-[#111827] font-semibold">Street</Label>
                      <input className={nativeInputClass} value={String(profileDraft.permanentStreet || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, permanentStreet: e.target.value }))} placeholder="House no., street, subdivision" />
                    </div>
                  </div>
                )}
              </section>

              {(isEditingProfile || hasResidingAddress) && (
              <section className="space-y-4 border-t border-[#EEF2F7] pt-6">
                <h4 className="text-sm font-semibold text-[#7A1E1E] uppercase tracking-wide">Residing Address</h4>
                {!isEditingProfile ? (
                  <p className="mt-2 min-h-12 rounded-lg border border-[#E5E7EB] bg-[#FAFAFB] px-4 py-2 text-sm text-[#374151]">{residingAddressDisplay}</p>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-[#111827] font-semibold">Region</Label>
                      <select className={nativeSelectClass} value={String(profileDraft.residingRegion || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, residingRegion: e.target.value, residingProvince: '', residingCity: '', residingBarangay: '' }))}>
                        <option value="">Select region</option>
                        {PH_REGIONS.map((region) => <option key={region.value} value={region.value}>{region.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">Province</Label>
                      <select className={nativeSelectClass} value={String(profileDraft.residingProvince || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, residingProvince: e.target.value, residingCity: '', residingBarangay: '' }))}>
                        <option value="">Select province</option>
                        {residingProvinceOptions.map((item) => <option key={item} value={item}>{item}</option>)}
                      </select>
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">City/Municipality</Label>
                      <select className={nativeSelectClass} value={String(profileDraft.residingCity || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, residingCity: e.target.value, residingBarangay: '' }))}>
                        <option value="">Select city/municipality</option>
                        {residingCityOptions.map((item) => <option key={item} value={item}>{item}</option>)}
                      </select>
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">Barangay</Label>
                      <select className={nativeSelectClass} value={String(profileDraft.residingBarangay || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, residingBarangay: e.target.value }))}>
                        <option value="">Select barangay</option>
                        {residingBarangayOptions.map((item) => <option key={item} value={item}>{item}</option>)}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <Label className="text-[#111827] font-semibold">Street</Label>
                      <input className={nativeInputClass} value={String(profileDraft.residingStreet || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, residingStreet: e.target.value }))} placeholder="House no., street, subdivision" />
                    </div>
                  </div>
                )}
              </section>
              )}

              <section className="space-y-4 border-t border-[#EEF2F7] pt-6">
                <h4 className="text-sm font-semibold text-[#7A1E1E] uppercase tracking-wide">Academic Information</h4>
                <div className="grid md:grid-cols-3 gap-4">
                  <div>
                    <Label className="text-[#111827] font-semibold">Department / School</Label>
                    {isEditingProfile ? (
                      <select className={nativeSelectClass} value={String(profileDraft.department || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, department: e.target.value, course: '' }))}>
                        <option value="">Select department/school</option>
                        {DEPARTMENTS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                      </select>
                    ) : (
                      <p className={readOnlyFieldClass}>{DEPARTMENTS.find((item) => item.value === currentProfile.department)?.label || currentProfile.department || 'Not provided'}</p>
                    )}
                  </div>
                  <div>
                    <Label className="text-[#111827] font-semibold">Year Level</Label>
                    {isEditingProfile ? (
                      <select className={nativeSelectClass} value={String(profileDraft.yearLevel || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, yearLevel: e.target.value }))}>
                        <option value="">Select year level</option>
                        <option value="1st Year">1st Year</option>
                        <option value="2nd Year">2nd Year</option>
                        <option value="3rd Year">3rd Year</option>
                        <option value="4th Year">4th Year</option>
                        <option value="Grade 11">Grade 11</option>
                        <option value="Grade 12">Grade 12</option>
                      </select>
                    ) : (
                      <p className={readOnlyFieldClass}>{currentProfile.yearLevel || 'Not provided'}</p>
                    )}
                  </div>
                  <div>
                    <Label className="text-[#111827] font-semibold">Course / Strand</Label>
                    {isEditingProfile ? (
                      <select className={nativeSelectClass} value={String(profileDraft.course || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, course: e.target.value }))}>
                        <option value="">Select course/strand</option>
                        {availableCourses.map((item) => <option key={item} value={item}>{item}</option>)}
                      </select>
                    ) : (
                      <p className={readOnlyFieldClass}>{currentProfile.course || 'Not provided'}</p>
                    )}
                    {profileErrors.course && <p className="mt-1 text-xs text-red-600">{profileErrors.course}</p>}
                  </div>
                </div>
              </section>

              <section className="space-y-4 border-t border-[#EEF2F7] pt-6">
                <h4 className="text-sm font-semibold text-[#7A1E1E] uppercase tracking-wide">Emergency Contact</h4>
                {isEditingProfile ? (
                  <div className="grid md:grid-cols-3 gap-4">
                    <div>
                      <Label className="text-[#111827] font-semibold">Last Name</Label>
                      <input className={editableTextInputClass} value={String(profileDraft.emergencyLastName || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, emergencyLastName: e.target.value }))} />
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">First Name</Label>
                      <input className={editableTextInputClass} value={String(profileDraft.emergencyFirstName || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, emergencyFirstName: e.target.value }))} />
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">Middle Name</Label>
                      <input className={editableTextInputClass} value={String(profileDraft.emergencyMiddleName || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, emergencyMiddleName: e.target.value }))} />
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">Relationship</Label>
                      <select className={nativeSelectClass} value={String(profileDraft.emergencyContactRelationship || '')} onChange={(e) => setProfileDraft((prev) => ({ ...prev, emergencyContactRelationship: e.target.value }))}>
                        <option value="">Select relationship</option>
                        {RELATIONSHIP_OPTIONS.map((item) => <option key={item} value={item}>{item}</option>)}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <Label className="text-[#111827] font-semibold">Mobile Number</Label>
                      <div className="mt-2 grid grid-cols-1 sm:grid-cols-[11rem_minmax(0,1fr)] gap-2">
                        <select className={phoneCodeSelectClass} value={selectedEmergencyPhoneCode} onChange={(e) => {
                          const nextCode = e.target.value;
                          const currentDigits = extractDigits(String(profileDraft.emergencyPhoneLocal || ''));
                          setProfileDraft((prev) => ({
                            ...prev,
                            emergencyPhoneCountryCode: nextCode,
                            emergencyPhoneLocal: formatLocalPhone(currentDigits, nextCode),
                          }));
                        }}>
                          {COUNTRY_CODES.map((item, index) => (
                            <option key={`${item.value}-${item.label}-${index}`} value={item.value}>{item.label}</option>
                          ))}
                        </select>
                        <input
                          autoComplete="off"
                          inputMode="numeric"
                          className="w-full min-w-0 h-12 rounded-lg border border-[#D1D5DC] bg-white px-4 text-sm"
                          maxLength={selectedEmergencyPhoneCode === '+63' ? 12 : 19}
                          value={String(profileDraft.emergencyPhoneLocal || '')}
                          onChange={(e) => {
                            const formatted = formatLocalPhone(e.target.value, selectedEmergencyPhoneCode);
                            setProfileDraft((prev) => ({ ...prev, emergencyPhoneLocal: formatted }));
                          }}
                          placeholder={selectedEmergencyPhoneCode === '+63' ? '9XX-XXX-XXXX' : 'XXX-XXX-XXXX'}
                        />
                      </div>
                      {profileErrors.emergencyPhone && <p className="mt-1 text-xs text-red-600">{profileErrors.emergencyPhone}</p>}
                    </div>
                  </div>
                ) : (
                  <div className="grid md:grid-cols-3 gap-4">
                    <div>
                      <Label className="text-[#111827] font-semibold">Guardian Name</Label>
                      <p className={readOnlyFieldClass}>{currentProfile.emergencyContactName || 'Not provided'}</p>
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">Relationship</Label>
                      <p className={readOnlyFieldClass}>{currentProfile.emergencyContactRelationship || 'Not provided'}</p>
                    </div>
                    <div>
                      <Label className="text-[#111827] font-semibold">Mobile Number</Label>
                      <p className={readOnlyFieldClass}>{currentProfile.emergencyContactPhone || 'Not provided'}</p>
                    </div>
                  </div>
                )}
              </section>
            </CardContent>
          </div>
        </div>

          {/* Assigned Items */}
          {!isDanceClub && (
          <Card className="border border-[#E5E7EB] rounded-2xl bg-white shadow-[0_10px_25px_rgba(15,23,42,0.06)]" id="assigned-items">
            <CardHeader className="border-b border-[#EEF2F7] bg-[#FCFCFD] rounded-t-2xl">
              <CardTitle className="text-[#880808] flex items-center">
                <Package className="w-5 h-5 mr-2" />
                Assigned Items
              </CardTitle>
              <CardDescription className="text-[#6c757d]">Equipment and materials assigned to you</CardDescription>
            </CardHeader>
            <CardContent className="pt-6 bg-[linear-gradient(180deg,#ffffff,#fbfcff)] rounded-b-2xl">
              <div className="space-y-6">
                {/* Instrument Section - only show for Marching Band */}
                {isMarchingBand && (
                  <div className="rounded-xl border border-[#E9EDF3] bg-white p-4">
                    <h4 className="text-sm font-medium text-[#880808] mb-3 flex items-center">
                      <Package className="w-4 h-4 mr-2" />
                      Instrument
                    </h4>
                    {assignedInstrument ? (
                      <Card className="rounded-xl border-[#e0e0e0] bg-gradient-to-r from-[#880808]/5 to-transparent shadow-sm">
                        <CardContent className="pt-4">
                          <div className="space-y-3">
                            <div className="flex items-start justify-between">
                              <div>
                                <p className="font-medium text-[#1A1A1A]">{assignedInstrument.itemName}</p>
                                {assignedInstrument.instrumentType && <p className="text-[11px] text-[#6c757d] mt-1">{assignedInstrument.instrumentType}</p>}
                              </div>
                              <Badge className="bg-green-100 text-green-800 text-xs">
                                {assignedInstrument.condition}
                              </Badge>
                            </div>
                            <div className="space-y-2 text-sm">
                              {assignedInstrument.serialNumber && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Serial Number</p>
                                  <p className="text-xs">{assignedInstrument.serialNumber}</p>
                                </div>
                              )}
                              <div>
                                <p className="text-xs text-[#6c757d]">Date Issued</p>
                                <p className="text-xs">{assignedInstrument.assignedDate?.toLocaleDateString() || 'Not specified'}</p>
                              </div>
                              {assignedInstrument.notes && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Notes</p>
                                  <p className="text-xs">{assignedInstrument.notes}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ) : (
                      <div className="text-center py-8 text-[#6c757d] border border-dashed border-[#dbe3ef] bg-[#f8fafc] rounded-lg">
                        <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
                        <p className="text-xs">No instrument assigned</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Uniform Section */}
                <div className="rounded-xl border border-[#E9EDF3] bg-white p-4">
                  <h4 className="text-sm font-medium text-[#880808] mb-3 flex items-center">
                    <Package className="w-4 h-4 mr-2" />
                    Uniform
                  </h4>
                  {assignedUniforms.length > 0 ? (
                    assignedUniforms.map((uniform, index) => (
                      <Card key={index} className="rounded-xl border-[#e0e0e0] shadow-sm">
                        <CardContent className="pt-4">
                          <div className="space-y-3">
                            <div className="flex items-start justify-between">
                              <div>
                                <p className="font-medium text-[#1A1A1A] text-sm">{uniform.itemName || 'Uniform Set'}</p>
                              </div>
                              <Badge className="bg-green-100 text-green-800 text-xs">
                                {uniform.condition}
                              </Badge>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2 text-sm">
                              {uniform.uniformSet && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Set</p>
                                  <p className="font-medium text-xs">{uniform.uniformSet}</p>
                                </div>
                              )}
                              {uniform.serialNumber && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Serial Number</p>
                                  <p className="font-medium text-xs">{uniform.serialNumber}</p>
                                </div>
                              )}
                              {uniform.propertyType && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Property Type</p>
                                  <p className="font-medium text-xs">{uniform.propertyType}</p>
                                </div>
                              )}
                              {uniform.headpieceSize && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Headpiece Size</p>
                                  <p className="font-medium text-xs">{uniform.headpieceSize}</p>
                                </div>
                              )}
                              {uniform.topSize && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Top Size</p>
                                  <p className="font-medium text-xs">{uniform.topSize}</p>
                                </div>
                              )}
                              {uniform.pantsSize && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Pants Size</p>
                                  <p className="font-medium text-xs">{uniform.pantsSize}</p>
                                </div>
                              )}
                              {uniform.bandShoesSize && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Band Shoes Size</p>
                                  <p className="font-medium text-xs">{uniform.bandShoesSize}</p>
                                </div>
                              )}
                              {uniform.dressSize && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Dress Size</p>
                                  <p className="font-medium text-xs">{uniform.dressSize}</p>
                                </div>
                              )}
                              {uniform.shoesSize && (
                                <div>
                                  <p className="text-xs text-[#6c757d]">Shoes Size</p>
                                  <p className="font-medium text-xs">{uniform.shoesSize}</p>
                                </div>
                              )}
                            </div>

                            <div className="pt-2 border-t border-[#e0e0e0] text-sm">
                              <p className="text-xs text-[#6c757d]">Issued: {uniform.assignedDate?.toLocaleDateString() || 'Not specified'}</p>
                              {getVisibleDescription(uniform.description) && <p className="text-xs text-[#6c757d] mt-1">{getVisibleDescription(uniform.description)}</p>}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))
                  ) : (
                    <div className="text-center py-8 text-[#6c757d] border border-dashed border-[#dbe3ef] bg-[#f8fafc] rounded-lg">
                      <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
                      <p className="text-xs">No uniforms assigned</p>
                    </div>
                  )}
                </div>

                {isMajorettes && (
                  <div className="rounded-xl border border-[#E9EDF3] bg-white p-4">
                    <h4 className="text-sm font-medium text-[#880808] mb-3 flex items-center">
                      <Package className="w-4 h-4 mr-2" />
                      Accessories
                    </h4>
                    {assignedAccessories.length > 0 ? (
                      <div className="space-y-3">
                        {assignedAccessories.map((accessory, index) => (
                          <Card key={accessory.id || index} className="rounded-xl border-[#e0e0e0] shadow-sm">
                            <CardContent className="pt-4">
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <p className="text-sm font-medium text-[#1A1A1A]">{accessory.itemName || accessory.name || 'Accessory'}</p>
                                  {accessory.accessoryType && <p className="mt-1 text-xs text-[#6c757d]">{accessory.accessoryType}</p>}
                                </div>
                                <Badge className="bg-green-100 text-green-800 text-xs">Qty: {accessory.quantity ?? 1}</Badge>
                              </div>
                              {getVisibleDescription(accessory.description) && (
                                <p className="mt-3 border-t border-[#e0e0e0] pt-2 text-xs text-[#6c757d]">
                                  {getVisibleDescription(accessory.description)}
                                </p>
                              )}
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-[#6c757d] border border-dashed border-[#dbe3ef] bg-[#f8fafc] rounded-lg">
                        <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
                        <p className="text-xs">No accessories assigned</p>
                      </div>
                    )}
                  </div>
                )}

              </div>
            </CardContent>
          </Card>
          )}
      </main>

      {/* Item Details Dialog */}
      <Dialog open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
        <DialogContent className="max-w-[95vw] sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-[#880808]">Item Details</DialogTitle>
            <DialogDescription>Complete information about this assigned item</DialogDescription>
          </DialogHeader>
          {selectedItem && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
                {/* Instrument Section */}
                <div>
                  <Label className="text-muted-foreground">Item Name</Label>
                  <p className="font-medium mt-1">{selectedItem.itemName}</p>
                </div>
                <div>
                  <Label className="text-muted-foreground">Item Type</Label>
                  <div className="mt-1">
                    <Badge variant="secondary" className="capitalize">
                      {selectedItem.type}
                    </Badge>
                  </div>
                </div>
                <div>
                  <Label className="text-muted-foreground">Condition</Label>
                  <p className={`font-medium mt-1 capitalize ${getConditionColor(selectedItem.condition)}`}>
                    {selectedItem.condition.replace('_', ' ')}
                  </p>
                </div>
                <div>
                  <Label className="text-muted-foreground">Status</Label>
                  <div className="mt-1">
                    <Badge className={
                      selectedItem.status === 'assigned' ? 'bg-green-600' :
                      selectedItem.status === 'returned' ? 'bg-gray-600' :
                      selectedItem.status === 'lost' ? 'bg-red-600' :
                      'bg-yellow-600'
                    }>
                      {selectedItem.status}
                    </Badge>
                  </div>
                </div>
                <div>
                  <Label className="text-muted-foreground">Assigned Date</Label>
                  <p className="mt-1">{selectedItem.assignedDate?.toLocaleDateString() || 'Not specified'}</p>
                </div>
                <div>
                  <Label className="text-muted-foreground">Assigned By</Label>
                  <p className="mt-1">{selectedItem.assignedTo || 'Admin'}</p>
                </div>
                {selectedItem.returnDate && (
                  <div>
                    <Label className="text-muted-foreground">Return Date</Label>
                    <p className="mt-1">{selectedItem.returnDate.toLocaleDateString()}</p>
                  </div>
                )}
                {selectedItem.serialNumber && (
                  <div>
                    <Label className="text-muted-foreground">Serial Number</Label>
                    <p className="mt-1 text-sm">{selectedItem.serialNumber}</p>
                  </div>
                )}
              </div>
              
              {getVisibleDescription(selectedItem.description) && (
                <div>
                  <Label className="text-muted-foreground">Description</Label>
                  <p className="mt-1 text-sm">{getVisibleDescription(selectedItem.description)}</p>
                </div>
              )}

              {selectedItem.notes && (
                <div>
                  <Label className="text-muted-foreground">Notes</Label>
                  <p className="mt-1 text-sm text-muted-foreground">{selectedItem.notes}</p>
                </div>
              )}

              <div className="pt-4 border-t">
                <p className="text-xs text-muted-foreground">
                  Please take good care of this item. Report any damage or loss immediately to your director.
                </p>
              </div>

              {onRequestInventoryReturn && (
                <div className="flex justify-end pt-2">
                  {String(selectedItem.status || '').toLowerCase() === 'return_pending' ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submittingReturnId === String(selectedItem.id) || !onCancelInventoryReturn}
                      onClick={async () => {
                        try {
                          setSubmittingReturnId(String(selectedItem.id));
                          if (!onCancelInventoryReturn) return;
                          await Promise.resolve(onCancelInventoryReturn(String(selectedItem.id)));
                          toast.success('Return request cancelled.');
                          setSelectedItem(null);
                        } catch (error: any) {
                          toast.error(error?.response?.data?.message || error?.message || 'Failed to cancel return request.');
                        } finally {
                          setSubmittingReturnId(null);
                        }
                      }}
                    >
                      {submittingReturnId === String(selectedItem.id) ? 'Submitting...' : 'Cancel Return Request'}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        submittingReturnId === String(selectedItem.id)
                        || !['assigned', 'borrowed'].includes(String(selectedItem.status || '').toLowerCase())
                      }
                      onClick={async () => {
                        try {
                          setSubmittingReturnId(String(selectedItem.id));
                          await Promise.resolve(onRequestInventoryReturn(String(selectedItem.id)));
                          toast.success('Return request submitted. Please hand over the item to your director/admin.');
                          setSelectedItem(null);
                        } catch (error: any) {
                          toast.error(error?.response?.data?.message || error?.message || 'Failed to request return.');
                        } finally {
                          setSubmittingReturnId(null);
                        }
                      }}
                    >
                      {submittingReturnId === String(selectedItem.id) ? 'Submitting...' : 'Request Return'}
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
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
              <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />Logout            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}