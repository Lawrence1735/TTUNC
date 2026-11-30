import { useState } from 'react';
import { Badge } from './ui/badge';
import { CheckCircle, X } from './ui/icons';
import { contractStatusLabel, type ScholarshipContract } from './ScholarshipContractsPanel';
import { ScholarshipContractDocument } from './ScholarshipContractDocument';
import { formatSlotLabel, toLocalDateTimeParts } from '../utils/evaluationSlots';
import { buildRenewalCriteria } from '../utils/renewalCriteria';

// Notes auto-saved by the evaluation form when Strengths and Areas for Improvement were left blank.
const EMPTY_STRENGTHS_TEMPLATE = /^\s*Strengths:\s*(\n\s*)?Areas for Improvement:\s*$/i;

export type ScholarRecord = {
  semester: string;
  year: number | string;
  gpa: number | string | null;
  grades?: Record<string, string | number>;
  renewal_eligibility?: { status: string; reason: string };
  renewal_grade_eligibility?: { status: string; reason: string };
  renewal_evaluation?: {
    section_a?: unknown;
    section_b?: unknown;
    section_c?: unknown;
  } | null;
  renewal_attendance?: {
    rate: number | null;
    counted: number;
    attended: number;
    met: boolean;
    absences?: Array<{ date: string; title: string; type: string }>;
  };
};

export type ScholarEvaluation = {
  rating?: number | string | null;
  adjectival_rating?: string | null;
  recommendation?: string | null;
  evaluation_date?: string | null;
  strengths?: string | null;
  improvements?: string | null;
  notes?: string | null;
  section_a?: unknown;
  section_b?: unknown;
  section_c?: unknown;
};

interface ScholarContractDetailDrawerProps {
  contract: ScholarshipContract;
  role: 'scholar' | 'trainee';
  record: ScholarRecord | null;
  evaluation: ScholarEvaluation | null;
  onChanged: () => void;
  onClose: () => void;
}

const RESULT_BADGE: Record<'eligible' | 'conditional' | 'not_eligible' | 'pending', { label: string; className: string }> = {
  eligible: { label: 'Eligible', className: 'bg-green-700' },
  conditional: { label: 'Conditional', className: 'bg-amber-600' },
  not_eligible: { label: 'Not eligible', className: 'bg-red-700' },
  pending: { label: 'Pending', className: 'bg-amber-600' },
};

const passLabel = (passed: boolean | null): string => (passed === null ? 'Pending' : passed ? 'Passed' : 'Below Requirement');

const formatDate = (raw: string | null | undefined): string => {
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' });
};

