import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import engagementService from '../services/engagementService';
import { api } from '../services/api';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { SearchField } from './ui/search-filter';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { ScrollArea } from './ui/scroll-area';
import { Calendar, MapPin, Clock, Users, Music, Plus, CheckCircle, XCircle, FileText, Download, Eye, AlertCircle } from './ui/icons';
import { toast } from 'sonner';
import { DashboardQuickStatCard } from './ui/DashboardQuickStatCard';

const isInteractiveTarget = (target: EventTarget) =>
  target instanceof Element && target.closest('button, a') !== null;

interface DirectorEngagementRehearsalViewProps {
  talentGroup: string;
  onEventsChanged?: () => Promise<void>;
  initialModule?: 'engagements' | 'rehearsals';
  initialMode?: 'list' | 'calendar';
  initialDate?: string;
}

export function DirectorEngagementRehearsalView({
  talentGroup,
  onEventsChanged,
  initialModule,
  initialMode,
  initialDate,
}: DirectorEngagementRehearsalViewProps) {
  const [activeTab, setActiveTab] = useState<'engagements' | 'rehearsals'>(initialModule ?? 'engagements');
  const [engagementViewTab, setEngagementViewTab] = useState<'approval-queues' | 'accepted-list'>('accepted-list');
  const [acceptedEngagementViewMode, setAcceptedEngagementViewMode] = useState<'list' | 'calendar'>(initialMode ?? 'list');
  const [acceptedCalendarViewDate, setAcceptedCalendarViewDate] = useState(() => ({
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
  }));
  const [acceptedCalendarMode, setAcceptedCalendarMode] = useState<'month' | 'week' | 'day'>('month');
  const [selectedAcceptedDate, setSelectedAcceptedDate] = useState<string | null>(null);
  const [rehearsalViewTab, setRehearsalViewTab] = useState<'create-rehearsal' | 'upcoming'>('upcoming');
  const [rehearsalListViewMode, setRehearsalListViewMode] = useState<'list' | 'calendar'>(initialMode ?? 'list');
  const [rehearsalCalendarViewDate, setRehearsalCalendarViewDate] = useState(() => ({
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
  }));
  const [rehearsalCalendarMode, setRehearsalCalendarMode] = useState<'month' | 'week' | 'day'>('month');
  const [selectedRehearsalDate, setSelectedRehearsalDate] = useState<string | null>(null);
  const [showAttendanceDialog, setShowAttendanceDialog] = useState(false);
  const [attendanceReadOnly, setAttendanceReadOnly] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [pastAcceptTarget, setPastAcceptTarget] = useState<any>(null);
  const [acceptTarget, setAcceptTarget] = useState<any>(null);
  const [showEngagementDetailsDialog, setShowEngagementDetailsDialog] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  const [selectedEngagementDetails, setSelectedEngagementDetails] = useState<any>(null);
  const [previewAttachment, setPreviewAttachment] = useState<any>(null);
  const [previewAttachmentUrl, setPreviewAttachmentUrl] = useState<string | null>(null);
  const [isPreviewingAttachment, setIsPreviewingAttachment] = useState(false);
  const [attachmentPreviewError, setAttachmentPreviewError] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [pendingExcuses, setPendingExcuses] = useState<any[]>([]);
  const [showExcuseReviewDialog, setShowExcuseReviewDialog] = useState(false);
  const [selectedExcuse, setSelectedExcuse] = useState<any>(null);
  const [excuseDecision, setExcuseDecision] = useState<'approved' | 'rejected'>('approved');
  const [excuseReviewNotes, setExcuseReviewNotes] = useState('');
  const [isReviewingExcuse, setIsReviewingExcuse] = useState(false);
  const [showExcuseDetailsDialog, setShowExcuseDetailsDialog] = useState(false);
  const [selectedExcuseDetails, setSelectedExcuseDetails] = useState<any>(null);

  const [newRehearsal, setNewRehearsal] = useState({
    title: '',
    date: '',
    time: '',
    venue: '',
    description: ''
  });
  const [selectedRehearsalVenue, setSelectedRehearsalVenue] = useState('');

  const getTodayDateValue = () => {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  };
  
  const [rehearsals, setRehearsals] = useState<any[]>([]);
  const [engagements, setEngagements] = useState<any[]>([]);
  const [attendanceList, setAttendanceList] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const normalizeTalentGroup = (value: unknown) =>
    String(value ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  const getEventAttendanceScholars = (event: any) => {
    const rawGroups = event?.talentGroups;
    let groupValues: unknown[] = Array.isArray(rawGroups) ? rawGroups : [];
    if (typeof rawGroups === 'string') {
      try {
        const parsed = JSON.parse(rawGroups);
        groupValues = Array.isArray(parsed) ? parsed : rawGroups.split(',');
      } catch {
        groupValues = rawGroups.split(',');
      }
    }
    const eventGroups = groupValues.map(normalizeTalentGroup).filter(Boolean);
    if (eventGroups.length === 0 && normalizeTalentGroup(talentGroup)) {
      eventGroups.push(normalizeTalentGroup(talentGroup));
    }

    const rawEventDate = event?.occurrenceDate ?? event?.date;
    const eventDateKey = rawEventDate instanceof Date
      ? `${rawEventDate.getFullYear()}-${String(rawEventDate.getMonth() + 1).padStart(2, '0')}-${String(rawEventDate.getDate()).padStart(2, '0')}`
      : String(rawEventDate ?? '').slice(0, 10);

    return attendanceList.filter((scholar) => {
      const officialDateKey = String(scholar.becameScholarAt ?? '').slice(0, 10);
      return eventGroups.includes(normalizeTalentGroup(scholar.talentGroup))
        && Boolean(officialDateKey)
        && eventDateKey >= officialDateKey
        && (attendanceReadOnly || (scholar.memberStatus === 'active' && scholar.isActive));
    });
  };
  const currentEventAttendanceScholars = getEventAttendanceScholars(selectedEvent);
  const [attendanceLastSavedAt, setAttendanceLastSavedAt] = useState<string | null>(null);
  const [attendanceSavingIds, setAttendanceSavingIds] = useState<string[]>([]);
  const [attendanceSearch, setAttendanceSearch] = useState('');
  const attendanceChangedRef = useRef(false);
  const filteredAttendanceScholars = currentEventAttendanceScholars.filter((scholar: any) =>
    String(scholar.name ?? '').toLowerCase().includes(attendanceSearch.trim().toLowerCase()),
  );

  const formatDateKey = (value: string | Date) => {
    if (typeof value === 'string') {
      if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
      const parsed = new Date(value);
      if (Number.isNaN(parsed.getTime())) return '';
      return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
    }

    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  };

  // Plain dates pass through; timestamps are converted to the local calendar day.
  const toDateKey = (value: unknown) => {
    const text = String(value ?? '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? '' : formatDateKey(parsed);
  };

  const formatDateTimeLabel = (value?: string | null) => {
    if (!value) return 'Not yet marked';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return 'Not yet marked';
    return parsed.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  };

  const normalizeAttachments = (attachments: any, engagementId: number | string): Array<{
    id: string;
    name: string;
    size: number;
    type: string;
    engagementId: number | string;
    attachmentIndex: number;
  }> => {
    if (!Array.isArray(attachments)) return [];
    return attachments
      .filter((item: any) => item?.available !== false)
      .map((item: any, index: number) => {
        if (typeof item === 'string') {
          return {
            id: `attachment-${index}`,
            name: item,
            size: 0,
            type: '',
            engagementId,
            attachmentIndex: index,
          };
        }

        if (item && typeof item === 'object') {
          return {
            id: String(item.id ?? `attachment-${index}`),
            name: String(item.name ?? item.fileName ?? `Attachment ${index + 1}`),
            size: Number(item.size ?? 0),
            type: String(item.type ?? ''),
            engagementId,
            attachmentIndex: Number(item.attachment_index ?? index),
          };
        }

        return null;
      })
      .filter(Boolean) as Array<{
        id: string;
        name: string;
        size: number;
        type: string;
        engagementId: number | string;
        attachmentIndex: number;
      }>;
  };

  useEffect(() => {
    return () => {
      if (previewAttachmentUrl) URL.revokeObjectURL(previewAttachmentUrl);
    };
  }, [previewAttachmentUrl]);

  const loadAttendanceMembers = useCallback(async () => {
    const memberRows = await api.get<any[]>('users').then(r => r.data || []);

    const scholarRows = memberRows.filter((u: any) => String(u?.role || '').toLowerCase() === 'scholar');

    setAttendanceList(scholarRows.map((u: any) => ({
      id: `u-${u.id}`,
      userId: Number(u.id),
      name: u.name,
      talentGroup: String(u.talent_group ?? u.talentGroup ?? ''),
      memberStatus: String(u.member_status || 'active').toLowerCase(),
      isActive: u.is_active !== false,
      becameScholarAt: u.became_scholar_at ?? u.trainee?.became_scholar_at ?? null,
      memberType: 'Scholar',
      status: 'pending',
    })));
  }, []);

  const loadEngagementData = useCallback(async () => {
    const [engagementRows, rehearsalRows, pendingExcuseRows] = await Promise.all([
      engagementService.getEngagements(),
      engagementService.getRehearsals(),
      engagementService.getPendingExcuses().catch(() => []),
    ]);
    setEngagements(engagementRows.map((e: any) => {
      const rawStatus = String(e.status ?? 'scheduled');
      const occurrenceDate = toDateKey(e.occurrence_date ?? e.date);

      return {
        id: String(e.id),
        occurrenceDate,
        eventName: e.event_name ?? '',
        talentGroups: e.talent_groups ?? e.talentGroups ?? [],
        date: new Date(e.date),
        time: e.time ?? '',
        endTime: e.end_time ?? '',
        venue: e.venue ?? '',
        description: e.description ?? '',
        eventType: e.type ?? 'performance',
        organization: e.organization_name ?? e.requester_org ?? '',
        contactPerson: e.contact_person ?? e.requester_name ?? '',
        contactEmail: e.contact_email ?? '',
        contactPhone: e.contact_phone ?? '',
        status: rawStatus === 'pending_director_approval' ? 'pending' : rawStatus,
        rawStatus,
        availabilityConflict: e.availability_conflict ?? null,
        requesterName: e.contact_person ?? '',
        requesterOrg: e.organization_name ?? '',
        createdBy: e.created_by ?? '',
        attachments: normalizeAttachments(e.attachments, e.id),
        attendanceMarked: false,
      };
    }));

    setRehearsals(rehearsalRows.map((r: any) => {
      const rawStatus = String(r.status ?? 'scheduled');
      const occurrenceDate = toDateKey(r.occurrence_date ?? r.date);
      return {
        id: String(r.id),
        occurrenceDate,
        title: r.event_name ?? '',
        talentGroups: r.talent_groups ?? r.talentGroups ?? [],
        date: new Date(r.date),
        time: r.time ?? '',
        endTime: r.end_time ?? '',
        venue: r.venue ?? '',
        description: r.description ?? '',
        createdBy: r.created_by ?? '',
        status: rawStatus,
        attendanceMarked: false,
      };
    }));

    setPendingExcuses((pendingExcuseRows || []).map((x: any) => ({
      id: String(x.id),
      reason: x.reason ?? '',
      status: x.status ?? 'pending',
      submittedAt: x.submitted_at ? new Date(x.submitted_at) : null,
      reviewNotes: x.review_notes ?? '',
      studentName: x.user?.name ?? 'Unknown scholar',
      engagementName: x.engagement?.event_name ?? 'Session',
      sessionDate: x.session_date ? new Date(`${String(x.session_date).slice(0, 10)}T00:00:00`) : null,
      attachment: x.attachment_path
        ? {
            excuseId: Number(x.id),
            name: x.attachment_name || 'attachment',
            type: x.attachment_mime || '',
            path: x.attachment_path,
            size: Number(x.attachment_size || 0),
          }
        : null,
    })));
  }, []);

  const notifyParentEventsChanged = async () => {
    try {
      await onEventsChanged?.();
    } catch (error) {
      console.error('Failed to refresh dashboard events after an event update.', error);
      toast.error('The event was saved, but the dashboard could not refresh. Please reload the page.');
    }
  };

  useEffect(() => {
    const loadAll = async () => {
      setIsLoading(true);
      try {
        await loadEngagementData();
      } catch {
        toast.error('Failed to load engagements/rehearsals');
      } finally {
        setIsLoading(false);
      }
    };
    void loadAll();
  }, [loadEngagementData]);

  useEffect(() => {
    if (initialModule) {
      setActiveTab(initialModule);
      if (initialModule === 'engagements') {
        setEngagementViewTab('accepted-list');
      }
      if (initialModule === 'rehearsals') {
        setRehearsalViewTab('upcoming');
      }
    }
  }, [initialModule]);

  useEffect(() => {
    if (initialMode) {
      setAcceptedEngagementViewMode(initialMode);
      setRehearsalListViewMode(initialMode);
    }
  }, [initialMode]);

  useEffect(() => {
    if (!initialDate || !/^\d{4}-\d{2}-\d{2}$/.test(initialDate)) {
      return;
    }

    setSelectedAcceptedDate(initialDate);
    setSelectedRehearsalDate(initialDate);
    const selectedDate = new Date(`${initialDate}T00:00:00`);
    if (!Number.isNaN(selectedDate.getTime())) {
      const year = selectedDate.getFullYear();
      const month = selectedDate.getMonth();
      setAcceptedCalendarViewDate({ year, month });
      setRehearsalCalendarViewDate({ year, month });
    }
  }, [initialDate]);
  
  const adminForDirectorApproval = engagements.filter((e: any) => e.rawStatus === 'pending_director_approval');
  const acceptedEngagements = engagements.filter(e => e.status === 'scheduled' || e.status === 'completed');
  const todayStart = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);
  const upcomingAcceptedEngagements = acceptedEngagements
    .filter(e => e.date >= todayStart)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  const pastAcceptedEngagements = acceptedEngagements
    .filter(e => e.date < todayStart)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
  const sortedAcceptedEngagements = [...upcomingAcceptedEngagements, ...pastAcceptedEngagements];
  const upcomingRehearsals = rehearsals
    .filter(r => r.date >= todayStart)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  const pastRehearsals = rehearsals
    .filter(r => r.date < todayStart)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
  const sortedRehearsals = [...upcomingRehearsals, ...pastRehearsals];

  const handleCreateRehearsal = async () => {
    if (!newRehearsal.title || !newRehearsal.date || !newRehearsal.time || !newRehearsal.venue) {
      toast.error('Please fill in all required fields');
      return;
    }

    const proposedDateTime = new Date(`${newRehearsal.date}T${newRehearsal.time}`);
    const hasConflict = [...rehearsals, ...acceptedEngagements].some(event => {
      const eventDate = event.date;
      const eventTime = 'time' in event ? event.time : '';
      const eventDateTime = new Date(`${eventDate.toISOString().split('T')[0]}T${eventTime}`);
      return Math.abs(eventDateTime.getTime() - proposedDateTime.getTime()) < 3600000;
    });

    if (hasConflict) {
      toast.error('Schedule conflict detected', {
        description: 'A rehearsal or engagement already exists at this date and time for your talent group. Please choose a different time.',
      });
      return;
    }

    try {
      await engagementService.createEngagement({
        event_name: newRehearsal.title,
        date: newRehearsal.date,
        time: newRehearsal.time,
        venue: newRehearsal.venue,
        description: newRehearsal.description,
        type: 'rehearsal',
        status: 'scheduled',
      });
      await loadEngagementData();
      setRehearsalViewTab('upcoming');
      setNewRehearsal({
        title: '',
        date: '',
        time: '',
        venue: '',
        description: ''
      });
      setSelectedRehearsalVenue('');
      toast.success('Rehearsal created successfully');
    } catch {
      toast.error('Failed to create rehearsal');
    }
  };

  const acceptedEventsByDate = useMemo(() => {
    const map = new Map<string, any[]>();
    sortedAcceptedEngagements.forEach((engagement) => {
      const key = formatDateKey(engagement.date);
      const existing = map.get(key) || [];
      existing.push(engagement);
      map.set(key, existing);
    });
    return map;
  }, [sortedAcceptedEngagements]);

  const defaultSelectedAcceptedDate = useMemo(() => {
    if (sortedAcceptedEngagements.length === 0) return null;
    const upcoming = sortedAcceptedEngagements.find((engagement) => engagement.date >= todayStart);
    const fallback = upcoming || sortedAcceptedEngagements[0];
    return formatDateKey(fallback.date);
  }, [sortedAcceptedEngagements, todayStart]);

  const resolvedSelectedAcceptedDate = selectedAcceptedDate || defaultSelectedAcceptedDate;
  const selectedAcceptedDateEvents = resolvedSelectedAcceptedDate
    ? acceptedEventsByDate.get(resolvedSelectedAcceptedDate) || []
    : [];

  const rehearsalEventsByDate = useMemo(() => {
    const map = new Map<string, any[]>();
    sortedRehearsals.forEach((rehearsal) => {
      const key = formatDateKey(rehearsal.date);
      const existing = map.get(key) || [];
      existing.push(rehearsal);
      map.set(key, existing);
    });
    return map;
  }, [sortedRehearsals]);

  const defaultSelectedRehearsalDate = useMemo(() => {
    if (sortedRehearsals.length === 0) return null;
    const upcoming = sortedRehearsals.find((rehearsal) => rehearsal.date >= todayStart);
    const fallback = upcoming || sortedRehearsals[0];
    return formatDateKey(fallback.date);
  }, [sortedRehearsals, todayStart]);

  const resolvedSelectedRehearsalDate = selectedRehearsalDate || defaultSelectedRehearsalDate;
  const selectedRehearsalDateEvents = resolvedSelectedRehearsalDate
    ? rehearsalEventsByDate.get(resolvedSelectedRehearsalDate) || []
    : [];

  const visibleCalendarDates = useMemo(() => {
    const anchor = resolvedSelectedRehearsalDate
      ? new Date(`${resolvedSelectedRehearsalDate}T12:00:00`)
      : new Date();
    if (rehearsalCalendarMode === 'day') return [formatDateKey(anchor)];
    if (rehearsalCalendarMode === 'week') {
      const mondayOffset = (anchor.getDay() + 6) % 7;
      anchor.setDate(anchor.getDate() - mondayOffset);
      return Array.from({ length: 7 }, (_, index) => {
        const day = new Date(anchor);
        day.setDate(anchor.getDate() + index);
        return formatDateKey(day);
      });
    }
    return [];
  }, [formatDateKey, rehearsalCalendarMode, resolvedSelectedRehearsalDate]);

  const acceptedVisibleCalendarDates = useMemo(() => {
    const anchor = resolvedSelectedAcceptedDate
      ? new Date(`${resolvedSelectedAcceptedDate}T12:00:00`)
      : new Date();
    if (acceptedCalendarMode === 'day') return [formatDateKey(anchor)];
    if (acceptedCalendarMode === 'week') {
      const mondayOffset = (anchor.getDay() + 6) % 7;
      anchor.setDate(anchor.getDate() - mondayOffset);
      return Array.from({ length: 7 }, (_, index) => {
        const day = new Date(anchor);
        day.setDate(anchor.getDate() + index);
        return formatDateKey(day);
      });
    }
    return [];
  }, [acceptedCalendarMode, formatDateKey, resolvedSelectedAcceptedDate]);

  const moveAcceptedCalendar = (direction: number) => {
    const anchor = resolvedSelectedAcceptedDate
      ? new Date(`${resolvedSelectedAcceptedDate}T12:00:00`)
      : new Date();
    if (acceptedCalendarMode === 'month') {
      const next = new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1);
      const dateKey = formatDateKey(next);
      setAcceptedCalendarViewDate({ year: next.getFullYear(), month: next.getMonth() });
      setSelectedAcceptedDate(dateKey);
      return;
    }

    anchor.setDate(anchor.getDate() + direction * (acceptedCalendarMode === 'week' ? 7 : 1));
    const dateKey = formatDateKey(anchor);
    setAcceptedCalendarViewDate({ year: anchor.getFullYear(), month: anchor.getMonth() });
    setSelectedAcceptedDate(dateKey);
  };

  const handleAcceptedCalendarDateSelect = (dateKey: string) => {
    setSelectedAcceptedDate(dateKey);
    setAcceptedCalendarViewDate({
      year: Number(dateKey.slice(0, 4)),
      month: Number(dateKey.slice(5, 7)) - 1,
    });
  };

  const moveRehearsalCalendar = (direction: number) => {
    const anchor = resolvedSelectedRehearsalDate
      ? new Date(`${resolvedSelectedRehearsalDate}T12:00:00`)
      : new Date();
    if (rehearsalCalendarMode === 'month') {
      const next = new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1);
      const dateKey = formatDateKey(next);
      setRehearsalCalendarViewDate({ year: next.getFullYear(), month: next.getMonth() });
      setSelectedRehearsalDate(dateKey);
      return;
    }

    anchor.setDate(anchor.getDate() + direction * (rehearsalCalendarMode === 'week' ? 7 : 1));
    const dateKey = formatDateKey(anchor);
    setRehearsalCalendarViewDate({ year: anchor.getFullYear(), month: anchor.getMonth() });
    setSelectedRehearsalDate(dateKey);
  };

  const handleCalendarDateSelect = (dateKey: string) => {
    setSelectedRehearsalDate(dateKey);
    setRehearsalCalendarViewDate({
      year: Number(dateKey.slice(0, 4)),
      month: Number(dateKey.slice(5, 7)) - 1,
    });
  };

  useEffect(() => {
    if (!defaultSelectedAcceptedDate) {
      if (selectedAcceptedDate !== null) {
        setSelectedAcceptedDate(null);
      }
      return;
    }

    if (!selectedAcceptedDate || !acceptedEventsByDate.has(selectedAcceptedDate)) {
      setSelectedAcceptedDate(defaultSelectedAcceptedDate);
      const selectedDate = new Date(`${defaultSelectedAcceptedDate}T00:00:00`);
      setAcceptedCalendarViewDate({
        year: selectedDate.getFullYear(),
        month: selectedDate.getMonth(),
      });
    }
  }, [acceptedEventsByDate, defaultSelectedAcceptedDate, selectedAcceptedDate]);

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
  }, [defaultSelectedRehearsalDate, rehearsalEventsByDate, selectedRehearsalDate]);

  // Engagement handlers
  const isPastEngagementDate = (eventDate: Date) => {
    const eventDay = new Date(eventDate.getFullYear(), eventDate.getMonth(), eventDate.getDate());
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return eventDay < today;
  };

  const handleAcceptEngagement = async (id: string, eventDate: Date) => {
    if (isPastEngagementDate(eventDate)) {
      toast.error('Cannot accept engagement because the event date has already passed.');
      return;
    }

    try {
      const targetEngagement = adminForDirectorApproval.find((event) => event.id === id);
      const parseMinutes = (timeValue: string | undefined) => {
        const parts = String(timeValue || '').split(':');
        if (parts.length < 2) return null;
        const hours = Number(parts[0]);
        const minutes = Number(parts[1]);
        if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
        return (hours * 60) + minutes;
      };
      if (targetEngagement) {
        const targetDateKey = targetEngagement.occurrenceDate || formatDateKey(targetEngagement.date);
        const targetStart = parseMinutes(targetEngagement.time);
        const targetEnd = (() => {
          if (targetStart == null) return null;
          const explicitEnd = parseMinutes(targetEngagement.endTime);
          return explicitEnd != null && explicitEnd > targetStart ? explicitEnd : targetStart + 60;
        })();
        if (targetStart != null && targetEnd != null) {
          const hasConflict = [...acceptedEngagements, ...rehearsals]
            .filter((event: any) => String(event.status || 'scheduled') !== 'cancelled')
            .some((event: any) => {
              const eventDateKey = event.occurrenceDate || formatDateKey(event.date);
              if (eventDateKey !== targetDateKey) return false;
              const eventStart = parseMinutes(event.time);
              if (eventStart == null) return false;
              const explicitEnd = parseMinutes(event.endTime);
              const eventEnd = explicitEnd != null && explicitEnd > eventStart ? explicitEnd : eventStart + 60;
              return targetStart < eventEnd && eventStart < targetEnd;
            });
          if (hasConflict) {
            toast.error('Schedule conflict detected', {
              description: 'Another engagement/rehearsal already uses this date and time. Please review the schedule before accepting.',
            });
            return;
          }
        }
      }
      await engagementService.updateEngagement(id, { status: 'scheduled' });
      await loadEngagementData();
      await notifyParentEventsChanged();
      toast.success('Engagement accepted');
    } catch (error: any) {
      const message = String(error?.response?.data?.message || '').trim();
      toast.error(message || 'Failed to accept engagement');
    }
  };

  const handleMarkEngagementCompleted = async (id: string) => {
    try {
      await engagementService.updateEngagement(id, { status: 'completed' });
      await loadEngagementData();
      await notifyParentEventsChanged();
      toast.success('Engagement marked as completed');
    } catch (error: any) {
      const message = String(error?.response?.data?.message || '').trim();
      toast.error(message || 'Failed to mark engagement as completed');
    }
  };

  const handleRejectEngagement = async (id: string) => {
    if (rejectReason.trim().length < 5) {
      toast.error('Please provide a rejection reason of at least 5 characters');
      return;
    }

    try {
      await engagementService.updateEngagement(id, {
        status: 'rejected',
        rejection_reason: rejectReason.trim(),
      });
      await loadEngagementData();
      await notifyParentEventsChanged();
      setShowRejectDialog(false);
      setRejectReason('');
      setSelectedEvent(null);
      toast.success('Engagement rejected');
    } catch (error: any) {
      const message = String(error?.response?.data?.message || '').trim();
      toast.error(message || 'Failed to reject engagement');
    }
  };

  const handleOpenExcuseReview = (excuse: any, decision: 'approved' | 'rejected') => {
    setSelectedExcuse(excuse);
    setExcuseDecision(decision);
    setExcuseReviewNotes('');
    setShowExcuseReviewDialog(true);
  };

  const handleReviewExcuse = async () => {
    if (!selectedExcuse) return;
    if (excuseDecision === 'rejected' && excuseReviewNotes.trim().length < 5) {
      toast.error('Please provide a clear reason when rejecting an excuse.');
      return;
    }

    try {
      setIsReviewingExcuse(true);
      await engagementService.reviewExcuse(selectedExcuse.id, {
        status: excuseDecision,
        review_notes: excuseReviewNotes.trim() || undefined,
      });
      await loadEngagementData();
      setShowExcuseReviewDialog(false);
      setSelectedExcuse(null);
      setExcuseReviewNotes('');
      toast.success(`Excuse ${excuseDecision === 'approved' ? 'approved' : 'rejected'} successfully.`);
    } catch {
      toast.error('Failed to review excuse. Please try again.');
    } finally {
      setIsReviewingExcuse(false);
    }
  };

  // Attendance handlers (Process 7.0)
  const handleOpenAttendance = async (event: any) => {
    const eventDate = event.occurrenceDate
      ? new Date(`${event.occurrenceDate}T00:00:00`)
      : new Date(event.date);
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrowStart = new Date(todayStart.getTime() + 86400000);

    // Future occurrences open read-only so pre-set excuse decisions (excused/absent) are visible
    setAttendanceReadOnly(eventDate < todayStart || eventDate >= tomorrowStart);
    attendanceChangedRef.current = false;
    setAttendanceSearch('');

    try {
      if (attendanceList.length === 0) {
        await loadAttendanceMembers();
      }
      setSelectedEvent(event);
      const dateKey = event.occurrenceDate || formatDateKey(event.date);
      const rows = await engagementService.getAttendance({
        engagement_id: Number(event.series_id ?? event.id),
        session_date: dateKey,
      });
      const byUserId: Record<string, 'present' | 'absent' | 'excused'> = {};
      const markedAtByUserId: Record<string, string> = {};
      rows.forEach((row: any) => {
        const userId = String(row.userId ?? row.user_id ?? row.user?.id ?? '');
        const status = (row.status || 'absent') as 'present' | 'absent' | 'excused';
        if (userId) {
          byUserId[userId] = status;
          const markedAt = row.updated_at || row.created_at || null;
          if (markedAt) {
            markedAtByUserId[userId] = String(markedAt);
          }
        }
      });

      const latestMarkedAt = Object.values(markedAtByUserId)
        .filter(Boolean)
        .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] || null;
      setAttendanceLastSavedAt(latestMarkedAt);

      setAttendanceList(prev => prev.map(s => ({
        ...s,
        status: byUserId[String(s.userId || '')] ?? null,
        markedAt: markedAtByUserId[String(s.userId || '')] || null,
      })));
      setShowAttendanceDialog(true);
    } catch {
      toast.error('Failed to load attendance for this session');
    }
  };

  const getSelectedSessionDate = (event: any) =>
    event.occurrenceDate || formatDateKey(event.date);

  const handleMarkAttendance = async (scholar: any, status: 'present' | 'absent') => {
    if (!selectedEvent || !scholar.userId) return;
    const scholarId = String(scholar.id);
    const previous = { status: scholar.status ?? null, markedAt: scholar.markedAt ?? null };
    const nowIso = new Date().toISOString();
    const patchRow = (patch: { status: 'present' | 'absent' | 'excused' | null; markedAt: string | null }) =>
      setAttendanceList(prev => prev.map(s => (String(s.id) === scholarId ? { ...s, ...patch } : s)));

    patchRow({ status, markedAt: nowIso });
    setAttendanceSavingIds(prev => [...prev, scholarId]);
    try {
      await engagementService.saveAttendance(
        selectedEvent.series_id ?? selectedEvent.id,
        getSelectedSessionDate(selectedEvent),
        [{ user_id: Number(scholar.userId), status }],
      );
      attendanceChangedRef.current = true;
      setAttendanceLastSavedAt(nowIso);
    } catch (error: any) {
      patchRow(previous);
      const message = String(error?.response?.data?.message || '').trim();
      toast.error(message || 'Failed to save attendance for this scholar');
    } finally {
      setAttendanceSavingIds(prev => prev.filter(id => id !== scholarId));
    }
  };

  const closeAttendanceDialog = async () => {
    attendanceChangedRef.current = false;
    setShowAttendanceDialog(false);
    setSelectedEvent(null);
    setAttendanceReadOnly(false);
    setAttendanceLastSavedAt(null);
    setAttendanceSearch('');
    try {
      await loadEngagementData();
    } catch (error) {
      console.error('Attendance was saved, but the event list could not be refreshed.', error);
    }
    try {
      await onEventsChanged?.();
    } catch (error) {
      console.error('Attendance was saved, but dashboard attendance could not be refreshed.', error);
    }
  };


  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  const openAttachment = async (file: any) => {
    setPreviewAttachment(file);
    setPreviewAttachmentUrl(null);
    setAttachmentPreviewError(null);
    setIsPreviewingAttachment(true);

    if (file?.excuseId) {
      try {
        const blob = await engagementService.downloadExcuseAttachment(file.excuseId);
        setPreviewAttachmentUrl(URL.createObjectURL(blob));
      } catch {
        setAttachmentPreviewError('Unable to load the excuse attachment preview.');
      } finally {
        setIsPreviewingAttachment(false);
      }
      return;
    }

    if (file?.engagementId != null && Number.isInteger(file?.attachmentIndex)) {
      try {
        const blob = await engagementService.downloadAttachment(file.engagementId, file.attachmentIndex);
        setPreviewAttachmentUrl(URL.createObjectURL(blob));
      } catch {
        setAttachmentPreviewError('Unable to load the engagement attachment preview.');
      } finally {
        setIsPreviewingAttachment(false);
      }
      return;
    }

    setAttachmentPreviewError('This engagement attachment is unavailable.');
    setIsPreviewingAttachment(false);
  };

  const downloadPreviewAttachment = () => {
    if (!previewAttachmentUrl || !previewAttachment) return;
    const link = window.document.createElement('a');
    link.href = previewAttachmentUrl;
    link.download = previewAttachment.name || 'engagement-attachment';
    window.document.body.appendChild(link);
    link.click();
    window.document.body.removeChild(link);
  };

  const getAttachmentPreviewKind = () => {
    const name = String(previewAttachment?.name || '').toLowerCase();
    const type = String(previewAttachment?.type || '').toLowerCase();
    if (type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(name)) return 'image';
    if (type.includes('pdf') || name.endsWith('.pdf')) return 'pdf';
    return 'download';
  };

  const formatEventType = (value: string | undefined) => {
    const source = String(value || 'performance').toLowerCase();
    if (source === 'workshop') return 'Workshop';
    if (source === 'competition') return 'Competition';
    if (source === 'rehearsal') return 'Rehearsal';
    return 'Performance';
  };

  if (isLoading) {
    return (
      <div className="rounded-lg border border-[#e0e0e0] bg-white p-4">
        <div className="space-y-3 animate-pulse">
          <div className="h-4 w-48 rounded bg-[#E5E7EB]" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="h-16 rounded-lg bg-[#F1F5F9]" />
            <div className="h-16 rounded-lg bg-[#F1F5F9]" />
            <div className="h-16 rounded-lg bg-[#F1F5F9]" />
            <div className="h-16 rounded-lg bg-[#F1F5F9]" />
          </div>
          <div className="h-40 rounded-lg bg-[#F8FAFC]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Tabs for Engagements and Rehearsals */}
      <div className="flex overflow-x-auto scrollbar-hide gap-2 pb-1 mb-6">
        <Button
          variant={activeTab === 'engagements' ? 'default' : 'outline'}
          onClick={() => setActiveTab('engagements')}
          className={`shrink-0 whitespace-nowrap ${activeTab === 'engagements' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
        >
          <Calendar className="w-4 h-4 mr-2" />
          External Engagements
        </Button>
        <Button
          variant={activeTab === 'rehearsals' ? 'default' : 'outline'}
          onClick={() => setActiveTab('rehearsals')}
          className={`shrink-0 whitespace-nowrap ${activeTab === 'rehearsals' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
        >
          <Music className="w-4 h-4 mr-2" />
          Rehearsals
        </Button>
      </div>

      {/* Engagements Tab */}
      {activeTab === 'engagements' && (
        <>
          {/* Quick Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-4xl">
            <DashboardQuickStatCard
              label="Pending Director Decisions"
              value={adminForDirectorApproval.length}
              active={engagementViewTab === 'approval-queues'}
              onClick={() => setEngagementViewTab('approval-queues')}
            />

            <DashboardQuickStatCard
              label="Accepted Engagements"
              value={acceptedEngagements.length}
              active={engagementViewTab === 'accepted-list'}
              onClick={() => setEngagementViewTab('accepted-list')}
            />

            <DashboardQuickStatCard
              label="Total Engagements"
              value={engagements.length}
              onClick={() => setEngagementViewTab('accepted-list')}
            />
          </div>

          <div className="flex overflow-x-auto scrollbar-hide gap-2 pb-1">
            <Button
              variant={engagementViewTab === 'approval-queues' ? 'default' : 'outline'}
              onClick={() => setEngagementViewTab('approval-queues')}
              className={`shrink-0 whitespace-nowrap ${engagementViewTab === 'approval-queues' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
            >
              <Clock className="w-4 h-4 mr-2" />
              Approval Queues
            </Button>
            <Button
              variant={engagementViewTab === 'accepted-list' ? 'default' : 'outline'}
              onClick={() => setEngagementViewTab('accepted-list')}
              className={`shrink-0 whitespace-nowrap ${engagementViewTab === 'accepted-list' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
            >
              <Calendar className="w-4 h-4 mr-2" />
              List of Engagements
            </Button>
          </div>

          <div id="section-all-engagements">
            {/* Combined approval queues */}
            {engagementViewTab === 'approval-queues' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <Card id="section-pending-engagements" className="border-[#e0e0e0]">
                <CardHeader>
                  <CardTitle className="text-[#7A1E1E]">Admin Engagements For Your Approval</CardTitle>
                  <CardDescription>Accept or reject engagements created by admin</CardDescription>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[500px] pr-4">
                    {adminForDirectorApproval.length > 0 ? (
                      <div className="space-y-4">
                        {adminForDirectorApproval.map((engagement) => (
                          <div
                            key={`${engagement.id}-${formatDateKey(engagement.date)}`}
                            className="border rounded-lg p-4 cursor-pointer hover:shadow-md transition-shadow"
                            onClick={(e) => {
                              if (isInteractiveTarget(e.target)) return;
                              setSelectedEngagementDetails(engagement);
                              setShowEngagementDetailsDialog(true);
                            }}
                          >
                            {(() => {
                              const isPastDate = isPastEngagementDate(engagement.date);
                              return (
                                <>
                            <div className="flex items-start justify-between gap-3 mb-3">
                              <div className="flex-1 min-w-0">
                                <h4 className="font-medium text-[#7A1E1E] break-words">{engagement.eventName}</h4>
                                <p className="text-sm text-[#6c757d] mt-1 break-words">{engagement.description}</p>
                                {(engagement.requesterName || engagement.requesterOrg) && (
                                  <p className="text-xs text-[#6c757d] mt-2">
                                    From: {[engagement.requesterName, engagement.requesterOrg].filter(Boolean).join(' · ')}
                                  </p>
                                )}
                              </div>
                              <Badge variant="secondary" className="shrink-0">Pending</Badge>
                            </div>
                            <div className="grid grid-cols-1 gap-2 mt-3 text-sm text-[#6c757d]">
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                <div className="flex items-center">
                                  <Calendar className="w-4 h-4 mr-1 shrink-0" />
                                  {engagement.date.toLocaleDateString()}
                                </div>
                                <div className="flex items-center">
                                  <Clock className="w-4 h-4 mr-1 shrink-0" />
                                  {engagement.time}
                                </div>
                              </div>
                              <div className="flex items-start">
                                <MapPin className="w-4 h-4 mr-1 mt-0.5 shrink-0" />
                                <span className="break-words">{engagement.venue}</span>
                              </div>
                            </div>

                            {engagement.attachments.length > 0 && (
                              <div className="mt-3 p-2 bg-gray-50 rounded">
                                <p className="text-xs font-medium text-[#6c757d] mb-2">Attachments:</p>
                                {engagement.attachments.map((file: any) => (
                                  <div key={file.id} className="flex items-center justify-between text-xs">
                                    <div className="flex items-center space-x-2">
                                      <FileText className="w-3 h-3" />
                                      <span>{file.name}</span>
                                      {file.size > 0 && <span className="text-[#6c757d]">({formatFileSize(file.size)})</span>}
                                    </div>
                                    {Number.isInteger(file.attachmentIndex) && (
                                      <Button variant="ghost" size="sm" className="h-6" onClick={() => void openAttachment(file)}>
                                        <Eye className="w-3 h-3" />
                                      </Button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            <div
                              role="status"
                              className={`mt-4 flex items-start gap-2 rounded-md border p-2 text-xs ${engagement.availabilityConflict ? 'border-red-200 bg-red-50 text-red-700' : 'border-green-200 bg-green-50 text-green-700'}`}
                            >
                              {engagement.availabilityConflict
                                ? <AlertCircle className="w-4 h-4 mt-px shrink-0" aria-hidden="true" />
                                : <CheckCircle className="w-4 h-4 mt-px shrink-0" aria-hidden="true" />}
                              <span>
                                {engagement.availabilityConflict
                                  ? `Schedule conflict: ${engagement.availabilityConflict}`
                                  : 'Availability clear: no scholar or venue conflicts.'}
                              </span>
                            </div>
                            <div className="flex gap-2 mt-2">
                              <Button
                                size="sm"
                                onClick={() => {
                                  if (isPastDate) {
                                    setPastAcceptTarget(engagement);
                                    return;
                                  }
                                  setAcceptTarget(engagement);
                                }}
                                className={`flex-1 ${isPastDate ? 'bg-green-300 hover:bg-green-300' : 'bg-green-600 hover:bg-green-700'}`}
                                title={isPastDate ? 'This date has passed' : 'Accept engagement'}
                                aria-disabled={isPastDate}
                              >
                                <CheckCircle className="w-4 h-4 mr-1" />
                                Accept
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => {
                                  setSelectedEvent(engagement);
                                  setShowRejectDialog(true);
                                }}
                                className="flex-1"
                              >
                                <XCircle className="w-4 h-4 mr-1" />
                                Reject
                              </Button>
                            </div>
                                </>
                              );
                            })()}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-muted-foreground">
                        <Calendar className="w-12 h-12 mx-auto mb-3 opacity-50" />
                        <p>No admin engagements pending your decision</p>
                      </div>
                    )}
                  </ScrollArea>
                </CardContent>
              </Card>

              <Card id="section-excuse-queue" className="border-amber-200 bg-amber-50/40">
                <CardHeader>
                  <CardTitle className="text-amber-700 flex items-center">
                    <AlertCircle className="w-5 h-5 mr-2" />
                    Excuse Submissions
                  </CardTitle>
                  <CardDescription>Review excuse requests submitted before or within two days after each session.</CardDescription>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[500px] pr-4">
                    {pendingExcuses.length > 0 ? (
                      <div className="space-y-3">
                        {pendingExcuses.map((excuse) => (
                          <div
                            key={excuse.id}
                            className="border border-amber-200 rounded-lg bg-white p-3 cursor-pointer hover:shadow-md transition-shadow"
                            onClick={(e) => {
                              if (isInteractiveTarget(e.target)) return;
                              setSelectedExcuseDetails(excuse);
                              setShowExcuseDetailsDialog(true);
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h4 className="font-medium text-[#1A1A1A]">{excuse.studentName}</h4>
                                <p className="text-xs text-[#6c757d] mt-1">{excuse.engagementName}</p>
                                {excuse.sessionDate && (
                                  <p className="text-xs text-[#6c757d] mt-1">
                                    Session: {excuse.sessionDate.toLocaleDateString()}
                                  </p>
                                )}
                              </div>
                              <Badge className="bg-yellow-50 text-yellow-700 border border-yellow-200">Pending</Badge>
                            </div>

                            <p className="text-sm text-[#374151] mt-3 line-clamp-4">{excuse.reason}</p>

                            {excuse.attachment && (
                              <div className="mt-3 p-2 rounded bg-gray-50 border border-gray-200 flex items-center justify-between text-xs">
                                <span className="truncate">{excuse.attachment.name}</span>
                                <Button size="sm" variant="ghost" className="h-6" onClick={() => void openAttachment(excuse.attachment)}>
                                  <Eye className="w-3 h-3 mr-1" />
                                  Preview
                                </Button>
                              </div>
                            )}

                            <div className="mt-3 flex gap-2">
                              <Button size="sm" className="flex-1 bg-green-600 hover:bg-green-700" onClick={() => handleOpenExcuseReview(excuse, 'approved')}>
                                <CheckCircle className="w-4 h-4 mr-1" />Accept
                              </Button>
                              <Button size="sm" variant="destructive" className="flex-1" onClick={() => handleOpenExcuseReview(excuse, 'rejected')}>
                                <XCircle className="w-4 h-4 mr-1" />Reject
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-muted-foreground">
                        <AlertCircle className="w-10 h-10 mx-auto mb-3 opacity-50" />
                        <p>No pending excuses to review</p>
                      </div>
                    )}
                  </ScrollArea>
                </CardContent>
              </Card>
            </div>
            )}

            {/* Accepted Events */}
            {engagementViewTab === 'accepted-list' && (
            <Card id="section-accepted-engagements" className="border-[#e0e0e0]">
              <CardHeader>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-[#7A1E1E]">Accepted Engagements</CardTitle>
                    <CardDescription>Upcoming/current engagements are shown first; past engagements are listed below.</CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant={acceptedEngagementViewMode === 'list' ? 'default' : 'outline'}
                      onClick={() => setAcceptedEngagementViewMode('list')}
                      className={acceptedEngagementViewMode === 'list' ? 'bg-[#7A1E1E] hover:bg-[#6A1919]' : ''}
                    >
                      <FileText className="w-4 h-4 mr-1" />
                      List View
                    </Button>
                    <Button
                      size="sm"
                      variant={acceptedEngagementViewMode === 'calendar' ? 'default' : 'outline'}
                      onClick={() => setAcceptedEngagementViewMode('calendar')}
                      className={acceptedEngagementViewMode === 'calendar' ? 'bg-[#7A1E1E] hover:bg-[#6A1919]' : ''}
                    >
                      <Calendar className="w-4 h-4 mr-1" />
                      Calendar View
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {acceptedEngagementViewMode === 'list' ? (
                  <ScrollArea className="h-[500px] pr-4">
                    {sortedAcceptedEngagements.length > 0 ? (
                    <div className="border rounded-lg overflow-hidden">
                      <div className="hidden md:grid grid-cols-12 gap-2 bg-[#F8F9FA] border-b px-3 py-2 text-xs font-semibold text-[#6C757D]">
                        <div className="col-span-4">Event</div>
                        <div className="col-span-2">Date</div>
                        <div className="col-span-2">Time</div>
                        <div className="col-span-2">Venue</div>
                        <div className="col-span-2 text-right">Action</div>
                      </div>

                      <div className="divide-y">
                        {sortedAcceptedEngagements.map((engagement) => {
                          const isPastEngagement = engagement.date < todayStart;
                          const isFutureEngagement = engagement.date >= new Date(todayStart.getTime() + 86400000);
                          return (
                          <div key={`${engagement.id}-${formatDateKey(engagement.date)}`} className="px-3 py-3">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                              <div className="md:col-span-4 min-w-0">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    className="font-medium truncate text-left hover:underline"
                                    onClick={() => {
                                      setSelectedEngagementDetails(engagement);
                                      setShowEngagementDetailsDialog(true);
                                    }}
                                  >
                                    {engagement.eventName}
                                  </button>
                                  <Badge className="bg-green-600 shrink-0">Accepted</Badge>
                                  {isPastEngagement && <Badge variant="secondary" className="shrink-0">Past</Badge>}
                                </div>
                              </div>

                              <div className="md:col-span-2 text-sm text-[#6c757d] flex items-center">
                                <Calendar className="w-4 h-4 mr-1" />
                                {engagement.date.toLocaleDateString()}
                              </div>

                              <div className="md:col-span-2 text-sm text-[#6c757d] flex items-center">
                                <Clock className="w-4 h-4 mr-1" />
                                {engagement.time}
                              </div>

                              <div className="md:col-span-2 text-sm text-[#6c757d] flex items-center min-w-0">
                                <MapPin className="w-4 h-4 mr-1 shrink-0" />
                                <span className="truncate">{engagement.venue}</span>
                              </div>

                              <div className="md:col-span-2 flex flex-col items-start md:items-end gap-2">
                                <Button
                                  size="sm"
                                  onClick={() => handleOpenAttendance(engagement)}
                                  disabled={isFutureEngagement}
                                  title={isFutureEngagement ? 'Attendance can only be marked on the day of the event' : undefined}
                                  className={isFutureEngagement ? 'opacity-40 cursor-not-allowed bg-gray-400 hover:bg-gray-400' : 'bg-[#7A1E1E] hover:bg-[#5a1616]'}
                                >
                                  <Users className="w-4 h-4 mr-2" />
                                  {isPastEngagement ? 'View Attendance' : isFutureEngagement ? 'Not Yet' : 'Check Attendance'}
                                </Button>
                                {engagement.status === 'completed' ? (
                                  <Badge className="bg-green-600">Completed</Badge>
                                ) : !isFutureEngagement && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleMarkEngagementCompleted(engagement.id)}
                                    className="border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E]/10"
                                  >
                                    <CheckCircle className="w-4 h-4 mr-2" />
                                    Mark as Completed
                                  </Button>
                                )}
                              </div>
                            </div>

                          </div>
                        );
                        })}
                      </div>
                    </div>
                    ) : (
                      <div className="text-center py-8 text-muted-foreground">
                        <CheckCircle className="w-12 h-12 mx-auto mb-3 opacity-50" />
                        <p>No accepted engagements</p>
                      </div>
                    )}
                  </ScrollArea>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-4">
                    <div className="border rounded-lg p-4 bg-[#F8FAFC]">
                      <div className="flex items-center justify-between mb-3">
                        <button
                          onClick={() => moveAcceptedCalendar(-1)}
                          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                          type="button"
                          aria-label="Previous month"
                        >
                          ‹
                        </button>
                        <span className="text-sm font-semibold text-[#1A1A1A]">
                          {acceptedCalendarMode === 'month'
                            ? new Date(acceptedCalendarViewDate.year, acceptedCalendarViewDate.month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                            : acceptedCalendarMode === 'week'
                              ? `${new Date(`${acceptedVisibleCalendarDates[0]}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${new Date(`${acceptedVisibleCalendarDates[6]}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                              : new Date(`${resolvedSelectedAcceptedDate ?? formatDateKey(new Date())}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                        </span>
                        <button
                          onClick={() => moveAcceptedCalendar(1)}
                          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                          type="button"
                          aria-label="Next month"
                        >
                          ›
                        </button>
                      </div>

                      <div className="mb-3 grid grid-cols-3 gap-1 rounded-md bg-white p-1" role="group" aria-label="Calendar view">
                        {(['month', 'week', 'day'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={acceptedCalendarMode === mode}
                            onClick={() => setAcceptedCalendarMode(mode)}
                            className={`min-h-10 rounded px-2 text-sm capitalize ${acceptedCalendarMode === mode ? 'bg-[#7A1E1E] text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>

                      {acceptedCalendarMode === 'month' && <>
                      <div className="grid grid-cols-7 mb-2">
                        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((day) => (
                          <div key={day} className="text-center text-[10px] font-semibold text-slate-400 py-1">{day}</div>
                        ))}
                      </div>

                      <div className="grid grid-cols-7 gap-y-1">
                        {(() => {
                          const { year, month } = acceptedCalendarViewDate;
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
                                const hasEvents = acceptedEventsByDate.has(dateKey);
                                const isSelected = resolvedSelectedAcceptedDate === dateKey;
                                const isToday = dateKey === todayKey;

                                return (
                                  <div key={dateKey} className="flex flex-col items-center">
                                    <button
                                      type="button"
                                      onClick={() => handleAcceptedCalendarDateSelect(dateKey)}
                                      className={`w-8 h-8 flex items-center justify-center rounded-full text-xs font-medium transition-all ${
                                        isSelected
                                          ? 'bg-[#7A1E1E] text-white'
                                          : hasEvents
                                          ? 'text-[#1A1A1A] hover:bg-white'
                                          : 'text-slate-300 hover:bg-slate-100'
                                      } ${isToday && !isSelected ? 'ring-1 ring-amber-400' : ''}`}
                                      title={hasEvents ? 'Has accepted engagements' : 'No accepted engagements'}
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
                      </>}

                      {acceptedCalendarMode !== 'month' && (
                        <div className={`grid gap-2 ${acceptedCalendarMode === 'week' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                          {acceptedVisibleCalendarDates.map((dateKey) => {
                            const dayEvents = acceptedEventsByDate.get(dateKey) ?? [];
                            const isSelected = resolvedSelectedAcceptedDate === dateKey;
                            return (
                              <button
                                key={dateKey}
                                type="button"
                                onClick={() => handleAcceptedCalendarDateSelect(dateKey)}
                                className={`min-h-16 rounded-md border p-3 text-left ${isSelected ? 'border-[#7A1E1E] bg-[#F9EAEA]' : 'border-slate-200 bg-white hover:border-slate-400'}`}
                              >
                                <span className="block text-sm font-semibold text-slate-800">
                                  {new Date(`${dateKey}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                </span>
                                <span className="mt-1 block text-xs text-slate-500">
                                  {dayEvents.length ? `${dayEvents.length} event${dayEvents.length === 1 ? '' : 's'}` : 'No events'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="mt-4 space-y-1 text-[11px] text-slate-500">
                        <p>• Green dot: day with accepted engagements</p>
                        <p>• Maroon circle: selected day</p>
                      </div>
                    </div>

                    <Card className="border-[#E2E8F0]">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base text-[#7A1E1E]">
                          {resolvedSelectedAcceptedDate
                            ? `Schedule on ${new Date(`${resolvedSelectedAcceptedDate}T00:00:00`).toLocaleDateString()}`
                            : 'Schedule'}
                        </CardTitle>
                        <CardDescription>Click a calendar day to view accepted engagements.</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <ScrollArea className="h-[390px] pr-3">
                          {selectedAcceptedDateEvents.length > 0 ? (
                            <div className="space-y-3">
                              {selectedAcceptedDateEvents.map((engagement) => {
                                const isPastEngagement = engagement.date < todayStart;
                                const isFutureEngagement = engagement.date >= new Date(todayStart.getTime() + 86400000);

                                return (
                                  <div key={`${engagement.id}-${formatDateKey(engagement.date)}`} className="border rounded-lg p-3">
                                    <div className="flex items-start justify-between gap-2">
                                      <button
                                        type="button"
                                        className="font-medium text-left text-[#1A1A1A] hover:underline"
                                        onClick={() => {
                                          setSelectedEngagementDetails(engagement);
                                          setShowEngagementDetailsDialog(true);
                                        }}
                                      >
                                        {engagement.eventName}
                                      </button>
                                      <div className="flex gap-1">
                                        <Badge className="bg-green-600">Accepted</Badge>
                                        {isPastEngagement && <Badge variant="secondary">Past</Badge>}
                                      </div>
                                    </div>

                                    <div className="mt-3 space-y-1 text-sm text-[#6c757d]">
                                      <p className="flex items-center"><Clock className="w-4 h-4 mr-1" />{engagement.time}</p>
                                      <p className="flex items-center"><MapPin className="w-4 h-4 mr-1" />{engagement.venue}</p>
                                    </div>

                                    <div className="mt-3 flex justify-end">
                                      <Button
                                        size="sm"
                                        onClick={() => handleOpenAttendance(engagement)}
                                        disabled={isFutureEngagement}
                                        title={isFutureEngagement ? 'Attendance can only be marked on the day of the event' : undefined}
                                        className={isFutureEngagement ? 'opacity-40 cursor-not-allowed bg-gray-400 hover:bg-gray-400' : 'bg-[#7A1E1E] hover:bg-[#5a1616]'}
                                      >
                                        <Users className="w-4 h-4 mr-1" />
                                        {isPastEngagement ? 'View Attendance' : isFutureEngagement ? 'Not Yet' : 'Check Attendance'}
                                      </Button>
                                      {engagement.status !== 'completed' && !isFutureEngagement && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => handleMarkEngagementCompleted(engagement.id)}
                                          className="ml-2 border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E]/10"
                                        >
                                          <CheckCircle className="w-4 h-4 mr-1" />
                                          Mark as Completed
                                        </Button>
                                      )}
                                      {engagement.status === 'completed' && <Badge className="ml-2 bg-green-600">Completed</Badge>}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-center py-10 text-muted-foreground">
                              <Calendar className="w-10 h-10 mx-auto mb-2 opacity-50" />
                              <p>No accepted engagements for this date</p>
                            </div>
                          )}
                        </ScrollArea>
                      </CardContent>
                    </Card>
                  </div>
                )}
              </CardContent>
            </Card>
            )}
          </div>
        </>
      )}

      {/* Rehearsals Tab */}
      {activeTab === 'rehearsals' && (
        <>
          {/* Quick Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-xl">
            <DashboardQuickStatCard
              label="Total Rehearsals"
              value={rehearsals.length}
              onClick={() => setRehearsalViewTab('upcoming')}
            />

            <DashboardQuickStatCard
              label="Upcoming Rehearsals"
              value={upcomingRehearsals.length}
              active={rehearsalViewTab === 'upcoming'}
              onClick={() => setRehearsalViewTab('upcoming')}
            />
          </div>

          {/* Rehearsal View Tabs */}
          <div className="flex overflow-x-auto scrollbar-hide gap-2 pb-1">
            <Button
              variant={rehearsalViewTab === 'create-rehearsal' ? 'default' : 'outline'}
              onClick={() => setRehearsalViewTab('create-rehearsal')}
              className={`shrink-0 whitespace-nowrap ${rehearsalViewTab === 'create-rehearsal' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
            >
              <Plus className="w-4 h-4 mr-2" />
              Create Rehearsal
            </Button>
            <Button
              variant={rehearsalViewTab === 'upcoming' ? 'default' : 'outline'}
              onClick={() => setRehearsalViewTab('upcoming')}
              className={`shrink-0 whitespace-nowrap ${rehearsalViewTab === 'upcoming' ? 'bg-[#7A1E1E] text-white hover:bg-[#6A1919]' : 'border-[#E0E0E0] text-[#6C757D] hover:bg-[#F8F9FA]'}`}
            >
              <Calendar className="w-4 h-4 mr-2" />
              List of Rehearsals
            </Button>
          </div>

          {/* Create Rehearsal View */}
          {rehearsalViewTab === 'create-rehearsal' && (
            <Card className="border-[#e0e0e0]">
              <CardHeader>
                <CardTitle className="text-[#7A1E1E]">Create Rehearsal</CardTitle>
                <CardDescription>Create a new practice session for {talentGroup}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="rehearsal-title-inline">Rehearsal Title <span aria-hidden="true">*</span></Label>
                    <Input
                      id="rehearsal-title-inline"
                      value={newRehearsal.title}
                      onChange={(e) => setNewRehearsal({ ...newRehearsal, title: e.target.value })}
                      placeholder="e.g., Weekly Practice Session"
                      required
                      aria-required="true"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="rehearsal-date-inline">Date <span aria-hidden="true">*</span></Label>
                      <Input
                        id="rehearsal-date-inline"
                        type="date"
                        min={getTodayDateValue()}
                        value={newRehearsal.date}
                        onChange={(e) => setNewRehearsal({ ...newRehearsal, date: e.target.value })}
                        required
                        aria-required="true"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="rehearsal-time-inline">Time <span aria-hidden="true">*</span></Label>
                      <Input
                        id="rehearsal-time-inline"
                        type="time"
                        value={newRehearsal.time}
                        onChange={(e) => setNewRehearsal({ ...newRehearsal, time: e.target.value })}
                        required
                        aria-required="true"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="rehearsal-venue-inline">Venue <span aria-hidden="true">*</span></Label>
                    <select
                      id="rehearsal-venue-inline"
                      value={selectedRehearsalVenue}
                      onChange={(e) => {
                        const value = e.target.value;
                        setSelectedRehearsalVenue(value);
                        if (value !== 'other') {
                          setNewRehearsal({ ...newRehearsal, venue: value });
                        } else {
                          setNewRehearsal({ ...newRehearsal, venue: '' });
                        }
                      }}
                      className="w-full border rounded-md px-3 py-2"
                      required
                      aria-required="true"
                    >
                      <option value="" disabled>Select venue</option>
                      <option value="Band Room">Band Room</option>
                      <option value="Music Building Hall">Music Building Hall</option>
                      <option value="Main Auditorium">Main Auditorium</option>
                      <option value="Gymnasium">Gymnasium</option>
                      <option value="Open Grounds">Open Grounds</option>
                      <option value="other">Other (type manually)</option>
                    </select>
                    {selectedRehearsalVenue === 'other' && (
                      <Input
                        id="rehearsal-venue-other-inline"
                        value={newRehearsal.venue}
                        onChange={(e) => setNewRehearsal({ ...newRehearsal, venue: e.target.value })}
                        placeholder="Type venue"
                        required
                        aria-required="true"
                      />
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="rehearsal-description-inline">Description</Label>
                    <Textarea
                      id="rehearsal-description-inline"
                      value={newRehearsal.description}
                      onChange={(e) => setNewRehearsal({ ...newRehearsal, description: e.target.value })}
                      placeholder="Brief description of the rehearsal"
                      rows={3}
                    />
                  </div>

                  <div className="flex justify-end">
                    <Button
                      onClick={handleCreateRehearsal}
                      className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      Create Rehearsal
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Rehearsal List View */}
          {rehearsalViewTab === 'upcoming' && (
            <Card className="border-[#e0e0e0]">
              <CardHeader>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-[#7A1E1E]">List of Rehearsals</CardTitle>
                    <CardDescription>Upcoming rehearsals are shown first; past rehearsals are listed below.</CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant={rehearsalListViewMode === 'list' ? 'default' : 'outline'}
                      onClick={() => setRehearsalListViewMode('list')}
                      className={rehearsalListViewMode === 'list' ? 'bg-[#7A1E1E] hover:bg-[#6A1919]' : ''}
                    >
                      <FileText className="w-4 h-4 mr-1" />
                      List View
                    </Button>
                    <Button
                      size="sm"
                      variant={rehearsalListViewMode === 'calendar' ? 'default' : 'outline'}
                      onClick={() => setRehearsalListViewMode('calendar')}
                      className={rehearsalListViewMode === 'calendar' ? 'bg-[#7A1E1E] hover:bg-[#6A1919]' : ''}
                    >
                      <Calendar className="w-4 h-4 mr-1" />
                      Calendar View
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {rehearsalListViewMode === 'list' ? (
                sortedRehearsals.length > 0 ? (
                  <ScrollArea className="h-[500px] pr-4">
                    <div className="border rounded-lg overflow-hidden">
                      <div className="hidden md:grid grid-cols-12 gap-2 bg-[#F8F9FA] border-b px-3 py-2 text-xs font-semibold text-[#6C757D]">
                        <div className="col-span-4">Rehearsal</div>
                        <div className="col-span-2">Date</div>
                        <div className="col-span-2">Time</div>
                        <div className="col-span-2">Venue</div>
                        <div className="col-span-2 text-right">Action</div>
                      </div>

                      <div className="divide-y">
                        {sortedRehearsals.map((rehearsal) => {
                          const isPastRehearsal = rehearsal.date < todayStart;
                          const isFutureRehearsal = rehearsal.date >= new Date(todayStart.getTime() + 86400000);
                          return (
                          <div key={`${rehearsal.id}-${formatDateKey(rehearsal.date)}`} className="px-3 py-3">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                              <div className="md:col-span-4 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className={`font-medium truncate text-left ${isPastRehearsal ? 'text-[#6c757d]' : 'text-[#7A1E1E]'}`}>{rehearsal.title}</p>
                                  {rehearsal.attendanceMarked && <Badge className="bg-green-600 shrink-0">Attendance Taken</Badge>}
                                  {isPastRehearsal && <Badge variant="secondary" className="shrink-0">Past</Badge>}
                                </div>
                                <p className={`text-xs mt-1 truncate ${isPastRehearsal ? 'text-[#94A3B8]' : 'text-[#6c757d]'}`}>{rehearsal.description || '—'}</p>
                              </div>

                              <div className="md:col-span-2 text-sm text-[#6c757d] flex items-center">
                                <Calendar className="w-4 h-4 mr-1" />
                                {rehearsal.date.toLocaleDateString()}
                              </div>

                              <div className="md:col-span-2 text-sm text-[#6c757d] flex items-center">
                                <Clock className="w-4 h-4 mr-1" />
                                {rehearsal.time}
                              </div>

                              <div className="md:col-span-2 text-sm text-[#6c757d] flex items-center min-w-0">
                                <MapPin className="w-4 h-4 mr-1 shrink-0" />
                                <span className="truncate">{rehearsal.venue}</span>
                              </div>

                              <div className="md:col-span-2 flex justify-start md:justify-end gap-1">
                                <Button
                                  size="sm"
                                  onClick={() => handleOpenAttendance(rehearsal)}
                                  disabled={isFutureRehearsal}
                                  title={isFutureRehearsal ? 'Attendance can only be marked on the day of the rehearsal' : undefined}
                                  className={isFutureRehearsal ? 'opacity-40 cursor-not-allowed bg-gray-400 hover:bg-gray-400' : 'bg-[#7A1E1E] hover:bg-[#5a1616]'}
                                >
                                  <Users className="w-4 h-4 mr-1" />
                                  {isPastRehearsal ? 'View Attendance' : isFutureRehearsal ? 'Not Yet' : 'Check Attendance'}
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                        })}
                      </div>
                    </div>
                  </ScrollArea>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    <Calendar className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p>No rehearsals in the list</p>
                  </div>
                )
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-4">
                    <div className="border rounded-lg p-4 bg-[#F8FAFC]">
                      <div className="flex items-center justify-between mb-3">
                        <button
                          onClick={() => moveRehearsalCalendar(-1)}
                          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                          type="button"
                          aria-label="Previous month"
                        >
                          ‹
                        </button>
                        <span className="text-sm font-semibold text-[#1A1A1A]">
                          {rehearsalCalendarMode === 'month'
                            ? new Date(rehearsalCalendarViewDate.year, rehearsalCalendarViewDate.month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                            : rehearsalCalendarMode === 'week'
                              ? `${new Date(`${visibleCalendarDates[0]}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${new Date(`${visibleCalendarDates[6]}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                              : new Date(`${resolvedSelectedRehearsalDate ?? formatDateKey(new Date())}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                        </span>
                        <button
                          onClick={() => moveRehearsalCalendar(1)}
                          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 text-slate-500 font-bold"
                          type="button"
                          aria-label="Next month"
                        >
                          ›
                        </button>
                      </div>

                      <div className="mb-3 grid grid-cols-3 gap-1 rounded-md bg-white p-1" role="group" aria-label="Calendar view">
                        {(['month', 'week', 'day'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={rehearsalCalendarMode === mode}
                            onClick={() => setRehearsalCalendarMode(mode)}
                            className={`min-h-10 rounded px-2 text-sm capitalize ${rehearsalCalendarMode === mode ? 'bg-[#7A1E1E] text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>

                      {rehearsalCalendarMode === 'month' && <>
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
                                      onClick={() => handleCalendarDateSelect(dateKey)}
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
                      </>}

                      {rehearsalCalendarMode !== 'month' && (
                        <div className={`grid gap-2 ${rehearsalCalendarMode === 'week' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                          {visibleCalendarDates.map((dateKey) => {
                            const dayEvents = rehearsalEventsByDate.get(dateKey) ?? [];
                            const isSelected = resolvedSelectedRehearsalDate === dateKey;
                            return (
                              <button
                                key={dateKey}
                                type="button"
                                onClick={() => handleCalendarDateSelect(dateKey)}
                                className={`min-h-16 rounded-md border p-3 text-left ${isSelected ? 'border-[#7A1E1E] bg-[#F9EAEA]' : 'border-slate-200 bg-white hover:border-slate-400'}`}
                              >
                                <span className="block text-sm font-semibold text-slate-800">
                                  {new Date(`${dateKey}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                </span>
                                <span className="mt-1 block text-xs text-slate-500">
                                  {dayEvents.length ? `${dayEvents.length} rehearsal${dayEvents.length === 1 ? '' : 's'}` : 'No rehearsals'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="mt-4 space-y-1 text-[11px] text-slate-500">
                        <p>• Green dot: day with rehearsals</p>
                        <p>• Maroon circle: selected day</p>
                      </div>
                    </div>

                    <Card className="border-[#E2E8F0]">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base text-[#7A1E1E]">
                          {resolvedSelectedRehearsalDate
                            ? `Rehearsals on ${new Date(`${resolvedSelectedRehearsalDate}T00:00:00`).toLocaleDateString()}`
                            : 'Rehearsal Schedule'}
                        </CardTitle>
                        <CardDescription>Click a calendar day to view scheduled rehearsals.</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <ScrollArea className="h-[390px] pr-3">
                          {selectedRehearsalDateEvents.length > 0 ? (
                            <div className="space-y-3">
                              {selectedRehearsalDateEvents.map((rehearsal) => {
                                const isPastRehearsal = rehearsal.date < todayStart;
                                const isFutureRehearsal = rehearsal.date >= new Date(todayStart.getTime() + 86400000);

                                return (
                                  <div key={`${rehearsal.id}-${formatDateKey(rehearsal.date)}`} className="border rounded-lg p-3">
                                    <div className="flex items-start justify-between gap-2">
                                      <p className="font-medium text-left text-[#1A1A1A]">{rehearsal.title}</p>
                                      <div className="flex gap-1">
                                        {rehearsal.attendanceMarked && <Badge className="bg-green-600">Attendance Taken</Badge>}
                                        {isPastRehearsal && <Badge variant="secondary">Past</Badge>}
                                      </div>
                                    </div>

                                    <div className="mt-3 space-y-1 text-sm text-[#6c757d]">
                                      <p className="flex items-center"><Clock className="w-4 h-4 mr-1" />{rehearsal.time}</p>
                                      <p className="flex items-center"><MapPin className="w-4 h-4 mr-1" />{rehearsal.venue}</p>
                                      <p className="text-xs text-[#94A3B8]">{rehearsal.description || '—'}</p>
                                    </div>

                                    <div className="mt-3 flex justify-end">
                                      <Button
                                        size="sm"
                                        onClick={() => handleOpenAttendance(rehearsal)}
                                        disabled={isFutureRehearsal}
                                        title={isFutureRehearsal ? 'Attendance can only be marked on the day of the rehearsal' : undefined}
                                        className={isFutureRehearsal ? 'opacity-40 cursor-not-allowed bg-gray-400 hover:bg-gray-400' : 'bg-[#7A1E1E] hover:bg-[#5a1616]'}
                                      >
                                        <Users className="w-4 h-4 mr-1" />
                                        {isPastRehearsal ? 'View Attendance' : isFutureRehearsal ? 'Not Yet' : 'Check Attendance'}
                                      </Button>
                                    </div>
                                  </div>
                                );
                              })}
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
          )}

        </>
      )}

      {/* Excuse Details Dialog */}
      <Dialog open={showExcuseDetailsDialog} onOpenChange={setShowExcuseDetailsDialog}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-amber-700">Excuse Details</DialogTitle>
            <DialogDescription>Full excuse submission</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <p className="font-semibold text-[#1A1A1A]">{selectedExcuseDetails?.studentName || '—'}</p>
              <p className="text-sm text-[#6c757d]">{selectedExcuseDetails?.engagementName || '—'}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-[#9E9E9E]">Session Date</p>
                <p className="text-sm text-[#3D3D3D]">
                  {selectedExcuseDetails?.sessionDate ? selectedExcuseDetails.sessionDate.toLocaleDateString() : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#9E9E9E]">Submitted</p>
                <p className="text-sm text-[#3D3D3D]">
                  {selectedExcuseDetails?.submittedAt ? selectedExcuseDetails.submittedAt.toLocaleString() : '—'}
                </p>
              </div>
            </div>

            <div>
              <p className="text-xs text-[#9E9E9E] mb-1">Reason</p>
              <p className="text-sm text-[#3D3D3D] leading-relaxed whitespace-pre-wrap break-words">
                {selectedExcuseDetails?.reason || '—'}
              </p>
            </div>

            {selectedExcuseDetails?.attachment && (
              <div className="p-3 rounded bg-gray-50 border border-gray-200 flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{selectedExcuseDetails.attachment.name}</span>
                <Button size="sm" variant="ghost" onClick={() => void openAttachment(selectedExcuseDetails.attachment)}>
                  <Eye className="w-3 h-3 mr-1" />
                  Preview
                </Button>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              className="bg-green-600 hover:bg-green-700"
              onClick={() => {
                setShowExcuseDetailsDialog(false);
                handleOpenExcuseReview(selectedExcuseDetails, 'approved');
              }}
            >
              <CheckCircle className="w-4 h-4 mr-1" />Accept
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setShowExcuseDetailsDialog(false);
                handleOpenExcuseReview(selectedExcuseDetails, 'rejected');
              }}
            >
              <XCircle className="w-4 h-4 mr-1" />Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Engagement Details Dialog */}
      <Dialog open={showEngagementDetailsDialog} onOpenChange={setShowEngagementDetailsDialog}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
          {/* Dialog title (visually hidden for a11y, visible header below) */}
          <DialogHeader className="pb-0">
            <DialogTitle className="text-[#7A1E1E] text-lg font-semibold">Engagement Details</DialogTitle>
            <DialogDescription className="text-sm text-[#6C757D]">Complete engagement information</DialogDescription>
          </DialogHeader>

          {/* Identity row */}
          <div className="py-3 border-b border-[#E0E0E0]">
            <p className="font-semibold text-[#3D3D3D] leading-tight">{selectedEngagementDetails?.eventName || '—'}</p>
            <p className="text-sm text-[#6C757D]">{formatEventType(selectedEngagementDetails?.eventType)}</p>
          </div>

          {/* Two-column sections */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 py-4">

            {/* ── Event Information ──────────────────────── */}
            <div className="space-y-4">
              <h3 className="text-[#7A1E1E] font-semibold text-sm border-b border-[#E0E0E0] pb-1">Event Information</h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-[#9E9E9E]">Event Date</p>
                  <p className="text-sm text-[#3D3D3D]">
                    {selectedEngagementDetails?.date
                      ? new Date(selectedEngagementDetails.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#9E9E9E]">Time</p>
                  <p className="text-sm text-[#3D3D3D]">{selectedEngagementDetails?.time || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#9E9E9E]">Venue</p>
                  <p className="text-sm text-[#3D3D3D]">{selectedEngagementDetails?.venue || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#9E9E9E]">Description</p>
                  <p className="text-sm text-[#3D3D3D] leading-relaxed">{selectedEngagementDetails?.description || '—'}</p>
                </div>
              </div>
            </div>

            {/* ── Organizer Information ──────────────────── */}
            <div className="space-y-4">
              <h3 className="text-[#7A1E1E] font-semibold text-sm border-b border-[#E0E0E0] pb-1">Organizer Information</h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-[#9E9E9E]">Organization Name</p>
                  <p className="text-sm text-[#3D3D3D]">{selectedEngagementDetails?.organization || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#9E9E9E]">Contact Person</p>
                  <p className="text-sm text-[#3D3D3D]">{selectedEngagementDetails?.contactPerson || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#9E9E9E]">Contact Email</p>
                  <p className="text-sm text-[#3D3D3D]">{selectedEngagementDetails?.contactEmail || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#9E9E9E]">Contact Phone</p>
                  <p className="text-sm text-[#3D3D3D]">{selectedEngagementDetails?.contactPhone || '—'}</p>
                </div>
              </div>
            </div>

          </div>

          {/* ── Attachments (full width) ───────────────── */}
          <div className="space-y-3 border-t border-[#E0E0E0] pt-4">
            <h3 className="text-[#7A1E1E] font-semibold text-sm">Attachments</h3>
            {Array.isArray(selectedEngagementDetails?.attachments) && selectedEngagementDetails.attachments.length > 0 ? (
              <div className="space-y-2">
                {selectedEngagementDetails.attachments.map((file: any) => (
                  <div
                    key={file.id}
                    className="flex items-center justify-between px-3 py-2.5 border border-[#E0E0E0] rounded-lg bg-white"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-[#7A1E1E] shrink-0" />
                      <span className="text-sm text-[#3D3D3D] truncate">{file.name}</span>
                    </div>
                    {Number.isInteger(file.attachmentIndex) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-3 text-[#7A1E1E] border-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white shrink-0 ml-3"
                        onClick={() => openAttachment(file)}
                      >
                        <Eye className="w-3 h-3 mr-1" />
                        Preview
                      </Button>
                    )}
                  </div>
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
              onClick={() => setShowEngagementDetailsDialog(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(previewAttachment)}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewAttachment(null);
            setPreviewAttachmentUrl(null);
            setAttachmentPreviewError(null);
          }
        }}
      >
        <DialogContent className="flex h-[90vh] max-w-[95vw] flex-col overflow-hidden p-0 sm:max-w-7xl">
          <DialogHeader className="shrink-0 border-b border-[#E0E0E0] px-6 py-4">
            <DialogTitle className="truncate text-[#7A1E1E]">
              {previewAttachment?.name || 'Attachment Preview'}
            </DialogTitle>
            <DialogDescription>Preview of the uploaded attachment.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-hidden bg-[#F8F9FA]">
            {isPreviewingAttachment ? (
              <div className="flex h-full items-center justify-center text-sm text-[#64748B]">
                Loading attachment preview...
              </div>
            ) : attachmentPreviewError ? (
              <div className="flex h-full items-center justify-center p-6 text-center text-sm text-red-700">
                {attachmentPreviewError}
              </div>
            ) : previewAttachmentUrl && getAttachmentPreviewKind() === 'image' ? (
              <div className="flex h-full items-center justify-center overflow-auto p-4">
                <img
                  src={previewAttachmentUrl}
                  alt={previewAttachment?.name || 'Uploaded attachment'}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : previewAttachmentUrl && getAttachmentPreviewKind() === 'pdf' ? (
              <iframe
                src={`${previewAttachmentUrl}#view=FitH&zoom=page-width`}
                title={previewAttachment?.name || 'Uploaded PDF'}
                className="h-full w-full border-0 bg-white"
              />
            ) : previewAttachmentUrl ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <FileText className="h-12 w-12 text-[#7A1E1E]" />
                <p className="text-sm text-[#475569]">
                  This file type cannot be previewed in the browser. Download it to view.
                </p>
                <Button onClick={downloadPreviewAttachment} className="bg-[#7A1E1E] hover:bg-[#6A1919]">
                  <Download className="mr-2 h-4 w-4" />
                  Download attachment
                </Button>
              </div>
            ) : null}
          </div>
          {previewAttachmentUrl && getAttachmentPreviewKind() !== 'download' && (
            <div className="flex shrink-0 justify-end border-t border-[#E0E0E0] px-6 py-3">
              <Button variant="outline" onClick={downloadPreviewAttachment}>
                <Download className="mr-2 h-4 w-4" />
                Download
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Reject Engagement Dialog - NEW */}
      <Dialog open={showRejectDialog} onOpenChange={setShowRejectDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Engagement Request</DialogTitle>
            <DialogDescription>
              Please provide a reason for rejecting this engagement
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="rejectReason">Rejection Reason <span aria-hidden="true">*</span></Label>
              <Textarea
                id="rejectReason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Schedule conflict, insufficient preparation time, etc."
                rows={4}
                required
                aria-required="true"
                minLength={5}
                maxLength={2000}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowRejectDialog(false);
                setRejectReason('');
                setSelectedEvent(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={rejectReason.trim().length < 5}
              onClick={() => selectedEvent && handleRejectEngagement(selectedEvent.id)}
            >
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={acceptTarget !== null} onOpenChange={(open) => { if (!open) setAcceptTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center text-[#7A1E1E]">
              Accept engagement?
            </DialogTitle>
            <DialogDescription>
              {acceptTarget
                ? `${acceptTarget.eventName} on ${acceptTarget.date.toLocaleDateString()} will be scheduled.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAcceptTarget(null)}>Cancel</Button>
            <Button
              className="bg-green-600 hover:bg-green-700"
              onClick={async () => {
                const target = acceptTarget;
                setAcceptTarget(null);
                if (target) {
                  await handleAcceptEngagement(target.id, target.date);
                }
              }}
            >
              Accept
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={pastAcceptTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPastAcceptTarget(null);
            loadEngagementData();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center text-amber-700">
              <AlertCircle className="w-5 h-5 mr-2" />
              Date has passed
            </DialogTitle>
            <DialogDescription>
              {pastAcceptTarget
                ? `${pastAcceptTarget.eventName} on ${pastAcceptTarget.date.toLocaleDateString()} has already passed.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2 text-sm text-[#1A1A1A]">
            <p>This request can no longer be accepted.</p>
            <p>No attendance will be set up for this event, and scholars will not be expected to attend.</p>
            <p>It is marked as rejected automatically and removed from this list.</p>
          </div>
          <DialogFooter>
            <Button
              onClick={() => {
                setPastAcceptTarget(null);
                loadEngagementData();
              }}
            >
              Understood
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showExcuseReviewDialog} onOpenChange={setShowExcuseReviewDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{excuseDecision === 'approved' ? 'Approve Excuse' : 'Reject Excuse'}</DialogTitle>
            <DialogDescription>
              {selectedExcuse ? `Reviewing excuse from ${selectedExcuse.studentName} for ${selectedExcuse.engagementName}.` : 'Review excuse'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {selectedExcuse?.reason && (
              <div className="p-3 rounded border bg-[#F8FAFC] text-sm text-[#334155]">
                {selectedExcuse.reason}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="excuse-review-notes">
                {excuseDecision === 'approved' ? 'Director Notes (optional)' : 'Reason for Rejection'}
              </Label>
              <Textarea
                id="excuse-review-notes"
                value={excuseReviewNotes}
                onChange={(e) => setExcuseReviewNotes(e.target.value)}
                placeholder={excuseDecision === 'approved' ? 'Add optional note for the scholar' : 'Explain why the excuse is not valid'}
                rows={4}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowExcuseReviewDialog(false)} disabled={isReviewingExcuse}>
              Cancel
            </Button>
            <Button
              onClick={handleReviewExcuse}
              disabled={isReviewingExcuse}
              className={excuseDecision === 'approved' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}
            >
              {isReviewingExcuse ? 'Saving...' : excuseDecision === 'approved' ? 'Approve Excuse' : 'Reject Excuse'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Check Attendance Dialog - NEW (Process 7.0) */}
      <Dialog open={showAttendanceDialog} onOpenChange={(open) => { if (!open) void closeAttendanceDialog(); }}>
        <DialogContent className="max-w-[95vw] sm:max-w-2xl max-h-[90vh] flex flex-col p-0 overflow-hidden" hideCloseButton>
          {/* Header */}
          <DialogHeader className="px-4 sm:px-6 py-4 border-b border-[#E0E0E0] shrink-0 bg-gradient-to-r from-[#FFF7F7] to-white">
            <DialogTitle className="text-[#7A1E1E] text-base sm:text-lg">{attendanceReadOnly ? 'View Attendance' : 'Check Attendance'}</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-[#6C757D] mt-0.5">
              {selectedEvent && ('title' in selectedEvent
                ? `${selectedEvent.title} — ${selectedEvent.date.toLocaleDateString()}`
                : `${selectedEvent.eventName} — ${selectedEvent.date.toLocaleDateString()}`
              )}
            </DialogDescription>
            <div className="mt-3 grid grid-cols-1 gap-2">
              <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2">
                <p className="text-[10px] uppercase tracking-wide text-[#94A3B8]">Last Update</p>
                <p className="text-xs font-semibold text-[#334155]">{formatDateTimeLabel(attendanceLastSavedAt)}</p>
              </div>
            </div>
          </DialogHeader>

          {/* Scholar list */}
          <div className="px-4 sm:px-6 pt-3">
            <SearchField
              value={attendanceSearch}
              onChange={setAttendanceSearch}
              placeholder="Search scholar name..."
              width="100%"
            />
          </div>
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-3">
            <div className="space-y-2">
              {currentEventAttendanceScholars.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#6C757D]">
                  No scholars from this event&apos;s talent group are available to mark.
                </p>
              ) : filteredAttendanceScholars.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#6C757D]">
                  No scholars match &quot;{attendanceSearch}&quot;.
                </p>
              ) : filteredAttendanceScholars.map((member) => (
                <div key={member.id} className="flex items-center justify-between gap-2 p-3 border border-[#E2E8F0] rounded-lg bg-white shadow-sm">
                  <div className="min-w-0 flex-1">
                    <span className="text-sm font-medium text-[#1A1A1A] truncate block">{member.name}</span>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                      <span className="text-[11px] text-[#6C757D]">{member.memberType}</span>
                      <span className="text-[11px] text-[#94A3B8]">Marked: {formatDateTimeLabel(member.markedAt)}</span>
                    </div>
                  </div>
                  {attendanceReadOnly ? (
                    <Badge
                      className={
                        member.status === 'present'
                          ? 'bg-green-600 text-white border border-green-700'
                          : member.status === 'excused'
                          ? 'bg-yellow-500 text-white border border-yellow-600'
                          : member.status === 'absent'
                          ? 'bg-red-600 text-white border border-red-700'
                          : 'bg-gray-200 text-gray-700 border border-gray-300'
                      }
                    >
                      {member.status === 'present' ? 'Present' : member.status === 'excused' ? 'Excused' : member.status === 'absent' ? 'Absent' : 'Not marked'}
                    </Badge>
                  ) : (
                    <div className="flex gap-1 shrink-0 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-1">
                      <Button
                        size="sm"
                        disabled={attendanceSavingIds.includes(String(member.id))}
                        variant={member.status === 'present' ? 'default' : 'outline'}
                        onClick={() => handleMarkAttendance(member, 'present')}
                        className={`px-2 sm:px-3 text-xs ${member.status === 'present' ? 'bg-green-600 hover:bg-green-700 text-white' : 'border-green-600 text-green-700 hover:bg-green-50'}`}
                      >
                        <CheckCircle className="w-3.5 h-3.5 sm:mr-1" />
                        <span className="hidden sm:inline">Present</span>
                      </Button>
                      <Button
                        size="sm"
                        disabled={attendanceSavingIds.includes(String(member.id))}
                        variant={member.status === 'absent' ? 'default' : 'outline'}
                        onClick={() => handleMarkAttendance(member, 'absent')}
                        className={`px-2 sm:px-3 text-xs ${member.status === 'absent' ? 'bg-red-600 hover:bg-red-700 text-white' : 'border-red-400 text-red-600 hover:bg-red-50'}`}
                      >
                        <XCircle className="w-3.5 h-3.5 sm:mr-1" />
                        <span className="hidden sm:inline">Absent</span>
                      </Button>
                      <Button
                        size="sm"
                        disabled
                        title="Excused is set automatically when an excuse request is approved"
                        variant={member.status === 'excused' ? 'default' : 'outline'}
                        className={`px-2 sm:px-3 text-xs ${member.status === 'excused' ? 'bg-yellow-500 hover:bg-yellow-600 text-white' : 'border-yellow-400 text-yellow-600 hover:bg-yellow-50'}`}
                      >
                        <span className="hidden sm:inline">Excused</span>
                        <span className="sm:hidden">Exc</span>
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 py-4 border-t border-[#E0E0E0] shrink-0 flex flex-wrap gap-2 justify-end">
            {selectedEvent && !('title' in selectedEvent) && selectedEvent.status !== 'completed' && selectedEvent.date < new Date(new Date().setHours(0, 0, 0, 0) + 86400000) && (
              <Button
                variant="outline"
                className="border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E]/10"
                onClick={() => void handleMarkEngagementCompleted(String(selectedEvent.id))}
              >
                <CheckCircle className="w-4 h-4 mr-2" />
                Mark as Completed
              </Button>
            )}
            <Button
              variant="outline"
              className="border-[#E0E0E0] text-[#6C757D] hover:bg-gray-50"
              onClick={closeAttendanceDialog}
            >
              {attendanceReadOnly ? 'Close' : 'Done'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
