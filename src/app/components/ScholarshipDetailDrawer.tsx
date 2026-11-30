import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { CheckCircle, X } from './ui/icons';
import { contractStatusLabel, type ScholarshipContract } from './ScholarshipContractsPanel';
import { ScholarshipContractDocument } from './ScholarshipContractDocument';
import { SCHEDULABLE_STATUSES } from './ScholarRenewalActions';
import { formatTermLabel } from '../services/SemesterService';
import { formatSlotLabel, toLocalDateTimeParts } from '../utils/evaluationSlots';
import { buildRenewalCriteria } from '../utils/renewalCriteria';
import { DEFAULT_TALENT_KEY, SECTION_A_CRITERIA, SECTION_B_CRITERIA, SECTION_C_CRITERIA, normalizeTalentKey } from '../constants/evaluationCriteria';

export type RenewalAttendance = {
  rate: number | null;
  counted: number;
  attended: number;
  minimum_percent: number;
  met: boolean;
  absences?: Array<{ date: string; title: string; type: string }>;
  breakdown?: Partial<Record<'rehearsal' | 'engagement', { rate: number | null; counted: number; attended: number }>>;
};

export type GradeEligibility = { status: string; reason: string };

export type ScholarEvaluationRow = {
  userId: number;
  name: string;
  studentId: string | null;
  gpa: number | string | null;
  eligibility?: GradeEligibility;
  gradeEligibility?: GradeEligibility;
  attendance?: RenewalAttendance;
  grades?: Record<string, string | number>;
  renewalEvaluation?: any;
  renewalStatus?: 'eligible' | 'conditional' | 'not_eligible' | 'pending';
  talentGroup?: string;
  group: string;
  contract?: ScholarshipContract;
};

export type DrawerTarget = {
  row: ScholarEvaluationRow;
  semester: string;
  year: number;
  promotion?: any;
};

export type DrawerTab = 'evaluation' | 'contract';

export const GRADE_STATUS_LABELS: Record<string, string> = {
  eligible: 'Eligible',
  not_eligible: 'Not eligible',
  waiting: 'Waiting',
  missing: 'No grades',
};

export const ELIGIBILITY_GROUP_LABELS: Record<string, string> = {
  both_passed: 'Both passed',
  grade_failed: 'Grade failed',
  performance_failed: 'Performance failed',
  both_failed: 'Both failed',
  pending: 'Pending',
};

const PRE_EVALUATION_STATUSES = ['grades_requested', 'not_eligible', 'ready_for_evaluation', 'evaluation_scheduled'];
const normalizeGwaText = (value: string) => value.replace(/\boverall\s+(gpa|gwa)\b/gi, 'term GWA');

const RESULT_BADGE: Record<'eligible' | 'conditional' | 'not_eligible' | 'pending', { label: string; className: string }> = {
  eligible: { label: 'Eligible', className: 'bg-green-700' },
  conditional: { label: 'Conditional', className: 'bg-amber-600' },
  not_eligible: { label: 'Not eligible', className: 'bg-red-700' },
  pending: { label: 'Pending', className: 'bg-amber-600' },
};

const passLabel = (passed: boolean | null): string => (passed === null ? 'Pending' : passed ? 'Passed' : 'Below Requirement');

interface ScholarshipDetailDrawerProps {
  role: 'director' | 'ssfgo' | 'cultural_arts_head' | 'scholar';
  target: DrawerTarget | null;
  batchLabel: string;
  tab: DrawerTab;
  onTabChange: (tab: DrawerTab) => void;
  onClose: () => void;
  onChanged: () => void;
  onScheduleContract: (contract: ScholarshipContract) => void;
  onScheduleScholar: (userId: number, semester: string, year: number) => void;
  onEvaluate?: (userId: number) => void;
  onAcceptPromotion: (promotion: any) => void;
  approvingPromotion: boolean;
}

