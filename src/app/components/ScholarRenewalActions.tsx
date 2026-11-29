import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import type { ScholarshipContract } from './ScholarshipContractsPanel';
import {
  TIME_SLOTS,
  type ScheduleBooking,
  formatSlotLabel,
  getTodayDateKey,
  isPastSlot,
  isSlotTaken,
  toLocalDateTimeParts,
} from '../utils/evaluationSlots';

const SUBMITTED_STATUSES = ['pending_cultural_endorsement', 'pending_ssfgo_approval', 'completed'];
export const SCHEDULABLE_STATUSES = ['ready_for_evaluation', 'evaluation_scheduled'];

// Loads the scholar's latest renewal contract and the cancel action shared by the body and footer.
export function useScholarRenewalContract(scholarId?: string | number) {
  const [contract, setContract] = useState<ScholarshipContract | null>(null);
  const [busy, setBusy] = useState(false);

  const loadContract = useCallback(async () => {
    if (scholarId === undefined) {
      setContract(null);
      return;
    }
    try {
      const response = await api.get<{ data: ScholarshipContract[] }>('scholarship/contracts');
      const matches = (response.data.data ?? []).filter((item) => String(item.user_id) === String(scholarId));
      setContract(matches.length ? matches.reduce((latest, item) => (item.id > latest.id ? item : latest)) : null);
    } catch {
      toast.error('Failed to load the renewal contract.');
    }
  }, [scholarId]);

  useEffect(() => {
    void loadContract();
  }, [loadContract]);

  const cancelSchedule = async () => {
    if (!contract) return;
    setBusy(true);
    try {
      await api.patch(`scholarship/contracts/${contract.id}/cancel-schedule`);
      toast.success('Evaluation cancelled.');
      await loadContract();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? 'Failed to cancel the evaluation.');
    } finally {
      setBusy(false);
    }
  };

  return { contract, busy, loadContract, cancelSchedule };
}

export type ScholarRenewal = ReturnType<typeof useScholarRenewalContract>;

interface ScholarRenewalFooterProps {
  renewal: ScholarRenewal;
}

// Sticky dialog footer. Only cancels an existing schedule; scheduling and evaluating are not started here.
export function ScholarRenewalFooter({ renewal }: ScholarRenewalFooterProps) {
  const { contract, busy, cancelSchedule } = renewal;

  if (!contract) return null;

  const isScheduled = contract.status === 'evaluation_scheduled';
  const isSubmitted = SUBMITTED_STATUSES.includes(contract.status);

  if (!isScheduled && !isSubmitted) return null;

  return (
    <div className="sticky bottom-0 z-10 flex flex-col gap-3 border-t border-[#E0E0E0] bg-white px-4 py-3 shrink-0 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      {isSubmitted && (
        <p className="text-xs text-[#6c757d]">The single renewal evaluation has already been submitted.</p>
      )}
      {isScheduled && (
        <div className="flex flex-wrap justify-end gap-2 sm:ml-auto">
          <Button variant="destructive" disabled={busy} onClick={() => void cancelSchedule()}>
            Cancel Evaluation
          </Button>
        </div>
      )}
    </div>
  );
}

