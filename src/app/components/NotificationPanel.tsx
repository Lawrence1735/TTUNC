import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { ScrollArea } from './ui/scroll-area';
import { Bell, CheckCircle, AlertCircle, Calendar, Package, FileText, Music, Users, X } from './ui/icons';
import type { Notification } from '../App';

export interface NotificationPagination {
  currentPage: number;
  lastPage: number;
  disabled?: boolean;
  onPageChange: (page: number) => void;
}

interface NotificationPanelProps {
  notifications: Notification[];
  onMarkAsRead: (notificationId: string) => void;
  onMarkAllAsRead: () => void;
  onDeleteNotification: (notificationId: string) => void;
  onNotificationClick?: (notification: Notification) => void;
  pagination?: NotificationPagination;
  onClose: () => void;
}

export function NotificationPanel({
  notifications,
  onMarkAsRead,
  onMarkAllAsRead,
  onDeleteNotification,
  onNotificationClick,
  pagination,
  onClose
}: NotificationPanelProps) {
  const unreadCount = notifications.filter(n => !n.read).length;

  const getTypeLabel = (type: Notification['type']) => {
    switch (type) {
      case 'application':
        return 'Application';
      case 'engagement':
        return 'Engagement';
      case 'inventory':
        return 'Inventory';
      case 'attendance':
        return 'Attendance';
      case 'document':
        return 'Document';
      case 'instrument':
        return 'Instrument';
      case 'endorsement':
        return 'Endorsement';
      case 'request':
        return 'Request';
      case 'evaluation':
        return 'Evaluation';
      case 'acceptance':
        return 'Acceptance';
      case 'interview':
        return 'Interview';
      default:
        return 'General';
    }
  };

  const getNotificationIcon = (type: Notification['type']) => {
    switch (type) {
      case 'application':
        return <FileText className="w-4 h-4 text-blue-600" />;
      case 'engagement':
        return <Calendar className="w-4 h-4 text-purple-600" />;
      case 'inventory':
        return <Package className="w-4 h-4 text-orange-600" />;
      case 'attendance':
        return <CheckCircle className="w-4 h-4 text-green-600" />;
      case 'document':
        return <FileText className="w-4 h-4 text-indigo-600" />;
      case 'instrument':
        return <Music className="w-4 h-4 text-pink-600" />;
      case 'endorsement':
        return <Users className="w-4 h-4 text-teal-600" />;
      case 'request':
        return <AlertCircle className="w-4 h-4 text-yellow-600" />;
      case 'evaluation':
        return <CheckCircle className="w-4 h-4 text-[#7A1E1E]" />;
      case 'acceptance':
        return <CheckCircle className="w-4 h-4 text-green-600" />;
      default:
        return <Bell className="w-4 h-4 text-[#6c757d]" />;
    }
  };

  const getNotificationColor = (type: Notification['type']) => {
    switch (type) {
      case 'application':
        return 'border-l-blue-500';
      case 'engagement':
        return 'border-l-purple-500';
      case 'inventory':
        return 'border-l-orange-500';
      case 'attendance':
        return 'border-l-green-500';
      case 'document':
        return 'border-l-indigo-500';
      case 'instrument':
        return 'border-l-pink-500';
      case 'endorsement':
        return 'border-l-teal-500';
      case 'request':
        return 'border-l-yellow-500';
      case 'evaluation':
        return 'border-l-[#7A1E1E]';
      case 'acceptance':
        return 'border-l-green-500';
      default:
        return 'border-l-gray-500';
    }
  };

  const formatDate = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor(diff / (1000 * 60));

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days}d ago`;
    
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });
  };

  const handleNotificationTap = (notification: Notification) => {
    if (!notification.read) {
      onMarkAsRead(notification.id);
    }

    if (onNotificationClick) {
      onNotificationClick(notification);
      return;
    }

    if (notification.actionUrl) {
      window.location.assign(notification.actionUrl);
    }
  };

  return (
    <Card className="fixed top-16 right-2 sm:right-4 w-[calc(100vw-16px)] sm:w-[360px] md:w-[380px] h-[calc(100vh-5rem)] sm:h-[min(78vh,560px)] shadow-xl border-[#e0e0e0] z-50 flex flex-col overflow-hidden">
      <CardHeader className="pb-2 px-4 pt-3 border-b border-[#e0e0e0]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#7A1E1E]" />
            <CardTitle className="text-[#7A1E1E] text-lg">Notifications</CardTitle>
            {unreadCount > 0 && (
              <Badge className="bg-[#7A1E1E] text-white text-[10px] h-5 px-2">
                {unreadCount} new
              </Badge>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-7 w-7 p-0"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
        {unreadCount > 0 && (
          <CardDescription className="text-[#6c757d] text-xs flex items-center justify-between mt-1.5">
            <span>You have {unreadCount} unread notification{unreadCount !== 1 ? 's' : ''}</span>
            <Button
              variant="link"
              size="sm"
              onClick={onMarkAllAsRead}
              className="text-[#7A1E1E] h-auto p-0 text-[11px]"
            >
              Mark all as read
            </Button>
          </CardDescription>
        )}
      </CardHeader>
      <ScrollArea className="flex-1 min-h-0 h-full overscroll-contain">
        <CardContent className="p-0">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Bell className="w-12 h-12 text-[#6c757d] mb-3 opacity-30" />
              <p className="text-[#6c757d] text-sm">No notifications yet</p>
              <p className="text-[#6c757d] text-xs mt-1">We'll notify you when something new happens</p>
            </div>
          ) : (
            <div className="divide-y divide-[#f0f0f0]">
              {notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`group p-3 hover:bg-gray-50 transition-colors border-l-[3px] ${getNotificationColor(notification.type)} ${
                    !notification.read ? 'bg-blue-50/30' : ''
                  } ${notification.actionUrl || onNotificationClick ? 'cursor-pointer' : ''}`}
                  onClick={() => handleNotificationTap(notification)}
                >
                  <div className="flex items-start space-x-2.5">
                    <div className="flex-shrink-0 mt-0.5">
                      {getNotificationIcon(notification.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className={`text-[13px] leading-4.5 ${!notification.read ? 'font-semibold text-[#7A1E1E]' : 'text-[#374151]'}`}>
                          {notification.title}
                        </p>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteNotification(notification.id);
                          }}
                          className="h-5 w-5 p-0 ml-2 text-[#9ca3af] hover:text-[#b91c1c]"
                          aria-label="Delete notification"
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </div>
                      <p className="text-[11px] text-[#6c757d] mt-1 leading-4 break-words">
                        {notification.message}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4 border-[#d8dce3] text-[#5b6472]">
                          {getTypeLabel(notification.type)}
                        </Badge>
                        <Badge className={`text-[9px] px-1.5 py-0 h-4 ${notification.read ? 'bg-[#e9eef5] text-[#5b6472]' : 'bg-[#7A1E1E] text-white'}`}>
                          {notification.read ? 'Read' : 'Unread'}
                        </Badge>
                        <span className="text-[11px] text-[#6c757d] ml-auto">
                          {formatDate(notification.createdAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-end mt-1.5">
                        {!notification.read ? (
                          <Button
                            variant="link"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMarkAsRead(notification.id);
                            }}
                            className="text-[#7A1E1E] h-auto p-0 text-[11px]"
                          >
                            Mark as read
                          </Button>
                        ) : (
                          <span className="text-[11px] text-[#8b95a1]">Seen</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </ScrollArea>
      {pagination && pagination.lastPage > 1 && (
        <div className="flex items-center justify-between border-t border-[#e0e0e0] px-4 py-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={pagination.disabled || pagination.currentPage <= 1}
            onClick={() => pagination.onPageChange(pagination.currentPage - 1)}
          >
            Newer
          </Button>
          <span className="text-xs text-[#6c757d]" aria-live="polite">
            Page {pagination.currentPage} of {pagination.lastPage}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={pagination.disabled || pagination.currentPage >= pagination.lastPage}
            onClick={() => pagination.onPageChange(pagination.currentPage + 1)}
          >
            Older
          </Button>
        </div>
      )}
    </Card>
  );
}