export function ScholarshipDetailDrawer({
  role,
  target,
  batchLabel,
  tab,
  onTabChange,
  onClose,
  onChanged,
  onScheduleContract,
  onScheduleScholar,
  onEvaluate,
  onAcceptPromotion,
  approvingPromotion,
}: ScholarshipDetailDrawerProps) {
  const [approverFile, setApproverFile] = useState<File | null>(null);
  const [isApproving, setIsApproving] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);
  const [endorserFile, setEndorserFile] = useState<File | null>(null);
  const [isEndorsing, setIsEndorsing] = useState(false);
  const [isCancellingSchedule, setIsCancellingSchedule] = useState(false);

  if (!target) return null;

  const { row, semester, year, promotion } = target;
  const contract = row.contract;
  const isDirector = role === 'director';
  const isSsfgo = role === 'ssfgo';
  const isCulturalArtsHead = role === 'cultural_arts_head';
  const canAcceptPromotion = Boolean(promotion) && role === 'ssfgo' && promotion.status !== 'approved';
  const contractCompleted = contract?.status === 'completed';
  const isEvaluated = Boolean(row.renewalEvaluation) || (contract != null && !PRE_EVALUATION_STATUSES.includes(contract.status));
  const isScheduled = contract?.status === 'evaluation_scheduled';
  const isOverdueScheduled = isScheduled && Boolean(contract?.is_overdue);
  const scheduleBlocked = row.renewalStatus === 'pending' || row.renewalStatus === 'not_eligible';
  const canSchedule = !contract
    || SCHEDULABLE_STATUSES.includes(contract.status)
    || (contract.status === 'grades_requested' && contract.has_grades !== false);
  const showScheduleFooter = tab === 'evaluation' && isDirector && !promotion && !isEvaluated;
  const renewalStatus = row.renewalStatus ?? 'not_eligible';
  // Trainees being promoted have no GWA or attendance yet, so grade and attendance results do not gate their endorsement or approval.
  const isTraineePromotion = promotion?.user?.role === 'trainee';
  const canAdminSignByRenewalStatus = isTraineePromotion || renewalStatus === 'eligible' || renewalStatus === 'conditional';
  const scheduledParts = isScheduled && contract?.evaluation_scheduled_at ? toLocalDateTimeParts(contract.evaluation_scheduled_at) : null;

  const formatEvaluationDate = (raw: unknown): string => {
    if (!raw) return '—';
    const parsed = new Date(String(raw));
    if (Number.isNaN(parsed.getTime())) return String(raw);
    return parsed.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' });
  };

  const buildEvaluationCriteria = (evaluation: any, talentSlug: string) => {
    const talentKey = normalizeTalentKey(talentSlug);
    const sectionBTitle = talentKey === 'marching-band'
      ? 'Section II: Musical Performance'
      : talentKey === 'glee-club'
        ? 'Section II: Vocal Performance'
        : talentKey === 'dance-club'
          ? 'Section II: Dance Performance'
          : 'Section II: Majorette Performance';
    const readScore = (scores: unknown, idx: number): number | null => {
      const raw = Array.isArray(scores) ? scores[idx] : (scores as Record<string, unknown> | null)?.[`criterion${idx + 1}`];
      const value = Number(raw);
      return Number.isFinite(value) && value > 0 ? value : null;
    };
    const definitions = [
      { key: 'A', title: 'Section I: Training Performance', labels: SECTION_A_CRITERIA[talentKey] || SECTION_A_CRITERIA[DEFAULT_TALENT_KEY], scores: evaluation.section_a },
      { key: 'B', title: sectionBTitle, labels: SECTION_B_CRITERIA[talentKey] || SECTION_B_CRITERIA[DEFAULT_TALENT_KEY], scores: evaluation.section_b },
      { key: 'C', title: 'Section III: Character and Commitment', labels: SECTION_C_CRITERIA[talentKey] || SECTION_C_CRITERIA[DEFAULT_TALENT_KEY], scores: evaluation.section_c },
    ];
    return definitions.map((section) => {
      const rows = section.labels.map((label, idx) => ({ label, score: readScore(section.scores, idx) }));
      const scored = rows.filter((row) => row.score !== null).map((row) => row.score as number);
      const average = scored.length > 0 ? scored.reduce((sum, score) => sum + score, 0) / scored.length : null;
      return { ...section, rows, average };
    });
  };

  const promotionCriteria = promotion?.evaluation
    ? buildEvaluationCriteria(promotion.evaluation, String(promotion.user?.talentGroup?.slug ?? promotion.user?.talent_group?.slug ?? ''))
    : [];

  const renderEvaluationSummary = (evaluation: any, criteria: ReturnType<typeof buildEvaluationCriteria>, heading: string, emptyMessage: string, emptyActions?: ReactNode) => (
    <section className="space-y-3">
      <h4 className="text-sm font-semibold text-[#1A1A1A]">{heading}</h4>
      {!evaluation ? (
        <div className="space-y-3">
          <p className="text-sm text-[#6c757d]">{emptyMessage}</p>
          {emptyActions}
        </div>
      ) : (
        <div className="space-y-3 rounded-md border border-[#e0e0e0] p-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-[#6c757d]">Rating</p>
              <p className="font-medium">{evaluation.rating ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs text-[#6c757d]">Adjectival rating</p>
              <p className="font-medium">{evaluation.adjectival_rating || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-[#6c757d]">Recommendation</p>
              <p className="font-medium capitalize">{String(evaluation.recommendation ?? '—').replace(/_/g, ' ')}</p>
            </div>
            <div>
              <p className="text-xs text-[#6c757d]">Evaluation date</p>
              <p className="font-medium">{formatEvaluationDate(evaluation.evaluation_date)}</p>
            </div>
          </div>
          {criteria.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-[#6c757d]">Criteria and scores</p>
              {criteria.map((section) => (
                <div key={section.key} className="rounded-md border border-[#e0e0e0] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">{section.title}</p>
                    <span className="text-xs text-[#6c757d]">Average {section.average === null ? '—' : section.average.toFixed(2)} / 4</span>
                  </div>
                  <ul className="mt-2 space-y-1 border-t border-[#e0e0e0] pt-2 text-xs text-[#475569]">
                    {section.rows.map((criterion) => (
                      <li key={criterion.label} className="flex justify-between gap-2">
                        <span>{criterion.label}</span>
                        <span className="font-semibold text-[#1A1A1A]">{criterion.score ?? '—'} / 4</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {evaluation.strengths && (
            <div>
              <p className="text-xs text-[#6c757d]">Strengths</p>
              <p className="whitespace-pre-line">{evaluation.strengths}</p>
            </div>
          )}
          {evaluation.improvements && (
            <div>
              <p className="text-xs text-[#6c757d]">Areas for improvement</p>
              <p className="whitespace-pre-line">{evaluation.improvements}</p>
            </div>
          )}
          {evaluation.notes && (
            <div>
              <p className="text-xs text-[#6c757d]">Notes</p>
              <p className="whitespace-pre-line">{evaluation.notes}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );

  const handleFinalApprove = async () => {
    if (!contract || !approverFile) return;
    const formData = new FormData();
    formData.append('signature', approverFile);
    try {
      setIsApproving(true);
      await api.post(`scholarship/contracts/${contract.id}/approve`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Scholarship form approved. The scholar can now view it.');
      setApproverFile(null);
      onChanged();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to approve the scholarship form.');
    } finally {
      setIsApproving(false);
    }
  };

  const handleFinalDecline = async () => {
    if (!contract) return;
    try {
      setIsDeclining(true);
      await api.post(`scholarship/contracts/${contract.id}/decline`, {});
      toast.success('Scholarship declined.');
      onChanged();
      onClose();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to decline the scholarship.');
    } finally {
      setIsDeclining(false);
    }
  };

  const handleCancelSchedule = async () => {
    if (!contract) return;
    try {
      setIsCancellingSchedule(true);
      await api.patch(`scholarship/contracts/${contract.id}/cancel-schedule`);
      toast.success('Evaluation cancelled.');
      onChanged();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to cancel the evaluation.');
    } finally {
      setIsCancellingSchedule(false);
    }
  };

  const handleEndorse = async () => {
    if (!contract || !endorserFile) return;
    const formData = new FormData();
    formData.append('signature', endorserFile);
    try {
      setIsEndorsing(true);
      await api.post(`scholarship/contracts/${contract.id}/endorse`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Scholarship form endorsed. It now goes to SSFGO.');
      setEndorserFile(null);
      onChanged();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to endorse the scholarship form.');
    } finally {
      setIsEndorsing(false);
    }
  };

  const attendance = row.attendance;
  const gradeStatus = row.gradeEligibility?.status;
  const gradePassed = gradeStatus === 'eligible' ? true : gradeStatus === 'not_eligible' ? false : null;
  const renewalCriteria = buildRenewalCriteria(row.renewalEvaluation, row.talentGroup);

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${row.name}`}
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-[#e0e0e0] p-4">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-[#1A1A1A]">{row.name}</p>
            <p className="mt-1 text-xs text-[#6c757d]">
              {row.studentId ? `${row.studentId} · ` : ''}{batchLabel}
            </p>
          </div>
          <button type="button" aria-label="Close details" onClick={onClose} className="rounded p-1 text-[#6c757d] hover:bg-[#F8F9FA]">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div role="tablist" aria-label="Scholar details tabs" className="flex border-b border-[#e0e0e0] px-4">
          {([
            { value: 'evaluation', label: 'Evaluation Details' },
            { value: 'contract', label: 'Semester Contract' },
          ] as const).map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={tab === option.value}
              onClick={() => onTabChange(option.value)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === option.value ? 'border-[#7A1E1E] text-[#7A1E1E]' : 'border-transparent text-[#6c757d] hover:text-[#1A1A1A]'}`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {tab === 'evaluation' && promotion && renderEvaluationSummary(
            promotion.evaluation,
            promotionCriteria,
            'Final evaluation summary',
            'No final evaluation recorded yet.',
          )}
          {tab === 'evaluation' && !promotion && (
            <>
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-sm font-semibold text-[#1A1A1A]">Eligibility</h4>
                  <Badge className={(RESULT_BADGE[row.renewalStatus ?? 'pending'] ?? RESULT_BADGE.pending).className}>
                    {(RESULT_BADGE[row.renewalStatus ?? 'pending'] ?? RESULT_BADGE.pending).label}
                  </Badge>
                </div>
              </section>

              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-[#1A1A1A]">GWA and subject grades</h4>
                <div className="rounded-md border border-[#e0e0e0] p-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Badge className={gradePassed === null ? 'bg-amber-600' : gradePassed ? 'bg-green-700' : 'bg-red-700'}>{passLabel(gradePassed)}</Badge>
                      {row.gradeEligibility?.reason && <p className="mt-2 text-xs text-[#6c757d]">{normalizeGwaText(row.gradeEligibility.reason)}</p>}
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-[#6c757d]">GWA</p>
                      <p className="font-semibold">{row.gpa == null ? '—' : Number(row.gpa).toFixed(2)}</p>
                    </div>
                  </div>
                  {row.grades && Object.keys(row.grades).length > 0 ? (
                    <ul className="mt-3 space-y-1 border-t border-[#e0e0e0] pt-2">
                      {Object.entries(row.grades).map(([subject, grade]) => (
                        <li key={subject} className="flex justify-between gap-2">
                          <span>{subject}</span>
                          <span className="font-semibold">{grade}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 border-t border-[#e0e0e0] pt-2 text-xs text-[#6c757d]">No subject grades recorded.</p>
                  )}
                </div>
              </section>

              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-[#1A1A1A]">Event attendance</h4>
                {attendance && attendance.rate != null ? (
                  <div className="rounded-md border border-[#e0e0e0] p-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#6c757d]">{attendance.attended} of {attendance.counted} sessions attended</span>
                      <span className={`font-semibold ${attendance.met ? 'text-green-700' : 'text-red-700'}`}>{attendance.rate}%</span>
                    </div>
                    {(attendance.absences ?? []).length > 0 && (
                      <ul className="mt-3 divide-y divide-[#e0e0e0] border-t border-[#e0e0e0]">
                        {(attendance.absences ?? []).map((absence) => (
                          <li key={`${absence.date}-${absence.title}-${absence.type}`} className="flex items-center justify-between gap-3 py-2">
                            <div className="min-w-0">
                              <p className="truncate font-medium">{absence.title}</p>
                              <p className="text-xs capitalize text-[#6c757d]">{absence.type}</p>
                            </div>
                            <span className="shrink-0 text-xs text-[#6c757d]">{formatEvaluationDate(absence.date)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-[#6c757d]">No attendance recorded for this term yet.</p>
                )}
              </section>

              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-[#1A1A1A]">Evaluation result</h4>
                {row.renewalEvaluation ? (
                  <div className="grid grid-cols-2 gap-3 rounded-md border border-[#e0e0e0] p-3 text-sm">
                    <div>
                      <p className="text-xs text-[#6c757d]">Rating</p>
                      <p className="font-medium">{row.renewalEvaluation.rating ?? '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#6c757d]">Adjectival rating</p>
                      <p className="font-medium">{row.renewalEvaluation.adjectival_rating || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#6c757d]">Recommendation</p>
                      <p className="font-medium capitalize">{String(row.renewalEvaluation.recommendation ?? '—').replace(/_/g, ' ')}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#6c757d]">Evaluation date</p>
                      <p className="font-medium">{formatEvaluationDate(row.renewalEvaluation.evaluation_date)}</p>
                    </div>
                    {renewalCriteria.length > 0 && (
                      <div className="col-span-2 space-y-2">
                        <p className="text-xs text-[#6c757d]">Criteria and scores</p>
                        {renewalCriteria.map((section) => (
                          <div key={section.key} className="rounded-md border border-[#e0e0e0] p-3">
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-medium">{section.title}</p>
                              <span className="text-xs text-[#6c757d]">Average {section.average === null ? '—' : section.average.toFixed(2)} / 4</span>
                            </div>
                            <ul className="mt-2 space-y-1 border-t border-[#e0e0e0] pt-2 text-xs text-[#475569]">
                              {section.rows.map((criterion) => (
                                <li key={criterion.label} className="flex justify-between gap-2">
                                  <span>{criterion.label}</span>
                                  <span className="shrink-0 font-semibold text-[#1A1A1A]">{criterion.score ?? '—'} / 4</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                    {row.renewalEvaluation.strengths && (
                      <div className="col-span-2">
                        <p className="text-xs text-[#6c757d]">Strengths</p>
                        <p className="whitespace-pre-line">{row.renewalEvaluation.strengths}</p>
                      </div>
                    )}
                    {row.renewalEvaluation.improvements && (
                      <div className="col-span-2">
                        <p className="text-xs text-[#6c757d]">Areas for improvement</p>
                        <p className="whitespace-pre-line">{row.renewalEvaluation.improvements}</p>
                      </div>
                    )}
                    {row.renewalEvaluation.notes && (
                      <div className="col-span-2">
                        <p className="text-xs text-[#6c757d]">Notes</p>
                        <p className="whitespace-pre-line">{row.renewalEvaluation.notes}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-[#6c757d]">No renewal evaluation recorded yet.</p>
                )}
              </section>

            </>
          )}

          {tab === 'contract' && (
            <>
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-[#1A1A1A]">{formatTermLabel(semester, year)}</p>
                  {contract ? (
                    <Badge className={contractCompleted ? 'bg-green-700' : 'bg-slate-600'}>
                      {contractCompleted ? 'Signed' : contractStatusLabel(contract)}
                    </Badge>
                  ) : (
                    <Badge variant="outline">No contract yet</Badge>
                  )}
                </div>

                {isSsfgo && contract?.status === 'pending_ssfgo_approval' && canAdminSignByRenewalStatus && (
                  <div className="space-y-2 rounded-md border border-[#E2E8F0] p-3">
                    <label className="text-sm font-medium" htmlFor={`approver-signature-${contract.id}`}>SSFGO approver e-signature</label>
                    <Input
                      id={`approver-signature-${contract.id}`}
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(event) => setApproverFile(event.target.files?.[0] ?? null)}
                    />
                    <Button
                      size="sm"
                      disabled={!approverFile || isApproving}
                      onClick={() => void handleFinalApprove()}
                      className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                    >
                      <CheckCircle className="mr-2 h-4 w-4" />
                      {isApproving ? 'Signing...' : 'Mark as Signed'}
                    </Button>
                    {renewalStatus === 'conditional' && (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={isDeclining || isApproving}
                        onClick={() => void handleFinalDecline()}
                      >
                        {isDeclining ? 'Declining...' : 'Decline scholarship'}
                      </Button>
                    )}
                  </div>
                )}

                {isCulturalArtsHead && contract?.status === 'pending_cultural_endorsement' && canAdminSignByRenewalStatus && (
                  <div className="space-y-2 rounded-md border border-[#E2E8F0] p-3">
                    <label className="text-sm font-medium" htmlFor={`endorser-signature-${contract.id}`}>Cultural Arts Head e-signature</label>
                    <Input
                      id={`endorser-signature-${contract.id}`}
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(event) => setEndorserFile(event.target.files?.[0] ?? null)}
                    />
                    <Button
                      size="sm"
                      disabled={!endorserFile || isEndorsing}
                      onClick={() => void handleEndorse()}
                      className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                    >
                      <CheckCircle className="mr-2 h-4 w-4" />
                      {isEndorsing ? 'Endorsing...' : 'Endorse'}
                    </Button>
                  </div>
                )}

                {(isSsfgo || isCulturalArtsHead) && !canAdminSignByRenewalStatus
                  && ((isSsfgo && contract?.status === 'pending_ssfgo_approval')
                    || (isCulturalArtsHead && contract?.status === 'pending_cultural_endorsement')) && (
                  <p className="text-xs text-[#6c757d]">
                    This scholar is marked Not Eligible for this term. This record is visible for transparency only.
                  </p>
                )}
              </section>

              {contract && !PRE_EVALUATION_STATUSES.includes(contract.status) && (
                <ScholarshipContractDocument
                  contract={contract}
                  role="director"
                  readOnly={!isDirector || contract.status !== 'evaluated'}
                  onChanged={onChanged}
                />
              )}
              {contract && PRE_EVALUATION_STATUSES.includes(contract.status) && (
                <p className="text-sm text-[#6c757d]">The scholarship contract will appear here after the evaluation is saved.</p>
              )}

              {canAcceptPromotion && (
                <section className="space-y-2 border-t border-[#e0e0e0] pt-4">
                  <p className="text-xs text-[#6c757d]">
                    {contractCompleted ? 'The contract is signed. Accept the trainee promotion scholarship.' : 'Accept is available once the contract is signed.'}
                  </p>
                  <Button
                    onClick={() => { onClose(); onAcceptPromotion(promotion); }}
                    disabled={!contractCompleted || approvingPromotion}
                    className="bg-[#7A1E1E] hover:bg-[#6A1919]"
                  >
                    Accept trainee promotion
                  </Button>
                </section>
              )}
            </>
          )}
        </div>

        {showScheduleFooter && (
          <footer className="shrink-0 space-y-2 border-t border-[#e0e0e0] bg-white p-4 shadow-[0_-2px_6px_rgba(0,0,0,0.06)]">
            {scheduleBlocked && (
              <p className="text-xs text-[#6c757d]">
                Scheduling is unavailable because this scholar is {row.renewalStatus === 'pending' ? 'pending' : 'not eligible'} for renewal evaluation.
              </p>
            )}
            {!scheduleBlocked && !canSchedule && contract && (
              <p className="text-xs text-[#6c757d]">
                Scheduling opens once the contract is ready for evaluation (currently {contractStatusLabel(contract)}).
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {isScheduled && (
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-[#1A1A1A]">
                    Scheduled:{' '}
                    <span className="font-normal">
                      {scheduledParts
                        ? `${formatEvaluationDate(scheduledParts.date)} · ${formatSlotLabel(scheduledParts.time)}`
                        : formatEvaluationDate(contract?.evaluation_scheduled_at)}
                    </span>
                  </p>
                  <p className="text-xs text-[#6c757d]">Venue: {contract?.evaluation_venue || '—'}</p>
                </div>
              )}
              <div className="ml-auto flex flex-wrap justify-end gap-2">
              {isScheduled && onEvaluate && (
                <Button
                  size="sm"
                  disabled={scheduleBlocked || isOverdueScheduled}
                  title={isOverdueScheduled ? 'This schedule is overdue. Please reschedule before evaluating.' : undefined}
                  onClick={() => onEvaluate(row.userId)}
                >
                  Evaluate
                </Button>
              )}
              {isScheduled && (
                <Button size="sm" variant="destructive" disabled={isCancellingSchedule || scheduleBlocked} onClick={() => void handleCancelSchedule()}>
                  Cancel Evaluation
                </Button>
              )}
              {(!contract || SCHEDULABLE_STATUSES.includes(contract.status)) && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={scheduleBlocked || !canSchedule}
                  onClick={() => (contract ? onScheduleContract(contract) : onScheduleScholar(row.userId, semester, year))}
                  className="border-[#7A1E1E] text-[#7A1E1E] hover:bg-[#7A1E1E] hover:text-white"
                >
                  {isScheduled ? 'Reschedule' : 'Set Evaluation'}
                </Button>
              )}
              </div>
            </div>
            {isOverdueScheduled && (
              <p className="text-xs text-amber-700">
                This evaluation schedule is overdue. Reschedule first before opening the evaluation form.
              </p>
            )}
          </footer>
        )}
      </aside>
    </div>
  );
}
