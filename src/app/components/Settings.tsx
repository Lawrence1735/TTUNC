import { useEffect, useState } from "react";
import { authService, type PositionHistoryRow, type TurnoverCandidate } from "../services/authService";
import { Button } from "./ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Badge } from "./ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Alert, AlertDescription } from "./ui/alert";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "./ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import {
  User,
  Lock,
  Shield,
  LogOut,
  AlertCircle,
  CheckCircle,
  Edit,
  UserCheck,
  Calendar,
} from "./ui/icons";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "./ui/dropdown-menu";
import { AcademicTermPanel } from "./AcademicTermPanel";
import { toast } from "sonner";
import type { User as UserType } from "../App";
import { getTalentGroupName } from "./ui/unc-colors";
import { isApplicationRejectedStatus, isTrainingActiveStatus } from "../utils/status";
import { getAdminLikeRoleLabel, isAdminLikeRole } from "../constants/roles";
import { DirectorHeader } from "./DirectorHeader";
import { DashboardTopBar } from "./DashboardTopBar";

/** Roles whose holders may show post-nominal credentials (e.g. "LPT") after their name. */
const SUFFIX_ROLES = ["ssfgo", "cultural_arts_head", "director"];

interface SettingsProps {
  user: UserType;
  onLogout: () => void;
  allUsers: UserType[];
  onUpdateUser: (
    userId: string,
    updates: Partial<UserType>,
  ) => Promise<void>;
  onActivateUser?: (user: UserType) => Promise<void>;
  onUpdatePassword: (
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ success: boolean; error?: string }>;
  /** Called after the signed-in user turned over their own position and was signed out. */
  onSignedOut?: (message: string) => void;
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  onNavigateBack?: () => void;
  initialTab?: "account" | "security" | "administration" | "academic-term" | "logout";
}

