import { Bell } from './ui/icons';

interface NotificationBellProps {
  unreadCount: number;
  onClick: () => void;
}

export function NotificationBell({ unreadCount, onClick }: NotificationBellProps) {
  return (
    <button
      type="button"
      className="relative h-9 w-9 rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#7A1E1E] hover:border-[#7A1E1E] transition-colors duration-150 flex items-center justify-center"
      onClick={onClick}
      aria-label={unreadCount > 0 ? `Notifications — ${unreadCount} unread` : 'Notifications — no unread'}
      aria-haspopup="dialog"
    >
      <Bell className="w-4 h-4" aria-hidden="true" />
      {unreadCount > 0 && (
        <span
          className="absolute -top-1 -right-1 h-4 min-w-4 px-1 flex items-center justify-center rounded-full bg-[#7A1E1E] text-white text-[9px] font-bold"
          aria-hidden="true"
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}
