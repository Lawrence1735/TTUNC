export const SLOT_MINUTES = 15;

// 08:00 to 20:45 in 15-minute steps.
export const TIME_SLOTS = Array.from({ length: (20 * 60 + 45 - 8 * 60) / SLOT_MINUTES + 1 }, (_, index) => {
  const total = 8 * 60 + index * SLOT_MINUTES;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
});

export interface ScheduleBooking {
  start: string;
  type: string;
  name: string;
}

// Local calendar date as YYYY-MM-DD, matching the value of a date input.
export function getTodayDateKey(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// A booking blocks any slot that starts less than one slot away from it.
export function isSlotTaken(bookings: ScheduleBooking[], time: string): boolean {
  const minutes = toMinutes(time);
  return bookings.some((booking) => Math.abs(toMinutes(booking.start) - minutes) < SLOT_MINUTES);
}

// Only today can have passed slots. A slot is past once its start time is no longer after the current time.
export function isPastSlot(date: string, time: string): boolean {
  const now = new Date();
  const today = getTodayDateKey();
  if (date === '' || date > today) return false;
  if (date < today) return true;
  return toMinutes(time) <= now.getHours() * 60 + now.getMinutes();
}

export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function formatSlotLabel(time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

// Splits an ISO timestamp into local date (YYYY-MM-DD) and time (HH:mm) for the schedule inputs.
export function toLocalDateTimeParts(iso: string): { date: string; time: string } | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}
