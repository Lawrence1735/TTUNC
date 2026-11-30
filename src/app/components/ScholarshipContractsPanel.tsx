import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { ChevronDown, FileText } from 'lucide-react';
import { ScholarshipContractDocument } from './ScholarshipContractDocument';
import { ScholarContractDetailDrawer, type ScholarEvaluation, type ScholarRecord } from './ScholarContractDetailDrawer';

export type ContractRole = 'director' | 'ssfgo' | 'cultural_arts_head' | 'scholar' | 'trainee';

export interface ContractScholarOption {
  id: number | string;
  name: string;
}

export interface ScholarshipContract {
  id: number;
  user_id: number;
  semester: string;
  year: number;
  status: string;
  eligibility_reason: string | null;
  evaluation_scheduled_at: string | null;
  evaluation_venue: string | null;
  reschedule_reason?: string | null;
  signature_path: string | null;
  signed_at: string | null;
  director_signature_path: string | null;
  director_signed_at: string | null;
  has_grades?: boolean;
  from_promotion?: boolean;
  is_overdue?: boolean;
  scholarship_percentage: number | null;
  evaluation_notes: string | null;
  form_snapshot: Record<string, string | null> | null;
  user?: { id: number; name: string; student_id: string | null; talent_group: string | null };
  requester?: { id: number; name: string } | null;
  endorser?: { id: number; name: string; display_name?: string } | null;
  endorser_signature_path?: string | null;
  approver?: { id: number; name: string; display_name?: string } | null;
  directorSigner?: { id: number; name: string; display_name?: string } | null;
  evaluator?: { id: number; name: string; display_name?: string } | null;
  approved_at: string | null;
  acknowledged_at: string | null;
  approver_signature_path: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  grades_requested: 'Grades requested',
  not_eligible: 'Not eligible',
  ready_for_evaluation: 'Ready for evaluation',
  evaluation_scheduled: 'Evaluation scheduled',
  evaluated: 'Evaluated, awaiting signatures',
  pending_cultural_endorsement: 'Awaiting Cultural Head endorsement',
  pending_ssfgo_approval: 'Awaiting SSFGO approval',
  completed: 'Completed',
};

// A requested scholar whose grades are not in the imported file yet.
// A scheduled evaluation whose slot passed without a recorded result is flagged as overdue.
export const contractStatusLabel = (contract: ScholarshipContract): string => {
  if (contract.is_overdue) return 'Overdue, no result recorded';
  return contract.status === 'grades_requested' && contract.has_grades === false
    ? 'No grades submitted yet'
    : STATUS_LABELS[contract.status] ?? contract.status;
};

export const STATUS_CLASSES: Record<string, string> = {
  grades_requested: 'bg-slate-100 text-slate-700 border-slate-300',
  not_eligible: 'bg-red-50 text-red-700 border-red-300',
  ready_for_evaluation: 'bg-blue-50 text-blue-700 border-blue-300',
  evaluation_scheduled: 'bg-indigo-50 text-indigo-700 border-indigo-300',
  evaluated: 'bg-amber-50 text-amber-800 border-amber-300',
  pending_cultural_endorsement: 'bg-purple-50 text-purple-700 border-purple-300',
  pending_ssfgo_approval: 'bg-purple-50 text-purple-700 border-purple-300',
  completed: 'bg-green-50 text-green-700 border-green-300',
};


const CURRENT_YEAR = new Date().getFullYear();

function errorMessage(error: any, fallback: string): string {
  return error?.response?.data?.message || fallback;
}

