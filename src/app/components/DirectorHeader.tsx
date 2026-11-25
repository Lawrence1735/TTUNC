import { authService } from '../services/authService';
import { Bell, User, Settings, Lock, Shield, LogOut } from './ui/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { getTalentGroupName } from './ui/unc-colors';

const directorTitleMap: Record<string, string> = {
  'marching-band': 'Band Master',
  'majorettes': 'Majorette Coordinator',
  'glee-club': 'Choir Master',
  'dance-club': 'Dance Coordinator',
};

export const getDirectorTitle = (talentGroup: string) =>
  directorTitleMap[talentGroup] || getTalentGroupName(talentGroup);

export type DirectorSettingsTab = 'account' | 'security' | 'administration';

interface DirectorHeaderProps {
  userName: string;
  talentGroup: string;
  talentGroups?: string[];
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  onOpenSettings: (tab: DirectorSettingsTab) => void;
  onBackToDashboard?: () => void;
  onLogout: () => void;
}

export function DirectorHeader({
  userName,
  talentGroup,
  talentGroups = [],
  unreadNotifications = 0,
  onNotificationsClick,
  onOpenSettings,
  onBackToDashboard,
  onLogout,
}: DirectorHeaderProps) {
  return (
    <header className="h-20 bg-white border-b border-[#E2E8F0] sticky top-0 z-50 flex items-center" role="banner">
      <div className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px] flex items-center justify-between">

        {/* Left: branding */}
        <div className="flex items-center gap-3">
          <div>
            <div className="text-xl leading-tight">
              <span className="font-bold text-[#0F172A]">Talent</span>
              <span className="text-[#0F172A]">Track</span>
              <span className="font-bold text-[#7A1E1E]">UNC</span>
            </div>
            <p className="text-[11px] text-[#64748B] leading-none mt-0.5">Director Dashboard</p>
          </div>
        </div>

        {/* Right: notifications + user card + settings */}
        <div className="flex items-center gap-3">
          <button
            onClick={onNotificationsClick}
            className="relative w-9 h-9 flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white hover:border-[#7A1E1E] hover:text-[#7A1E1E] text-[#475569] transition-colors"
            aria-label={unreadNotifications > 0 ? `Notifications — ${unreadNotifications} unread` : 'Notifications'}
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 h-4 w-4 flex items-center justify-center rounded-full bg-[#7A1E1E] text-white text-[9px] font-bold" aria-hidden="true">
                {unreadNotifications}
              </span>
            )}
          </button>

          <div className="hidden md:flex items-center gap-2.5 pl-3 border-l border-[#E2E8F0]">
            <div className="w-8 h-8 rounded-full bg-[#F9EAEA] border border-[#7A1E1E]/20 flex items-center justify-center flex-shrink-0">
              <User className="w-4 h-4 text-[#7A1E1E]" aria-hidden="true" />
            </div>
            <div className="text-right">
              <p className="text-[13px] font-semibold text-[#0F172A] leading-tight">{userName}</p>
              <p className="text-[11px] text-[#64748B] leading-none mt-0.5">
                <span className="inline-flex px-1.5 py-0.5 border border-[#E2E8F0] rounded-md bg-white">{getDirectorTitle(talentGroup)}</span>
              </p>
            </div>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="flex items-center gap-1.5 border border-[#7A1E1E] rounded-lg px-3 py-1.5 text-sm font-medium text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white transition-colors duration-200"
                aria-label="Open settings menu"
              >
                <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Settings</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>My Account</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {talentGroups.length > 1 && (
                <>
                  <DropdownMenuLabel className="text-[11px] text-[#64748B]">Talent group</DropdownMenuLabel>
                  {talentGroups.map((group) => (
                    <DropdownMenuItem
                      key={group}
                      disabled={group === talentGroup}
                      onClick={() => {
                        authService.switchTalentGroup(group)
                          .then(() => window.location.reload())
                          .catch(() => window.alert('Could not switch talent group.'));
                      }}
                    >
                      {getTalentGroupName(group)}{group === talentGroup ? ' (current)' : ''}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onClick={() => onOpenSettings('account')}>
                <User className="w-4 h-4 mr-2" aria-hidden="true" />
                Account Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onOpenSettings('security')}>
                <Lock className="w-4 h-4 mr-2" aria-hidden="true" />
                Security
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onOpenSettings('administration')}>
                <Shield className="w-4 h-4 mr-2" aria-hidden="true" />
                Administration
              </DropdownMenuItem>
              {onBackToDashboard && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={onBackToDashboard}>
                    <User className="w-4 h-4 mr-2" aria-hidden="true" />
                    Back to Dashboard
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onLogout} variant="destructive">
                <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />
                Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