export function ScholarContractDetailDrawer({ contract, role, record, evaluation, onChanged, onClose }: ScholarContractDetailDrawerProps) {
  const [tab, setTab] = useState<'evaluation' | 'contract'>('evaluation');
  const gradeEligibility = record?.renewal_grade_eligibility ?? null;
  const attendance = record?.renewal_attendance ?? null;
  const gradePassed = gradeEligibility?.status === 'eligible' ? true : gradeEligibility?.status === 'not_eligible' ? false : null;
  const performancePassed = attendance?.rate == null ? null : attendance.met;
  const resultKey: keyof typeof RESULT_BADGE = gradePassed === null || performancePassed === null
    ? 'pending'
    : gradePassed && performancePassed
      ? 'eligible'
      : !gradePassed && !performancePassed
        ? 'not_eligible'
        : 'conditional';
  const resultBadge = RESULT_BADGE[resultKey];
  const criteria = buildRenewalCriteria(record?.renewal_evaluation ?? evaluation, contract.user?.talent_group);
  const scheduledParts = contract.evaluation_scheduled_at ? toLocalDateTimeParts(contract.evaluation_scheduled_at) : null;
  const hasContractDocument = contract.status !== 'grades_requested' && contract.status !== 'not_eligible';

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${contract.semester} ${contract.year}`}
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-[#e0e0e0] p-4">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-[#1A1A1A]">{contract.user?.name ?? 'Scholar'}</p>
            <p className="mt-1 text-xs text-[#6c757d]">
              {contract.user?.student_id ? `${contract.user.student_id} · ` : ''}{contract.semester} · {contract.year}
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
              onClick={() => setTab(option.value)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === option.value ? 'border-[#7A1E1E] text-[#7A1E1E]' : 'border-transparent text-[#6c757d] hover:text-[#1A1A1A]'}`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {tab === 'evaluation' && (
            <>
              {role === 'scholar' && (
              <>
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-sm font-semibold text-[#1A1A1A]">Eligibility</h4>
                  <Badge className={resultBadge.className}>{resultBadge.label}</Badge>
                </div>
              </section>

              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-[#1A1A1A]">GWA and subject grades</h4>
                {record ? (
                  <div className="rounded-md border border-[#e0e0e0] p-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Badge className={gradePassed === null ? 'bg-amber-600' : gradePassed ? 'bg-green-700' : 'bg-red-700'}>{passLabel(gradePassed)}</Badge>
                        <p className="mt-2 text-xs text-[#6c757d]">{gradeEligibility?.reason}</p>

                      </div>
                      <div className="text-right">
                        <p className="text-xs text-[#6c757d]">GWA</p>
                        <p className="font-semibold">{record.gpa ?? '—'}</p>
                      </div>
                    </div>
                    <ul className="mt-3 space-y-1 border-t border-[#e0e0e0] pt-2">
                      {Object.entries(record.grades ?? {}).map(([subject, grade]) => (
                        <li key={subject} className="flex justify-between gap-2">
                          <span>{subject}</span>
                          <span className="font-semibold">{grade}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-sm text-[#6c757d]">{contract.eligibility_reason || 'Waiting for official grades (SSFGO).'}</p>
                )}
              </section>

              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-[#1A1A1A]">Event attendance</h4>
                {attendance ? (
                  <div className="rounded-md border border-[#e0e0e0] p-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#6c757d]">{attendance.attended} of {attendance.counted} sessions attended</span>
                      <span className={`font-semibold ${attendance.met ? 'text-green-700' : 'text-red-700'}`}>
                        {attendance.rate === null ? '—' : `${attendance.rate}%`}
                      </span>
                    </div>
                    {(attendance.absences ?? []).length > 0 && (
                      <ul className="mt-3 divide-y divide-[#e0e0e0] border-t border-[#e0e0e0]">
                        {(attendance.absences ?? []).map((absence) => (
                          <li key={`${absence.date}-${absence.title}`} className="flex items-center justify-between gap-3 py-2">
                            <div className="min-w-0">
                              <p className="truncate font-medium">{absence.title}</p>
                              <p className="text-xs capitalize text-[#6c757d]">{absence.type}</p>
                            </div>
                            <span className="shrink-0 text-xs text-[#6c757d]">{formatDate(absence.date)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-[#6c757d]">No attendance recorded for this term yet.</p>
                )}
              </section>

              </>
              )}

              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-[#1A1A1A]">Final evaluation summary</h4>
                {evaluation ? (
                  <div className="grid grid-cols-2 gap-3 rounded-md border border-[#e0e0e0] p-3 text-sm">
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
                      <p className="font-medium">{formatDate(evaluation.evaluation_date)}</p>
                    </div>
                    {criteria.length > 0 && (
                      <div className="col-span-2 space-y-2">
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
                                  <span className="shrink-0 font-semibold text-[#1A1A1A]">{criterion.score ?? '—'} / 4</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                    {evaluation.strengths && (
                      <div className="col-span-2">
                        <p className="text-xs text-[#6c757d]">Strengths</p>
                        <p className="whitespace-pre-line">{evaluation.strengths}</p>
                      </div>
                    )}
                    {evaluation.improvements && (
                      <div className="col-span-2">
                        <p className="text-xs text-[#6c757d]">Areas for improvement</p>
                        <p className="whitespace-pre-line">{evaluation.improvements}</p>
                      </div>
                    )}
                    {evaluation.notes && !EMPTY_STRENGTHS_TEMPLATE.test(evaluation.notes) && (
                      <div className="col-span-2">
                        <p className="text-xs text-[#6c757d]">Notes</p>
                        <p className="whitespace-pre-line">{evaluation.notes}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1 rounded-md border border-[#e0e0e0] p-3 text-sm">
                    <p className="font-medium">{contractStatusLabel(contract)}</p>
                    {scheduledParts && contract.status === 'evaluation_scheduled' ? (
                      <p className="text-xs text-[#6c757d]">
                        Scheduled {formatDate(scheduledParts.date)} · {formatSlotLabel(scheduledParts.time)}
                        {contract.evaluation_venue ? ` · ${contract.evaluation_venue}` : ''}
                      </p>
                    ) : (
                      <p className="text-xs text-[#6c757d]">No evaluation result has been recorded yet.</p>
                    )}
                  </div>
                )}
              </section>
            </>
          )}

          {tab === 'contract' && (
            hasContractDocument ? (
              <ScholarshipContractDocument contract={contract} role={role} onChanged={onChanged} />
            ) : (
              <p className="flex items-center gap-2 text-sm text-[#6c757d]">
                <CheckCircle className="h-4 w-4" />
                The semester contract becomes available after the evaluation is scheduled.
              </p>
            )
          )}
        </div>
      </aside>
    </div>
  );
}
