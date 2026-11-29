import type { ReactNode } from 'react';
import { Settings as SettingsIcon, User } from './ui/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { NotificationBell } from './NotificationBell';

interface DashboardTopBarProps {
  subtitle: string;
  userName: string;
  userRoleLabel: string;
  userAvatar?: ReactNode;
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  menuContent: ReactNode;
  footer?: ReactNode;
}

export function DashboardTopBar({
  subtitle,
  userName,
  userRoleLabel,
  userAvatar,
  unreadNotifications = 0,
  onNotificationsClick,
  menuContent,
  footer,
}: DashboardTopBarProps) {
  return (
    <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-50" role="banner">
      <div className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px]">
        <div className="h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div>
              <div className="text-xl leading-tight">
                <span className="font-bold text-[#0F172A]">Talent</span>
                <span className="text-[#0F172A]">Track</span>
                <span className="font-bold text-[#7A1E1E]">UNC</span>
              </div>
              <p className="text-xs text-[#64748B] leading-none mt-0.5">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {onNotificationsClick && (
              <NotificationBell
                unreadCount={unreadNotifications}
                onClick={onNotificationsClick}
              />
            )}

            <div className="hidden md:flex items-center gap-2.5 pl-3 border-l border-[#E2E8F0]">
              {userAvatar ?? (
                <div className="w-8 h-8 rounded-full bg-[#F9EAEA] border border-[#7A1E1E]/20 flex items-center justify-center flex-shrink-0">
                  <User className="w-4 h-4 text-[#7A1E1E]" aria-hidden="true" />
                </div>
              )}
              <div className="text-right">
                <p className="text-[13px] font-semibold text-[#0F172A] leading-tight">{userName}</p>
                <p className="text-[11px] text-[#64748B] leading-none mt-0.5">{userRoleLabel}</p>
              </div>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="flex items-center gap-1.5 border border-[#7A1E1E] rounded-lg px-3 py-1.5 text-sm font-medium text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white transition-colors duration-200"
                  aria-label="Open settings menu"
                >
                  <SettingsIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Settings</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {menuContent}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {footer}
      </div>
    </header>
  );
}
