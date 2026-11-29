<?php

namespace App\Services;

use App\Models\Engagement;
use App\Models\Interview;
use App\Models\ScholarshipContract;
use App\Models\Trainee;
use Carbon\Carbon;
use Illuminate\Support\Facades\Schema;

class ScheduleConflictService
{
    /** Every booking occupies one 15-minute slot from its start time. */
    public const SLOT_MINUTES = 15;

    /**
     * @return list<string> Human-readable reasons the proposed slot is already taken.
     */
    public function conflictsFor(Carbon $start, ?string $venue, ?int $scholarUserId = null, ?int $excludeTraineeId = null): array
    {
        $messages = [];

        $engagementConflict = $this->engagementConflict([
            'date' => $start->toDateString(),
            'time' => $start->format('H:i'),
            'end_time' => $start->copy()->addMinutes(self::SLOT_MINUTES)->format('H:i'),
            'venue' => (string) $venue,
            'recurrence_frequency' => 'none',
        ], $scholarUserId !== null ? [$scholarUserId] : []);
        if ($engagementConflict !== null) {
            $messages[] = $engagementConflict;
        }

        // Two slots overlap when their starts are less than one slot apart.
        $windowStart = $start->copy()->subMinutes(self::SLOT_MINUTES);
        $windowEnd = $start->copy()->addMinutes(self::SLOT_MINUTES);

        Interview::query()
            ->whereNotNull('scheduled_at')
            ->where('scheduled_at', '>', $windowStart)
            ->where('scheduled_at', '<', $windowEnd)
            ->orderBy('scheduled_at')
            ->get()
            ->each(function (Interview $interview) use (&$messages): void {
                $messages[] = 'An interview is already scheduled at ' . $interview->scheduled_at->format('M j, Y g:i A') . '.';
            });

        foreach ($this->evaluationBookings($windowStart, $windowEnd, $scholarUserId, $excludeTraineeId, $venue) as $booking) {
            $messages[] = $booking['message'];
        }

        return array_values(array_unique($messages));
    }

    /**
     * Renewal and final evaluations that start strictly between $from and $to.
     * Scheduled renewal contracts are counted too, so a booking made from the contract is seen by the picker.
     *
     * @return list<array{start: Carbon, type: string, name: string, message: string}>
     */
    public function evaluationBookings(Carbon $from, Carbon $to, ?int $excludeUserId = null, ?int $excludeTraineeId = null, ?string $venue = null): array
    {
        $bookings = [];
        // A booking only blocks a slot at the same venue. A blank venue is treated as "any venue" so it stays conservative.
        $venueKey = $venue !== null && trim($venue) !== '' ? mb_strtolower(trim($venue)) : null;

        if (Schema::hasTable('scholarship_contracts')) {
            ScholarshipContract::query()
                ->with('user:id,name')
                ->where('status', ScholarshipContract::STATUS_SCHEDULED)
                ->where('evaluation_scheduled_at', '>', $from)
                ->where('evaluation_scheduled_at', '<', $to)
                ->when($excludeUserId !== null, fn ($query) => $query->where('user_id', '!=', $excludeUserId))
                ->when($venueKey !== null, fn ($query) => $query->whereRaw('LOWER(TRIM(evaluation_venue)) = ?', [$venueKey]))
                ->get()
                ->each(function (ScholarshipContract $contract) use (&$bookings): void {
                    $bookings[] = $this->booking($contract->evaluation_scheduled_at, 'renewal evaluation', $contract->user?->name ?: 'Another scholar');
                });
        }

        $traineeScheduleColumns = array_filter(
            [
                'renewal_evaluation_scheduled_at' => 'renewal evaluation',
                'final_evaluation_scheduled_at' => 'final evaluation',
            ],
            static fn (string $column): bool => Schema::hasColumn('trainees', $column),
            ARRAY_FILTER_USE_KEY,
        );

        foreach ($traineeScheduleColumns as $column => $label) {
            $venueColumn = str_replace('_scheduled_at', '_venue', $column);
            Trainee::query()
                ->with('user:id,name')
                ->when($excludeTraineeId !== null, fn ($query) => $query->where('id', '!=', $excludeTraineeId))
                ->when($excludeUserId !== null, fn ($query) => $query->where('user_id', '!=', $excludeUserId))
                ->when($venueKey !== null && Schema::hasColumn('trainees', $venueColumn), fn ($query) => $query->whereRaw("LOWER(TRIM({$venueColumn})) = ?", [$venueKey]))
                ->where($column, '>', $from)
                ->where($column, '<', $to)
                ->get()
                ->each(function (Trainee $trainee) use (&$bookings, $column, $label): void {
                    $bookings[] = $this->booking($trainee->{$column}, $label, $trainee->user?->name ?: 'Another trainee');
                });
        }

        usort($bookings, static fn (array $a, array $b): int => $a['start']->getTimestamp() <=> $b['start']->getTimestamp());

        return $bookings;
    }