interface ScholarRenewalScheduleDialogProps {
  contract: ScholarshipContract | null;
  // Used when the scholar has no contract yet; the contract is created when the evaluation is scheduled.
  scholarTarget?: { userId: number; semester: string; year: number } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

// Date, time, and venue for the renewal evaluation. Saving notifies the scholar.
export function ScholarRenewalScheduleDialog({ contract, scholarTarget, open, onOpenChange, onSaved }: ScholarRenewalScheduleDialogProps) {
  const [draftDate, setDraftDate] = useState('');
  const [draftTime, setDraftTime] = useState('');
  const [draftVenue, setDraftVenue] = useState('');
  const [bookings, setBookings] = useState<ScheduleBooking[]>([]);
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [saving, setSaving] = useState(false);

  const scholarUserId = contract?.user_id ?? scholarTarget?.userId;

  useEffect(() => {
    if (!open) return;
    const parts = contract?.evaluation_scheduled_at ? toLocalDateTimeParts(contract.evaluation_scheduled_at) : null;
    setDraftDate(parts?.date ?? '');
    setDraftTime(parts?.time ?? '');
    setDraftVenue(contract?.evaluation_venue ?? '');
    setRescheduleReason('');
  }, [open, contract]);

  useEffect(() => {
    if (!open || !draftDate) {
      setBookings([]);
      return;
    }
    let cancelled = false;
    api
      .get<{ data: ScheduleBooking[] }>('scholarship/contracts/booked-slots', {
        params: { date: draftDate, user_id: scholarUserId, venue: draftVenue.trim() || undefined },
      })
      .then((response) => {
        if (!cancelled) setBookings(response.data.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setBookings([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, draftDate, draftVenue, scholarUserId]);

  if (!contract && !scholarTarget) return null;

  const isScheduled = contract?.status === 'evaluation_scheduled';
  const slotTaken = draftTime !== '' && isSlotTaken(bookings, draftTime);
  const slotInPast = draftTime !== '' && isPastSlot(draftDate, draftTime);

  const submit = async () => {
    const evaluationAt = draftDate && draftTime ? `${draftDate}T${draftTime}` : '';
    if (!evaluationAt || !draftVenue.trim()) {
      toast.error('Pick the date, time, and venue.');
      return;
    }
    if (isScheduled && !rescheduleReason.trim()) {
      toast.error('Add a reason for rescheduling.');
      return;
    }
    if (draftDate < getTodayDateKey()) {
      toast.error('That date has already passed. Pick today or a later date.');
      return;
    }
    if (slotTaken) {
      toast.error('That time slot is already taken.');
      return;
    }
    if (slotInPast) {
      toast.error('That time has already passed. Pick a later slot.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        evaluation_at: evaluationAt,
        evaluation_venue: draftVenue.trim(),
        ...(isScheduled ? { reschedule_reason: rescheduleReason.trim() } : {}),
      };
      if (contract) {
        await api.patch(`scholarship/contracts/${contract.id}/schedule`, payload);
      } else if (scholarTarget) {
        await api.post('scholarship/contracts/schedule-scholar', {
          user_id: scholarTarget.userId,
          semester: scholarTarget.semester,
          year: scholarTarget.year,
          ...payload,
        });
      }
      toast.success('Evaluation scheduled. The scholar has been notified.');
      onOpenChange(false);
      onSaved();
    } catch (error: any) {
      if (error?.response?.status === 409) {
        toast.info(error.response.data?.message ?? 'Grades have been requested from SSFGO.');
        onOpenChange(false);
        onSaved();
      } else {
        toast.error(error?.response?.data?.message ?? 'Failed to schedule the evaluation.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[#7A1E1E]">
            {isScheduled ? 'Reschedule Evaluation' : 'Schedule Evaluation'}
          </DialogTitle>
          <DialogDescription>Set when and where the renewal evaluation happens.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium" htmlFor="renewal-evaluation-date">Date</label>
              <Input
                id="renewal-evaluation-date"
                type="date"
                min={getTodayDateKey()}
                value={draftDate}
                disabled={saving}
                onChange={(event) => setDraftDate(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium" htmlFor="renewal-evaluation-time">Time (15 min slots)</label>
              <select
                id="renewal-evaluation-time"
                value={draftTime}
                disabled={saving || !draftDate}
                onChange={(event) => setDraftTime(event.target.value)}
                className="h-11 w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2 text-base outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
              >
                <option value="">Select time</option>
                {[...TIME_SLOTS]
                  .map((time) => ({ time, unavailable: isSlotTaken(bookings, time) || isPastSlot(draftDate, time) }))
                  .sort((a, b) => Number(a.unavailable) - Number(b.unavailable))
                  .map(({ time, unavailable }) => {
                    const taken = isSlotTaken(bookings, time);
                    return (
                      <option key={time} value={time} disabled={unavailable}>
                        {formatSlotLabel(time)}{!unavailable ? '' : taken ? ' (taken)' : ''}
                      </option>
                    );
                  })}
              </select>
            </div>
          </div>
          {slotTaken && <p className="text-xs text-red-600">This slot overlaps another evaluation. Pick a different time.</p>}
          {draftDate && (
            <div className="rounded-md border border-[#E0E0E0] p-2 text-xs">
              <p className="mb-1 font-medium">Booked on {draftDate}</p>
              {bookings.length === 0 ? (
                <p className="text-[#6c757d]">No evaluations booked yet.</p>
              ) : (
                <ul className="space-y-1">
                  {bookings.map((booking, index) => (
                    <li key={`${booking.start}-${index}`}>
                      {formatSlotLabel(booking.start)} · {booking.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="space-y-1">
            <label className="text-xs font-medium" htmlFor="renewal-evaluation-venue">Venue</label>
            <Input
              id="renewal-evaluation-venue"
              type="text"
              placeholder="e.g. Music Hall"
              maxLength={255}
              value={draftVenue}
              disabled={saving}
              onChange={(event) => setDraftVenue(event.target.value)}
            />
          </div>
          {isScheduled && (
            <div className="space-y-1">
              <label className="text-xs font-medium" htmlFor="renewal-reschedule-reason">
                Reason for rescheduling <span className="text-red-600">*</span>
              </label>
              <Textarea
                id="renewal-reschedule-reason"
                placeholder="Explain why the evaluation needs to be moved"
                maxLength={1000}
                rows={3}
                value={rescheduleReason}
                disabled={saving}
                onChange={(event) => setRescheduleReason(event.target.value)}
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            disabled={saving || !draftDate || !draftTime || slotTaken || slotInPast || !draftVenue.trim() || (isScheduled && !rescheduleReason.trim())}
            onClick={() => void submit()}
            className="bg-[#7A1E1E] hover:bg-[#6A1919]"
          >
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