export function Settings({
  user,
  onLogout,
  allUsers,
  onUpdateUser,
  onActivateUser,
  onUpdatePassword,
  onSignedOut,
  unreadNotifications = 0,
  onNotificationsClick,
  onNavigateBack,
  initialTab = "account",
}: SettingsProps) {
  const isDirector = user.role === "director";
  const showAdministration = isDirector || isAdminLikeRole(user.role);
  const showMemberManagement = isDirector;
  const showAcademicTerm = user.role === "ssfgo";
  const resolvedInitialTab =
    initialTab === "academic-term" && !showAcademicTerm
      ? "account"
      : initialTab;

  const [activeTab, setActiveTab] = useState<"account" | "security" | "administration" | "academic-term" | "logout">(resolvedInitialTab);
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState(user.name);
  const [suffixInput, setSuffixInput] = useState(user.suffix ?? "");
  const canHaveSuffix = SUFFIX_ROLES.includes(user.role);

  // Password change states
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  // Activation management states
  const [
    selectedUserForActivation,
    setSelectedUserForActivation,
  ] = useState<UserType | null>(null);
  const [
    showActivationConfirmation,
    setShowActivationConfirmation,
  ] = useState(false);

  // Logout confirmation
  const [showLogoutConfirmation, setShowLogoutConfirmation] =
    useState(false);
  const [deactivatedFilter, setDeactivatedFilter] = useState<"all" | "inactive-trainee" | "inactive-scholar" | "graduated-scholar">("all");

  const [positionHistory, setPositionHistory] = useState<PositionHistoryRow[]>([]);
  const [positionHistoryError, setPositionHistoryError] = useState<string | null>(null);
  const [turnoverRow, setTurnoverRow] = useState<PositionHistoryRow | null>(null);
  const [turnoverMode, setTurnoverMode] = useState<"new" | "existing">("new");
  const [turnoverForm, setTurnoverForm] = useState({ name: "", email: "", password: "", suffix: "" });
  const [turnoverExistingUserId, setTurnoverExistingUserId] = useState("");
  const [turnoverError, setTurnoverError] = useState<string | null>(null);
  const [turnoverSubmitting, setTurnoverSubmitting] = useState(false);
  const [turnoverPasswordRow, setTurnoverPasswordRow] = useState<PositionHistoryRow | null>(null);
  const [turnoverPassword, setTurnoverPassword] = useState("");
  const [turnoverPasswordError, setTurnoverPasswordError] = useState<string | null>(null);
  const [turnoverPasswordChecking, setTurnoverPasswordChecking] = useState(false);
  const [turnoverConfirmOpen, setTurnoverConfirmOpen] = useState(false);

  useEffect(() => {
    if (activeTab !== "administration") return;
    let cancelled = false;
    authService.positionHistory()
      .then((rows) => {
        if (cancelled) return;
        setPositionHistory(rows);
        setPositionHistoryError(null);
      })
      .catch(() => {
        if (!cancelled) setPositionHistoryError("Could not load the position history.");
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  const positionLabels: Record<string, string> = {
    director: "Talent Director",
    ssfgo: "SSFGO",
    cultural_arts_head: "Cultural Arts Head",
  };
  const formatTenureDate = (value: string | null) =>
    value ? new Date(value).toLocaleDateString() : "—";

  // SSFGO can turn over any current position; everyone else only their own.
  const canTurnOver = (row: PositionHistoryRow) =>
    row.ends_at === null &&
    (user.role === "ssfgo" || (row.position === user.role && row.holder_email === user.email));

  const [turnoverCandidates, setTurnoverCandidates] = useState<TurnoverCandidate[]>([]);
  const [turnoverCandidatesError, setTurnoverCandidatesError] = useState<string | null>(null);

  useEffect(() => {
    if (!turnoverRow || turnoverMode !== "existing") {
      setTurnoverCandidates([]);
      return;
    }
    let cancelled = false;
    setTurnoverCandidatesError(null);
    authService
      .positionTurnoverCandidates(turnoverRow.id)
      .then((list) => { if (!cancelled) setTurnoverCandidates(list); })
      .catch(() => { if (!cancelled) setTurnoverCandidatesError("Could not load users for this position."); });
    return () => { cancelled = true; };
  }, [turnoverRow, turnoverMode]);

  const openTurnover = (row: PositionHistoryRow) => {
    setTurnoverPasswordRow(row);
    setTurnoverPassword("");
    setTurnoverPasswordError(null);
  };

  const closeTurnoverPasswordPrompt = () => {
    setTurnoverPasswordRow(null);
    setTurnoverPassword("");
    setTurnoverPasswordError(null);
  };

  const closeTurnover = () => {
    setTurnoverRow(null);
    setTurnoverConfirmOpen(false);
    setTurnoverPassword("");
  };

  const confirmTurnoverPassword = async () => {
    if (!turnoverPasswordRow) return;
    setTurnoverPasswordChecking(true);
    setTurnoverPasswordError(null);
    try {
      await authService.confirmPassword(turnoverPassword);
      setTurnoverRow(turnoverPasswordRow);
      setTurnoverPasswordRow(null);
      setTurnoverMode("new");
      setTurnoverForm({ name: "", email: "", password: "", suffix: "" });
      setTurnoverExistingUserId("");
      setTurnoverError(null);
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setTurnoverPasswordError(message ?? "Could not verify your password.");
    } finally {
      setTurnoverPasswordChecking(false);
    }
  };

  const submitTurnover = async () => {
    if (!turnoverRow) return;
    setTurnoverSubmitting(true);
    setTurnoverError(null);
    try {
      const payload =
        turnoverMode === "existing"
          ? { assignment_id: turnoverRow.id, current_password: turnoverPassword, existing_user_id: Number(turnoverExistingUserId) }
          : {
              assignment_id: turnoverRow.id,
              current_password: turnoverPassword,
              name: turnoverForm.name.trim(),
              email: turnoverForm.email.trim(),
              password: turnoverForm.password,
              suffix: turnoverForm.suffix.trim() || undefined,
            };
      const result = await authService.positionTurnover(payload);
      closeTurnover();
      if (result.signed_out && onSignedOut) {
        onSignedOut("Position turnover complete. You have been signed out.");
        return;
      }
      setPositionHistory(await authService.positionHistory());
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setTurnoverError(message ?? "Could not turn over the position.");
      setTurnoverConfirmOpen(false);
    } finally {
      setTurnoverSubmitting(false);
    }
  };

  const getInactiveGroup = (targetUser: UserType): "inactive-trainee" | "inactive-scholar" | "graduated-scholar" | null => {
    const role = String(targetUser.role ?? '').trim().toLowerCase();
    const memberStatus = String(targetUser.memberStatus ?? '').trim().toLowerCase();
    const trainingStatus = String(targetUser.trainingStatus ?? '').trim().toLowerCase();
    const isTrainee = role === 'trainee' || role === 'student';
    const isScholar = role === 'scholar';

    if (isScholar && memberStatus === 'graduated') return 'graduated-scholar';

    const traineeInactive =
      targetUser.isActive === false
      || isApplicationRejectedStatus(targetUser.applicationStatus)
      || ['failed', 'inactive', 'dropped'].includes(trainingStatus);
    if (isTrainee && traineeInactive) return 'inactive-trainee';

    const scholarInactive =
      targetUser.isActive === false
      || ['inactive', 'dropped'].includes(memberStatus);
    if (isScholar && scholarInactive) return 'inactive-scholar';

    return null;
  };

  // Directors only see members from their own talent group.
  const deactivatedUsers = allUsers
    .filter((u) => {
      if (isDirector && user.talentGroup && u.talentGroup !== user.talentGroup) return false;
      return Boolean(getInactiveGroup(u));
    })
    .map((u) => ({ user: u, statusKey: getInactiveGroup(u)! }));

  const filteredDeactivatedUsers = deactivatedUsers.filter((entry) =>
    deactivatedFilter === "all" ? true : entry.statusKey === deactivatedFilter
  );

  const handleSaveSuffix = async () => {
    const trimmed = suffixInput.trim();
    if (trimmed === (user.suffix ?? "")) return;

    try {
      await onUpdateUser(user.id!, { suffix: trimmed || null });
      toast.success("Suffix updated successfully");
    } catch (error: any) {
      toast.error(error?.message || "Failed to update suffix");
    }
  };

  const handleSaveName = async () => {
    if (!newName.trim() || newName === user.name) {
      setEditingName(false);
      return;
    }

    try {
      await onUpdateUser(user.id!, { name: newName.trim() });
      toast.success("Name updated successfully");
      setEditingName(false);
    } catch (error: any) {
      toast.error(error?.message || "Failed to update name");
    }
  };

  const handleChangePassword = async () => {
    setPasswordError("");
    setPasswordSuccess(false);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError("All fields are required");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match");
      return;
    }

    const result = await onUpdatePassword(
      user.id!,
      currentPassword,
      newPassword,
    );

    if (result.success) {
      setPasswordSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated successfully");

      // Clear success message after 3 seconds
      setTimeout(() => setPasswordSuccess(false), 3000);
    } else {
      setPasswordError(
        result.error || "Current password is incorrect",
      );
    }
  };

  const handleActivateUser = (targetUser: UserType) => {
    if (getInactiveGroup(targetUser) === "graduated-scholar") {
      toast.error("Graduated scholars cannot be reactivated from this table.");
      return;
    }
    setSelectedUserForActivation(targetUser);
    setShowActivationConfirmation(true);
  };

  const confirmActivation = async () => {
    if (selectedUserForActivation) {
      try {
        if (onActivateUser) {
          await onActivateUser(selectedUserForActivation);
        } else {
          await onUpdateUser(selectedUserForActivation.id!, {
            applicationStatus: "approved",
            trainingStatus: "not_started",
          });
        }
        toast.success(`Account activated for ${selectedUserForActivation.name}`);
      } catch (error: any) {
        toast.error(error?.message || 'Failed to activate account');
      }
    }
    setShowActivationConfirmation(false);
    setSelectedUserForActivation(null);
  };

  const getRoleLabel = (role: string) => {
    const roleMap: Record<string, string> = {
      student: "Student",
      scholar: "Scholar",
      ssfgo: "SSFGO",
      cultural_arts_head: "Cultural Arts Head",
      director: "Director",
    };
    return roleMap[role] || role;
  };

  const getRoleBadgeColor = (role: string) => {
    const colorMap: Record<string, string> = {
      director: "bg-[#7A1E1E] text-white",
      ssfgo: "bg-[#6c757d] text-white",
      cultural_arts_head: "bg-[#6c757d] text-white",
      scholar:
        "bg-[#7A1E1E]/10 text-[#7A1E1E] border border-[#7A1E1E]",
      student: "bg-gray-100 text-[#6c757d]",
    };
    return colorMap[role] || "bg-gray-100 text-[#6c757d]";
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      {/* Header */}
      {isDirector ? (
        <DirectorHeader
          userName={user.name}
          talentGroup={user.talentGroup ?? ""}
          talentGroups={user.talent_groups}
          unreadNotifications={unreadNotifications}
          onNotificationsClick={onNotificationsClick}
          onOpenSettings={setActiveTab}
          onBackToDashboard={onNavigateBack}
          onLogout={() => setShowLogoutConfirmation(true)}
        />
      ) : (
        <DashboardTopBar
          subtitle={
            isAdminLikeRole(user.role)
              ? (user.role === "ssfgo" ? "SSFGO Dashboard" : "Cultural Arts Head Dashboard")
              : user.role === "trainee" || isTrainingActiveStatus(user.trainingStatus)
                ? "Trainee Dashboard"
                : user.role === "student"
                  ? "Student Dashboard"
                  : "Scholar Dashboard"
          }
          userName={user.name}
          userRoleLabel={
            user.talentGroup
              ? getTalentGroupName(user.talentGroup)
              : isAdminLikeRole(user.role)
                ? getAdminLikeRoleLabel(user.role)
                : user.role === "scholar"
                  ? "Scholar"
                : user.role === "trainee" || isTrainingActiveStatus(user.trainingStatus)
                  ? "Trainee"
                  : "Student"
          }
          unreadNotifications={unreadNotifications}
          onNotificationsClick={onNotificationsClick}
          menuContent={
            <>
              <DropdownMenuLabel>Settings</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setActiveTab('account')}>
                <User className="w-4 h-4 mr-2" aria-hidden="true" />Account Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveTab('security')}>
                <Lock className="w-4 h-4 mr-2" aria-hidden="true" />Security
              </DropdownMenuItem>
              {showAcademicTerm && (
                <DropdownMenuItem onClick={() => setActiveTab('academic-term')}>
                  <Calendar className="w-4 h-4 mr-2" aria-hidden="true" />Academic Term
                </DropdownMenuItem>
              )}
              {showAdministration && (
                <DropdownMenuItem onClick={() => setActiveTab('administration')}>
                  <Shield className="w-4 h-4 mr-2" aria-hidden="true" />Administration
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              {onNavigateBack && (
                <DropdownMenuItem onClick={onNavigateBack}>
                  <User className="w-4 h-4 mr-2" aria-hidden="true" />Back to Dashboard
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() => setShowLogoutConfirmation(true)}
                variant="destructive"
              >
                <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />Logout
              </DropdownMenuItem>
            </>
          }
        />
      )}

      <main className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px] py-8">
        <div className="mb-6">
          <h1 className="text-[28px] leading-[36px] font-bold text-[#7A1E1E]">
            Settings
          </h1>
          <p className="text-[#6C757D] text-[14px] leading-[20px] mt-1">
            Manage your account, security, and system
            preferences
          </p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as "account" | "security" | "administration" | "academic-term" | "logout")}
          className="space-y-6"
        >
          <TabsList className="bg-white border border-[#E0E0E0] p-1 gap-1 w-full overflow-x-auto scrollbar-hide h-auto flex justify-start">
            <TabsTrigger
              value="account"
              className="data-[state=active]:bg-[#7A1E1E] data-[state=active]:text-white px-3 sm:px-4 py-2 shrink-0 whitespace-nowrap"
            >
              <User className="w-4 h-4 sm:mr-2" />
              <span className="hidden sm:inline">Account</span>
            </TabsTrigger>
            <TabsTrigger
              value="security"
              className="data-[state=active]:bg-[#7A1E1E] data-[state=active]:text-white px-3 sm:px-4 py-2 shrink-0 whitespace-nowrap"
            >
              <Lock className="w-4 h-4 sm:mr-2" />
              <span className="hidden sm:inline">Security</span>
            </TabsTrigger>
            {showAcademicTerm && (
              <TabsTrigger
                value="academic-term"
                className="data-[state=active]:bg-[#7A1E1E] data-[state=active]:text-white px-3 sm:px-4 py-2 shrink-0 whitespace-nowrap"
              >
                <Calendar className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">Academic Term</span>
              </TabsTrigger>
            )}
            {showAdministration && (
              <TabsTrigger
                value="administration"
                className="data-[state=active]:bg-[#7A1E1E] data-[state=active]:text-white px-3 sm:px-4 py-2 shrink-0 whitespace-nowrap"
              >
                <Shield className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">Administration</span>
              </TabsTrigger>
            )}
            <TabsTrigger
              value="logout"
              className="data-[state=active]:bg-[#7A1E1E] data-[state=active]:text-white hover:bg-[#7A1E1E]/10 hover:text-[#7A1E1E] ml-auto px-3 sm:px-4 py-2 shrink-0 whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 sm:mr-2" />
              <span className="hidden sm:inline">Logout</span>
            </TabsTrigger>
          </TabsList>

          {/* Account Section */}
          <TabsContent value="account">
            <Card className="border-[#E0E0E0]">
              <CardHeader>
                <CardTitle className="text-[#1A1A1A]">
                  Account Details
                </CardTitle>
                <CardDescription className="text-[#6C757D]">
                  View and manage your personal information
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Full Name */}
                <div className="space-y-2">
                  <Label htmlFor="edit-full-name" className="text-[#6C757D]">
                    Full Name
                  </Label>
                  {editingName ? (
                    <>
                      <Alert className="bg-amber-50 border-amber-200 mb-3">
                        <AlertCircle className="w-4 h-4 text-amber-600" />
                        <AlertDescription className="text-amber-700">
                          Warning: Changing your name will
                          update how your name appears
                          throughout the system.
                        </AlertDescription>
                      </Alert>
                      <div className="flex gap-2">
                        <Input
                          id="edit-full-name"
                          value={newName}
                          onChange={(e) =>
                            setNewName(e.target.value)
                          }
                          className="flex-1"
                          autoFocus
                          aria-required="true"
                        />
                        <Button
                          onClick={handleSaveName}
                          className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                        >
                          Save
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => {
                            setEditingName(false);
                            setNewName(user.name);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center justify-between p-3 bg-[#F8F9FA] rounded-md border border-[#E0E0E0]">
                      <span className="text-[#1A1A1A]">
                        {user.name}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingName(true)}
                        className="text-[#7A1E1E] hover:text-[#6A1919] hover:bg-[#7A1E1E]/10"
                      >
                        <Edit className="w-4 h-4 mr-1" />
                        Edit
                      </Button>
                    </div>
                  )}
                </div>

                {canHaveSuffix && (
                  <div className="space-y-2">
                    <Label htmlFor="edit-suffix" className="text-[#6C757D]">
                      Post-Nominal / Suffix
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        id="edit-suffix"
                        value={suffixInput}
                        placeholder="e.g., LPT, MAEd, PhD"
                        onChange={(e) => setSuffixInput(e.target.value)}
                        className="flex-1"
                      />
                      <Button
                        onClick={handleSaveSuffix}
                        disabled={suffixInput.trim() === (user.suffix ?? "")}
                        className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                      >
                        Save
                      </Button>
                    </div>
                    <p className="text-sm text-[#6C757D]">
                      Shown after your name, e.g. {user.name}{suffixInput.trim() ? `, ${suffixInput.trim()}` : ""}.
                    </p>
                  </div>
                )}

                {/* Email Address */}
                <div className="space-y-2">
                  <Label className="text-[#6C757D]">
                    Email Address
                  </Label>
                  <div className="p-3 bg-[#F8F9FA] rounded-md border border-[#E0E0E0]">
                    <span className="text-[#1A1A1A]">
                      {user.email}
                    </span>
                  </div>
                  <p className="text-xs text-[#6C757D]">
                    Email address cannot be changed
                  </p>
                </div>

                {/* Account Role */}
                <div className="space-y-2">
                  <Label className="text-[#6C757D]">
                    Account Role
                  </Label>
                  <div className="p-3 bg-[#F8F9FA] rounded-md border border-[#E0E0E0]">
                    <Badge
                      className={getRoleBadgeColor(user.role)}
                    >
                      {getRoleLabel(user.role)}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#6C757D]">
                    Role is managed by system administrators
                  </p>
                </div>

                {/* Account Status */}
                <div className="space-y-2">
                  <Label className="text-[#6C757D]">
                    Account Status
                  </Label>
                  <div className="p-3 bg-[#F8F9FA] rounded-md border border-[#E0E0E0]">
                    <Badge className="bg-[#28a745] text-white">
                      <CheckCircle className="w-3 h-3 mr-1" />
                      Active
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Security Section */}
          <TabsContent value="security">
            <Card className="border-[#E0E0E0]">
              <CardHeader>
                <CardTitle className="text-[#1A1A1A]">
                  Security Settings
                </CardTitle>
                <CardDescription className="text-[#6C757D]">
                  Update your password to keep your account
                  secure
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {passwordSuccess && (
                  <Alert className="bg-green-50 border-green-200">
                    <CheckCircle className="w-4 h-4 text-green-600" />
                    <AlertDescription className="text-green-700">
                      Password updated successfully
                    </AlertDescription>
                  </Alert>
                )}

                {passwordError && (
                  <Alert id="pw-error" role="alert" className="bg-red-50 border-red-200">
                    <AlertCircle className="w-4 h-4 text-red-600" />
                    <AlertDescription className="text-red-700">
                      {passwordError}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label
                      htmlFor="current-password"
                      className="text-[#6C757D]"
                    >
                      Current Password{" "}
                      <span className="text-red-600" aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id="current-password"
                      type="password"
                      value={currentPassword}
                      onChange={(e) =>
                        setCurrentPassword(e.target.value)
                      }
                      placeholder="Enter your current password"
                      className="border-[#E0E0E0]"
                      required
                      aria-required="true"
                      aria-invalid={!!passwordError}
                      aria-describedby={passwordError ? 'pw-error' : undefined}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="new-password"
                      className="text-[#6C757D]"
                    >
                      New Password{" "}
                      <span className="text-red-600" aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id="new-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) =>
                        setNewPassword(e.target.value)
                      }
                      placeholder="Enter your new password"
                      className="border-[#E0E0E0]"
                      required
                      aria-required="true"
                      aria-invalid={!!passwordError}
                      aria-describedby={passwordError ? 'pw-error' : undefined}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="confirm-password"
                      className="text-[#6C757D]"
                    >
                      Confirm New Password{" "}
                      <span className="text-red-600" aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id="confirm-password"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) =>
                        setConfirmPassword(e.target.value)
                      }
                      placeholder="Confirm your new password"
                      className="border-[#E0E0E0]"
                      required
                      aria-required="true"
                      aria-invalid={!!passwordError}
                      aria-describedby={passwordError ? 'pw-error' : undefined}
                    />
                  </div>

                  <Button
                    onClick={handleChangePassword}
                    className="bg-[#7A1E1E] hover:bg-[#6A1919] w-full sm:w-auto"
                  >
                    <Lock className="w-4 h-4 mr-2" />
                    Update Password
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Academic Term - Admin */}
          {showAcademicTerm && (
            <TabsContent value="academic-term">
              <AcademicTermPanel />
            </TabsContent>
          )}

          {/* Administration Section - Director & Admin */}
          {showAdministration && (
            <TabsContent value="administration">
              {/* Position turnover history */}
              <Card className="border-[#E0E0E0] mb-6">
                <CardHeader>
                  <CardTitle className="text-[#1A1A1A]">Position Turnover History</CardTitle>
                  <CardDescription className="text-[#6C757D]">
                    Past and current holders of the talent director, SSFGO, and Cultural Arts head positions.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {positionHistoryError && (
                    <Alert variant="destructive" className="mb-4">
                      <AlertDescription>{positionHistoryError}</AlertDescription>
                    </Alert>
                  )}
                  {!positionHistoryError && positionHistory.length === 0 && (
                    <p className="text-sm text-[#6C757D]">No position history recorded yet.</p>
                  )}
                  {positionHistory.length > 0 && (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Position</TableHead>
                          {!isAdminLikeRole(user.role) && <TableHead>Talent group</TableHead>}
                          <TableHead>Holder</TableHead>
                          <TableHead>From</TableHead>
                          <TableHead>To</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Changed by</TableHead>
                          <TableHead>Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {positionHistory.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>{positionLabels[row.position] ?? row.position}</TableCell>
                            {!isAdminLikeRole(user.role) && <TableCell>{row.talent_group ?? "—"}</TableCell>}
                            <TableCell>{row.holder_name ?? row.holder_email ?? "—"}</TableCell>
                            <TableCell>{formatTenureDate(row.starts_at)}</TableCell>
                            <TableCell>{formatTenureDate(row.ends_at)}</TableCell>
                            <TableCell>
                              {row.ends_at ? (
                                <Badge className="bg-slate-100 text-slate-700 border border-slate-200">Past</Badge>
                              ) : (
                                <Badge className="bg-[#28a745] text-white">Current</Badge>
                              )}
                            </TableCell>
                            <TableCell>{row.changed_by ?? "—"}</TableCell>
                            <TableCell>
                              {canTurnOver(row) && (
                                <Button variant="outline" size="sm" onClick={() => openTurnover(row)}>
                                  Turn over
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              {/* Deactivated Members Management */}
              {showMemberManagement && (
              <Card className="border-[#E0E0E0]">
                <CardHeader>
                  <CardTitle className="text-[#1A1A1A] flex items-center gap-2">
                    <UserCheck className="w-5 h-5" />
                    Inactive & Graduated Members
                  </CardTitle>
                  <CardDescription className="text-[#6C757D]">
                    Trainee/scholar accounts marked inactive or graduated.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="mb-4 max-w-[280px]">
                    <Label className="text-[#6C757D] mb-2 block">Filter</Label>
                    <Select
                      value={deactivatedFilter}
                      onValueChange={(value) =>
                        setDeactivatedFilter(value as "all" | "inactive-trainee" | "inactive-scholar" | "graduated-scholar")
                      }
                    >
                      <SelectTrigger aria-label="Filter inactive and graduated members">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All</SelectItem>
                        <SelectItem value="inactive-trainee">Inactive Trainees</SelectItem>
                        <SelectItem value="inactive-scholar">Inactive Scholars</SelectItem>
                        <SelectItem value="graduated-scholar">Graduated Scholars</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {filteredDeactivatedUsers.length === 0 ? (
                    <div className="text-center py-8 text-[#6C757D]">
                      <UserCheck className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>No members found for this filter</p>
                    </div>
                  ) : (
                    <div className="rounded-md border border-[#E0E0E0] overflow-auto max-h-[420px]">
                      <Table className="min-w-max">
                        <TableHeader>
                          <TableRow className="bg-[#F8F9FA] hover:bg-[#F8F9FA]">
                            <TableHead className="text-[#6C757D]">
                              Name
                            </TableHead>
                            <TableHead className="text-[#6C757D]">
                              Email
                            </TableHead>
                            <TableHead className="text-[#6C757D]">
                              Role
                            </TableHead>
                            <TableHead className="text-[#6C757D]">
                              Status
                            </TableHead>
                            <TableHead className="text-[#6C757D]">
                              Action
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredDeactivatedUsers.map(
                            ({ user: targetUser, statusKey }) => (
                              <TableRow key={targetUser.id}>
                                <TableCell className="text-[#1A1A1A]">
                                  {targetUser.name}
                                </TableCell>
                                <TableCell className="text-[#6C757D]">
                                  {targetUser.email}
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    className={getRoleBadgeColor(
                                      targetUser.role,
                                    )}
                                  >
                                    {getRoleLabel(
                                      targetUser.role,
                                    )}
                                  </Badge>
                                </TableCell>
                                <TableCell>
                                  {statusKey === "graduated-scholar" ? (
                                    <Badge className="bg-slate-100 text-slate-700 border border-slate-200">
                                      Graduated Scholar
                                    </Badge>
                                  ) : (
                                    <Badge className="bg-[#7A1E1E]/10 text-[#7A1E1E] border border-[#7A1E1E]/20">
                                      {statusKey === "inactive-trainee" ? "Inactive Trainee" : "Inactive Scholar"}
                                    </Badge>
                                  )}
                                </TableCell>
                                <TableCell>
                                  {statusKey === "graduated-scholar" ? (
                                    <span className="text-xs text-[#6C757D]">Not applicable</span>
                                  ) : (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() =>
                                        handleActivateUser(
                                          targetUser,
                                        )
                                      }
                                      className="text-[#7A1E1E] border-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white"
                                    >
                                      <UserCheck className="w-4 h-4 mr-1" />
                                      Activate
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            ),
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
              )}
            </TabsContent>
          )}

          {/* Logout Section */}
          <TabsContent value="logout">
            <Card className="border-[#E0E0E0]">
              <CardHeader>
                <CardTitle className="text-[#1A1A1A]">
                  Logout
                </CardTitle>
                <CardDescription className="text-[#6C757D]">
                  End your current session and return to the
                  login page
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Alert className="bg-amber-50 border-amber-200">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <AlertDescription className="text-amber-700">
                    You will be logged out and redirected to the
                    login page. Any unsaved changes will be
                    lost.
                  </AlertDescription>
                </Alert>

                <Button
                  onClick={() =>
                    setShowLogoutConfirmation(true)
                  }
                  variant="destructive"
                  className="w-full sm:w-auto"
                >
                  <LogOut className="w-4 h-4 mr-2" />
                  Logout from Account
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      {/* Password Prompt Before Turnover */}
      <Dialog open={turnoverPasswordRow !== null} onOpenChange={(open) => { if (!open) closeTurnoverPasswordPrompt(); }}>
        <DialogContent className="border-[#E0E0E0]">
          <DialogHeader>
            <DialogTitle className="text-[#1A1A1A]">Confirm your password</DialogTitle>
            <DialogDescription className="text-[#6C757D]">
              Enter your password to open the turnover form for this position.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {turnoverPasswordError && (
              <Alert variant="destructive">
                <AlertDescription>{turnoverPasswordError}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-2">
              <Label htmlFor="turnover-verify-password">Your password</Label>
              <Input
                id="turnover-verify-password"
                type="password"
                autoComplete="current-password"
                value={turnoverPassword}
                onChange={(e) => setTurnoverPassword(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeTurnoverPasswordPrompt} disabled={turnoverPasswordChecking}>
              Cancel
            </Button>
            <Button onClick={confirmTurnoverPassword} disabled={turnoverPasswordChecking || !turnoverPassword}>
              {turnoverPasswordChecking ? "Checking..." : "Continue"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Position Turnover Dialog */}
      <Dialog open={turnoverRow !== null} onOpenChange={(open) => { if (!open) closeTurnover(); }}>
        <DialogContent className="border-[#E0E0E0]">
          <DialogHeader>
            <DialogTitle className="text-[#1A1A1A]">Turn over position</DialogTitle>
            <DialogDescription className="text-[#6C757D]">
              {turnoverRow?.talent_group
                ? `Hand over the ${turnoverRow.talent_group} director position to a new person.`
                : `Hand over the ${positionLabels[turnoverRow?.position ?? ""] ?? "position"} to a new person.`}{" "}
              {user.role === "ssfgo" && turnoverRow?.holder_email !== user.email
                ? "The outgoing holder's account will be deactivated and they will be signed out."
                : "Your account will be deactivated and you will no longer be able to sign in."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {turnoverError && (
              <Alert variant="destructive">
                <AlertDescription>{turnoverError}</AlertDescription>
              </Alert>
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant={turnoverMode === "new" ? "default" : "outline"}
                onClick={() => setTurnoverMode("new")}
                disabled={turnoverSubmitting}
              >
                Create a new user
              </Button>
              <Button
                type="button"
                variant={turnoverMode === "existing" ? "default" : "outline"}
                onClick={() => setTurnoverMode("existing")}
                disabled={turnoverSubmitting}
              >
                Select an existing user
              </Button>
            </div>
            {turnoverMode === "new" ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="turnover-name">New holder's full name</Label>
                  <Input
                    id="turnover-name"
                    value={turnoverForm.name}
                    onChange={(e) => setTurnoverForm((f) => ({ ...f, name: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="turnover-email">New holder's email (username)</Label>
                  <Input
                    id="turnover-email"
                    type="email"
                    value={turnoverForm.email}
                    onChange={(e) => setTurnoverForm((f) => ({ ...f, email: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="turnover-suffix">Post-Nominal / Suffix (optional)</Label>
                  <Input
                    id="turnover-suffix"
                    placeholder="e.g., LPT, MAEd, PhD"
                    value={turnoverForm.suffix}
                    onChange={(e) => setTurnoverForm((f) => ({ ...f, suffix: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="turnover-password">Temporary password (min. 8 characters)</Label>
                  <Input
                    id="turnover-password"
                    type="password"
                    value={turnoverForm.password}
                    onChange={(e) => setTurnoverForm((f) => ({ ...f, password: e.target.value }))}
                  />
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="turnover-existing">Existing user</Label>
                <Select value={turnoverExistingUserId} onValueChange={setTurnoverExistingUserId}>
                  <SelectTrigger id="turnover-existing">
                    <SelectValue placeholder={turnoverCandidatesError ?? (turnoverCandidates.length ? "Choose a user" : "No other active accounts with this role. Create a new user instead.")} />
                  </SelectTrigger>
                  <SelectContent>
                    {turnoverCandidates.map((candidate) => (
                      <SelectItem key={String(candidate.id)} value={String(candidate.id)}>
                        {candidate.display_name ?? candidate.name} ({candidate.email})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeTurnover} disabled={turnoverSubmitting}>
              Cancel
            </Button>
            <Button
              onClick={() => setTurnoverConfirmOpen(true)}
              disabled={
                turnoverSubmitting ||
                (turnoverMode === "new"
                  ? !turnoverForm.name.trim() || !turnoverForm.email.trim() || turnoverForm.password.length < 8
                  : !turnoverExistingUserId)
              }
            >
              {turnoverSubmitting ? "Turning over..." : "Turn over"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Final Turnover Confirmation */}
      <Dialog
        open={turnoverConfirmOpen}
        onOpenChange={(open) => { if (!open && !turnoverSubmitting) setTurnoverConfirmOpen(false); }}
      >
        <DialogContent className="border-[#E0E0E0]">
          <DialogHeader>
            <DialogTitle className="text-[#1A1A1A]">Confirm turnover</DialogTitle>
            <DialogDescription className="text-[#6C757D]">
              Are you sure you want to turn over this position? This cannot be undone.
              {turnoverRow && turnoverRow.holder_email === user.email
                ? " Your account will be deactivated and you will be signed out."
                : " The outgoing holder's account will be deactivated."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTurnoverConfirmOpen(false)} disabled={turnoverSubmitting}>
              Back
            </Button>
            <Button onClick={submitTurnover} disabled={turnoverSubmitting}>
              {turnoverSubmitting ? "Turning over..." : "Yes, turn over"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Account Activation Confirmation Dialog */}
      <Dialog
        open={showActivationConfirmation}
        onOpenChange={setShowActivationConfirmation}
      >
        <DialogContent className="border-[#E0E0E0]">
          <DialogHeader>
            <DialogTitle className="text-[#1A1A1A]">
              Confirm Account Activation
            </DialogTitle>
            <DialogDescription className="text-[#6C757D]">
              Are you sure you want to activate this account?
            </DialogDescription>
          </DialogHeader>

          {selectedUserForActivation && (
            <div className="space-y-4 py-4">
              <div className="flex items-center justify-between p-3 bg-[#F8F9FA] rounded-md border border-[#E0E0E0]">
                <span className="text-sm text-[#6C757D]">
                  User:
                </span>
                <span className="text-[#1A1A1A]">
                  {selectedUserForActivation.name}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 bg-[#F8F9FA] rounded-md border border-[#E0E0E0]">
                <span className="text-sm text-[#6C757D]">
                  Email:
                </span>
                <span className="text-[#1A1A1A]">
                  {selectedUserForActivation.email}
                </span>
              </div>
              <Alert className="bg-green-50 border-green-200">
                <CheckCircle className="w-4 h-4 text-green-600" />
                <AlertDescription className="text-green-700">
                  This account will be reactivated and the user
                  will regain access to the system.
                </AlertDescription>
              </Alert>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setShowActivationConfirmation(false)
              }
            >
              Cancel
            </Button>
            <Button
              onClick={confirmActivation}
              className="bg-[#7A1E1E] hover:bg-[#6A1919]"
            >
              <UserCheck className="w-4 h-4 mr-2" />
              Activate Account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Logout Confirmation Dialog */}
      <Dialog
        open={showLogoutConfirmation}
        onOpenChange={setShowLogoutConfirmation}
      >
        <DialogContent className="border-[#E0E0E0]">
          <DialogHeader>
            <DialogTitle className="text-[#1A1A1A]">
              Confirm Logout
            </DialogTitle>
            <DialogDescription className="text-[#6C757D]">
              Are you sure you want to logout? You will be
              redirected to the login page.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowLogoutConfirmation(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                setShowLogoutConfirmation(false);
                onLogout();
              }}
              variant="destructive"
            >
              <LogOut className="w-4 h-4 mr-2" />
              Logout
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}