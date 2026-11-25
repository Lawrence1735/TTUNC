import { useState, useEffect, useCallback } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { ScrollArea } from './ui/scroll-area';
import { Textarea } from './ui/textarea';
import { NotificationPanel, type NotificationPagination } from './NotificationPanel';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Calendar, MapPin, Clock, Users, LogOut, Bell, Music, User, Award, GraduationCap, Settings as SettingsIcon, Lock, Download } from './ui/icons';
import { toast } from 'sonner';
import type { User as UserType, Notification } from '../App';
import { getTalentGroupName } from './ui/unc-colors';
import { 
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
// ── Accessibility components (WCAG 2.1 AA / ISO 9241 / ISO 25010) ──────────────
import { SkipToContent } from './accessibility';
import engagementService, {
  type Engagement as ApiEngagement,
  type EngagementAttendance,
} from '../services/engagementService';
import { DashboardQuickStatCard } from './ui/DashboardQuickStatCard';
import { isTrainingActiveStatus } from '../utils/status';
import { getAdminLikeRoleLabel, isAdminLikeRole } from '../constants/roles';

type SessionScope = 'all' | 'upcoming' | 'completed';

interface EngagementDashboardProps {
  user: UserType;
  onLogout: () => void;
  initialSection?: 'engagements' | 'rehearsals';
  initialRehearsalMode?: 'list' | 'calendar';
  initialRehearsalDate?: string;
  notifications: Notification[];
  unreadNotificationCount?: number;
  notificationPagination?: NotificationPagination;
  onMarkNotificationRead: (notificationId: string) => void;
  onDeleteNotification?: (notificationId: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onNavigate?: (view: 'scholar' | 'member-profile' | 'training' | 'engagement' | 'scholarship' | 'settings', tab?: 'account' | 'security' | 'administration' | 'logout') => void;
}


export function EngagementDashboard({
  user,
  onLogout,
  initialSection,
  initialRehearsalMode,
  initialRehearsalDate,
  notifications,
  unreadNotificationCount,
  notificationPagination,
  onMarkNotificationRead,
  onDeleteNotification,
  onMarkAllNotificationsRead,
  onNavigate
}: EngagementDashboardProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [activeTab, setActiveTab] = useState<'engagements' | 'rehearsals'>(initialSection ?? 'engagements');
  const [hiddenNotifIds, setHiddenNotifIds] = useState<string[]>([]);
  const [engagements, setEngagements] = useState<ApiEngagement[]>([]);
  const [rehearsals, setRehearsals] = useState<ApiEngagement[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<EngagementAttendance[]>([]);
  const [selectedSession, setSelectedSession] = useState<ApiEngagement | null>(null);
  const [showSessionDetails, setShowSessionDetails] = useState(false);
  const [showExcuseDialog, setShowExcuseDialog] = useState(false);
  const [excuseReason, setExcuseReason] = useState('');
  const [excuseTarget, setExcuseTarget] = useState<ApiEngagement | null>(null);
  const [excuseAttachment, setExcuseAttachment] = useState<File | null>(null);
  const [isSubmittingExcuse, setIsSubmittingExcuse] = useState(false);
  const [engagementDisplayMode, setEngagementDisplayMode] = useState<'list' | 'calendar'>('list');
  const [engagementCalendarViewDate, setEngagementCalendarViewDate] = useState(() => ({
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
  }));
  const [selectedEngagementDate, setSelectedEngagementDate] = useState<string | null>(null);
  const [rehearsalDisplayMode, setRehearsalDisplayMode] = useState<'list' | 'calendar'>(initialRehearsalMode ?? 'list');
  const [rehearsalCalendarViewDate, setRehearsalCalendarViewDate] = useState(() => ({
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
  }));
  const [selectedRehearsalDate, setSelectedRehearsalDate] = useState<string | null>(null);
  const [engagementScope, setEngagementScope] = useState<SessionScope>('all');
  const [rehearsalScope, setRehearsalScope] = useState<SessionScope>('all');

  const refreshSessions = useCallback(async () => {
    try {
      const [engagementRows, rehearsalRows, attendanceRows] = await Promise.all([
        engagementService.getEngagements(),
        engagementService.getRehearsals(),
        engagementService.getAttendance(),
      ]);
      setAttendanceRows(attendanceRows);
      setEngagements(engagementRows);
      setRehearsals(rehearsalRows);
    } catch (error) {
      console.error('Failed to refresh engagement attendance.', error);
    }
  }, [user.id]);

  useEffect(() => {
    void refreshSessions();

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshSessions();
      }
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshSessions();
      }
    }, 30000);

    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [refreshSessions]);

  useEffect(() => {
    if (initialSection) {
      setActiveTab(initialSection);
    }
  }, [initialSection]);

  useEffect(() => {
    if (initialRehearsalMode) {
      setRehearsalDisplayMode(initialRehearsalMode);
    }
  }, [initialRehearsalMode]);

  useEffect(() => {
    if (!initialRehearsalDate || !/^\d{4}-\d{2}-\d{2}$/.test(initialRehearsalDate)) {
      return;
    }

    setSelectedRehearsalDate(initialRehearsalDate);
    const selectedDate = new Date(`${initialRehearsalDate}T00:00:00`);
    if (!Number.isNaN(selectedDate.getTime())) {
      setRehearsalCalendarViewDate({
        year: selectedDate.getFullYear(),
        month: selectedDate.getMonth(),
      });
    }
  }, [initialRehearsalDate]);

  const visibleNotifications = notifications.filter(n => !hiddenNotifIds.includes(n.id));
  const unreadNotifications = visibleNotifications.filter(n => !n.read);
  const unreadCount = unreadNotificationCount ?? unreadNotifications.length;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const isPastSession = (date: string, time?: string) => {
    const dateKey = String(date).slice(0, 10);
    if (time) {
      const sessionDateTime = new Date(`${dateKey}T${time}`);
      return !Number.isNaN(sessionDateTime.getTime()) && sessionDateTime.getTime() < now.getTime();
    }

    return new Date(`${dateKey}T00:00:00`).getTime() < startOfToday.getTime();
  };
  const isWithinExcuseWindow = (date: string) => {
    const dateKey = String(date).slice(0, 10);
    const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2);
    const cutoffKey = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    return dateKey >= cutoffKey;
  };

  const matchesScope = (session: ApiEngagement, scope: SessionScope) =>
    scope === 'all' || (scope === 'upcoming') !== isPastSession(session.date, session.time);
  const upcomingEngagements = engagements.filter(e => !isPastSession(e.date, e.time));
  const pastEngagements = engagements.filter(e => isPastSession(e.date, e.time));
  const upcomingRehearsals = rehearsals.filter(r => !isPastSession(r.date, r.time));
  const pastRehearsals = rehearsals.filter(r => isPastSession(r.date, r.time));

  const sortSessions = (rows: ApiEngagement[]) => {
    return [...rows].sort((a, b) => {
      const aDate = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
      const bDate = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
      const aIsUpcoming = isPastSession(a.date, a.time) ? 1 : 0;
      const bIsUpcoming = isPastSession(b.date, b.time) ? 1 : 0;
      if (aIsUpcoming !== bIsUpcoming) return aIsUpcoming - bIsUpcoming;
      if (aIsUpcoming === 0) return aDate - bDate;
      return bDate - aDate;
    });
  };

  const formatDateKey = (value: string | Date) => {
    if (typeof value === 'string') {
      if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
      const parsed = new Date(value);
      if (Number.isNaN(parsed.getTime())) return '';
      return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
    }

    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  };

  const sortedEngagementSessions = sortSessions(engagements);
  const engagementEventsByDate = (() => {
    const map = new Map<string, ApiEngagement[]>();
    sortedEngagementSessions.forEach((session) => {
      const key = formatDateKey(session.date);
      const existing = map.get(key) || [];
      existing.push(session);
      map.set(key, existing);
    });
    return map;
  })();

  const defaultSelectedEngagementDate = (() => {
    if (sortedEngagementSessions.length === 0) return null;
    const upcoming = sortedEngagementSessions.find((session) => !isPastSession(session.date, session.time));
    return formatDateKey((upcoming || sortedEngagementSessions[0]).date);
  })();

  const resolvedSelectedEngagementDate = selectedEngagementDate || defaultSelectedEngagementDate;
  const selectedEngagementDateEvents = resolvedSelectedEngagementDate
    ? engagementEventsByDate.get(resolvedSelectedEngagementDate) || []
    : [];

  const sortedRehearsalSessions = sortSessions(rehearsals);
  const rehearsalEventsByDate = (() => {
    const map = new Map<string, ApiEngagement[]>();
    sortedRehearsalSessions.forEach((session) => {
      const key = formatDateKey(session.date);
      const existing = map.get(key) || [];
      existing.push(session);
      map.set(key, existing);
    });
    return map;
  })();

  const defaultSelectedRehearsalDate = (() => {
    if (sortedRehearsalSessions.length === 0) return null;
    const upcoming = sortedRehearsalSessions.find((session) => !isPastSession(session.date, session.time));
    return formatDateKey((upcoming || sortedRehearsalSessions[0]).date);
  })();

  const resolvedSelectedRehearsalDate = selectedRehearsalDate || defaultSelectedRehearsalDate;
  const selectedRehearsalDateEvents = resolvedSelectedRehearsalDate
    ? rehearsalEventsByDate.get(resolvedSelectedRehearsalDate) || []
    : [];

  useEffect(() => {
    if (!defaultSelectedEngagementDate) {
      if (selectedEngagementDate !== null) {
        setSelectedEngagementDate(null);
      }
      return;
    }

    if (!selectedEngagementDate || !engagementEventsByDate.has(selectedEngagementDate)) {
      setSelectedEngagementDate(defaultSelectedEngagementDate);
      const selectedDate = new Date(`${defaultSelectedEngagementDate}T00:00:00`);
      setEngagementCalendarViewDate({
        year: selectedDate.getFullYear(),
        month: selectedDate.getMonth(),
      });
    }
  }, [defaultSelectedEngagementDate, selectedEngagementDate]);

  useEffect(() => {
    if (!defaultSelectedRehearsalDate) {
      if (selectedRehearsalDate !== null) {
        setSelectedRehearsalDate(null);
      }
      return;
    }

    if (!selectedRehearsalDate || !rehearsalEventsByDate.has(selectedRehearsalDate)) {
      setSelectedRehearsalDate(defaultSelectedRehearsalDate);
      const selectedDate = new Date(`${defaultSelectedRehearsalDate}T00:00:00`);
      setRehearsalCalendarViewDate({
        year: selectedDate.getFullYear(),
        month: selectedDate.getMonth(),
      });
    }
  }, [defaultSelectedRehearsalDate, selectedRehearsalDate]);

  const normalizeAttendanceStatus = (value: any): 'present' | 'absent' | 'excused' => {
    if (value === 'present' || value === true) return 'present';
    if (value === 'excused') return 'excused';
    return 'absent';
  };

  const getAttendanceStatus = (session: ApiEngagement): 'present' | 'absent' | 'excused' | 'pending_review' | 'upcoming' => {
    const eventId = String(session.series_id ?? session.id);
    const date = String(session.occurrence_date ?? session.date).slice(0, 10);
    const attendance = attendanceRows.find((row) =>
      String(row.engagement_id) === eventId
      && String(row.user_id) === String(user.id)
      && String(row.session_date).slice(0, 10) === date
    );
    if (attendance) return normalizeAttendanceStatus(attendance.status);
    return isPastSession(session.date, session.time) ? 'pending_review' : 'upcoming';
  };
  const selectedSessionAttendanceStatus = selectedSession ? getAttendanceStatus(selectedSession) : null;
  const hasSelectedSessionAttendance = selectedSessionAttendanceStatus !== null
    && ['present', 'absent', 'excused'].includes(selectedSessionAttendanceStatus);

  const getAttendanceBadgeClass = (status: 'present' | 'absent' | 'excused' | 'pending_review' | 'upcoming') => {
    if (status === 'present') return 'bg-green-50 text-green-700 border-green-200';
    if (status === 'absent') return 'bg-red-50 text-red-700 border-red-200';
    if (status === 'excused') return 'bg-blue-50 text-blue-700 border-blue-200';
    if (status === 'upcoming') return 'bg-slate-100 text-slate-700 border-slate-200';
    return 'bg-yellow-50 text-yellow-700 border-yellow-200';
  };

  const formatAttendanceLabel = (status: 'present' | 'absent' | 'excused' | 'pending_review' | 'upcoming') => {
    if (status === 'present') return 'Present';
    if (status === 'absent') return 'Absent';
    if (status === 'excused') return 'Excused';
    if (status === 'upcoming') return 'Upcoming';
    return 'Pending Review';
  };

  const formatSessionTime = (time?: string) => {
    if (!time) return '—';
    const parts = time.split(':');
    const hours = Number(parts[0]);
    const minutes = Number(parts[1] ?? '0');
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return time;

    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  };

  const formatExcuseStatus = (status?: string | null) => {
    if (status === 'approved') return 'Excuse approved';
    if (status === 'rejected') return 'Excuse rejected';
    if (status === 'pending') return 'Excuse pending review';
    return 'No excuse';
  };

  const getExcuseTextClass = (status?: string | null) => {
    if (status === 'approved') return 'text-green-700';
    if (status === 'rejected') return 'text-red-600';
    if (status === 'pending') return 'text-yellow-700';
    return 'text-slate-600';
  };

  const getExcuseBadgeClass = (status?: string | null) => {
    if (status === 'approved') return 'bg-green-50 text-green-700 border-green-200';
    if (status === 'rejected') return 'bg-red-50 text-red-700 border-red-200';
    if (status === 'pending') return 'bg-yellow-50 text-yellow-700 border-yellow-200';
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  const handleOpenExcuseDialog = (session: ApiEngagement) => {
    setExcuseTarget(session);
    setExcuseReason(session.current_user_excuse?.reason || '');
    setExcuseAttachment(null);
    setShowExcuseDialog(true);
  };

  const handleSubmitExcuse = async () => {
    if (!excuseTarget) return;

    const trimmed = excuseReason.trim();
    if (trimmed.length < 10) {
      toast.error('Please provide at least 10 characters for your excuse.');
      return;
    }

    if (!isWithinExcuseWindow(excuseTarget.occurrence_date ?? excuseTarget.date)) {
      toast.error('Excuses can be submitted until the second day after the session.');
      return;
    }

    if (excuseAttachment) {
      const maxBytes = 5 * 1024 * 1024;
      const allowedTypes = [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'image/jpeg',
        'image/png',
      ];

      if (excuseAttachment.size > maxBytes) {
        toast.error('Attachment must be 5MB or less.');
        return;
      }

      if (!allowedTypes.includes(excuseAttachment.type)) {
        toast.error('Unsupported attachment type. Use PDF, DOC, DOCX, JPG, or PNG.');
        return;
      }
    }

    try {
      setIsSubmittingExcuse(true);
      await engagementService.submitExcuse(
        excuseTarget.id,
        trimmed,
        excuseTarget.occurrence_date ?? excuseTarget.date.slice(0, 10),
        excuseAttachment,
      );
      refreshSessions();
      setShowExcuseDialog(false);
      toast.success('Excuse submitted successfully. Your director will review it.');
    } catch (err: any) {
      const apiMessage = err?.response?.data?.message;
      const validationErrors = err?.response?.data?.errors;
      const firstValidationMessage = validationErrors
        ? Object.values(validationErrors).flat().find(Boolean)
        : null;

      toast.error(String(apiMessage || firstValidationMessage || 'Failed to submit excuse. Please try again.'));
    } finally {
      setIsSubmittingExcuse(false);
    }
  };

  const handleMarkNotificationRead = (notificationId: string) => {
    onMarkNotificationRead(notificationId);
  };

  // Scroll to section function
  const scrollToSection = (sectionId: string) => {
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast.success(`Navigated to ${sectionId.replace('-', ' ')}`);
    }
  };

  // Clicking the active card clears its filter; otherwise it applies the filter and scrolls to the table.
  const toggleScope = (
    setScope: (scope: SessionScope) => void,
    current: SessionScope,
    target: SessionScope,
    sectionId: string,
  ) => {
    setScope(current === target ? 'all' : target);
    scrollToSection(sectionId);
  };

  const renderSessionTable = (rows: ApiEngagement[], emptyText: string) => {
    if (rows.length === 0) {
      return (
        <div className="text-center py-8 text-muted-foreground">
          <Calendar className="w-12 h-12 mx-auto mb-3 opacity-50" />
          <p>{emptyText}</p>
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E2E8F0] text-left text-[#6c757d]">
              <th className="py-2 pr-3 font-medium">Session</th>
              <th className="py-2 pr-3 font-medium">Date</th>
              <th className="py-2 pr-3 font-medium">Time</th>
              <th className="py-2 pr-3 font-medium">Venue</th>
              <th className="py-2 font-medium">Attendance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((session) => {
              const attendance = getAttendanceStatus(session);
              return (
                <tr
                  key={`${session.id}-${session.occurrence_date ?? session.date}`}
                  className="border-b border-[#F1F5F9] cursor-pointer hover:bg-[#F8FAFC]"
                  onClick={() => {
                    setSelectedSession(session);
                    setShowSessionDetails(true);
                  }}
                >
                  <td className="py-3 pr-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-[#1A1A1A]">{session.event_name}</span>
                    </div>
                    {session.current_user_excuse?.status && (
                      <span className={`mt-1 inline-flex text-[11px] font-medium ${getExcuseTextClass(session.current_user_excuse.status)}`}>
                        {formatExcuseStatus(session.current_user_excuse.status)}
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-[#6c757d]">{new Date(session.date).toLocaleDateString()}</td>
                  <td className="py-3 pr-3 text-[#6c757d]">{formatSessionTime(session.time)}</td>
                  <td className="py-3 pr-3 text-[#6c757d] max-w-[220px] truncate">{session.venue}</td>
                  <td className="py-3">
                    <Badge className={`${getAttendanceBadgeClass(attendance)} border`}>
                      {formatAttendanceLabel(attendance)}
                    </Badge>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      {/* Skip to main content — WCAG 2.4.1 */}
      <SkipToContent />

      {/* Header */}
      <header className="h-20 bg-white border-b border-[#E2E8F0] sticky top-0 z-50 flex items-center" role="banner">
        <div className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px] flex items-center justify-between">
            {/* Left Section - Logo and Title */}
            <div>
              <div>
                <h1 className="text-xl leading-tight">
                  <span className="font-bold text-[#0F172A]">Talent</span>
                  <span className="text-[#0F172A]">Track</span>
                  <span className="font-bold text-[#7A1E1E]">UNC</span>
                </h1>
                <p className="text-xs text-muted-foreground">
                  {isAdminLikeRole(user.role) ? (user.role === "ssfgo" ? "SSFGO Dashboard" : "Cultural Arts Head Dashboard")
                    : user.role === "director"
                      ? "Director Dashboard"
                      : user.role === "trainee" || isTrainingActiveStatus(user.trainingStatus)
                        ? "Trainee Dashboard"
                        : user.role === "student"
                          ? "Student Dashboard"
                          : "Scholar Dashboard"}
                </p>
              </div>
            </div>
            
            {/* Right Section */}
            <div className="flex items-center gap-3">
              {/* Notification Bell */}
              <div className="relative">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowNotifications(!showNotifications)}
                  className="relative w-9 h-9 p-0 flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white hover:border-[#7A1E1E] hover:text-[#7A1E1E] text-[#475569] transition-colors"
                  aria-label={
                    unreadCount > 0
                      ? `Notifications — ${unreadCount} unread`
                      : 'Notifications — no unread'
                  }
                  aria-expanded={showNotifications}
                  aria-haspopup="dialog"
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <Badge className="absolute -top-1 -right-1 h-4 w-4 flex items-center justify-center p-0 bg-[#7A1E1E] text-white text-[9px] font-bold" aria-hidden="true">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </Badge>
                  )}
                </Button>

                {showNotifications && (
                  <NotificationPanel
                    notifications={visibleNotifications}
                    pagination={notificationPagination}
                    onMarkAsRead={handleMarkNotificationRead}
                    onMarkAllAsRead={() => {
                      if (onMarkAllNotificationsRead) {
                        onMarkAllNotificationsRead();
                        return;
                      }
                      visibleNotifications.filter(n => !n.read).forEach(n => onMarkNotificationRead(n.id));
                    }}
                    onDeleteNotification={(id) => {
                      if (onDeleteNotification) {
                        onDeleteNotification(id);
                        return;
                      }
                      setHiddenNotifIds(prev => [...prev, id]);
                    }}
                    onClose={() => setShowNotifications(false)}
                  />
                )}
              </div>

              {/* User Info */}
              <div className="hidden md:flex items-center gap-2.5 pl-3 border-l border-[#E2E8F0]">
                <div className="w-8 h-8 rounded-full bg-[#F9EAEA] border border-[#7A1E1E]/20 flex items-center justify-center flex-shrink-0">
                  <User className="w-4 h-4 text-[#7A1E1E]" aria-hidden="true" />
                </div>
                <div className="text-right">
                  <p className="text-[13px] font-semibold text-[#0F172A] leading-tight">{user.name}</p>
                  <p className="text-[11px] text-[#64748B] leading-none mt-0.5">
                    {user.talentGroup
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
                  </p>
                </div>
              </div>
              
              {/* Settings Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button 
                    variant="outline" 
                    size="default" 
                    className="flex items-center gap-1.5 border border-[#7A1E1E] rounded-lg px-3 py-1.5 text-sm font-medium text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white transition-colors duration-200 h-auto min-h-0"
                    aria-label="Open settings menu"
                  >
                    <SettingsIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Settings</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>My Account</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onNavigate?.('settings', 'account')}>
                    <User className="w-4 h-4 mr-2" aria-hidden="true" />Account Settings                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onNavigate?.('settings', 'security')}>
                    <Lock className="w-4 h-4 mr-2" aria-hidden="true" />Security                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setShowLogoutConfirmation(true)} variant="destructive">
                    <LogOut className="w-4 h-4 mr-2" aria-hidden="true" />Logout                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
        </div>
      </header>

      {/* Dashboard Navigation - Tabs below header */}
      {onNavigate && (
        <nav className="bg-white border-b border-[#E2E8F0]" aria-label="Dashboard sections">
          <div className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px]">
            <div className="flex gap-0 overflow-x-auto" role="tablist" aria-label="Dashboard views">
              {([
                { key: 'member-profile', label: 'Member Profile', active: false, cb: () => onNavigate('member-profile'), Icon: User },
                { key: 'training',       label: 'Training',       active: false, cb: () => onNavigate('training'),      Icon: GraduationCap },
                { key: 'engagement',     label: 'Engagement',     active: true,  cb: undefined,                          Icon: Calendar },
                { key: 'scholarship',    label: 'Scholarship',    active: false, cb: () => onNavigate('scholarship'),    Icon: Award },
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

      <main id="main-content" className="w-full max-w-[1440px] mx-auto px-4 md:px-[70px] py-6">
        {/* Tabs for Engagements and Rehearsals */}
        <div className="mb-6">
          <div className="flex space-x-1 pb-2" role="tablist" aria-label="Engagement views">
            <button
              role="tab"
              onClick={() => setActiveTab('engagements')}
              aria-selected={activeTab === 'engagements'}
              aria-controls="panel-engagements"
              className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors min-h-[44px] ${
                activeTab === 'engagements'
                  ? 'bg-[#7A1E1E] text-white'
                  : 'text-[#6c757d] hover:bg-gray-100 hover:text-[#1a1a1a]'
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
              Engagements
            </button>
            <button
              role="tab"
              onClick={() => setActiveTab('rehearsals')}
              aria-selected={activeTab === 'rehearsals'}
              aria-controls="panel-rehearsals"
              className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors min-h-[44px] ${
                activeTab === 'rehearsals'
                  ? 'bg-[#7A1E1E] text-white'
                  : 'text-[#6c757d] hover:bg-gray-100 hover:text-[#1a1a1a]'
              }`}
            >
              <Music className="w-4 h-4 shrink-0" aria-hidden="true" />
              Rehearsals
            </button>
          </div>
        </div>

        {/* Engagements Tab Content */}
        {activeTab === 'engagements' && (
          <div id="panel-engagements" role="tabpanel" aria-label="Engagements">
            {/* Quick Stats */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8 max-w-3xl">
              <DashboardQuickStatCard
                label="Upcoming Engagements"
                value={upcomingEngagements.length}
                active={engagementScope === 'upcoming'}
                onClick={() => toggleScope(setEngagementScope, engagementScope, 'upcoming', 'engagement-table')}
              />

              <DashboardQuickStatCard
                label="Completed Engagements"
                value={pastEngagements.length}
                active={engagementScope === 'completed'}
                onClick={() => toggleScope(setEngagementScope, engagementScope, 'completed', 'engagement-table')}
              />
            </div>

            {/* Welcome Section */}
            <div className="mb-8">
              <h2 className="mb-2 text-[#880808]">External Engagements</h2>
              <p className="text-muted-foreground">
                View accepted external performance requests and events.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] gap-6 items-start">
              <section className="order-1 lg:col-start-1" aria-labelledby="engagement-table-heading">
                <Card className="border-[#e0e0e0]" id="engagement-table">
                  <CardHeader>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <CardTitle className="text-[#880808]" id="engagement-table-heading">Engagements</CardTitle>
                        <CardDescription className="text-[#6c757d]">
                          Upcoming and past engagements in one table. Tap a row to view details and attendance.
                        </CardDescription>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant={engagementDisplayMode === 'list' ? 'default' : 'outline'}
                          onClick={() => setEngagementDisplayMode('list')}
                          className={engagementDisplayMode === 'list' ? 'bg-[#7A1E1E] hover:bg-[#6A1919]' : ''}
                        >
                          List View
                        </Button>
                        <Button
                          size="sm"
                          variant={engagementDisplayMode === 'calendar' ? 'default' : 'outline'}
                          onClick={() => setEngagementDisplayMode('calendar')}
                          className={engagementDisplayMode === 'calendar' ? 'bg-[#7A1E1E] hover:bg-[#6A1919]' : ''}
                        >
                          <Calendar className="w-4 h-4 mr-1" />
                          Calendar View
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {engagementDisplayMode === 'list' ? (
                      renderSessionTable(
                        sortedEngagementSessions.filter((s) => matchesScope(s, engagementScope)),
                        engagementScope === 'all' ? 'No engagements available' : `No ${engagementScope} engagements`,
                      )
                    ) : (
                      <div className="grid grid-cols-1 xl:grid-cols-[320px_1fr] gap-4">
                        <div className="border rounded-lg p-4 bg-[#F8FAFC]">
                          <div className="flex items-center justify-between mb-3">
                            <button
                              onClick={() => setEngagementCalendarViewDate((prev) => {
                                const d = new Date(prev.year, prev.month - 1, 1);
                                return { year: d.getFullYear(), month: d.getMonth() };
                              })}
                              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                              type="button"
                              aria-label="Previous month"
                            >
                              ‹
                            </button>
                            <span className="text-sm font-semibold text-[#1A1A1A]">
                              {new Date(engagementCalendarViewDate.year, engagementCalendarViewDate.month, 1).toLocaleDateString('en-US', {
                                month: 'long',
                                year: 'numeric',
                              })}
                            </span>
                            <button
                              onClick={() => setEngagementCalendarViewDate((prev) => {
                                const d = new Date(prev.year, prev.month + 1, 1);
                                return { year: d.getFullYear(), month: d.getMonth() };
                              })}
                              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                              type="button"
                              aria-label="Next month"
                            >
                              ›
                            </button>
                          </div>

                          <div className="grid grid-cols-7 mb-2">
                            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((day) => (
                              <div key={day} className="text-center text-[10px] font-semibold text-slate-400 py-1">{day}</div>
                            ))}
                          </div>

                          <div className="grid grid-cols-7 gap-y-1">
                            {(() => {
                              const { year, month } = engagementCalendarViewDate;
                              const firstDay = new Date(year, month, 1).getDay();
                              const startOffset = (firstDay + 6) % 7;
                              const daysInMonth = new Date(year, month + 1, 0).getDate();
                              const todayKey = formatDateKey(new Date());

                              return (
                                <>
                                  {Array.from({ length: startOffset }).map((_, i) => <div key={`empty-${i}`} />)}
                                  {Array.from({ length: daysInMonth }).map((_, i) => {
                                    const day = i + 1;
                                    const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                                    const hasEvents = engagementEventsByDate.has(dateKey);
                                    const isSelected = resolvedSelectedEngagementDate === dateKey;
                                    const isToday = dateKey === todayKey;

                                    return (
                                      <div key={dateKey} className="flex flex-col items-center">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedEngagementDate(dateKey)}
                                          className={`w-8 h-8 flex items-center justify-center rounded-full text-xs font-medium transition-all ${
                                            isSelected
                                              ? 'bg-[#7A1E1E] text-white'
                                              : hasEvents
                                              ? 'text-[#1A1A1A] hover:bg-white'
                                              : 'text-slate-300 hover:bg-slate-100'
                                          } ${isToday && !isSelected ? 'ring-1 ring-amber-400' : ''}`}
                                          title={hasEvents ? 'Has engagements' : 'No engagements'}
                                        >
                                          {day}
                                        </button>
                                        {hasEvents && (
                                          <div className={`w-1.5 h-1.5 rounded-full mt-0.5 ${isSelected ? 'bg-[#7A1E1E]' : 'bg-green-500'}`} />
                                        )}
                                      </div>
                                    );
                                  })}
                                </>
                              );
                            })()}
                          </div>
                        </div>

                        <Card className="border-[#E2E8F0]">
                          <CardHeader className="pb-3">
                            <CardTitle className="text-base text-[#7A1E1E]">
                              {resolvedSelectedEngagementDate
                                ? `Engagements on ${new Date(`${resolvedSelectedEngagementDate}T00:00:00`).toLocaleDateString()}`
                                : 'Engagement Schedule'}
                            </CardTitle>
                            <CardDescription>Click a calendar day to view engagements.</CardDescription>
                          </CardHeader>
                          <CardContent>
                            <ScrollArea className="h-[360px] pr-3">
                              {selectedEngagementDateEvents.length > 0 ? (
                                <div className="space-y-2">
                                  {selectedEngagementDateEvents.map((session) => (
                                    <button
                                      type="button"
                                      key={`${session.id}-${session.occurrence_date ?? session.date}`}
                                      className="w-full text-left border rounded-lg p-3 hover:bg-[#F8FAFC]"
                                      onClick={() => {
                                        setSelectedSession(session);
                                        setShowSessionDetails(true);
                                      }}
                                    >
                                      <div className="flex flex-wrap items-center gap-2">
                                        <p className="font-medium text-[#1A1A1A]">{session.event_name}</p>
                                      </div>
                                      <p className="text-xs text-[#64748B] mt-1">{new Date(session.date).toLocaleDateString()} • {formatSessionTime(session.time)}</p>
                                      <p className="text-xs text-[#64748B] mt-1">{session.venue}</p>
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-center py-10 text-muted-foreground">
                                  <Calendar className="w-10 h-10 mx-auto mb-2 opacity-50" />
                                  <p>No engagements for this date</p>
                                </div>
                              )}
                            </ScrollArea>
                          </CardContent>
                        </Card>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </section>

              <aside className="order-2 lg:col-start-2 lg:sticky lg:top-24" id="event-guidelines" aria-labelledby="event-guidelines-heading">
                <Card className="border-[#e0e0e0]">
                  <CardHeader>
                    <CardTitle className="text-[#880808] flex items-center" id="event-guidelines-heading">
                      <Users className="w-5 h-5 mr-2" />
                      Event Guidelines
                    </CardTitle>
                    <CardDescription className="text-[#6c757d]">Important reminders for all engagements</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <details open>
                      <summary className="cursor-pointer text-sm font-medium text-[#7A1E1E] mb-3">View reminders</summary>
                      <ul className="space-y-2 text-sm text-[#6c757d]">
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>Arrive at the venue at least 30 minutes before the scheduled time</span>
                        </li>
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>Ensure your uniform and instruments are in excellent condition</span>
                        </li>
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>Notify your director immediately if you cannot attend due to emergencies</span>
                        </li>
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>Maintain professional conduct and represent UNC with pride</span>
                        </li>
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>Follow your director's instructions during performances</span>
                        </li>
                      </ul>
                    </details>
                  </CardContent>
                </Card>
              </aside>
            </div>
          </div>
        )}

        {/* Rehearsals Tab Content */}
        {activeTab === 'rehearsals' && (
          <div id="panel-rehearsals" role="tabpanel" aria-label="Rehearsals">
            {/* Quick Stats */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8 max-w-3xl">
              <DashboardQuickStatCard
                label="Upcoming Rehearsals"
                value={upcomingRehearsals.length}
                active={rehearsalScope === 'upcoming'}
                onClick={() => toggleScope(setRehearsalScope, rehearsalScope, 'upcoming', 'rehearsal-table')}
              />

              <DashboardQuickStatCard
                label="Completed Rehearsals"
                value={pastRehearsals.length}
                active={rehearsalScope === 'completed'}
                onClick={() => toggleScope(setRehearsalScope, rehearsalScope, 'completed', 'rehearsal-table')}
              />
            </div>

            {/* Welcome Section */}
            <div className="mb-8">
              <h2 className="mb-2 text-[#880808]">Practice & Rehearsals</h2>
              <p className="text-muted-foreground">
                View scheduled practice sessions and rehearsals. Director schedules these sessions directly.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] gap-6 items-start">
              <section className="order-1 lg:col-start-1" aria-labelledby="rehearsal-table-heading">
                <Card className="border-[#e0e0e0]" id="rehearsal-table">
                  <CardHeader>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <CardTitle className="text-[#880808]" id="rehearsal-table-heading">Rehearsals</CardTitle>
                        <CardDescription className="text-[#6c757d]">
                          Upcoming and past rehearsals in one table. Tap a row to view details and attendance.
                        </CardDescription>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant={rehearsalDisplayMode === 'list' ? 'default' : 'outline'}
                          onClick={() => setRehearsalDisplayMode('list')}
                          className={rehearsalDisplayMode === 'list' ? 'bg-[#7A1E1E] hover:bg-[#6A1919]' : ''}
                        >
                          List View
                        </Button>
                        <Button
                          size="sm"
                          variant={rehearsalDisplayMode === 'calendar' ? 'default' : 'outline'}
                          onClick={() => setRehearsalDisplayMode('calendar')}
                          className={rehearsalDisplayMode === 'calendar' ? 'bg-[#7A1E1E] hover:bg-[#6A1919]' : ''}
                        >
                          <Calendar className="w-4 h-4 mr-1" />
                          Calendar View
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {rehearsalDisplayMode === 'list' ? (
                      renderSessionTable(
                        sortedRehearsalSessions.filter((s) => matchesScope(s, rehearsalScope)),
                        rehearsalScope === 'all' ? 'No rehearsals available' : `No ${rehearsalScope} rehearsals`,
                      )
                    ) : (
                      <div className="grid grid-cols-1 xl:grid-cols-[320px_1fr] gap-4">
                        <div className="border rounded-lg p-4 bg-[#F8FAFC]">
                          <div className="flex items-center justify-between mb-3">
                            <button
                              onClick={() => setRehearsalCalendarViewDate((prev) => {
                                const d = new Date(prev.year, prev.month - 1, 1);
                                return { year: d.getFullYear(), month: d.getMonth() };
                              })}
                              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                              type="button"
                              aria-label="Previous month"
                            >
                              ‹
                            </button>
                            <span className="text-sm font-semibold text-[#1A1A1A]">
                              {new Date(rehearsalCalendarViewDate.year, rehearsalCalendarViewDate.month, 1).toLocaleDateString('en-US', {
                                month: 'long',
                                year: 'numeric',
                              })}
                            </span>
                            <button
                              onClick={() => setRehearsalCalendarViewDate((prev) => {
                                const d = new Date(prev.year, prev.month + 1, 1);
                                return { year: d.getFullYear(), month: d.getMonth() };
                              })}
                              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                              type="button"
                              aria-label="Next month"
                            >
                              ›
                            </button>
                          </div>

                          <div className="grid grid-cols-7 mb-2">
                            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((day) => (
                              <div key={day} className="text-center text-[10px] font-semibold text-slate-400 py-1">{day}</div>
                            ))}
                          </div>

                          <div className="grid grid-cols-7 gap-y-1">
                            {(() => {
                              const { year, month } = rehearsalCalendarViewDate;
                              const firstDay = new Date(year, month, 1).getDay();
                              const startOffset = (firstDay + 6) % 7;
                              const daysInMonth = new Date(year, month + 1, 0).getDate();
                              const todayKey = formatDateKey(new Date());

                              return (
                                <>
                                  {Array.from({ length: startOffset }).map((_, i) => <div key={`empty-${i}`} />)}
                                  {Array.from({ length: daysInMonth }).map((_, i) => {
                                    const day = i + 1;
                                    const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                                    const hasEvents = rehearsalEventsByDate.has(dateKey);
                                    const isSelected = resolvedSelectedRehearsalDate === dateKey;
                                    const isToday = dateKey === todayKey;

                                    return (
                                      <div key={dateKey} className="flex flex-col items-center">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedRehearsalDate(dateKey)}
                                          className={`w-8 h-8 flex items-center justify-center rounded-full text-xs font-medium transition-all ${
                                            isSelected
                                              ? 'bg-[#7A1E1E] text-white'
                                              : hasEvents
                                              ? 'text-[#1A1A1A] hover:bg-white'
                                              : 'text-slate-300 hover:bg-slate-100'
                                          } ${isToday && !isSelected ? 'ring-1 ring-amber-400' : ''}`}
                                          title={hasEvents ? 'Has rehearsals' : 'No rehearsals'}
                                        >
                                          {day}
                                        </button>
                                        {hasEvents && (
                                          <div className={`w-1.5 h-1.5 rounded-full mt-0.5 ${isSelected ? 'bg-[#7A1E1E]' : 'bg-green-500'}`} />
                                        )}
                                      </div>
                                    );
                                  })}
                                </>
                              );
                            })()}
                          </div>
                        </div>

                        <Card className="border-[#E2E8F0]">
                          <CardHeader className="pb-3">
                            <CardTitle className="text-base text-[#7A1E1E]">
                              {resolvedSelectedRehearsalDate
                                ? `Rehearsals on ${new Date(`${resolvedSelectedRehearsalDate}T00:00:00`).toLocaleDateString()}`
                                : 'Rehearsal Schedule'}
                            </CardTitle>
                            <CardDescription>Click a calendar day to view rehearsals.</CardDescription>
                          </CardHeader>
                          <CardContent>
                            <ScrollArea className="h-[360px] pr-3">
                              {selectedRehearsalDateEvents.length > 0 ? (
                                <div className="space-y-2">
                                  {selectedRehearsalDateEvents.map((session) => (
                                    <button
                                      type="button"
                                      key={`${session.id}-${session.occurrence_date ?? session.date}`}
                                      className="w-full text-left border rounded-lg p-3 hover:bg-[#F8FAFC]"
                                      onClick={() => {
                                        setSelectedSession(session);
                                        setShowSessionDetails(true);
                                      }}
                                    >
                                      <div className="flex flex-wrap items-center gap-2">
                                        <p className="font-medium text-[#1A1A1A]">{session.event_name}</p>
                                      </div>
                                      <p className="text-xs text-[#64748B] mt-1">{new Date(session.date).toLocaleDateString()} • {formatSessionTime(session.time)}</p>
                                      <p className="text-xs text-[#64748B] mt-1">{session.venue}</p>
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-center py-10 text-muted-foreground">
                                  <Calendar className="w-10 h-10 mx-auto mb-2 opacity-50" />
                                  <p>No rehearsals for this date</p>
                                </div>
                              )}
                            </ScrollArea>
                          </CardContent>
                        </Card>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </section>

              <aside className="order-2 lg:col-start-2 lg:sticky lg:top-24" aria-labelledby="rehearsal-guidelines-heading">
                <Card className="border-[#e0e0e0]">
                  <CardHeader>
                    <CardTitle className="text-[#880808] flex items-center" id="rehearsal-guidelines-heading">
                      <Users className="w-5 h-5 mr-2" />
                      Rehearsal Guidelines
                    </CardTitle>
                    <CardDescription className="text-[#6c757d]">Important reminders for all rehearsals</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <details open>
                      <summary className="cursor-pointer text-sm font-medium text-[#7A1E1E] mb-3">View reminders</summary>
                      <ul className="space-y-2 text-sm text-[#6c757d]">
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>Arrive 10 minutes before rehearsal starts for warm-up</span>
                        </li>
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>Bring all necessary materials (music sheets, instruments, water)</span>
                        </li>
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>If you cannot attend, inform your director ahead of time for proper attendance review</span>
                        </li>
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>Practice assigned sections at home before rehearsal</span>
                        </li>
                        <li className="flex items-start space-x-2">
                          <span className="text-[#880808] mt-1">•</span>
                          <span>Maintain focus and discipline during rehearsal time</span>
                        </li>
                      </ul>
                    </details>
                  </CardContent>
                </Card>
              </aside>
            </div>
          </div>
        )}
      </main>

      <Dialog open={showSessionDetails} onOpenChange={setShowSessionDetails}>
        <DialogContent className="max-w-[95vw] sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-[#880808]">Session Details</DialogTitle>
            <DialogDescription>
              Detailed information and your attendance status.
            </DialogDescription>
          </DialogHeader>
          {selectedSession && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-semibold text-[#1A1A1A]">{selectedSession.event_name}</h4>
                <Badge className={`${getAttendanceBadgeClass(getAttendanceStatus(selectedSession))} border`}>
                  {formatAttendanceLabel(getAttendanceStatus(selectedSession))}
                </Badge>
              </div>
              {selectedSession.current_user_excuse && (
                <div className="flex items-center justify-between p-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
                  <div>
                    <p className="text-xs text-[#64748B]">Excuse Status</p>
                    {selectedSession.current_user_excuse.review_notes && (
                      <p className="text-sm text-[#1A1A1A] mt-1">{`Director's note: ${selectedSession.current_user_excuse.review_notes}`}</p>
                    )}
                    {selectedSession.current_user_excuse.attachment_name && (
                      <button
                        type="button"
                        className="mt-2 inline-flex items-center gap-1 text-xs text-[#7A1E1E] hover:underline"
                        onClick={async () => {
                          const excuseId = selectedSession.current_user_excuse?.id;
                          if (!excuseId) return;

                          try {
                            const blob = await engagementService.downloadExcuseAttachment(excuseId);
                            const url = URL.createObjectURL(blob);
                            const link = window.document.createElement('a');
                            link.href = url;
                            link.download = selectedSession.current_user_excuse?.attachment_name || 'excuse-attachment';
                            window.document.body.appendChild(link);
                            link.click();
                            window.document.body.removeChild(link);
                            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                          } catch {
                            toast.error('Unable to download the excuse attachment.');
                          }
                        }}
                      >
                        <Download className="w-3.5 h-3.5" />
                        {selectedSession.current_user_excuse.attachment_name}
                      </button>
                    )}
                  </div>
                  <Badge className={`${getExcuseBadgeClass(selectedSession.current_user_excuse.status)} border`}>
                    {formatExcuseStatus(selectedSession.current_user_excuse.status)}
                  </Badge>
                </div>
              )}
              {selectedSession.description && (
                <p className="text-sm text-[#6c757d]">{selectedSession.description}</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="flex items-center gap-2 text-[#6c757d]">
                  <Calendar className="w-4 h-4" />
                  <span>{new Date(selectedSession.date).toLocaleDateString()}</span>
                </div>
                <div className="flex items-center gap-2 text-[#6c757d]">
                  <Clock className="w-4 h-4" />
                  <span>{formatSessionTime(selectedSession.time)}</span>
                </div>
                <div className="flex items-center gap-2 text-[#6c757d] sm:col-span-2">
                  <MapPin className="w-4 h-4" />
                  <span>{selectedSession.venue}</span>
                </div>
              </div>
              <div className="pt-3 border-t border-[#E2E8F0] text-xs text-[#6c757d]">
                {hasSelectedSessionAttendance
                  ? 'Your attendance has been recorded.'
                  : !isPastSession(selectedSession.date, selectedSession.time)
                  ? 'This session is upcoming. Attendance will be marked by your director during/after the session.'
                  : 'This session already happened. Attendance result shown above is based on recorded attendance.'}
              </div>
              {isWithinExcuseWindow(selectedSession.occurrence_date ?? selectedSession.date) && (
                <div className="flex justify-end pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white"
                    onClick={() => handleOpenExcuseDialog(selectedSession)}
                  >
                    {selectedSession.current_user_excuse ? 'Update Excuse' : 'Submit Excuse'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={showExcuseDialog} onOpenChange={setShowExcuseDialog}>
        <DialogContent className="max-w-[95vw] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-[#880808]">Submit Excuse</DialogTitle>
            <DialogDescription>
              Submit your reason before the session or within two days afterward so your director can review it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm">
              <p className="font-semibold text-[#1A1A1A]">{excuseTarget?.event_name}</p>
              <p className="text-[#64748B] mt-1">
                {excuseTarget ? new Date(excuseTarget.date).toLocaleDateString() : ''} • {formatSessionTime(excuseTarget?.time)}
              </p>
            </div>
            <div>
              <label className="text-sm text-[#475569]">Reason for Excuse</label>
              <Textarea
                value={excuseReason}
                onChange={(e) => setExcuseReason(e.target.value)}
                rows={5}
                className="mt-1"
                placeholder="Explain why you cannot attend this event/rehearsal."
              />
              <p className="text-xs text-[#64748B] mt-1">Minimum 10 characters.</p>
            </div>
            <div>
              <label className="text-sm text-[#475569]">Attachment (optional)</label>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                className="mt-1 block w-full text-sm"
                onChange={(e) => setExcuseAttachment(e.target.files?.[0] || null)}
              />
              <p className="text-xs text-[#64748B] mt-1">Allowed: PDF, DOC, DOCX, JPG, PNG (max 5MB).</p>
              {excuseAttachment && <p className="text-xs text-[#1A1A1A] mt-1">Selected: {excuseAttachment.name}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowExcuseDialog(false)} disabled={isSubmittingExcuse}>
                Cancel
              </Button>
              <Button onClick={handleSubmitExcuse} disabled={isSubmittingExcuse} className="bg-[#7A1E1E] hover:bg-[#6A1919]">
                {isSubmittingExcuse ? 'Submitting...' : 'Submit Excuse'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Logout Confirmation Dialog */}
      <Dialog open={showLogoutConfirmation} onOpenChange={setShowLogoutConfirmation}>
        <DialogContent className="max-w-[95vw] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Logout</DialogTitle>
            <DialogDescription>
              Are you sure you want to log out of TalentTrackUNC?
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end space-x-2 mt-4">
            <Button
              variant="outline"
              className="shrink-0 whitespace-nowrap min-h-[44px]"
              onClick={() => setShowLogoutConfirmation(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="shrink-0 whitespace-nowrap min-h-[44px]"
              onClick={() => {
                setShowLogoutConfirmation(false);
                onLogout();
                toast.success('Logged out successfully');
              }}
            >
              Logout
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}