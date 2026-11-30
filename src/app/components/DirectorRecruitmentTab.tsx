import React, { useState, useMemo, useEffect, useRef } from "react";
import { TabsContent } from "./ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { RadioGroup, RadioGroupItem } from "./ui/radio-group";
import { CardTitle, CardDescription } from "./ui/card";
import { ScrollArea } from "./ui/scroll-area";
import {
  Search, ChevronLeft, ChevronRight, ChevronDown,
  Check, X, Calendar, MapPin, Send, User, FileText,
} from "lucide-react";
import { toast } from "sonner";
import { api as apiClient } from "../services/api";
import { AuthorizedPhoto } from "./AuthorizedPhoto";
import { DashboardQuickStatCard } from "./ui/DashboardQuickStatCard";
import { applicationClient } from "../../api/applicationClient";
import trainingClient from "../../api/trainingClient";
import { calculateAgeFromBirthdate } from "../utils/profileDates";

interface DirectorRecruitmentTabProps {
  pendingApps?: number;
  scheduledInterviews?: number;
  applicationsThisWeek?: number;
  filteredApplications?: any[];
  interviewSchedules?: any[];
  handleViewApplication?: (app: any) => void;
  handleSetSchedule?: (app: any) => void;
  handleApproveInterview?: (id: string) => void;
  handleRejectInterview?: (id: string) => void;
  onApprovalSuccess?: () => void | Promise<void>;
  onOpenTraineeEvaluationFromCalendar?: (payload: { traineeId?: number; userId?: number; name?: string }) => void;
  onOpenScholarRenewalFromCalendar?: (payload: { traineeId?: number; userId?: number; name?: string; term?: { semester: string; year: number } }) => void;
}

type CalendarCategory = 'interview' | 'trainee-final-evaluation' | 'member-renewal-evaluation';

interface CalendarEventItem {
  id: string;
  category: CalendarCategory;
  title: string;
  date: string;
  time: string;
  venue: string;
  notes?: string;
  applicationId?: number;
  applicationStatus?: string;
  evaluated?: boolean;
  traineeId?: number;
  userId?: number;
  renewalTerm?: { semester: string; year: number };
}

const TALENT_GROUP_LABELS: Record<string, string> = {
  "marching-band": "Marching Band",
  "glee-club": "Glee Club",
  "dance-club": "Dance Club",
  majorettes: "Majorettes",
};

const STATUS_MAP: Record<string, { bg: string; text: string; border: string; label: string }> = {
  pending:       { bg: "#FFFBEB", text: "#92400E", border: "#FDE68A", label: "Pending"       },
  not_scheduled: { bg: "#FFFBEB", text: "#92400E", border: "#FDE68A", label: "Pending"       },
  scheduled:     { bg: "#EFF6FF", text: "#1E40AF", border: "#BFDBFE", label: "Scheduled"     },
  interview_scheduled: { bg: "#EFF6FF", text: "#1E40AF", border: "#BFDBFE", label: "Scheduled" },
  approved:      { bg: "#F0FDF4", text: "#14532D", border: "#BBF7D0", label: "Approved"      },
  accepted:      { bg: "#F0FDF4", text: "#14532D", border: "#BBF7D0", label: "Approved"      },
  qualified:     { bg: "#F0FDF4", text: "#14532D", border: "#BBF7D0", label: "Approved"      },
  rejected:      { bg: "#FEF2F2", text: "#7F1D1D", border: "#FECACA", label: "Disapproved"   },
  not_qualified: { bg: "#FEF2F2", text: "#7F1D1D", border: "#FECACA", label: "Not Qualified" },
  disapproved:   { bg: "#FEF2F2", text: "#7F1D1D", border: "#FECACA", label: "Disapproved"   },
};

const INTERVIEW_RECOMMENDATION_LABELS: Record<string, string> = {
  accepted: "Accepted",
  accepted_probation: "Accepted with Probation",
  waitlisted: "Waitlisted",
  not_qualified: "Not Qualified",
};

type EvaluationDraft = {
  sectionA: Record<string, number>;
  sectionB: Record<string, number>;
  sectionC: Record<string, number>;
  recommendation: 'accepted' | 'accepted_probation' | 'waitlisted' | 'not_qualified' | '';
  summaryNotes: string;
};

const evaluationDraftKey = (applicationId: number | string) => `evaluation-draft:${applicationId}`;

// The global 44px button rule in accessibility.css would stretch the Radix radio (rendered as a button).
const evaluationRadioClass = "!min-w-0 !min-h-0 !size-4 !inline-flex !border-2 !border-[#6B1D1D] !bg-white data-[state=checked]:!bg-[#6B1D1D] data-[state=checked]:!border-[#6B1D1D] [&_svg]:!fill-white [&_svg]:!text-white";

const readEvaluationDraft = (applicationId: number | string): EvaluationDraft | null => {
  try {
    const raw = window.sessionStorage.getItem(evaluationDraftKey(applicationId));
    return raw ? (JSON.parse(raw) as EvaluationDraft) : null;
  } catch {
    return null;
  }
};

const hasValidInterviewSchedule = (app: any) => {
  const scheduledAt = app?.interview?.scheduled_at;
  if (!scheduledAt) return false;
  return !Number.isNaN(new Date(scheduledAt).getTime());
};

const normalizeApplicationStatus = (app: any) => {
  const appStatus = (app?.status || "pending").toLowerCase();
  const approvedStates = ["approved", "accepted", "qualified"];
  const rejectedStates = ["rejected", "disapproved", "not_qualified"];

  if (approvedStates.includes(appStatus)) return "approved";
  if (rejectedStates.includes(appStatus)) return "disapproved";

  if (appStatus === "not_scheduled") return "pending";
  // Source of truth for interview state is the interview schedule itself.
  // This handles legacy rows where status stayed "pending" despite having a schedule.
  if (hasValidInterviewSchedule(app)) return "scheduled";
  if (appStatus === "interview_scheduled" || appStatus === "scheduled") return "scheduled";
  return appStatus;
};

const DENIAL_REASONS = [
  "Did not meet talent requirements",
  "Incomplete documentation",
  "Interview no-show",
  "Failed audition evaluation",
  "Slot already filled",
  "Other",
];

const getApplicationGroupLabel = (app: any): string => {
  const slug = String(app?.talent_group ?? app?.talentGroup ?? app?.user?.talent_group ?? '').trim();
  if (!slug) return 'your selected talent group';
  return TALENT_GROUP_LABELS[slug] ?? slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

const buildScheduleEmailTemplate = (app: any, date: string, time: string, venue: string, isReschedule: boolean) => {
  const applicantName = getApplicantName(app);
  const talentGroup = getApplicationGroupLabel(app);
  const when = date && time
    ? new Date(`${date}T${time}`).toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '[Set interview date and time]';

  return [
    `Dear ${applicantName},`,
    '',
    `Thank you for your application to ${talentGroup}.`,
    `Your interview has been ${isReschedule ? 'rescheduled' : 'scheduled'} for ${when}.`,
    `Venue: ${venue || '[Set venue]'}`,
    '',
    'Please arrive at least 15 minutes before your schedule.',
    '',
    'Regards,',
    'TalentTrackUNC Recruitment Team',
  ].join('\n');
};

const buildApprovalEmailTemplate = (app: any) => {
  const applicantName = getApplicantName(app);
  const talentGroup = getApplicationGroupLabel(app);

  return [
    `Dear ${applicantName},`,
    '',
    `Congratulations. We are pleased to inform you that your application to ${talentGroup} has been approved.`,
    'Your trainee account has been created. Your login credentials:',
    '{{credentials_block}}',
    'Password setup link: {{setup_link}}',
    'This link expires in 60 minutes.',
    '',
    'Welcome to TalentTrackUNC.',
    '',
    'Regards,',
    'TalentTrackUNC Recruitment Team',
  ].join('\n');
};

const buildRejectionEmailTemplate = (app: any, reason: string, feedback: string) => {
  const applicantName = getApplicantName(app);
  const talentGroup = getApplicationGroupLabel(app);

  return [
    `Dear ${applicantName},`,
    '',
    `Thank you for your application to ${talentGroup}.`,
    'After careful review, we regret to inform you that your application was not accepted at this time.',
    ...(reason ? [`Reason: ${reason}`] : []),
    ...(feedback ? [`Feedback: ${feedback}`] : []),
    '',
    'We appreciate your interest and encourage you to apply again in the future.',
    '',
    'Regards,',
    'TalentTrackUNC Recruitment Team',
  ].join('\n');
};

const normalizeApiError = (error: any) => {
  const responseData = error?.response?.data ?? error?.data;
  const status = error?.response?.status ?? error?.status;
  const errors = responseData?.errors ?? error?.errors;
  const message =
    responseData?.message ||
    responseData?.error ||
    error?.message ||
    'Request failed';

  return {
    status,
    data: responseData,
    errors,
    message,
  };
};

const formatValidationErrors = (errors: unknown): string | null => {
  if (!errors || typeof errors !== 'object') return null;

  const entries = Object.entries(errors as Record<string, unknown>);
  if (entries.length === 0) return null;

  return entries
    .map(([field, msgs]) => `${field}: ${Array.isArray(msgs) ? msgs.join(', ') : String(msgs)}`)
    .join('\n');
};

function getDaysInMonth(y: number, m: number) { return new Date(y, m + 1, 0).getDate(); }
function getFirstDayOfMonth(y: number, m: number) { return new Date(y, m, 1).getDay(); }

const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAY_ABBRS   = ["S","M","T","W","T","F","S"];

/* ─── Backdrop overlay ─── */
function Backdrop({ onClick }: { onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      style={{
        position: "fixed", inset: 0, zIndex: 50,
        background: "rgba(15,23,42,0.45)",
        backdropFilter: "blur(4px)",
      }}
    />
  );
}

/* ─── Modal shell ─── */
function Modal({
  title, subtitle, onClose, footer, children, width = 480,
}: {
  title: string; subtitle?: string; onClose: () => void;
  footer: React.ReactNode; children: React.ReactNode; width?: number;
}) {
  return (
    <>
      <Backdrop onClick={onClose} />
      <div style={{
        position: "fixed", inset: 0, zIndex: 51,
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 16, pointerEvents: "none",
      }}>
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width, maxWidth: "100%", maxHeight: "90vh", background: "#fff",
            borderRadius: 12, boxShadow: "0 20px 60px -10px rgba(0,0,0,0.25)",
            pointerEvents: "auto", overflow: "hidden",
            display: "flex", flexDirection: "column",
          }}
        >
          <div style={{ padding: "20px 24px 16px", borderBottom: "1px solid #F1F5F9", display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexShrink: 0 }}>
            <div>
              <h3 style={{ fontSize: 18, fontWeight: 700, color: "#0F172A", margin: 0 }}>{title}</h3>
              {subtitle && <p style={{ fontSize: 13, color: "#64748B", marginTop: 4 }}>{subtitle}</p>}
            </div>
            <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: "#94A3B8", lineHeight: 1, borderRadius: 6 }}>
              <X style={{ width: 16, height: 16 }} />
            </button>
          </div>
          <div style={{ padding: "20px 24px", overflowY: "auto", flex: 1 }}>{children}</div>
          <div style={{ padding: "12px 24px 20px", display: "flex", justifyContent: "flex-end", gap: 10, borderTop: "1px solid #F1F5F9", flexShrink: 0 }}>
            {footer}
          </div>
        </div>
      </div>
    </>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", height: 40, padding: "0 12px",
  fontSize: 14, color: "#0F172A",
  border: "1px solid #E2E8F0", borderRadius: 8,
  outline: "none", background: "#F8FAFC",
  boxSizing: "border-box",
};
const labelStyle: React.CSSProperties = {
  display: "block", fontSize: 12, fontWeight: 600,
  color: "#475569", marginBottom: 6,
  textTransform: "uppercase", letterSpacing: "0.06em",
};
const fieldWrap: React.CSSProperties = { marginBottom: 16 };

function CancelBtn({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} style={{
      padding: "9px 18px", borderRadius: 8,
      border: "1px solid #E2E8F0", background: "#fff",
      fontSize: 14, fontWeight: 500, color: "#475569", cursor: "pointer",
    }}>
      Cancel
    </button>
  );
}

