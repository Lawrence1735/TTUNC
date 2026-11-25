import { useState, memo } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { LogOut, ChevronRight, User, Lock } from './ui/icons';
import { getTalentGroupName } from './ui/unc-colors';
import { getAdminLikeRoleLabel, isAdminLikeRole } from '../constants/roles';
import { DashboardTopBar } from './DashboardTopBar';
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from './ui/dropdown-menu';

interface DashboardHeaderProps {
  user: {
    name: string;
    display_name?: string;
    studentId?: string;
    email?: string;
    role: string;
    talentGroup?: string;
  };
  onLogout: () => void;
  dashboardTitle: string;
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  navigationPath?: Array<{ label: string; onClick?: () => void }>;
  onNavigateToSettings?: (tab?: 'account' | 'security' | 'administration' | 'logout') => void;
}

function DashboardHeaderComponent({
  user,
  onLogout,
  dashboardTitle,
  unreadNotifications,
  onNotificationsClick,
  navigationPath,
  onNavigateToSettings,
}: DashboardHeaderProps) {
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const normalizedRole = String(user.role || '').toLowerCase();
  const hasTalentGroup = Boolean(user.talentGroup);
  const showTraineeLikeBadge = (normalizedRole === 'trainee' || (normalizedRole === 'student' && hasTalentGroup));

  const userRecord = user as Record<string, unknown>;
  const normalizedTalentGroup =
    (typeof user.talentGroup === 'string' && user.talentGroup.trim())
    || (typeof userRecord.talent_group === 'string' && userRecord.talent_group.trim())
    || '';
  const rawPhoto = userRecord.photo_url ?? userRecord.photoUrl ?? userRecord.photo_path ?? userRecord.avatar_url ?? userRecord.avatar;
  const photoPath = typeof rawPhoto === 'string' ? rawPhoto.trim() : '';
  const photoSrc = photoPath
    ? (photoPath.startsWith('http://') || photoPath.startsWith('https://')
      ? photoPath
      : `${import.meta.env.VITE_API_URL ?? 'http://localhost:8000'}/storage/${photoPath.replace(/^\/+/, '')}`)
    : null;
  const nameParts = String(user.name || '').trim().split(/\s+/).filter(Boolean);
  const fallbackInitials = nameParts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'U';
  const secondaryDefaultLabel = normalizedTalentGroup
    ? getTalentGroupName(normalizedTalentGroup)
    : (isAdminLikeRole(normalizedRole)
      ? getAdminLikeRoleLabel(normalizedRole)
      : normalizedRole === 'director'
        ? 'Director'
        : showTraineeLikeBadge
          ? 'Trainee'
          : normalizedRole === 'scholar'
            ? 'Scholar'
            : 'Student');

  const breadcrumbs = navigationPath && navigationPath.length > 0 ? (
    <nav aria-label="Breadcrumb" className="pb-3">
      <ol className="flex items-center flex-wrap gap-2 text-xs sm:text-sm">
        {navigationPath.map((item, index) => (
          <li key={index} className="flex items-center gap-2">
            {index > 0 && <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />}
            {item.onClick ? (
              <button
                onClick={item.onClick}
                className="text-muted-foreground hover:text-[#7A1E1E] transition-colors min-h-[44px] flex items-center"
                aria-label={`Navigate to ${item.label}`}
              >
                {item.label}
              </button>
            ) : (
              <span className="text-[#7A1E1E] font-medium" aria-current="page">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  ) : null;

  return (
    <>
    <DashboardTopBar
      subtitle={dashboardTitle}
      userName={user.display_name ?? user.name}      userRoleLabel={secondaryDefaultLabel}
      unreadNotifications={unreadNotifications}
      onNotificationsClick={onNotificationsClick}
      userAvatar={
        <Avatar className="w-8 h-8 border border-[#7A1E1E]/20 flex-shrink-0">
          {photoSrc && <AvatarImage src={photoSrc} alt={`${user.name} profile photo`} />}
          <AvatarFallback className="bg-[#F9EAEA] text-[#7A1E1E] text-[11px] font-semibold">
            {photoSrc ? fallbackInitials : <User className="w-4 h-4" aria-hidden="true" />}
          </AvatarFallback>
        </Avatar>
      }
      menuContent={
        <>
          <DropdownMenuLabel>My Account</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {onNavigateToSettings && (
            <>
              <DropdownMenuItem onClick={() => onNavigateToSettings('account')}>
                <User className="w-4 h-4 mr-2" aria-hidden="true" />
                Account Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onNavigateToSettings('security')}>
                <Lock className="w-4 h-4 mr-2" aria-hidden="true" />
                Security
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={() => setShowLogoutConfirmation(true)} variant="destructive">
            <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
            Logout
          </DropdownMenuItem>
        </>
      }
      footer={breadcrumbs}
    />

    {/* Logout Confirmation Dialog */}
    <Dialog open={showLogoutConfirmation} onOpenChange={setShowLogoutConfirmation}>
      <DialogContent className="border-[#E0E0E0]" aria-describedby="logout-description">
        <DialogHeader>
          <DialogTitle className="text-[#1A1A1A]">Confirm Logout</DialogTitle>
          <DialogDescription id="logout-description" className="text-[#6C757D]">
            Are you sure you want to logout? You will be redirected to the login page.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-2 mt-4">
          <Button
            variant="outline"
            onClick={() => setShowLogoutConfirmation(false)}
            className="min-h-[44px] w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              setShowLogoutConfirmation(false);
              onLogout();
            }}
            className="min-h-[44px] w-full sm:w-auto"
          >
            <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
            Logout
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}

export const DashboardHeader = memo(DashboardHeaderComponent);