    /** @return array{start: Carbon, type: string, name: string, message: string} */
    private function booking(Carbon $start, string $type, string $name): array
    {
        return [
            'start' => $start,
            'type' => $type,
            'name' => $name,
            'message' => "{$name} already has a {$type} at " . $start->format('M j, Y g:i A') . '.',
        ];
    }

    /**
     * Returns the first engagement that overlaps the proposed schedule for the same scholars or venue.
     */
    public function engagementConflict(array $schedule, array $assignedScholarIds, ?int $ignoreId = null): ?string
    {
        if (($schedule['status'] ?? 'scheduled') === 'cancelled') {
            return null;
        }

        if (! empty($schedule['end_time'])) {
            try {
                if (Carbon::parse((string) $schedule['end_time'])->lte(Carbon::parse((string) $schedule['time']))) {
                    return 'End time must be later than start time.';
                }
            } catch (\Throwable) {
                return 'Enter a valid start and end time.';
            }
        }

        $proposedDates = $this->recurrenceDates($schedule);
        $firstDate = $proposedDates[0] ?? null;
        $lastDate = $proposedDates[count($proposedDates) - 1] ?? null;
        if ($firstDate === null || $lastDate === null) {
            return null;
        }

        $events = Engagement::query()
            ->where('status', '!=', 'cancelled')
            ->when($ignoreId !== null, fn ($query) => $query->where('id', '!=', $ignoreId))
            ->whereDate('date', '<=', $lastDate)
            ->with('assignedScholars:id')
            ->get();

        foreach ($events as $event) {
            $eventUserIds = $event->assignedScholars->modelKeys();
            $sharesScholar = $assignedScholarIds !== [] && array_intersect($assignedScholarIds, $eventUserIds) !== [];
            $sharesVenue = mb_strtolower(trim((string) $event->venue)) === mb_strtolower(trim((string) ($schedule['venue'] ?? '')));
            if (! $sharesScholar && ! $sharesVenue) {
                continue;
            }

            $eventDates = $this->recurrenceDates($event->toArray());
            foreach ($proposedDates as $date) {
                if (! in_array($date, $eventDates, true)) {
                    continue;
                }

                try {
                    $proposedStart = Carbon::parse($date . ' ' . $schedule['time']);
                    $eventStart = Carbon::parse($date . ' ' . $event->time);
                    $proposedEnd = ! empty($schedule['end_time'])
                        ? Carbon::parse($date . ' ' . $schedule['end_time'])
                        : $proposedStart->copy()->addHour();
                    $eventEnd = ! empty($event->end_time)
                        ? Carbon::parse($date . ' ' . $event->end_time)
                        : $eventStart->copy()->addHour();
                } catch (\Throwable) {
                    continue;
                }

                if ($proposedStart->lt($eventEnd) && $eventStart->lt($proposedEnd)) {
                    return $sharesScholar
                        ? 'This scholar is already assigned to an overlapping event on ' . $date . '.'
                        : 'This venue is already booked for an overlapping event on ' . $date . '.';
                }
            }
        }

        return null;
    }

    public function recurrenceDates(array $schedule): array
    {
        $start = Carbon::parse($schedule['date'])->startOfDay();
        $frequency = (string) ($schedule['recurrence_frequency'] ?? 'none');
        $end = $frequency === 'none' || empty($schedule['recurrence_until'])
            ? $start->copy()
            : Carbon::parse($schedule['recurrence_until'])->startOfDay();

        if ($start->diffInDays($end) > 730) {
            $end = $start->copy()->addDays(730);
        }

        $days = array_map('strtolower', (array) ($schedule['recurrence_days'] ?? []));
        if ($frequency === 'weekly' && $days === []) {
            $days = [strtolower($start->format('D'))];
        }

        $exceptions = array_map(static fn ($date): string => substr((string) $date, 0, 10), (array) ($schedule['recurrence_exceptions'] ?? []));
        $dates = [];
        for ($date = $start->copy(); $date->lte($end); $date->addDay()) {
            $weekday = strtolower($date->format('D'));
            $include = match ($frequency) {
                'daily' => true,
                'weekly', 'custom' => in_array($weekday, $days, true),
                default => $date->equalTo($start),
            };

            $key = $date->toDateString();
            if ($include && ! in_array($key, $exceptions, true)) {
                $dates[] = $key;
            }
        }

        return $dates;
    }
}