function ScheduleModal({ app, onClose, onConfirm, isLoading = false, isReschedule = false }: { app: any; onClose: () => void; onConfirm: (data: any) => void; isLoading?: boolean; isReschedule?: boolean }) {
  const existingInterview = app?.interview;
  const todayDateValue = new Date().toLocaleDateString('en-CA');
  const nowTimeValue = new Date().toTimeString().slice(0, 5);
  const defaultDate = isReschedule && existingInterview?.scheduled_at
    ? new Date(existingInterview.scheduled_at).toISOString().slice(0, 10)
    : "";
  const defaultTime = isReschedule && existingInterview?.scheduled_at
    ? new Date(existingInterview.scheduled_at).toTimeString().slice(0, 5)
    : "";
  const defaultVenue = existingInterview?.venue || "Music Building Room 201";
  const [form, setForm] = useState({
    date: defaultDate,
    time: defaultTime,
    venue: defaultVenue,
    emailSubject: `${isReschedule ? 'Interview Rescheduled' : 'Interview Scheduled'} - TalentTrackUNC`,
    emailBody: "",
  });
  const [isLetterEdited, setIsLetterEdited] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const generatedLetter = useMemo(
    () => buildScheduleEmailTemplate(app, form.date, form.time, form.venue, isReschedule),
    [app, form.date, form.time, form.venue, isReschedule]
  );

  useEffect(() => {
    if (!isLetterEdited) {
      setForm((prev) => (prev.emailBody === generatedLetter ? prev : { ...prev, emailBody: generatedLetter }));
    }
  }, [generatedLetter, isLetterEdited]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
  const oldDateLabel = isReschedule && existingInterview?.scheduled_at
    ? new Date(existingInterview.scheduled_at).toLocaleString("en-PH", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;
  const isPastSchedule = !!form.date && !!form.time && new Date(`${form.date}T${form.time}:00`).getTime() <= Date.now();
  const sendDisabled = !form.date || !form.time || isLoading || isPastSchedule;
  return (
    <Modal
      title={isReschedule ? "Reschedule Interview" : "Schedule Interview"}
      subtitle={`Set interview date and time for ${getApplicantName(app)}`}
      onClose={onClose}
      width={500}
      footer={<>
        <CancelBtn onClick={onClose} />
        <button
          onClick={() => { if (!sendDisabled) setConfirmOpen(true); }}
          disabled={sendDisabled}

          style={{
            display: "flex", alignItems: "center", gap: 8,
            padding: "9px 20px", borderRadius: 8,
            background: sendDisabled ? "#CBD5E1" : "#7A1E1E",
            border: "none", fontSize: 14, fontWeight: 600,
            color: "#fff", cursor: sendDisabled ? "not-allowed" : "pointer",
            transition: "background 0.15s",
          }}
        >
          <Send style={{ width: 14, height: 14 }} />
          {isLoading ? "Saving..." : isReschedule ? "Reschedule" : "Send Schedule"}
        </button>
        <ConfirmDialog
          open={confirmOpen}
          title={isReschedule ? "Reschedule this interview?" : "Send this interview schedule?"}
          description={`${getApplicantName(app)} will receive the ${isReschedule ? "new" : ""} interview date, time, and venue by email.`}
          confirmLabel={isReschedule ? "Yes, Reschedule" : "Yes, Send"}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => { setConfirmOpen(false); onConfirm(form); }}
        />
      </>}
    >
      {oldDateLabel && (
        <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 13, color: "#92400E" }}>
          <span style={{ fontWeight: 600 }}>Current schedule:</span> {oldDateLabel}{defaultVenue ? ` · ${defaultVenue}` : ""}
        </div>
      )}
      <div style={fieldWrap}>
        <label style={labelStyle}>Interview Date <span style={{ color: "#DC2626" }}>*</span></label>
        <input type="date" min={todayDateValue} value={form.date} onChange={set("date")} style={inputStyle} required aria-required="true" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, ...fieldWrap }}>
        <div>
          <label style={labelStyle}>Time <span style={{ color: "#DC2626" }}>*</span></label>
          <input type="time" min={form.date === todayDateValue ? nowTimeValue : undefined} value={form.time} onChange={set("time")} style={inputStyle} required aria-required="true" />
          {isPastSchedule && (
            <p role="alert" style={{ margin: "6px 0 0", fontSize: 12, color: "#DC2626" }}>
              This date and time has already passed. Choose a later time.
            </p>
          )}
        </div>
        <div>
          <label style={labelStyle}>Venue</label>
          <input type="text" value={form.venue} onChange={set("venue")} placeholder="Room / Location" style={inputStyle} />
        </div>
      </div>
      <div style={{ ...fieldWrap, marginTop: 16 }}>
        <label style={labelStyle}>Email Subject</label>
        <input
          type="text"
          value={form.emailSubject}
          onChange={set("emailSubject")}
          style={inputStyle}
        />
      </div>
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <label style={{ ...labelStyle, marginBottom: 0 }}>Interview Letter (Editable)</label>
          <button
            type="button"
            onClick={() => {
              setForm((prev) => ({ ...prev, emailBody: generatedLetter }));
              setIsLetterEdited(false);
            }}
            style={{ border: "none", background: "transparent", color: "#7A1E1E", fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0 }}
          >
            Reset Template
          </button>
        </div>
        <textarea
          value={form.emailBody}
          onChange={(e) => {
            setIsLetterEdited(true);
            setForm((prev) => ({ ...prev, emailBody: e.target.value }));
          }}
          rows={9}
          style={{ ...inputStyle, height: "auto", padding: "10px 12px", resize: "vertical", lineHeight: 1.5 }}
        />
      </div>
    </Modal>
  );
}

function ConfirmDialog({
  open, title, description, confirmLabel, onConfirm, onCancel,
}: { open: boolean; title: string; description: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent className="max-w-sm z-[60]">
        <DialogHeader>
          <DialogTitle className="text-[#7A1E1E]">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onCancel}>Go Back</Button>
          <Button onClick={onConfirm} className="bg-[#7A1E1E] hover:bg-[#6A1919]">{confirmLabel}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ApproveModal({ app, onClose, onConfirm, isLoading = false }: { app: any; onClose: () => void; onConfirm: (data: { notes: string; emailSubject: string; emailBody: string }) => void; isLoading?: boolean }) {
  const [notes, setNotes] = useState("");
  const [emailSubject, setEmailSubject] = useState("Application Approved - TalentTrackUNC");
  const [emailBody, setEmailBody] = useState(() => buildApprovalEmailTemplate(app));
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <Modal
      title="Approve Application"
      subtitle={`Confirm scholarship approval for ${getApplicantName(app)}`}
      onClose={onClose}
      width={480}
      footer={<>
        <CancelBtn onClick={onClose} />
        <button
          onClick={() => { if (!isLoading) setConfirmOpen(true); }}
          disabled={isLoading}
          style={{
            padding: "9px 20px", borderRadius: 8,
            background: isLoading ? "#CBD5E1" : "#14532D", border: "none",
            fontSize: 14, fontWeight: 600, color: "#fff", cursor: isLoading ? "not-allowed" : "pointer",
          }}
        >
          {isLoading ? "Approving..." : "Confirm Approval"}
        </button>
        <ConfirmDialog
          open={confirmOpen}
          title="Approve this applicant?"
          description={`${getApplicantName(app)} will be moved to the talent scholar roster and onboarding will be triggered.`}
          confirmLabel="Yes, Approve"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => { setConfirmOpen(false); onConfirm({ notes, emailSubject, emailBody }); }}
        />
      </>}
    >
      <div style={{
        background: "#F0FDF4", border: "1px solid #BBF7D0",
        borderRadius: 8, padding: "12px 14px", marginBottom: 20,
        display: "flex", gap: 10, alignItems: "flex-start",
      }}>
        <Check style={{ width: 16, height: 16, color: "#15803D", flexShrink: 0, marginTop: 1 }} />
        <p style={{ fontSize: 13, color: "#14532D", lineHeight: 1.5, margin: 0 }}>
          Approving this application will move <strong>{getApplicantName(app)}</strong> to the official talent scholar roster and trigger onboarding.
        </p>
      </div>
      <div>
        <label style={labelStyle}>Approval Notes / Remarks <span style={{ color: "#94A3B8", fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(Optional)</span></label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Any remarks or conditions for this approval..."
          rows={3}
          style={{ ...inputStyle, height: "auto", padding: "10px 12px", resize: "vertical", lineHeight: 1.5 }}
        />
      </div>
      <div style={{ ...fieldWrap, marginTop: 16 }}>
        <label style={labelStyle}>Email Subject</label>
        <input type="text" value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} style={inputStyle} />
      </div>
      <div>
        <label style={labelStyle}>Acceptance Letter (Editable)</label>
        <textarea
          value={emailBody}
          onChange={(e) => setEmailBody(e.target.value)}
          rows={9}
          style={{ ...inputStyle, height: "auto", padding: "10px 12px", resize: "vertical", lineHeight: 1.5 }}
        />
      </div>
    </Modal>
  );
}

function DenyModal({ app, onClose, onConfirm, isLoading = false }: { app: any; onClose: () => void; onConfirm: (data: { reason: string; feedback: string; emailSubject: string; emailBody: string }) => void; isLoading?: boolean }) {
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState("");
  const [emailSubject, setEmailSubject] = useState('Application Result - TalentTrackUNC');
  const [emailBody, setEmailBody] = useState(() => buildRejectionEmailTemplate(app, '', ''));
  const [isLetterEdited, setIsLetterEdited] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const feedbackLength = feedback.length;
  const isValidFeedback = feedbackLength >= 10;

  const generatedLetter = useMemo(
    () => buildRejectionEmailTemplate(app, reason, feedback),
    [app, reason, feedback]
  );

  useEffect(() => {
    if (!isLetterEdited) {
      setEmailBody((prev) => (prev === generatedLetter ? prev : generatedLetter));
    }
  }, [generatedLetter, isLetterEdited]);

  return (
    <Modal
      title="Deny Application"
      subtitle={`Reject application for ${getApplicantName(app)}`}
      onClose={onClose}
      width={480}
      footer={<>
        <CancelBtn onClick={onClose} />
        <button
          onClick={() => {
            if (reason && isValidFeedback && !isLoading) {
              setConfirmOpen(true);
            }
          }}
          disabled={!reason || !isValidFeedback || isLoading}
          style={{
            padding: "9px 20px", borderRadius: 8,
            background: (!reason || !isValidFeedback || isLoading) ? "#CBD5E1" : "#7F1D1D",
            border: "none", fontSize: 14, fontWeight: 600,
            color: "#fff", cursor: (!reason || !isValidFeedback || isLoading) ? "not-allowed" : "pointer",
          }}
        >
          {isLoading ? "Rejecting..." : "Confirm Rejection"}
        </button>
        <ConfirmDialog
          open={confirmOpen}
          title="Reject this applicant?"
          description={`${getApplicantName(app)} will be marked as rejected and will receive the rejection email.`}
          confirmLabel="Yes, Reject"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => { setConfirmOpen(false); onConfirm({ reason, feedback, emailSubject, emailBody }); }}
        />
      </>}
    >
      <div style={{
        background: "#FEF2F2", border: "1px solid #FECACA",
        borderRadius: 8, padding: "12px 14px", marginBottom: 20,
        display: "flex", gap: 10, alignItems: "flex-start",
      }}>
        <X style={{ width: 16, height: 16, color: "#B91C1C", flexShrink: 0, marginTop: 1 }} />
        <p style={{ fontSize: 13, color: "#7F1D1D", lineHeight: 1.5, margin: 0 }}>
          This action will permanently deny <strong>{getApplicantName(app)}'s</strong> scholarship application. This cannot be undone.
        </p>
      </div>
      <div style={fieldWrap}>
        <label style={labelStyle}>Reason for Denial <span style={{ color: "#DC2626" }}>*</span></label>
        <div style={{ position: "relative" }}>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            style={{ ...inputStyle, appearance: "none", cursor: "pointer", paddingRight: 32 }}
          >
            <option value="">Select a reason...</option>
            {DENIAL_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <ChevronDown style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", width: 14, height: 14, color: "#94A3B8", pointerEvents: "none" }} />
        </div>
      </div>
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
          <label style={labelStyle}>Additional Feedback <span style={{ color: "#DC2626" }}>*</span></label>
          <span style={{ fontSize: 12, color: feedbackLength < 10 ? "#DC2626" : "#64748B" }}>{feedbackLength}/10+ chars</span>
        </div>
        <textarea
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="Provide specific feedback explaining this rejection (minimum 10 characters)..."
          rows={4}
          style={{ ...inputStyle, height: "auto", padding: "10px 12px", resize: "vertical", lineHeight: 1.5, borderColor: feedbackLength > 0 && feedbackLength < 10 ? "#DC2626" : undefined }}
          required
        />
        {feedbackLength > 0 && feedbackLength < 10 && <p style={{ fontSize: 12, color: "#DC2626", margin: "4px 0 0 0" }}>Feedback must be at least 10 characters</p>}
      </div>
      <div style={{ ...fieldWrap, marginTop: 16 }}>
        <label style={labelStyle}>Email Subject</label>
        <input type="text" value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} style={inputStyle} />
      </div>
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <label style={{ ...labelStyle, marginBottom: 0 }}>Rejection Letter (Editable)</label>
          <button
            type="button"
            onClick={() => {
              setEmailBody(generatedLetter);
              setIsLetterEdited(false);
            }}
            style={{ border: "none", background: "transparent", color: "#7A1E1E", fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0 }}
          >
            Reset Template
          </button>
        </div>
        <textarea
          value={emailBody}
          onChange={(e) => {
            setIsLetterEdited(true);
            setEmailBody(e.target.value);
          }}
          rows={9}
          style={{ ...inputStyle, height: "auto", padding: "10px 12px", resize: "vertical", lineHeight: 1.5 }}
        />
      </div>
    </Modal>
  );
}