interface ScholarshipContractsPanelProps {
  role: ContractRole;
  scholars?: ContractScholarOption[];
  embedded?: boolean;
  term?: { semester: string; year: number };
  // Schedule and evaluation controls live in the director's Scholar & Evaluation table when false.
  showEvaluationActions?: boolean;
  // Rendered at the top of the card, above the contract table (e.g. a scholar's details summary).
  topContent?: ReactNode;
  // Scholar only: render the grade and performance status cells in the contract table.
  renderGradeStatusCell?: (contract: ScholarshipContract) => ReactNode;
  renderPerformanceStatusCell?: (contract: ScholarshipContract) => ReactNode;
  // Rendered below the contract table, e.g. a scholar's renewal progress cards.
  children?: ReactNode;
  // Scholar only: supplies the grades, attendance and evaluation shown in the Details drawer.
  getScholarDetails?: (contract: ScholarshipContract) => { record: ScholarRecord | null; evaluation: ScholarEvaluation | null };
}

export function ScholarshipContractsPanel({
  role,
  scholars = [],
  embedded = false,
  term,
  showEvaluationActions = true,
  renderGradeStatusCell,
  renderPerformanceStatusCell,
  topContent,
  children,
  getScholarDetails,
}: ScholarshipContractsPanelProps) {
  const [contracts, setContracts] = useState<ScholarshipContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [expandedContractId, setExpandedContractId] = useState<number | null>(null);
  const [detailContractId, setDetailContractId] = useState<number | null>(null);
  const detailContract = contracts.find((contract) => contract.id === detailContractId) ?? null;
  // A promoted trainee's first contract belongs to the Trainee Promotion row; the renewal table starts with the next semester's contract.
  const renewalContracts = role === 'scholar' ? contracts.filter((contract) => !contract.from_promotion) : contracts;
  // Scholars and trainees open the scholarship form in the drawer, matching the director's Details panel.
  const isDrawerRole = role === 'scholar' || role === 'trainee';

  const requestSemester = term?.semester ?? '1st';
  const requestYear = term?.year ?? CURRENT_YEAR;
  const [selectedScholarIds, setSelectedScholarIds] = useState<string[]>([]);
  const [isRequestGradesOpen, setIsRequestGradesOpen] = useState(true);
  const [markingAllSupplied, setMarkingAllSupplied] = useState(false);

  useEffect(() => {
    setSelectedScholarIds([]);
  }, [requestSemester, requestYear]);

  const [evaluationAt, setEvaluationAt] = useState<Record<number, string>>({});
  const [rescheduleReason, setRescheduleReason] = useState<Record<number, string>>({});
  const [approverFiles, setApproverFiles] = useState<Record<number, File | null>>({});
  const [endorserFiles, setEndorserFiles] = useState<Record<number, File | null>>({});

  const loadContracts = useCallback(async () => {
    try {
      const response = await api.get<{ data: ScholarshipContract[] }>('scholarship/contracts');
      setContracts(response.data.data ?? []);
    } catch (error: any) {
      toast.error(errorMessage(error, 'Failed to load scholarship contracts.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContracts();
  }, [loadContracts]);

  const runAction = async (
    contract: ScholarshipContract,
    action: () => Promise<unknown>,
    successMessage: string,
    fallbackError: string,
  ) => {
    setBusyId(contract.id);
    try {
      await action();
      toast.success(successMessage);
      await loadContracts();
    } catch (error: any) {
      toast.error(errorMessage(error, fallbackError));
    } finally {
      setBusyId(null);
    }
  };

  const requestGrades = async () => {
    if (selectedScholarIds.length === 0) {
      toast.error('Select at least one scholar.');
      return;
    }
    setBusyId(-1);
    try {
      const response = await api.post<any>('scholarship/contracts', {
        scholar_ids: selectedScholarIds.map((id) => Number(id)),
        semester: requestSemester,
        year: requestYear,
      });
      const created = Number(response.data?.created ?? 0);
      const skipped = Number(response.data?.skipped?.length ?? 0);
      toast.success(created > 0
        ? `Grade request sent to SSFGO for ${created} scholar(s).${skipped ? ` ${skipped} already requested.` : ''}`
        : 'These scholars already have a grade request for this term.');
      setSelectedScholarIds([]);
      await loadContracts();
    } catch (error: any) {
      toast.error(errorMessage(error, 'Failed to request grades.'));
    } finally {
      setBusyId(null);
    }
  };

  // A scholar with any contract for the term (waiting, supplied, or done) cannot be requested again until the next term.
  const suppliedScholarIds = new Set(
    contracts
      .filter((contract) => contract.semester === requestSemester && contract.year === requestYear)
      .map((contract) => String(contract.user_id)),
  );
  const requestableScholars = scholars.filter((scholar) => !suppliedScholarIds.has(String(scholar.id)));

  const toggleScholar = (id: string) => {
    setSelectedScholarIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  };

  const allRequestableSelected =
    requestableScholars.length > 0 &&
    requestableScholars.every((scholar) => selectedScholarIds.includes(String(scholar.id)));

  const toggleSelectAll = () => {
    setSelectedScholarIds(allRequestableSelected ? [] : requestableScholars.map((scholar) => String(scholar.id)));
  };

  const isWaitingForSupply = (contract: ScholarshipContract) =>
    contract.status === 'grades_requested' && contract.has_grades !== false;

  const markAllSupplied = async () => {
    const waiting = contracts.filter(isWaitingForSupply);
    if (waiting.length === 0) {
      toast.error('No scholars with submitted grades are waiting to be marked.');
      return;
    }
    setMarkingAllSupplied(true);
    const failed: string[] = [];
    for (const contract of waiting) {
      try {
        await api.patch(`scholarship/contracts/${contract.id}/supplied`, {});
      } catch {
        failed.push(contract.user?.name ?? `#${contract.id}`);
      }
    }
    const marked = waiting.length - failed.length;
    if (marked > 0) {
      toast.success(`${marked} scholar(s) marked as supplied. Eligibility was checked.`);
    }
    if (failed.length > 0) {
      toast.error(`Not marked (grades missing or invalid): ${failed.join(', ')}.`);
    }
    await loadContracts();
    setMarkingAllSupplied(false);
  };

  const scheduleEvaluation = (contract: ScholarshipContract) => {
    const value = evaluationAt[contract.id];
    if (!value) {
      toast.error('Pick the evaluation date and time.');
      return;
    }
    const reason = (rescheduleReason[contract.id] ?? '').trim();
    if (contract.status === 'evaluation_scheduled' && !evaluationSlotStarted(contract) && !reason) {
      toast.error('Give a reason for rescheduling this evaluation.');
      return;
    }
    runAction(
      contract,
      () => api.patch(`scholarship/contracts/${contract.id}/schedule`, {
        evaluation_at: value,
        ...(reason ? { reschedule_reason: reason } : {}),
      }),
      'Evaluation scheduled. The scholar has been notified.',
      'Failed to schedule the evaluation.',
    );
  };

  const evaluationSlotStarted = (contract: ScholarshipContract) =>
    contract.evaluation_scheduled_at != null &&
    new Date(contract.evaluation_scheduled_at.replace(' ', 'T')).getTime() <= Date.now();

  const recordResult = (contract: ScholarshipContract) =>
    runAction(
      contract,
      () => api.patch(`scholarship/contracts/${contract.id}/evaluate`, { evaluation_notes: null }),
      'Result recorded. The scholar can now sign the evaluated form.',
      'Failed to record the result.',
    );

  const renderRoleActions = (contract: ScholarshipContract) => {
    const busy = busyId === contract.id;
    const status = contract.status;

    if (role === 'ssfgo') {
      if (status === 'grades_requested' && contract.has_grades !== false) {
        return (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => runAction(
              contract,
              () => api.patch(`scholarship/contracts/${contract.id}/supplied`, {}),
              'Grades marked as supplied. Eligibility was checked.',
              'Failed to mark grades as supplied.',
            )}
          >
            Mark as Supplied
          </Button>
        );
      }
      if (status === 'pending_ssfgo_approval') {
        const approverFile = approverFiles[contract.id] ?? null;
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="file"
              accept="image/png,image/jpeg"
              aria-label="Upload SSFGO approver e-signature"
              className="max-w-xs"
              onChange={(event) => setApproverFiles((current) => ({ ...current, [contract.id]: event.target.files?.[0] ?? null }))}
            />
            <Button
              size="sm"
              disabled={busy || !approverFile}
              onClick={() => {
                const formData = new FormData();
                formData.append('signature', approverFile as File);
                void runAction(
                  contract,
                  () => api.post(`scholarship/contracts/${contract.id}/approve`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
                  'Scholarship form approved. The scholar can now view it.',
                  'Failed to approve the scholarship form.',
                ).then(() => setApproverFiles((current) => ({ ...current, [contract.id]: null })));
              }}
            >
              Final Approve (SSFGO)
            </Button>
          </div>
        );
      }
    }

    if (role === 'cultural_arts_head' && status === 'pending_cultural_endorsement') {
      const endorserFile = endorserFiles[contract.id] ?? null;
      return (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="file"
            accept="image/png,image/jpeg"
            aria-label="Upload Cultural Arts Head e-signature"
            className="max-w-xs"
            onChange={(event) => setEndorserFiles((current) => ({ ...current, [contract.id]: event.target.files?.[0] ?? null }))}
          />
          <Button
            size="sm"
            disabled={busy || !endorserFile}
            onClick={() => {
              const formData = new FormData();
              formData.append('signature', endorserFile as File);
              void runAction(
                contract,
                () => api.post(`scholarship/contracts/${contract.id}/endorse`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
                'Scholarship form endorsed. It now goes to SSFGO.',
                'Failed to endorse the scholarship form.',
              ).then(() => setEndorserFiles((current) => ({ ...current, [contract.id]: null })));
            }}
          >
            Endorse
          </Button>
        </div>
      );
    }

    if (role === 'director' && showEvaluationActions) {
      if (status === 'ready_for_evaluation' || status === 'evaluation_scheduled') {
        return (
          <div className="flex flex-wrap items-end gap-2">
            {status === 'evaluation_scheduled' && evaluationSlotStarted(contract) && (
              <Button size="sm" disabled={busy} onClick={() => void recordResult(contract)}>
                Record result
              </Button>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1" htmlFor={`eval-at-${contract.id}`}>
                Evaluation date and time
              </label>
              <Input
                id={`eval-at-${contract.id}`}
                type="datetime-local"
                value={evaluationAt[contract.id] ?? ''}
                onChange={(event) => setEvaluationAt((current) => ({ ...current, [contract.id]: event.target.value }))}
                className="w-56"
              />
            </div>
            {status === 'evaluation_scheduled' && !evaluationSlotStarted(contract) && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1" htmlFor={`reschedule-reason-${contract.id}`}>
                  Reason for rescheduling
                </label>
                <Input
                  id={`reschedule-reason-${contract.id}`}
                  type="text"
                  maxLength={1000}
                  value={rescheduleReason[contract.id] ?? ''}
                  onChange={(event) => setRescheduleReason((current) => ({ ...current, [contract.id]: event.target.value }))}
                  className="w-64"
                />
              </div>
            )}
            <Button size="sm" disabled={busy} onClick={() => scheduleEvaluation(contract)}>
              {status === 'evaluation_scheduled' ? 'Reschedule' : 'Schedule Evaluation'}
            </Button>
          </div>
        );
      }
      if (status === 'evaluated') {
        return (
          <p className="text-xs text-slate-600">
            The form is evaluated. The scholar signs it first, then the director signs.
          </p>
        );
      }
    }

    // A promoted trainee's first contract has no acknowledgement step; the next semester's renewal contract does.
    if (role === 'scholar' && status === 'completed' && !contract.from_promotion) {
      return (
        <div className="flex flex-wrap items-center gap-2">
          {contract.acknowledged_at ? (
            <span className="text-xs text-slate-600">Acknowledged</span>
          ) : (
            <Button
              size="sm"
              disabled={busyId === contract.id}
              onClick={() => runAction(
                contract,
                () => api.post(`scholarship/contracts/${contract.id}/acknowledge`),
                'Thank you. The scholarship form is acknowledged.',
                'Failed to acknowledge the form.',
              )}
            >
              Acknowledge approved form
            </Button>
          )}
        </div>
      );
    }

    return null;
  };

  const Frame = embedded ? 'section' : Card;

  return (
    <Frame className={embedded ? 'space-y-4' : 'border-[#E2E8F0] shadow-sm'}>
      {!embedded && (
        <CardHeader>
          <CardTitle className="text-black font-bold flex items-center">
            <FileText className="w-5 h-5 mr-2" aria-hidden="true" />
            Scholarship Evaluation and Contract
          </CardTitle>
          <CardDescription>
            {role === 'scholar' && 'Sign your scholarship form after the evaluation, then track its approval.'}
            {role === 'trainee' && 'Sign your scholarship contract after the final evaluation, then track its approval.'}
            {role === 'director' && 'Request grades, schedule evaluations, and record the % of scholarship awarded.'}
            {role === 'ssfgo' && 'Mark grades as supplied, check eligibility, and give final approval.'}
            {role === 'cultural_arts_head' && 'Endorse evaluated scholarship forms.'}
          </CardDescription>
        </CardHeader>
      )}
      <CardContent className="space-y-4">
        {topContent}
        {role === 'director' && (
          <div className="rounded-lg border border-slate-200 bg-slate-50">
            <button
              type="button"
              aria-expanded={isRequestGradesOpen}
              onClick={() => setIsRequestGradesOpen((open) => !open)}
              className="flex w-full items-center justify-between gap-2 p-4 text-left"
            >
              <span className="text-sm font-semibold text-slate-800">
                Request grades from SSFGO
                <span className="ml-2 text-xs font-normal text-slate-500">
                  ({requestableScholars.length} available)
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${isRequestGradesOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {isRequestGradesOpen && (
              <div className="space-y-3 border-t border-slate-200 p-4">
                <fieldset className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <legend className="text-xs font-semibold text-slate-600">Scholars in your talent group</legend>
                    {requestableScholars.length > 0 && (
                      <label className="flex! mb-0! cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          className="m-0! h-4! w-4! shrink-0 p-0! border-0! rounded-none!"
                          checked={allRequestableSelected}
                          onChange={toggleSelectAll}
                        />
                        Select all
                      </label>
                    )}
                  </div>
                  {scholars.length === 0 && <p className="text-sm text-slate-500">No scholars in your talent group.</p>}
                  {scholars.length > 0 && requestableScholars.length === 0 && (
                    <p className="text-sm text-slate-500">All scholars in your talent group already have grades supplied for this term.</p>
                  )}
                  <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                    {requestableScholars.map((scholar) => {
                      const id = String(scholar.id);
                      return (
                        <label key={id} className="flex! mb-0! cursor-pointer items-center gap-2 py-0.5 text-sm leading-5 text-slate-800">
                          <input
                            type="checkbox"
                            className="m-0! h-4! w-4! shrink-0 p-0! border-0! rounded-none!"
                            checked={selectedScholarIds.includes(id)}
                            onChange={() => toggleScholar(id)}
                          />
                          <span>{scholar.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <Button size="sm" disabled={busyId === -1} onClick={requestGrades}>
                  Request Grades ({selectedScholarIds.length} selected)
                </Button>
              </div>
            )}
          </div>
        )}

        {loading && <p className="text-sm text-slate-500">Loading contracts…</p>}
        {!loading && renewalContracts.length === 0 && contracts.length === 0 && (
          <p className="text-sm text-slate-500">No scholarship contracts yet.</p>
        )}

        {role === 'ssfgo' && contracts.length > 0 && (
          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => void markAllSupplied()}
              disabled={markingAllSupplied || !contracts.some(isWaitingForSupply)}
            >
              {markingAllSupplied ? 'Marking...' : 'Mark all as supplied'}
            </Button>
          </div>
        )}

        {renewalContracts.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Scholar</th>
                  <th className="px-3 py-2 font-medium">Term</th>
                  {!renderPerformanceStatusCell && <th className="px-3 py-2 font-medium">Status</th>}
                  {renderGradeStatusCell && <th className="px-3 py-2 font-medium">Grade Status</th>}
                  {renderPerformanceStatusCell && <th className="px-3 py-2 font-medium">Performance Status</th>}
                  {renderPerformanceStatusCell && <th className="px-3 py-2 font-medium">Status</th>}
                  <th className="px-3 py-2 font-medium">% Scholarship</th>
                  <th className="px-3 py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {renewalContracts.map((contract) => {
                  const isExpanded = expandedContractId === contract.id;
                  return (
                    <Fragment key={contract.id}>
                      <tr className="align-middle">
                        <td className="px-3 py-1.5">
                          <span className="block font-medium text-slate-900">{contract.user?.name ?? 'Scholar'}</span>
                          {contract.user?.student_id ? <span className="block text-xs text-slate-500">{contract.user.student_id}</span> : null}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600">{contract.semester} · {contract.year}</td>
                        {!renderPerformanceStatusCell && (
                          <td className="px-3 py-1.5">
                            <span className="text-xs text-slate-700">{contractStatusLabel(contract)}</span>
                          </td>
                        )}
                        {renderGradeStatusCell && <td className="px-3 py-1.5">{renderGradeStatusCell(contract)}</td>}
                        {renderPerformanceStatusCell && <td className="px-3 py-1.5">{renderPerformanceStatusCell(contract)}</td>}
                        {renderPerformanceStatusCell && (
                          <td className="px-3 py-1.5">
                            <span className="text-xs text-slate-700">{contractStatusLabel(contract)}</span>
                          </td>
                        )}
                        <td className="px-3 py-1.5 text-slate-700">
                          {contract.scholarship_percentage !== null ? `${contract.scholarship_percentage}%` : '—'}
                        </td>
                        <td className="px-3 py-1.5">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {renderRoleActions(contract)}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => (isDrawerRole
                                ? setDetailContractId(contract.id)
                                : setExpandedContractId(isExpanded ? null : contract.id))}
                              aria-expanded={isDrawerRole ? undefined : isExpanded}
                            >
                              {isExpanded ? 'Hide' : 'Details'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={renderGradeStatusCell ? 7 : 5} className="bg-slate-50 px-3 py-3 space-y-3">
                            {contract.eligibility_reason && (
                              <p className="text-sm text-slate-700">
                                <span className="font-semibold">Eligibility:</span> {contract.eligibility_reason}
                              </p>
                            )}
                            {contract.scholarship_percentage !== null && contract.evaluation_notes && (
                              <p className="text-sm text-slate-600">{contract.evaluation_notes}</p>
                            )}
                            {!isDrawerRole && contract.status !== 'grades_requested' && contract.status !== 'not_eligible' && (
                              <ScholarshipContractDocument contract={contract} role="director" readOnly onChanged={() => void loadContracts()} />
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {detailContract && isDrawerRole && (
          <ScholarContractDetailDrawer
            contract={detailContract}
            role={role === 'trainee' ? 'trainee' : 'scholar'}
            record={getScholarDetails?.(detailContract).record ?? null}
            evaluation={getScholarDetails?.(detailContract).evaluation ?? null}
            onChanged={() => void loadContracts()}
            onClose={() => setDetailContractId(null)}
          />
        )}
        {children}
      </CardContent>
    </Frame>
  );
}