function ProfileModal({ app, onClose }: { app: any; onClose: () => void }) {
  const status = app.status ?? "pending";
  const badge = STATUS_MAP[status] ?? STATUS_MAP.pending;
  const personalInfo = app.personalInfo ?? app.personal_info ?? {};

  const composeAddress = (source: any): string => {
    if (!source || typeof source !== "object") return "";
    const street = source.residStreet ?? source.resid_street ?? source.permStreet ?? source.perm_street ?? source.street;
    const barangay = source.residBarangay ?? source.resid_barangay ?? source.permBarangay ?? source.perm_barangay ?? source.barangay;
    const city = source.residCity ?? source.resid_city ?? source.permCity ?? source.perm_city ?? source.city;
    const province = source.residProvince ?? source.resid_province ?? source.permProvince ?? source.perm_province ?? source.province;
    const region = source.residRegion ?? source.resid_region ?? source.permRegion ?? source.perm_region ?? source.region;

    return [street, barangay, city, province, region]
      .map((part) => (typeof part === "string" ? part.trim() : ""))
      .filter(Boolean)
      .join(", ");
  };

  const composeAddressByPrefix = (source: any, prefix: "perm" | "resid"): string => {
    if (!source || typeof source !== "object") return "";
    const street = source[`${prefix}Street`] ?? source[`${prefix}_street`];
    const barangay = source[`${prefix}Barangay`] ?? source[`${prefix}_barangay`];
    const city = source[`${prefix}City`] ?? source[`${prefix}_city`];
    const province = source[`${prefix}Province`] ?? source[`${prefix}_province`];
    const region = source[`${prefix}Region`] ?? source[`${prefix}_region`];

    return [street, barangay, city, province, region]
      .map((part) => (typeof part === "string" ? part.trim() : ""))
      .filter(Boolean)
      .join(", ");
  };

  const parseCombinedAddress = (raw: string): { perm?: string; resid?: string } => {
    if (!raw) return {};
    const permanentMatch = raw.match(/Permanent:\s*([^|]+)/i);
    const residingMatch = raw.match(/Residing:\s*(.+)$/i);
    return {
      perm: permanentMatch?.[1]?.trim(),
      resid: residingMatch?.[1]?.trim(),
    };
  };

  // Resolve flat API fields (from backend) with fallbacks to legacy nested shape
  const name            = app.applicant_name ?? app.applicantName ?? personalInfo.name ?? "—";
  const studentId       = app.applicant_student_id ?? app.applicantStudentId ?? personalInfo.studentId ?? personalInfo.student_id ?? "—";
  const email           = app.applicant_email ?? app.applicantEmail ?? personalInfo.email ?? "—";
  const phone           = app.applicant_phone ?? app.applicantPhone ?? personalInfo.phone ?? "—";
  const gender          = app.applicant_gender ?? app.applicantGender ?? personalInfo.gender ?? "—";
  const birthdate       = app.applicant_birthdate ?? app.applicantBirthdate ?? personalInfo.birthdate ?? "—";
  const yearLevel       = app.applicant_year_level ?? app.applicantYearLevel ?? personalInfo.yearLevel ?? personalInfo.year_level ?? "—";
  const course          = app.applicant_course ?? app.applicantCourse ?? personalInfo.course ?? "—";
  const department      = app.applicant_department ?? app.applicantDepartment ?? personalInfo.department ?? "—";
  const departmentDisplay = typeof department === "string" && department !== "—" ? department.toUpperCase() : department;
  const address         = app.applicant_address
    ?? app.applicantAddress
    ?? personalInfo.address
    ?? personalInfo.applicant_address
    ?? composeAddress(personalInfo)
    ?? app.address
    ?? app.user?.address
    ?? "—";
  const combinedAddress = parseCombinedAddress(typeof address === "string" ? address : "");
  const permanentAddress = app.permanent_address
    ?? app.permanentAddress
    ?? personalInfo.permanentAddress
    ?? personalInfo.permanent_address
    ?? composeAddressByPrefix(personalInfo, "perm")
    ?? combinedAddress.perm
    ?? address;
  const residingAddress = app.residing_address
    ?? app.residingAddress
    ?? personalInfo.residingAddress
    ?? personalInfo.residing_address
    ?? composeAddressByPrefix(personalInfo, "resid")
    ?? combinedAddress.resid
    ?? address;
  const guardianName    = app.guardian_name ?? app.guardianName ?? personalInfo.guardianName ?? personalInfo.guardian_name ?? "—";
  const guardianPhone   = app.guardian_phone ?? app.guardianPhone ?? personalInfo.guardianContactNo ?? personalInfo.guardian_phone ?? "—";
  const guardianRel     = app.guardian_relationship ?? app.guardianRelationship ?? personalInfo.guardianRelationship ?? personalInfo.guardian_relationship ?? "—";
  const photoPath       = app.photo_path ?? null;

  const safeBirthdate = (() => {
    if (!birthdate || birthdate === '—') return null;
    const raw = String(birthdate).trim();
    if (!raw) return null;
    const parsed = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  })();
  const computedAge = calculateAgeFromBirthdate(String(birthdate === '—' ? '' : birthdate));
  const age = computedAge ?? app.applicant_age ?? app.applicantAge ?? personalInfo.age ?? null;

  const formattedBirthdate = safeBirthdate
    ? safeBirthdate.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
    : null;

  const Field = ({ label, value }: { label: string; value?: string | null }) => (
    <div>
      <p className="text-[#6C757D] text-[12px] font-medium">{label}</p>
      <p className="text-[#1A1A1A] text-[14px] break-words">{value || '—'}</p>
    </div>
  );

  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <h4 className="text-[#7A1E1E] text-[15px] font-bold mb-3 pb-1 border-b border-[#F0E0E0]">{title}</h4>
      <div className="space-y-3">{children}</div>
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-[95vw] sm:max-w-[680px] max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="text-[#7A1E1E] text-[18px] font-bold">Applicant Profile</DialogTitle>
          <DialogDescription className="text-[#6C757D] text-[13px]">Complete applicant information</DialogDescription>
        </DialogHeader>

        <ScrollArea className="flex-1 overflow-y-auto pr-3">
          <div className="space-y-6 pb-4">
            <div className="flex items-center gap-4 pb-4 border-b border-[#E0E0E0]">
              <div className="w-28 h-28 rounded-lg bg-[#7A1E1E]/10 border-2 border-[#7A1E1E]/30 flex items-center justify-center flex-shrink-0 overflow-hidden">
                <AuthorizedPhoto
                  path={photoPath}
                  alt="Applicant photo"
                  className="w-full h-full object-cover"
                  fallback={<User className="w-12 h-12 text-[#7A1E1E]" />}
                />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[#1A1A1A] text-[18px] font-bold truncate">{name}</h3>
                <p className="text-[#6C757D] text-[13px] mt-0.5">{studentId}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                  style={{ backgroundColor: badge.bg, color: badge.text, borderColor: badge.border }}
                >
                  {badge.label}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-2">
              <div className="space-y-6">
                <Section title="Personal Information">
                  <Field label="Full Name" value={name} />
                  <Field label="Gender" value={gender} />
                  <Field label="Birthdate" value={formattedBirthdate || undefined} />
                  <Field label="Age" value={age != null ? `${age} years old` : undefined} />
                  <Field label="Permanent Address" value={permanentAddress} />
                  <Field label="Residing Address" value={residingAddress} />
                </Section>

                <Section title="Contact Information">
                  <Field label="Phone Number" value={phone} />
                  <Field label="Email Address" value={email} />
                </Section>

                <Section title="In Case of Emergency">
                  <Field label="Parent / Guardian Name" value={guardianName} />
                  <Field label="Relationship" value={guardianRel} />
                  <Field label="Contact Number" value={guardianPhone} />
                </Section>
              </div>

              <div className="space-y-6">
                <Section title="Academic Information">
                  <Field label="Student ID" value={studentId} />
                  <Field label="Year Level" value={yearLevel} />
                  <Field label="Course / Strand" value={course} />
                  <Field label="Department / School" value={departmentDisplay} />
                </Section>

                <Section title="Application Information">
                  <Field
                    label="Applied On"
                    value={app.applied_at
                      ? new Date(app.applied_at).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" })
                      : undefined}
                  />
                  <Field label="Application Status" value={badge.label} />
                </Section>
              </div>
            </div>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

// ── Helper functions ─────────────────────────────────────────────────────────
const getApplicantName = (app: any): string =>
  app.applicant_name || app.applicantName || app.name || app.personalInfo?.name || app.user?.name || "—";

function LoadingSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {[1, 2, 3].map(i => (
        <div key={i} style={{
          height: 60,
          background: "#F1F5F9",
          borderRadius: 8,
          animation: "pulse 2s infinite",
        }} />
      ))}
    </div>
  );
}

function EvaluationModal({
  app,
  open,
  onOpenChange,
  onSave,
}: {
  app: any;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (notes: string, evaluation: {
    section_a: number[];
    section_b: number[];
    section_c: number[];
    recommendation: 'accepted' | 'accepted_probation' | 'waitlisted' | 'not_qualified';
    summary_notes: string;
  }) => void;
}) {
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
  const RATING_VALUES = [1, 2, 3, 4];
  const sectionAList = [
    'Demonstrates strong talent fundamentals during the interview/audition.',
    'Performs with accuracy and consistency for assigned material.',
    'Shows stage presence and confidence while performing.',
    'Demonstrates rhythm/timing control appropriate to the talent group.',
    'Applies interviewer feedback and adjusts performance effectively.',
    'Shows preparedness and command of audition/interview requirements.',
  ];
  const sectionBList = [
    'Shows clear commitment to regular trainings and rehearsals.',
    'Demonstrates punctuality and reliability for scheduled activities.',
    'Follows instructions and responds well to coaching.',
    'Communicates professionally during interview interactions.',
    'Demonstrates teamwork mindset and collaboration readiness.',
  ];
  const sectionCList = [
    'Shows discipline and respectful behavior.',
    'Demonstrates willingness to learn and improve.',
    'Displays maturity and responsibility.',
    'Shows potential to represent the university positively.',
  ];

  const draftKey = evaluationDraftKey(app.id);
  const [initialDraft] = useState<EvaluationDraft | null>(() => readEvaluationDraft(app.id));
  const hydratedRef = useRef(initialDraft !== null);
  const [summaryNotes, setSummaryNotes] = useState(initialDraft?.summaryNotes ?? '');
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [sectionA, setSectionA] = useState<Record<string, number>>(initialDraft?.sectionA ?? {
    criterion1: 0,
    criterion2: 0,
    criterion3: 0,
    criterion4: 0,
    criterion5: 0,
    criterion6: 0,
  });
  const [sectionB, setSectionB] = useState<Record<string, number>>(initialDraft?.sectionB ?? {
    criterion1: 0,
    criterion2: 0,
    criterion3: 0,
    criterion4: 0,
    criterion5: 0,
  });
  const [sectionC, setSectionC] = useState<Record<string, number>>(initialDraft?.sectionC ?? {
    criterion1: 0,
    criterion2: 0,
    criterion3: 0,
    criterion4: 0,
  });
  const [recommendation, setRecommendation] = useState<'accepted' | 'accepted_probation' | 'waitlisted' | 'not_qualified' | ''>(initialDraft?.recommendation ?? '');

  const calculateTotal = (section: Record<string, number>) => Object.values(section).reduce((sum, val) => sum + Number(val || 0), 0);
  const calculateAverage = (section: Record<string, number>) => {
    const count = Object.keys(section).length;
    return count > 0 ? calculateTotal(section) / count : 0;
  };
  const calculateOverallRating = () => {
    const avgA = calculateAverage(sectionA);
    const avgB = calculateAverage(sectionB);
    const avgC = calculateAverage(sectionC);
    return (avgA * 0.6) + (avgB * 0.25) + (avgC * 0.15);
  };
  const getAdjectivalRating = (rating: number) => {
    if (rating >= 3.5) return 'Outstanding';
    if (rating >= 3.0) return 'Very Satisfactory';
    if (rating >= 2.0) return 'Satisfactory';
    if (rating >= 1.5) return 'Needs Improvement';
    return 'Unsatisfactory';
  };

  const allRatings = [
    ...Object.values(sectionA),
    ...Object.values(sectionB),
    ...Object.values(sectionC),
  ];
  const canSubmit = allRatings.every((value) => Number(value) > 0)
    && recommendation !== ''
    && summaryNotes.trim() !== '';

  const buildOutcomeNotes = () => {
    const overall = calculateOverallRating();
    const lines: string[] = [
      'Interview Evaluation - Performance Appraisal',
      `Applicant: ${getApplicantName(app)}`,
      `Interview Date: ${app.interview?.scheduled_at ? new Date(app.interview.scheduled_at).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'TBD'}`,
      '',
      'Section A - Interview Performance (60%)',
      ...sectionAList.map((label, idx) => `${idx + 1}. ${label} - ${sectionA[`criterion${idx + 1}`]}`),
      `Total for Part A: ${calculateTotal(sectionA)}`,
      `Average for Part A: ${calculateAverage(sectionA).toFixed(2)}`,
      '',
      'Section B - Readiness & Commitment (25%)',
      ...sectionBList.map((label, idx) => `${idx + 1}. ${label} - ${sectionB[`criterion${idx + 1}`]}`),
      `Total for Part B: ${calculateTotal(sectionB)}`,
      `Average for Part B: ${calculateAverage(sectionB).toFixed(2)}`,
      '',
      'Section C - Character & Potential (15%)',
      ...sectionCList.map((label, idx) => `${idx + 1}. ${label} - ${sectionC[`criterion${idx + 1}`]}`),
      `Total for Part C: ${calculateTotal(sectionC)}`,
      `Average for Part C: ${calculateAverage(sectionC).toFixed(2)}`,
      '',
      `Overall Rating: ${overall.toFixed(2)} / 4.00`,
      `Adjectival Rating: ${getAdjectivalRating(overall)}`,
      `Interview Recommendation: ${recommendation ? recommendation.replace(/_/g, ' ').toUpperCase() : 'NOT SELECTED'}`,
      '',
      'Summary Notes:',
      summaryNotes?.trim() || '-',
    ];
    return lines.join('\n');
  };

  useEffect(() => {
    let mounted = true;
    if (!open) {
      setSummaryNotes('');
      setLoadingNotes(false);
      setRecommendation('');
      setSectionA({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0, criterion5: 0, criterion6: 0 });
      setSectionB({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0, criterion5: 0 });
      setSectionC({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0 });
      return;
    }

    if (initialDraft !== null) return;

    const fetchNotes = async () => {
      setLoadingNotes(true);
      try {
        const res = await apiClient.get(`/recruitment/applications/${app.id}`);
        const payload = res.data?.data || res.data || {};
        const evaluation = payload?.interview?.evaluation ?? app.interview?.evaluation;
        if (!mounted) return;
        if (evaluation) {
          setSectionA(Object.fromEntries(evaluation.section_a.map((value: number, index: number) => [`criterion${index + 1}`, value])));
          setSectionB(Object.fromEntries(evaluation.section_b.map((value: number, index: number) => [`criterion${index + 1}`, value])));
          setSectionC(Object.fromEntries(evaluation.section_c.map((value: number, index: number) => [`criterion${index + 1}`, value])));
          setRecommendation(evaluation.recommendation);
          setSummaryNotes(evaluation.summary_notes || '');
        } else {
          setSectionA({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0, criterion5: 0, criterion6: 0 });
          setSectionB({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0, criterion5: 0 });
          setSectionC({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0 });
          setRecommendation('');
          setSummaryNotes('');
        }
      } catch (err: any) {
        console.error('Failed to load interview notes:', err);
        if (!mounted) return;
        setSectionA({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0, criterion5: 0, criterion6: 0 });
        setSectionB({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0, criterion5: 0 });
        setSectionC({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0 });
        setRecommendation('');
        setSummaryNotes('');
      } finally {
        hydratedRef.current = true;
        if (mounted) setLoadingNotes(false);
      }
    };

    fetchNotes();

    return () => { mounted = false; };
  }, [open, app.id]);

  useEffect(() => {
    if (!open || !hydratedRef.current) return;
    const hasContent = summaryNotes.trim() !== ''
      || recommendation !== ''
      || [...Object.values(sectionA), ...Object.values(sectionB), ...Object.values(sectionC)].some((value) => Number(value) > 0);
    try {
      if (!hasContent) {
        window.sessionStorage.removeItem(draftKey);
        return;
      }
      const draft: EvaluationDraft = { sectionA, sectionB, sectionC, recommendation, summaryNotes };
      window.sessionStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      // Storage may be full or unavailable; the form still works without a draft.
    }
  }, [open, draftKey, sectionA, sectionB, sectionC, recommendation, summaryNotes]);

  const hasDraft = summaryNotes.trim() !== ''
    || recommendation !== ''
    || [...Object.values(sectionA), ...Object.values(sectionB), ...Object.values(sectionC)].some((value) => Number(value) > 0);

  const discardDraft = () => {
    setSummaryNotes('');
    setRecommendation('');
    setSectionA({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0, criterion5: 0, criterion6: 0 });
    setSectionB({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0, criterion5: 0 });
    setSectionC({ criterion1: 0, criterion2: 0, criterion3: 0, criterion4: 0 });
    try {
      window.sessionStorage.removeItem(draftKey);
    } catch {
      // Storage unavailable; the form is already cleared.
    }
  };

  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const [showScrollHint, setShowScrollHint] = useState(false);
  useEffect(() => {
    if (!bodyEl) return;
    const sync = () => setShowScrollHint(bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight > 8);
    sync();
    bodyEl.addEventListener('scroll', sync);
    const observer = new ResizeObserver(sync);
    observer.observe(bodyEl);
    return () => {
      bodyEl.removeEventListener('scroll', sync);
      observer.disconnect();
    };
  }, [bodyEl]);

  if (!app) return null;

  const scheduledAt = app.interview?.scheduled_at
    ? new Date(app.interview.scheduled_at).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'TBD';
  const overallRating = calculateOverallRating();
  const anyRated = allRatings.some((value) => Number(value) > 0);
  const recommendationLabel = recommendation === 'accepted'
    ? 'Accepted'
    : recommendation === 'accepted_probation'
    ? 'Accepted with Probation'
    : recommendation === 'waitlisted'
    ? 'Waitlisted'
    : recommendation === 'not_qualified'
    ? 'Not Qualified'
    : 'Not selected';

  const RatingButton = ({ value, currentValue, onClick }: { value: number; currentValue: number; onClick: () => void }) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-9 h-9 rounded-md border-2 text-sm font-medium transition-all ${
        currentValue === value
          ? 'bg-[#6B1D1D] border-[#6B1D1D] text-white'
          : 'border-gray-300 hover:border-gray-400'
      }`}
    >
      {value}
    </button>
  );

  const renderCriteriaTable = (
    title: string,
    list: string[],
    section: Record<string, number>,
    onUpdate: (key: string, value: number) => void,
    totalLabel: string,
  ) => {
    const ratedCount = Object.values(section).filter((value) => Number(value) > 0).length;
    return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white">
      <div className="px-4 py-2 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-[#0F172A]">{title}</h4>
        <span className="text-xs font-medium text-[#6c757d] whitespace-nowrap">• {ratedCount}/{list.length} rated</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-gray-50 border-b border-[#E2E8F0]">
              <th className="text-left px-4 py-1.5 text-sm text-[#475569] w-[60%]">Criteria</th>
              {RATING_VALUES.map((value) => (
                <th key={value} className="text-center px-2 py-1.5 text-sm text-[#475569] w-[10%]">{value}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((label, index) => {
              const key = `criterion${index + 1}`;
              const value = Number(section[key] || 0);
              return (
                <tr key={key} className={index % 2 === 1 ? 'bg-gray-50/50' : ''}>
                  <td className="px-4 py-1.5 text-sm text-[#0F172A]">{label}</td>
                  {RATING_VALUES.map((rate) => (
                    <td key={rate} className="text-center px-2 py-1">
                      <RatingButton value={rate} currentValue={value} onClick={() => onUpdate(key, rate)} />
                    </td>
                  ))}
                </tr>
              );
            })}
            <tr className="bg-gray-100 font-medium border-t border-[#E2E8F0]">
              <td className="px-4 py-1.5 text-sm text-[#0F172A]">{totalLabel}</td>
              <td colSpan={4} className="text-center px-2 py-1.5 text-sm text-[#0F172A]">{calculateTotal(section)}</td>
            </tr>
            <tr className="bg-gray-100 font-medium border-t border-[#E2E8F0]">
              <td className="px-4 py-1.5 text-sm text-[#0F172A]">Average</td>
              <td colSpan={4} className="text-center px-2 py-1.5 text-sm text-[#0F172A]">{calculateAverage(section).toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[min(95vw,80rem)] sm:max-w-[min(95vw,80rem)] max-h-[90vh] h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-5 py-3 border-b shrink-0 text-left">
          <DialogTitle className="text-xl">Interview Evaluation - Performance Appraisal</DialogTitle>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-3 py-1 text-xs font-medium text-[#334155]">Applicant: {getApplicantName(app)}</span>
            <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-3 py-1 text-xs font-medium text-[#334155]">Interview: {scheduledAt}</span>
          </div>
          <DialogDescription className="sr-only">Use the same criteria format as final and renewal evaluations before approving or rejecting the applicant.</DialogDescription>
        </DialogHeader>

        <div className="relative flex-1 min-h-0">
          <div ref={setBodyEl} className="h-full overflow-y-auto px-5 pb-3 space-y-4">
            <div className="sticky top-0 z-10 -mx-5 px-5 mb-1 h-14 flex items-center gap-6 border-b border-[#E2E8F0] bg-white shadow-sm">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-[#6c757d]">Overall Rating</p>
                <p className="text-base font-bold leading-tight text-[#0F172A]">
                  {anyRated ? overallRating.toFixed(2) : '—'} <span className="text-xs font-normal text-[#6c757d]">/ 4.00</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-[#6c757d]">Adjectival Rating</p>
                <p className="text-sm font-semibold leading-tight text-[#0F172A]">{anyRated ? getAdjectivalRating(overallRating) : 'Pending'}</p>
              </div>
              <div className="ml-auto text-right">
                <p className="text-[11px] uppercase tracking-wide text-[#6c757d]">Recommendation</p>
                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  recommendation ? 'bg-[#6B1D1D]/10 text-[#6B1D1D]' : 'bg-gray-100 text-[#6c757d]'
                }`}>
                  {recommendationLabel}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-xs text-[#475569]">
              <p className="font-semibold text-[#0F172A] mb-1">Rating scale</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0.5">
                <li><strong>1</strong> – Does not yet meet the expected standard</li>
                <li><strong>2</strong> – Partially meets the expected standard</li>
                <li><strong>3</strong> – Meets the expected standard</li>
                <li><strong>4</strong> – Exceeds the expected standard</li>
              </ul>
            </div>

          {renderCriteriaTable(
            'Section A - Interview Performance (60%)',
            sectionAList,
            sectionA,
            (key, value) => setSectionA((prev) => ({ ...prev, [key]: value })),
            'Total for Part A'
          )}

          {renderCriteriaTable(
            'Section B - Readiness & Commitment (25%)',
            sectionBList,
            sectionB,
            (key, value) => setSectionB((prev) => ({ ...prev, [key]: value })),
            'Total for Part B'
          )}

          {renderCriteriaTable(
            'Section C - Character & Potential (15%)',
            sectionCList,
            sectionC,
            (key, value) => setSectionC((prev) => ({ ...prev, [key]: value })),
            'Total for Part C'
          )}

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-[#475569] mb-2">Interview Recommendation</label>
              <RadioGroup
                value={recommendation}
                onValueChange={(value) => setRecommendation(value as 'accepted' | 'accepted_probation' | 'waitlisted' | 'not_qualified')}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                <div className="flex items-center space-x-2 rounded-md border border-transparent px-1 py-1">
                  <RadioGroupItem value="accepted" id="interview-rec-accepted" className={evaluationRadioClass} />
                  <Label htmlFor="interview-rec-accepted" className="cursor-pointer text-[#0F172A]">Accepted</Label>
                </div>
                <div className="flex items-center space-x-2 rounded-md border border-transparent px-1 py-1">
                  <RadioGroupItem value="accepted_probation" id="interview-rec-probation" className={evaluationRadioClass} />
                  <Label htmlFor="interview-rec-probation" className="cursor-pointer text-[#0F172A]">Accepted with Probation</Label>
                </div>
                <div className="flex items-center space-x-2 rounded-md border border-transparent px-1 py-1">
                  <RadioGroupItem value="waitlisted" id="interview-rec-waitlisted" className={evaluationRadioClass} />
                  <Label htmlFor="interview-rec-waitlisted" className="cursor-pointer text-[#0F172A]">Waitlisted</Label>
                </div>
                <div className="flex items-center space-x-2 rounded-md border border-transparent px-1 py-1">
                  <RadioGroupItem value="not_qualified" id="interview-rec-not-qualified" className={evaluationRadioClass} />
                  <Label htmlFor="interview-rec-not-qualified" className="cursor-pointer text-[#0F172A]">Not Qualified</Label>
                </div>
              </RadioGroup>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#475569] mb-2">Summary Notes <span className="text-red-600">*</span></label>
              <textarea
                value={summaryNotes}
                onChange={(e) => setSummaryNotes(e.target.value)}
                rows={5}
                placeholder={loadingNotes ? 'Loading saved notes...' : 'Write summary observations and key interview remarks...'}
                disabled={loadingNotes}
                className="w-full rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-sm text-[#0F172A] outline-none focus:border-[#7A1E1E]"
              />
            </div>
          </div>
          </div>
          {showScrollHint && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white to-transparent" />
          )}
        </div>

        <div className="px-5 py-3 border-t bg-white flex gap-3 justify-end items-center shrink-0">
          {hasDraft && (
            <span className="mr-auto text-xs text-[#64748B]">Draft saved on this device</span>
          )}
          {hasDraft && (
            <button
              onClick={discardDraft}
              className="rounded-xl px-4 py-3 text-sm font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
            >
              Discard draft
            </button>
          )}
          <button
            onClick={() => onOpenChange(false)}
            className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-3 text-sm font-semibold text-[#475569] hover:bg-[#F8FAFC]"
          >
            Close
          </button>
          <button
            onClick={() => {
              if (!canSubmit) {
                toast.error('Complete all ratings, select a recommendation, and add summary notes before saving.');
                return;
              }
              if (!recommendation) return;
              setSaveConfirmOpen(true);
            }}
            className="rounded-xl bg-[#7A1E1E] px-4 py-3 text-sm font-semibold text-white hover:bg-[#5C1616]"
          >
            Save Evaluation
          </button>
        </div>
        <ConfirmDialog
          open={saveConfirmOpen}
          title="Save this evaluation?"
          description={`The evaluation for ${getApplicantName(app)} will be saved with the recommendation "${recommendation ? recommendation.replace(/_/g, ' ') : ''}".`}
          confirmLabel="Yes, Save"
          onCancel={() => setSaveConfirmOpen(false)}
          onConfirm={() => {
            setSaveConfirmOpen(false);
            if (!recommendation) return;
            onSave(buildOutcomeNotes(), {
              section_a: Object.values(sectionA),
              section_b: Object.values(sectionB),
              section_c: Object.values(sectionC),
              recommendation,
              summary_notes: summaryNotes.trim(),
            });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

export function DirectorRecruitmentTab({
  onApprovalSuccess,
  onOpenTraineeEvaluationFromCalendar,
  onOpenScholarRenewalFromCalendar,
}: DirectorRecruitmentTabProps) {
  const today = new Date();

  // Data state
  const [applications, setApplications] = useState<any[]>([]);
  const [evaluationScheduleEvents, setEvaluationScheduleEvents] = useState<CalendarEventItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal state
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [selectedDay, setSelectedDay] = useState(today.getDate());
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [scheduleApp, setScheduleApp] = useState<any | null>(null);
  const [isRescheduling, setIsRescheduling] = useState(false);
  const [approveApp, setApproveApp] = useState<any | null>(null);
  const [resendConfirmApp, setResendConfirmApp] = useState<any | null>(null);
  const [denyApp, setDenyApp] = useState<any | null>(null);
  const [resendingInvitationId, setResendingInvitationId] = useState<number | null>(null);
  const [evaluationApp, setEvaluationApp] = useState<any | null>(null);

  // Returns true if the interview is scheduled but its datetime is still in the future
  const isInterviewPending = (app: any): boolean => {
    if (!app?.interview?.scheduled_at) return false;
    return new Date(app.interview.scheduled_at) > new Date();
  };
  const [detailApp, setDetailApp] = useState<any | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const isInterviewDue = (app: any): boolean => {
    if (!app?.interview?.scheduled_at) return false;
    return new Date(app.interview.scheduled_at) <= new Date();
  };

  const hasCompletedEvaluation = (app: any): boolean => Boolean(
    app?.interview?.completed_at
    && app?.interview?.evaluation?.recommendation
    && app?.interview?.evaluation?.summary_notes?.trim(),
  );

  const fetchData = async () => {
    try {
      setLoading(true);

      // Fetch applications and trainee/scholar schedules for a unified calendar.
      const [applicationsResult, traineeRows, evaluationRows] = await Promise.all([
        applicationClient.getApplications(),
        trainingClient.getTrainees({ includeScholars: true }),
        trainingClient.getEvaluations().catch(() => []),
      ]);

      // An evaluation event is only done once its evaluation form has been submitted.
      const submittedEvaluations = (evaluationRows as any[])
        .filter((evaluation) => String(evaluation?.status || '').toLowerCase() !== 'draft')
        .map((evaluation) => ({
          traineeId: Number(evaluation?.trainee_id),
          type: String(evaluation?.evaluation_type || ''),
          createdAt: evaluation?.created_at ? new Date(String(evaluation.created_at).replace(' ', 'T')) : null,
        }));

      const applicationsData = Array.isArray(applicationsResult?.data)
        ? applicationsResult.data
        : [];

      const applicantOnlyRows = applicationsData.filter((app: any) => {
        const role = String(app?.user?.role || app?.role || '').toLowerCase().trim();
        return role !== 'scholar';
      });

      // Scholar schedules are saved to renewal_evaluation_* fields, trainee schedules to final_evaluation_*.
      const normalizedEvaluationEvents: CalendarEventItem[] = traineeRows.flatMap((row: any) => {
        const role = String(row?.user?.role || '').toLowerCase();
        const isScholar = role === 'scholar';
        const buildEvent = (
          scheduledAtRaw: string,
          venue: string | null | undefined,
          category: CalendarCategory,
          idPrefix: string,
        ): CalendarEventItem => {
          const scheduledAt = new Date(scheduledAtRaw);
          const evaluationType = category === 'member-renewal-evaluation' ? 'scholar_renewal' : 'trainee_final';
          const dayStart = new Date(scheduledAt);
          dayStart.setHours(0, 0, 0, 0);
          const evaluated = !Number.isNaN(scheduledAt.getTime()) && submittedEvaluations.some((evaluation) =>
            evaluation.traineeId === Number(row?.id)
            && evaluation.type === evaluationType
            && evaluation.createdAt !== null
            && !Number.isNaN(evaluation.createdAt.getTime())
            && evaluation.createdAt.getTime() >= dayStart.getTime()
          );
          return {
            evaluated,
            id: `${idPrefix}-${row?.id}`,
            category,
            title: row?.user?.name || row?.name || 'Scheduled Evaluation',
            date: scheduledAtRaw,
            time: Number.isNaN(scheduledAt.getTime())
              ? 'Invalid time'
              : scheduledAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            venue: venue || '',
            notes: category === 'member-renewal-evaluation' ? 'Member Renewal Evaluation' : 'Trainee Final Evaluation',
            traineeId: Number(row?.id || 0) || undefined,
            userId: Number(row?.user_id || row?.user?.id || 0) || undefined,
          };
        };

        const events: CalendarEventItem[] = [];
        if (row?.final_evaluation_scheduled_at) {
          events.push(buildEvent(
            row.final_evaluation_scheduled_at,
            row.final_evaluation_venue,
            isScholar ? 'member-renewal-evaluation' : 'trainee-final-evaluation',
            'eval',
          ));
        }
        if (row?.renewal_evaluation_scheduled_at) {
          const renewalTerm = row.renewal_evaluation_semester && row.renewal_evaluation_year
            ? { semester: String(row.renewal_evaluation_semester), year: Number(row.renewal_evaluation_year) }
            : undefined;
          events.push({
            ...buildEvent(
              row.renewal_evaluation_scheduled_at,
              row.renewal_evaluation_venue,
              'member-renewal-evaluation',
              'renewal',
            ),
            renewalTerm,
          });
        }
        return events;
      });

      setApplications(applicantOnlyRows);
      setEvaluationScheduleEvents(normalizedEvaluationEvents);
    } catch (err: any) {
      const normalizedError = normalizeApiError(err);
      const msg = normalizedError.message || 'Failed to load recruitment data';
      console.error('Fetch error:', err);
      // store nothing locally; notify user
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleApprove = async (applicationId: number, data: { notes: string; emailSubject: string; emailBody: string; interviewOutcomeNotes?: string }) => {
    // Block if interview hasn't happened yet
    const targetApp = applications.find(a => a.id === applicationId);
    if (targetApp && isInterviewPending(targetApp)) {
      toast.error('Cannot approve \u2014 the scheduled interview has not happened yet.');
      setApproveApp(null);
      return;
    }
    if (targetApp && targetApp.interview?.attendance !== 'attended') {
      toast.error('Cannot approve \u2014 the applicant\'s attendance must be recorded as attended.');
      setApproveApp(null);
      return;
    }
    const recommendation = targetApp?.interview?.evaluation?.recommendation;
    if (targetApp && recommendation !== 'accepted' && recommendation !== 'accepted_probation') {
      toast.error('Cannot approve \u2014 the interview evaluation must recommend acceptance.');
      setApproveApp(null);
      return;
    }
    try {
      setActionLoading(true);
      const response = await apiClient.post(`/recruitment/applications/${applicationId}/approve`, {
        approval_notes: data.notes,
        email_subject: data.emailSubject,
        email_body: data.emailBody,
        interview_outcome_notes: data.interviewOutcomeNotes,
      });
      if (response.data?.email_delivery_status === 'failed') {
        toast.warning(response.data?.message || 'Application approved, but the account setup email failed. Use Resend Invitation.');
      } else {
        toast.success(response.data?.message || 'Application approved');
      }
      setApproveApp(null);
      
      // PRESERVE DATA: Update local state using .map() to preserve ALL properties
      setApplications(prev => prev.map(app => {
        if (app.id === applicationId) {
          return {
            ...app,
            status: 'approved',
            approval_notes: data.notes,
            interview: app.interview
              ? {
                  ...app.interview,
                  outcome: 'passed',
                  outcome_notes: data.interviewOutcomeNotes ?? app.interview.outcome_notes,
                  completed_at: app.interview.completed_at || new Date().toISOString(),
                }
              : app.interview || response.data?.interview,
          };
        }
        return app;
      }));
      
      // Trigger callback to refresh training tab when new trainee is created
      if (onApprovalSuccess) {
        await onApprovalSuccess();
      }

      applicationClient.invalidateCache();
      await fetchData();
    } catch (err: any) {
      const normalizedError = normalizeApiError(err);
      const logDetails = import.meta.env.PROD
        ? { message: normalizedError.message, status: normalizedError.status }
        : err;

      // Handle validation errors (422)
      console.error('Approve request failed.', logDetails);
      if (normalizedError.status === 422) {
        if (!import.meta.env.PROD) console.error('422 Response data:', normalizedError.data);
        const validationText = formatValidationErrors(normalizedError.errors);

        if (validationText) {
          console.error('Validation errors found:', validationText);
          toast.error(`Validation failed:\n${validationText}`);
        } else if (normalizedError.message) {
          console.error('Approval failed with message:', normalizedError.message);
          toast.error(normalizedError.message);
        } else {
          console.error('422 Error response:', normalizedError.data);
          toast.error('Validation failed. Please review your input and try again.');
        }
      } else {
        // Handle other errors
        console.error('Approve error:', logDetails);
        toast.error(normalizedError.message || 'Failed to approve application');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async (applicationId: number, data: { reason: string; feedback: string; emailSubject: string; emailBody: string; interviewOutcomeNotes?: string }) => {
    // Block if interview hasn't happened yet
    const targetApp = applications.find(a => a.id === applicationId);
    if (targetApp && isInterviewPending(targetApp)) {
      toast.error('Cannot reject \u2014 the scheduled interview has not happened yet.');
      setDenyApp(null);
      return;
    }
    try {
      setActionLoading(true);
      const response = await apiClient.post(`/recruitment/applications/${applicationId}/reject`, {
        denial_reason: data.reason,
        denial_feedback: data.feedback,
        email_subject: data.emailSubject,
        email_body: data.emailBody,
        interview_outcome_notes: data.interviewOutcomeNotes,
      });
      if (response.data?.email_delivery_status === 'failed') {
        toast.warning(response.data?.email_delivery_message || 'Application rejected, but the applicant email could not be sent.');
      } else {
        toast.success('Application rejected');
      }
      setDenyApp(null);
      
      // PRESERVE DATA: Update local state using .map() to preserve ALL properties
      setApplications(prev => prev.map(app => {
        if (app.id === applicationId) {
          return {
            ...app,
            status: 'rejected',
            denial_reason: data.reason,
            denial_feedback: data.feedback,
            interview: app.interview
              ? {
                  ...app.interview,
                  outcome: 'failed',
                  outcome_notes: data.interviewOutcomeNotes ?? app.interview.outcome_notes,
                  completed_at: app.interview.completed_at || new Date().toISOString(),
                }
              : app.interview || response.data?.interview,
          };
        }
        return app;
      }));

      applicationClient.invalidateCache();
      await fetchData();
    } catch (err: any) {
      const normalizedError = normalizeApiError(err);
      const logDetails = import.meta.env.PROD
        ? { message: normalizedError.message, status: normalizedError.status }
        : err;

      // Handle validation errors (422)
      console.error('Reject request failed.', logDetails);
      if (normalizedError.status === 422) {
        if (!import.meta.env.PROD) console.error('422 Response data:', normalizedError.data);
        const validationText = formatValidationErrors(normalizedError.errors);

        if (validationText) {
          console.error('Validation errors found:', validationText);
          toast.error(`Validation failed:\n${validationText}`);
        } else if (normalizedError.message) {
          console.error('Rejection failed with message:', normalizedError.message);
          toast.error(normalizedError.message);
        } else {
          console.error('422 Error response:', normalizedError.data);
          toast.error('Validation failed. Please review your input and try again.');
        }
      } else {
        // Handle other errors
        console.error('Reject error:', logDetails);
        toast.error(normalizedError.message || 'Failed to reject application');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleResendInvitation = async (applicationId: number) => {
    try {
      setResendingInvitationId(applicationId);
      const response = await apiClient.post(`/recruitment/applications/${applicationId}/resend-invitation`);
      toast.success(response.data?.message || 'Password setup link sent.');
      applicationClient.invalidateCache();
      await fetchData();
    } catch (err: any) {
      const normalizedError = normalizeApiError(err);
      toast.error(normalizedError.message || 'Failed to resend account setup email.');
      applicationClient.invalidateCache();
      await fetchData();
    } finally {
      setResendingInvitationId(null);
    }
  };

  const handleRecordAttendance = async (applicationId: number, interviewId: number, attendance: 'attended' | 'no_show') => {
    try {
      setActionLoading(true);
      const res = await apiClient.patch(`/recruitment/interviews/${interviewId}/attendance`, { attendance });
      toast.success(res.data?.message || 'Attendance recorded');
      setApplications(prev => prev.map(app => (
        app.id === applicationId
          ? { ...app, interview: res.data?.interview || { ...app.interview, attendance } }
          : app
      )));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to record attendance');
    } finally {
      setActionLoading(false);
    }
  };

  const handleScheduleInterview = async (applicationId: number, data: any, isReschedule: boolean = false) => {
    try {
      setActionLoading(true);
      
      // Combine date and time into ISO datetime format (required by backend)
      const scheduledDateTime = new Date(`${data.date}T${data.time}:00`);
      const isoDateTime = scheduledDateTime.toISOString();
      
      const payload = {
        scheduled_at: isoDateTime,
        venue: data.venue || '',
        email_subject: data.emailSubject || '',
        email_body: data.emailBody || '',
      };
      
      // Find the application to check if it has an existing interview
      const appWithInterview = applications.find(app => app.id === applicationId);
      const interviewId = appWithInterview?.interview?.id;
      
      let response: any;
      
      const endpoint = isReschedule
        ? `/recruitment/applications/${applicationId}/reschedule-interview`
        : `/recruitment/applications/${applicationId}/schedule-interview`;
      response = await apiClient.post(endpoint, payload);
      
      toast.success(
        response.data?.confirmation_email_sent === false
          ? 'Interview schedule saved, but the applicant confirmation email could not be sent.'
          : isReschedule
          ? 'Interview rescheduled'
          : 'Interview scheduled',
      );
      setScheduleApp(null);
      setIsRescheduling(false);
      
      // PRESERVE DATA: Update local state using .map() to preserve all properties
      setApplications(prev => prev.map(app => {
        if (app.id === applicationId) {
          return {
            ...app,  // Spread ALL existing properties (name, email, etc.)
            status: 'scheduled',
            // Merge new interview data from response
            interview: response.data?.interview || {
              id: interviewId,  // Preserve existing interview ID if updating
              scheduled_at: isoDateTime,
              venue: payload.venue,
              ...app.interview,
            },
          };
        }
        return app;
      }));

      applicationClient.invalidateCache();
      await fetchData();
    } catch (err: any) {
      const normalizedError = normalizeApiError(err);

      // Extract error message from server response
      const errorMessage = normalizedError.message
        || `Failed to ${isReschedule ? 'reschedule' : 'schedule'} interview`;
      
      // Log full error for debugging
      console.error('Interview scheduling error:', {
        status: normalizedError.status,
        data: normalizedError.data,
        message: normalizedError.message,
      });
      
      toast.error(errorMessage);
      
      // Preserve state on error - do NOT update application status
      // Modal remains open so user can retry
    } finally {
      setActionLoading(false);
    }
  };

  // Calculate stats
  const pendingApplications = applications.filter(app => 
    normalizeApplicationStatus(app) === 'pending'
  ).length;

  const scheduledApplications = applications.filter(app =>
    normalizeApplicationStatus(app) === 'scheduled'
  ).length;
  
  const applicationsThisWeek = applications.filter(app => {
    const createdAt = new Date(app.createdAt);
    // Use real today for week calculation
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    return createdAt >= sevenDaysAgo && createdAt <= today;
  }).length;

  const prevMonth = () => { if (calMonth === 0) { setCalYear(y => y - 1); setCalMonth(11); } else setCalMonth(m => m - 1); setSelectedDay(1); };
  const nextMonth = () => { if (calMonth === 11) { setCalYear(y => y + 1); setCalMonth(0); } else setCalMonth(m => m + 1); setSelectedDay(1); };

  const daysInMonth  = getDaysInMonth(calYear, calMonth);
  const firstDaySlot = getFirstDayOfMonth(calYear, calMonth);

  const calendarEvents = useMemo<CalendarEventItem[]>(() => {
    const interviewEvents: CalendarEventItem[] = applications
      .filter((app) => Boolean(app?.interview?.scheduled_at))
      .map((app) => ({
        id: `interview-${app.interview.id}`,
        category: 'interview',
        title: getApplicantName(app),
        date: app.interview.scheduled_at,
        time: new Date(app.interview.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        venue: app.interview.venue || '',
        notes: app.interview.notes || '',
        applicationId: app.id,
        applicationStatus: app.status,
      }));

    return [...interviewEvents, ...evaluationScheduleEvents];
  }, [applications, evaluationScheduleEvents]);

  const eventCategoriesByDay = useMemo(() => {
    const map = new Map<number, Set<CalendarCategory>>();
    calendarEvents.forEach((ev) => {
      const d = new Date(ev.date);
      if (Number.isNaN(d.getTime())) return;
      if (d.getFullYear() !== calYear || d.getMonth() !== calMonth) return;
      const day = d.getDate();
      if (!map.has(day)) map.set(day, new Set<CalendarCategory>());
      map.get(day)!.add(ev.category);
    });
    return map;
  }, [calendarEvents, calYear, calMonth]);

  const selectedDayEvents = useMemo(() =>
    calendarEvents.filter((ev) => {
      const d = new Date(ev.date);
      return d.getFullYear() === calYear && d.getMonth() === calMonth && d.getDate() === selectedDay;
    }),
    [calendarEvents, calYear, calMonth, selectedDay]
  );

  const displayedApps = useMemo(() => {
    const finalFilteredData = applications.filter((app) => {
      const name = (app.applicant_name || app.applicantName || app.name || app.personalInfo?.name || app.user?.name || "").toLowerCase();
      const email = (app.applicant_email || app.applicantEmail || app.email || app.personalInfo?.email || app.user?.email || "").toLowerCase();
      const studentId = (app.applicant_student_id || app.applicantStudentId || "").toLowerCase();
      const searchQuery = search.toLowerCase().trim();
      const matchesSearch = !searchQuery || name.includes(searchQuery) || email.includes(searchQuery) || studentId.includes(searchQuery);
      const appStatus = (app.status || 'pending').toLowerCase();
      const normalizedStatus = normalizeApplicationStatus(app);
      const matchesStatus = statusFilter === "all" || normalizedStatus === statusFilter.toLowerCase() || appStatus === statusFilter.toLowerCase();
      return matchesSearch && matchesStatus;
    });

    return finalFilteredData.sort((a, b) => {
      const todayStart = new Date(2026, 4, 20);
      const sa = normalizeApplicationStatus(a);
      const sb = normalizeApplicationStatus(b);
      const aToday = sa === 'scheduled' && a.interview?.scheduled_at && new Date(a.interview.scheduled_at).toDateString() === todayStart.toDateString();
      const bToday = sb === 'scheduled' && b.interview?.scheduled_at && new Date(b.interview.scheduled_at).toDateString() === todayStart.toDateString();
      if (aToday && !bToday) return -1;
      if (!aToday && bToday) return 1;
      const order = ['scheduled', 'pending', 'approved', 'rejected'];
      const oi = order.indexOf(sa); const oj = order.indexOf(sb);
      if (oi !== oj) return (oi === -1 ? 99 : oi) - (oj === -1 ? 99 : oj);
      return new Date(b.applied_at || 0).getTime() - new Date(a.applied_at || 0).getTime();
    });
  }, [applications, search, statusFilter]);

  const calendarCells: (number | null)[] = [...Array(firstDaySlot).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];

  return (
    <TabsContent 
      value="recruitment" 
      id="tab-panel-recruitment" 
      style={{ display: "block", width: "100%", border: "none", padding: 0, margin: 0, boxSizing: "border-box" }}
    >
      {/* ── Main Side-by-Side 70/30 Grid Split Container ── */}
      <div style={{ 
        display: "grid", 
        gridTemplateColumns: "7fr 3fr", 
        gap: "24px", 
        width: "100%", 
        alignItems: "stretch", 
        boxSizing: "border-box" 
      }}>

        {/* Left side */}
        <div style={{ display: "flex", flexDirection: "column", gap: "24px", width: "100%", flex: 1, boxSizing: "border-box" }}>

          {loading ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px" }}>
              {[1, 2, 3].map(i => (
                <div key={i} style={{ height: 100, background: "#F1F5F9", borderRadius: 12 }} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full">
              {[
                { label: "Pending Applications", val: pendingApplications, filterValue: "pending" },
                { label: "Scheduled Interviews", val: scheduledApplications, filterValue: "scheduled" },
                { label: "Applications This Week", val: applicationsThisWeek, filterValue: "all" },
              ].map(({ label, val, filterValue }) => (
                <DashboardQuickStatCard
                  key={label}
                  label={label}
                  value={val}
                  onClick={() => setStatusFilter(filterValue)}
                />
              ))}
            </div>
          )}

          {/* Workflow Table Card */}
          {/* Table card: min-h-[620px] ensures it stretches to match calendar card height */}
          <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #E5E7EB", boxShadow: "0 1px 8px rgba(0,0,0,0.06)", padding: "24px", boxSizing: "border-box", width: "100%", minHeight: "620px", display: "flex", flexDirection: "column" }}>
            <div style={{ margin: "0 0 24px 0" }}>
              <CardTitle className="flex items-center">
                <FileText style={{ width: 20, height: 20, marginRight: 8 }} />
                Application Management
              </CardTitle>
              <CardDescription>
                Review applications, interview schedules, and decisions.
              </CardDescription>
            </div>

            {/* Status Filter and Search Bar */}
            <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24, flexWrap: "wrap", flexShrink: 0 }}>
              <div style={{ position: "relative", width: "420px" }}>
                <Search style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", width: 13, height: 13, color: "#94A3B8", pointerEvents: "none", zIndex: 10 }} />
                <input
                  type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search applicants..."
                  style={{ ...inputStyle, width: "100%", paddingLeft: 36, height: 42, borderRadius: 10, border: "1px solid #CBD5E1", background: "#F8FAFC" }}
                />
              </div>

              <div style={{ display: "flex", gap: 8, alignItems: "center", whiteSpace: "nowrap", marginLeft: "auto" }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "#475569", whiteSpace: "nowrap" }}>Filter by Status:</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: "1px solid #E2E8F0",
                    background: "#F8FAFC",
                    fontSize: 12,
                    fontWeight: 500,
                    color: "#0F172A",
                    cursor: "pointer",
                    appearance: "none",
                    paddingRight: 24,
                    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2394A3B8' d='M6 9L1 4h10z'/%3E%3C/svg%3E")`,
                    backgroundRepeat: "no-repeat",
                    backgroundPosition: "right 8px center",
                  }}
                >
                  <option value="all">All</option>
                  <option value="pending">Not Yet Scheduled</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="approved">Accepted</option>
                  <option value="disapproved">Rejected</option>
                </select>
              </div>
            </div>

            {loading ? <LoadingSkeleton /> : (
            <div
              style={{
                width: "100%",
                overflowY: "auto",
                maxHeight: 560,
              }}
            >
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #D5DCE5", background: "#EEF2F7" }}>
                  {["Applicant Name", "Applied", "Status", "Interview Recommendation", "Actions"].map((col) => (
                    <th key={col} style={{ position: "sticky", top: 0, zIndex: 2, background: "#EEF2F7", padding: "14px 10px", textAlign: "left", fontSize: 14, fontWeight: 500, color: "#0F172A", paddingRight: col === "Actions" ? 10 : 10 }}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {displayedApps.length > 0 ? displayedApps.map((app) => {
                  const status = normalizeApplicationStatus(app);
                  const badge  = STATUS_MAP[status] ?? STATUS_MAP.pending;
                  const appliedDate = (app.applied_at || app.appliedAt)
                    ? new Date(app.applied_at || app.appliedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                    : "—";
                  const isDecisionFinal = status === 'approved' || status === 'disapproved';
                  const hasInterviewSchedule = Boolean(app?.interview?.scheduled_at);
                  const interviewDueForDecision = hasInterviewSchedule && !isInterviewPending(app);
                  const canScheduleInterview = !isDecisionFinal;
                  const canDecideInterview = !isDecisionFinal
                    && interviewDueForDecision
                    && app.interview?.attendance === 'attended'
                    && hasCompletedEvaluation(app)
                    && ['accepted', 'accepted_probation'].includes(String(app?.interview?.evaluation?.recommendation ?? ''));
                  const canRejectInterview = !isDecisionFinal
                    && interviewDueForDecision
                    && hasCompletedEvaluation(app);
                  const canResendInvitation = status === 'approved';
                  const isReschedule = hasValidInterviewSchedule(app);
                  const actionButtonBaseStyle = {
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 150ms ease',
                  } as const;

                  return (
                    <tr key={app.id} style={{ borderBottom: "1px solid #E2E8F0" }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "#F9FAFB")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      <td
                        onClick={() => setDetailApp(app)}
                        style={{ padding: "16px 10px", cursor: "pointer" }}
                      >
                        <p style={{ fontSize: 14, fontWeight: 500, color: "#0F172A", margin: 0, lineHeight: 1.35, textDecoration: "none" }}>
                          {getApplicantName(app)}
                        </p>
                      </td>
                      <td
                        onClick={() => setDetailApp(app)}
                        style={{ padding: "16px 10px", fontSize: 13, color: "#475569", whiteSpace: "nowrap", cursor: "pointer" }}
                      >
                        {appliedDate}
                      </td>
                      <td
                        onClick={() => setDetailApp(app)}
                        style={{ padding: "16px 10px", cursor: "pointer" }}
                      >
                        <span style={{ fontSize: 12, fontWeight: 600, background: badge.bg, color: badge.text, border: `1px solid ${badge.border}`, borderRadius: 999, padding: "4px 10px", whiteSpace: "nowrap" }}>
                          {badge.label}
                        </span>
                        {app.email_delivery_status && (
                          <div
                            style={{
                              marginTop: 6,
                              fontSize: 11,
                              color: app.email_delivery_status === 'failed' ? '#B91C1C' : '#15803D',
                            }}
                          >
                            {app.email_delivery_status === 'failed'
                              ? `${app.email_delivery_type === 'account_setup' ? 'Setup' : 'Applicant'} email failed`
                              : 'Email sent'}
                          </div>
                        )}
                      </td>
                      <td
                        onClick={() => setDetailApp(app)}
                        style={{ padding: "16px 10px", fontSize: 13, color: "#334155", cursor: "pointer" }}
                      >
                        {INTERVIEW_RECOMMENDATION_LABELS[String(app?.interview?.evaluation?.recommendation ?? '')] ?? "—"}
                        {app?.interview?.evaluation?.recommendation === 'not_qualified' && status !== 'disapproved' && status !== 'approved' && (
                          <div style={{ marginTop: 4, fontSize: 11, color: "#B91C1C" }}>Evaluation recommends rejection</div>
                        )}
                        {app?.interview?.evaluation?.recommendation === 'waitlisted' && status !== 'disapproved' && status !== 'approved' && (
                          <div style={{ marginTop: 4, fontSize: 11, color: "#92400E" }}>Set recommendation to Accepted to approve</div>
                        )}
                      </td>
                      <td style={{ padding: "10px", minWidth: 170 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 44px)', gap: 6, alignItems: 'center' }}>
                          <button
                            title={
                              !canScheduleInterview
                                ? 'Interview decision already finalized'
                                : isReschedule
                                ? 'Reschedule Interview'
                                : 'Schedule Interview'
                            }
                            onClick={() => {
                              if (!canScheduleInterview) return;
                              setIsRescheduling(isReschedule);
                              setScheduleApp(app);
                            }}
                            disabled={!canScheduleInterview}
                            style={{
                              ...actionButtonBaseStyle,
                              border: canScheduleInterview ? '1px solid #CBD5E1' : 'none',
                              background: '#F8FAFC',
                              opacity: canScheduleInterview ? 1 : 0.3,
                              cursor: canScheduleInterview ? 'pointer' : 'not-allowed',
                            }}
                          >
                            <Calendar style={{ width: 16, height: 16, color: '#2563EB' }} />
                          </button>

                          <button
                            title={
                              isDecisionFinal
                                ? 'Decision already finalized'
                                : !hasInterviewSchedule
                                ? 'No interview scheduled yet'
                                : isInterviewPending(app)
                                ? 'Interview date has not arrived yet'
                                : !hasCompletedEvaluation(app)
                                ? 'Complete the interview evaluation before deciding'
                                : app.interview?.attendance !== 'attended'
                                ? 'Record the applicant as attended before deciding'
                                : !['accepted', 'accepted_probation'].includes(String(app?.interview?.evaluation?.recommendation ?? ''))
                                ? 'Evaluation must recommend Accepted before approving'
                                : 'Accept applicant'
                            }
                            onClick={() => {
                              if (!canDecideInterview) return;
                              setApproveApp(app);
                            }}
                            disabled={!canDecideInterview}
                            onMouseEnter={(e) => {
                              if (canDecideInterview) e.currentTarget.style.background = '#DCFCE7';
                            }}
                            onMouseLeave={(e) => {
                              if (canDecideInterview) e.currentTarget.style.background = '#ECFDF5';
                            }}
                            style={{
                              ...actionButtonBaseStyle,
                              border: canDecideInterview ? '1px solid #86EFAC' : 'none',
                              background: canDecideInterview ? '#ECFDF5' : '#F8FAFC',
                              opacity: canDecideInterview ? 1 : 0.3,
                              cursor: canDecideInterview ? 'pointer' : 'not-allowed',
                            }}
                          >
                            <Check style={{ width: 16, height: 16, color: canDecideInterview ? '#15803D' : '#94A3B8' }} />
                          </button>

                          <button
                            title={
                              isDecisionFinal
                                ? 'Decision already finalized'
                                : !hasInterviewSchedule
                                ? 'No interview scheduled yet'
                                : isInterviewPending(app)
                                ? 'Interview date has not arrived yet'
                                : !hasCompletedEvaluation(app)
                                ? 'Complete the interview evaluation before deciding'
                                : 'Reject applicant'
                            }
                            onClick={() => {
                              if (!canRejectInterview) return;
                              setDenyApp(app);
                            }}
                            disabled={!canRejectInterview}
                            onMouseEnter={(e) => {
                              if (canRejectInterview) e.currentTarget.style.background = '#FEE2E2';
                            }}
                            onMouseLeave={(e) => {
                              if (canRejectInterview) e.currentTarget.style.background = '#FEF2F2';
                            }}
                            style={{
                              ...actionButtonBaseStyle,
                              border: canRejectInterview ? '1px solid #FECACA' : 'none',
                              background: canRejectInterview ? '#FEF2F2' : '#F8FAFC',
                              opacity: canRejectInterview ? 1 : 0.3,
                              cursor: canRejectInterview ? 'pointer' : 'not-allowed',
                            }}
                          >
                            <X style={{ width: 16, height: 16, color: canRejectInterview ? '#B91C1C' : '#94A3B8' }} />
                          </button>

                          {canResendInvitation && (
                            <button
                              title="Send a new secure password setup link"
                              aria-label={`Resend account setup link to ${getApplicantName(app)}`}
                              onClick={() => setResendConfirmApp(app)}
                              disabled={resendingInvitationId === Number(app.id)}
                              style={{
                                ...actionButtonBaseStyle,
                                border: '1px solid #BFDBFE',
                                background: '#EFF6FF',
                                opacity: resendingInvitationId === Number(app.id) ? 0.5 : 1,
                                cursor: resendingInvitationId === Number(app.id) ? 'wait' : 'pointer',
                              }}
                            >
                              <Send style={{ width: 16, height: 16, color: '#1D4ED8' }} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan={5} style={{ padding: "64px 0", textAlign: "center", fontSize: 13, color: "#CBD5E1" }}>
                      No applications match your criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
            )}
          </div>
        </div>

        {/* Right side: Calendar/Events - flex-1 stretches to parent height, min-h-[620px] matches table card */}
        <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #E5E7EB", boxShadow: "0 1px 8px rgba(0,0,0,0.06)", padding: "24px", boxSizing: "border-box", minWidth: "320px", minHeight: "620px", height: "100%", display: "flex", flexDirection: "column" }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", margin: "0 0 10px 0" }}>Interview & Evaluation Schedule</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#475569' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#7A1E1E', display: 'inline-block' }} />Interview
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#475569' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#CA8A04', display: 'inline-block' }} />Trainee Final Evaluation
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#475569' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#2563EB', display: 'inline-block' }} />Member Renewal Evaluation
            </div>
          </div>

          {loading ? (
            <LoadingSkeleton />
          ) : (
            <>
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <button onClick={prevMonth} style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}><ChevronLeft style={{ width: 16, height: 16 }} /></button>
                  <h4 style={{ fontSize: 13, fontWeight: 700, margin: 0 }}>{MONTH_NAMES[calMonth]} {calYear}</h4>
                  <button onClick={nextMonth} style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}><ChevronRight style={{ width: 16, height: 16 }} /></button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
                  {DAY_ABBRS.map((d, i) => <div key={`day-abbr-${i}`} style={{ textAlign: "center", fontSize: 11, fontWeight: 600, color: "#94A3B8", padding: 8 }}>{d}</div>)}
                  {calendarCells.map((day, i) => {
                    const isToday = day === today.getDate() && calYear === today.getFullYear() && calMonth === today.getMonth();
                    const isSelected = day === selectedDay;
                    
                    return (
                      <button
                        key={i}
                        onClick={() => day && setSelectedDay(day)}
                        style={{
                          padding: 8,
                          border: isSelected ? "2px solid #7A1E1E" : isToday ? "2px solid #0EA5E9" : "1px solid #E5E7EB",
                          borderRadius: 6,
                          background: isSelected ? "#FEF2F2" : isToday ? "#E0F2FE" : day === null ? "transparent" : "#fff",
                          cursor: day ? "pointer" : "default",
                          fontSize: 12,
                          fontWeight: (isSelected || isToday) ? 700 : 500,
                          color: day === null ? "transparent" : "#0F172A",
                          position: "relative",
                          boxShadow: isToday ? "inset 0 0 0 1px #0EA5E9" : "none",
                        }}
                      >
                        {day}
                        {day && eventCategoriesByDay.has(day) && (
                          <div style={{ position: 'absolute', bottom: 2, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 2 }}>
                            {eventCategoriesByDay.get(day)?.has('interview') && (
                              <span style={{ width: 4, height: 4, borderRadius: '50%', background: '#7A1E1E', display: 'inline-block' }} />
                            )}
                            {eventCategoriesByDay.get(day)?.has('trainee-final-evaluation') && (
                              <span style={{ width: 4, height: 4, borderRadius: '50%', background: '#CA8A04', display: 'inline-block' }} />
                            )}
                            {eventCategoriesByDay.get(day)?.has('member-renewal-evaluation') && (
                              <span style={{ width: 4, height: 4, borderRadius: '50%', background: '#2563EB', display: 'inline-block' }} />
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
          <div style={{ borderTop: "1px solid #F1F5F9", paddingTop: 12, marginTop: 4 }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8, marginTop: 0 }}>
              Schedule for {MONTH_NAMES[calMonth]} {selectedDay}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 220, overflowY: "auto" }}>
              {selectedDayEvents.length > 0 ? selectedDayEvents.map((ev: CalendarEventItem) => {
                const isInterview = ev.category === 'interview';
                const isDone = (isInterview && ['approved', 'rejected', 'disapproved'].includes(String(ev.applicationStatus || '').toLowerCase())) || (!isInterview && ev.evaluated === true);
                const targetApp = isInterview ? applications.find((a) => a.id === ev.applicationId) : null;
                const canEvaluateEvent = targetApp ? isInterviewDue(targetApp) && ['pending', 'interview_scheduled', 'scheduled'].includes(targetApp.status) : false;
                const categoryColor =
                  ev.category === 'interview'
                    ? '#7A1E1E'
                    : ev.category === 'trainee-final-evaluation'
                    ? '#CA8A04'
                    : '#2563EB';
                const categoryLabel =
                  ev.category === 'interview'
                    ? 'Interview'
                    : ev.category === 'trainee-final-evaluation'
                    ? 'Trainee Final Evaluation'
                    : 'Member Renewal Evaluation';

                const openEvaluationFromEvent = () => {
                  const payload = { traineeId: ev.traineeId, userId: ev.userId, name: ev.title, term: ev.renewalTerm };
                  if (ev.category === 'trainee-final-evaluation') {
                    onOpenTraineeEvaluationFromCalendar?.(payload);
                  } else {
                    onOpenScholarRenewalFromCalendar?.(payload);
                  }
                };

                return (
                  <div key={ev.id}
                    onClick={isInterview || ev.category === 'trainee-final-evaluation' ? undefined : openEvaluationFromEvent}
                    style={{ background: isDone ? "#F1F5F9" : "#F8FAFC", borderRadius: 8, padding: "10px 12px", borderLeft: `3px solid ${isDone ? "#CBD5E1" : categoryColor}`, cursor: isInterview || ev.category === 'trainee-final-evaluation' ? "default" : "pointer", opacity: isDone ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <p style={{ fontSize: 13, fontWeight: 600, color: isDone ? "#94A3B8" : "#0F172A", margin: 0 }}>{ev.title}</p>
                        {isDone && <span style={{ fontSize: 10, color: "#94A3B8" }}>Done</span>}
                      </div>
                      <p style={{ fontSize: 10, color: categoryColor, margin: '2px 0 0', fontWeight: 700 }}>{categoryLabel}</p>
                      <p style={{ fontSize: 11, color: "#64748B", margin: "2px 0 0" }}>{ev.time}</p>
                      {ev.venue && (
                        <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4 }}>
                          <MapPin style={{ width: 10, height: 10, color: "#94A3B8", flexShrink: 0 }} />
                          <p style={{ fontSize: 11, color: "#64748B", margin: 0 }}>{ev.venue}</p>
                        </div>
                      )}
                    </div>
                    {/* Attendance & evaluate button area */}
                    {isInterview && !isDone && canEvaluateEvent && targetApp && (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 8, marginLeft: 12, width: 96, flexShrink: 0 }}>
                        {!targetApp.interview?.attendance ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <button
                              title="Mark as attended"
                              disabled={actionLoading}
                              onClick={(e) => { e.stopPropagation(); if (targetApp.interview?.id) handleRecordAttendance(targetApp.id, targetApp.interview.id, 'attended'); }}
                              style={{ height: 26, width: '100%', fontSize: 11, fontWeight: 700, borderRadius: 6, border: '1px solid #A7F3D0', background: '#ECFDF5', color: '#065F46', cursor: 'pointer' }}
                            >
                              Attended
                            </button>
                            <button
                              title="Mark as no-show"
                              disabled={actionLoading}
                              onClick={(e) => { e.stopPropagation(); if (targetApp.interview?.id) handleRecordAttendance(targetApp.id, targetApp.interview.id, 'no_show'); }}
                              style={{ height: 26, width: '100%', fontSize: 11, fontWeight: 700, borderRadius: 6, border: '1px solid #FECACA', background: '#FEF2F2', color: '#7A1E1E', cursor: 'pointer' }}
                            >
                              No-show
                            </button>
                          </div>
                        ) : (
                          <div
                            style={{
                              height: 26,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              borderRadius: 6,
                              fontSize: 11,
                              fontWeight: 700,
                              border: `1px solid ${targetApp.interview.attendance === 'attended' ? '#A7F3D0' : '#FECACA'}`,
                              background: targetApp.interview.attendance === 'attended' ? '#ECFDF5' : '#FEF2F2',
                              color: targetApp.interview.attendance === 'attended' ? '#065F46' : '#7A1E1E',
                            }}
                          >
                            {targetApp.interview.attendance === 'attended' ? 'Attended' : 'No-show'}
                          </div>
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                          <button
                            title={targetApp.interview?.attendance === 'attended' ? 'Evaluate interview' : 'Record attendance before evaluating'}
                            disabled={targetApp.interview?.attendance !== 'attended'}
                            onClick={(e) => { e.stopPropagation(); setEvaluationApp(targetApp); }}
                            style={{ width: 44, height: 44, borderRadius: 10, border: '1px solid #FECACA', background: '#FEF2F2', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: targetApp.interview?.attendance === 'attended' ? 'pointer' : 'not-allowed', opacity: targetApp.interview?.attendance === 'attended' ? 1 : 0.4 }}
                          >
                            <FileText style={{ width: 16, height: 16, color: '#7A1E1E' }} />
                          </button>
                          <span
                            style={{
                              fontSize: 11,
                              color: targetApp.interview?.outcome_notes ? '#065F46' : '#7A1E1E',
                              fontWeight: 700,
                            }}
                          >
                            {targetApp.interview?.outcome_notes ? 'Evaluated' : 'Evaluate'}
                          </span>
                        </div>
                      </div>
                    )}
                    {!isInterview && (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginLeft: 12 }}>
                        <button
                          title={ev.category === 'trainee-final-evaluation' ? 'Open trainee final evaluation' : 'Open member renewal evaluation'}
                          onClick={(e) => {
                            e.stopPropagation();
                            openEvaluationFromEvent();
                          }}
                          style={{ width: 44, height: 44, borderRadius: 10, border: "1px solid #CBD5E1", background: "#F8FAFC", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
                        >
                          <FileText style={{ width: 16, height: 16, color: categoryColor }} />
                        </button>
                        <span style={{ fontSize: 11, color: categoryColor, fontWeight: 700 }}>Evaluate</span>
                      </div>
                    )}
                  </div>
                );
              }) : (
                <p style={{ fontSize: 12, color: "#CBD5E1", margin: 0, padding: "6px 0" }}>No interviews or evaluations scheduled for this day.</p>
              )}
            </div>
          </div>
        </div>

      </div>

      {scheduleApp && <ScheduleModal app={scheduleApp} onClose={() => { setScheduleApp(null); setIsRescheduling(false); }} onConfirm={(data) => handleScheduleInterview(scheduleApp.id, data, isRescheduling)} isLoading={actionLoading} isReschedule={isRescheduling} />}
      <ConfirmDialog
        open={Boolean(resendConfirmApp)}
        title="Resend account setup link?"
        description={resendConfirmApp ? `A secure password setup link will be emailed to ${getApplicantName(resendConfirmApp)}. Their current password stays the same.` : ''}
        confirmLabel="Yes, Resend"
        onCancel={() => setResendConfirmApp(null)}
        onConfirm={() => {
          const target = resendConfirmApp;
          setResendConfirmApp(null);
          if (target) void handleResendInvitation(Number(target.id));
        }}
      />
      {approveApp && <ApproveModal app={approveApp} onClose={() => setApproveApp(null)} onConfirm={(data) => handleApprove(approveApp.id, data)} isLoading={actionLoading} />}
      {denyApp && <DenyModal app={denyApp} onClose={() => setDenyApp(null)} onConfirm={(data) => handleReject(denyApp.id, data)} isLoading={actionLoading} />}
      {evaluationApp && <EvaluationModal app={evaluationApp} open={Boolean(evaluationApp)} onOpenChange={(open) => { if (!open) setEvaluationApp(null); }} onSave={async (notes: string, evaluation) => {
          if (!evaluationApp) return;
          const interviewId = evaluationApp.interview?.id;
          if (!interviewId) {
            toast.error('Interview record not found');
            return;
          }
          try {
            setActionLoading(true);
            const res = await apiClient.patch(`/recruitment/interviews/${interviewId}`, {
              outcome_notes: notes,
              evaluation,
            });
            toast.success(res.data?.message || 'Evaluation notes saved');

            // Update local state: preserve all fields and update interview outcome_notes
            setApplications(prev => prev.map(app => {
              if (app.id === evaluationApp.id) {
                return {
                  ...app,
                  interview: res.data?.interview || {
                    ...app.interview,
                    outcome_notes: notes,
                    evaluation,
                    completed_at: new Date().toISOString(),
                  },
                };
              }
              return app;
            }));

            window.sessionStorage.removeItem(evaluationDraftKey(evaluationApp.id));
            setEvaluationApp(null);
          } catch (err: any) {
            const normalizedError = normalizeApiError(err);
            console.error('Failed to save interview notes:', err);
            toast.error(normalizedError.message || 'Failed to save evaluation notes');
          } finally {
            setActionLoading(false);
          }
        }} />}
      {detailApp && <ProfileModal app={detailApp} onClose={() => setDetailApp(null)} />}
    </TabsContent>
  );
}
