<?php

namespace App\Services;

use App\Models\AttendanceRecord;
use App\Models\Engagement;
use App\Models\EngagementAttendance;
use App\Models\EngagementExcuse;
use App\Models\TrainingAttendanceExcuse;
use App\Models\TrainingSession;
use App\Models\Trainee;
use App\Models\User;
use Carbon\Carbon;

final class ScholarshipRenewalAttendance
{
    public const MINIMUM_ATTENDANCE_PERCENT = 75.0;

    /**
     * Scholar renewal counts engagements only; rehearsals are engagements of type "rehearsal". Training sessions are
     * trainee-only and are not counted here. Every three excused sessions count as one absence. Future dates are
     * never counted, and unmarked sessions count as absent only once their date has passed.
     * Sessions before the scholar start date (became_scholar_at, or date_joined when unset) are excluded.
     *
     * @return array{counted: int, attended: int, rate: ?float, absences: list<array{date: string, title: string, type: string}>, breakdown: array<string, array{counted: int, attended: int, rate: ?float}>}
     */
    public static function summarize(int $userId, string $semester, int $year): array
    {
        [$start, $end] = self::termWindow($semester, $year);
        $trainee = Trainee::query()->where('user_id', $userId)->first(['id', 'user_id', 'became_scholar_at', 'date_joined']);
        $officialScholarDate = $trainee?->became_scholar_at ?? $trainee?->date_joined;

        $from = $officialScholarDate !== null && Carbon::parse($officialScholarDate)->greaterThan($start)
            ? Carbon::parse($officialScholarDate)
            : $start;

        $absences = [];
        [$engagementAttended, $engagementAbsent, $engagementExcused] = self::engagementCounts(
            $userId,
            $from->toDateString(),
            $end->toDateString(),
            false,
            $absences,
        );
        [$rehearsalAttended, $rehearsalAbsent, $rehearsalExcused] = self::engagementCounts(
            $userId,
            $from->toDateString(),
            $end->toDateString(),
            true,
            $absences,
        );

        $attended = $engagementAttended + $rehearsalAttended;
        $excusedAsAbsences = intdiv($engagementExcused + $rehearsalExcused, 3);
        $counted = $attended + $engagementAbsent + $rehearsalAbsent + $excusedAsAbsences;

        usort($absences, fn (array $a, array $b): int => strcmp($a['date'], $b['date']));

        return [
            'counted' => $counted,
            'attended' => $attended,
            'rate' => $counted > 0 ? ($attended / $counted) * 100 : null,
            'absences' => $absences,
            'breakdown' => [
                'engagement' => self::breakdown($engagementAttended, $engagementAbsent, $engagementExcused),
                'rehearsal' => self::breakdown($rehearsalAttended, $rehearsalAbsent, $rehearsalExcused),
            ],
        ];
    }

    /**
     * Rehearsal attendance between two dates, capped at today. A scheduled training session with no recorded
     * attendance counts as absent unless the trainee has a pending excuse for it. No-practice sessions are excluded.
     *
     * @return array{0: int, 1: int, 2: int} [attended, absent, excused]
     */
    public static function rehearsalCounts(Trainee $trainee, string $from, string $to): array
    {
        $upper = min($to, today()->toDateString());
        $trainee->loadMissing('user');
        $group = trim((string) $trainee->user?->talent_group);

        $records = AttendanceRecord::query()
            ->where('trainee_id', $trainee->id)
            ->whereDate('session_date', '>=', $from)
            ->whereDate('session_date', '<=', $upper)
            ->get(['session_date', 'status', 'no_practice'])
            ->keyBy(fn (AttendanceRecord $record): string => $record->session_date->toDateString());

        $scheduledRows = TrainingSession::query()
            ->whereIn('talent_group', [$group, '*'])
            ->whereDate('session_date', '>=', $from)
            ->whereDate('session_date', '<=', $upper)
            ->get(['session_date', 'no_practice']);
        $noPracticeDates = array_flip($scheduledRows
            ->filter(fn (TrainingSession $session): bool => (bool) $session->no_practice)
            ->map(fn (TrainingSession $session): string => $session->session_date->toDateString())
            ->unique()
            ->values()
            ->all());
        $scheduledDates = $scheduledRows
            ->map(fn (TrainingSession $session): string => $session->session_date->toDateString())
            ->unique()
            ->values();

        $pendingExcuseDates = array_flip(TrainingAttendanceExcuse::query()
            ->where('trainee_id', $trainee->id)
            ->where('status', 'pending')
            ->whereDate('session_date', '>=', $from)
            ->whereDate('session_date', '<=', $upper)
            ->get(['session_date'])
            ->map(fn (TrainingAttendanceExcuse $excuse): string => $excuse->session_date->toDateString())
            ->all());

        $scheduledSet = array_flip($scheduledDates->all());
        $today = today()->toDateString();
        $attended = 0;
        $absent = 0;
        $excused = 0;
        foreach (array_unique([...$records->keys()->all(), ...$scheduledDates->all()]) as $date) {
            $record = $records->get($date);
            if ($record?->no_practice || isset($noPracticeDates[$date])) {
                continue;
            }
            if ($record !== null && in_array($record->status, ['present', 'excused', 'absent'], true)) {
                match ($record->status) {
                    'present' => $attended++,
                    'excused' => $excused++,
                    default => $absent++,
                };

                continue;
            }
            if (! isset($scheduledSet[$date]) || $date >= $today || isset($pendingExcuseDates[$date])) {
                continue;
            }
            $absent++;
        }

        return [$attended, $absent, $excused];
    }

    /**
     * Engagement attendance between two dates, capped at today. A scheduled occurrence the scholar's talent group
     * is invited to, with no recorded attendance, counts as absent unless the scholar has a pending excuse for it.
     * $rehearsal limits the count to rehearsal-type engagements (true), other engagements (false), or both (null).
     *
     * @return array{0: int, 1: int, 2: int} [attended, absent, excused]
     */
    public static function engagementCounts(int $userId, string $from, string $to, ?bool $rehearsal = null, ?array &$absences = null): array
    {
        $upper = min($to, today()->toDateString());
        $group = strtolower(str_replace('_', '-', trim((string) User::query()->with('talentGroup:id,slug')->whereKey($userId)->first()?->talent_group)));

        $statuses = [];
        $occurrences = [];
        $engagementIds = [];
        $attendanceRows = EngagementAttendance::query()
            ->where('user_id', $userId)
            ->whereDate('session_date', '>=', $from)
            ->whereDate('session_date', '<=', $upper)
            ->get(['engagement_id', 'session_date', 'status']);
        $types = Engagement::query()
            ->whereIn('id', $attendanceRows->pluck('engagement_id')->unique()->all())
            ->get(['id', 'type'])
            ->mapWithKeys(fn (Engagement $engagement): array => [(int) $engagement->id => $engagement->type]);
        foreach ($attendanceRows as $record) {
            if (! self::matchesRehearsalFilter($types->get((int) $record->engagement_id), $rehearsal)) {
                continue;
            }
            $date = Carbon::parse((string) $record->session_date)->toDateString();
            $key = self::occurrenceKey((int) $record->engagement_id, $date);
            $statuses[$key] = $record->status;
            $occurrences[$key] = $date;
            $engagementIds[$key] = (int) $record->engagement_id;
        }

        $scheduled = [];
        $schedules = app(ScheduleConflictService::class);
        $engagements = Engagement::query()
            ->whereIn('status', ['scheduled', 'completed'])
            ->whereDate('date', '<=', $upper)
            ->get()
            ->filter(function (Engagement $engagement) use ($group, $rehearsal): bool {
                if (! self::matchesRehearsalFilter($engagement->type, $rehearsal)) {
                    return false;
                }
                $slugs = $engagement->resolvedTalentGroupSlugs();

                return $slugs === null || $slugs === [] || ($group !== '' && in_array($group, $slugs, true));
            });
        foreach ($engagements as $engagement) {
            $dates = $schedules->recurrenceDates([
                'date' => $engagement->date->toDateString(),
                'recurrence_frequency' => $engagement->recurrence_frequency ?? 'none',
                'recurrence_days' => $engagement->recurrence_days ?? [],
                'recurrence_until' => $engagement->recurrence_until?->toDateString(),
                'recurrence_exceptions' => $engagement->recurrence_exceptions ?? [],
            ]);
            foreach ($dates as $date) {
                if ($date < $from || $date > $upper) {
                    continue;
                }
                $key = self::occurrenceKey((int) $engagement->id, $date);
                $scheduled[$key] = true;
                $occurrences[$key] = $date;
                $engagementIds[$key] = (int) $engagement->id;
            }
        }

        $pendingExcuses = [];
        foreach (EngagementExcuse::query()
            ->where('user_id', $userId)
            ->where('status', 'pending')
            ->whereDate('session_date', '>=', $from)
            ->whereDate('session_date', '<=', $upper)
            ->get(['engagement_id', 'session_date']) as $excuse) {
            $pendingExcuses[self::occurrenceKey((int) $excuse->engagement_id, Carbon::parse((string) $excuse->session_date)->toDateString())] = true;
        }

        $today = today()->toDateString();
        $attended = 0;
        $absent = 0;
        $excused = 0;
        $absentKeys = [];
        foreach ($occurrences as $key => $date) {
            if (in_array($statuses[$key] ?? null, ['present', 'excused', 'absent'], true)) {
                match ($statuses[$key]) {
                    'present' => $attended++,
                    'excused' => $excused++,
                    default => $absent++,
                };
                if ($statuses[$key] === 'absent') {
                    $absentKeys[] = $key;
                }

                continue;
            }
            if (! isset($scheduled[$key]) || $date >= $today || isset($pendingExcuses[$key])) {
                continue;
            }
            $absent++;
            $absentKeys[] = $key;
        }

        if ($absences !== null && $absentKeys !== []) {
            $engagementsById = Engagement::query()
                ->whereIn('id', array_unique(array_map(fn (string $key): int => $engagementIds[$key], $absentKeys)))
                ->get(['id', 'event_name', 'type'])
                ->keyBy(fn (Engagement $engagement): int => (int) $engagement->id);
            foreach ($absentKeys as $key) {
                $engagement = $engagementsById->get($engagementIds[$key]);
                $absences[] = [
                    'date' => $occurrences[$key],
                    'title' => (string) ($engagement?->event_name ?? 'Engagement'),
                    'type' => (string) ($engagement?->type ?? 'engagement'),
                ];
            }
        }

        return [$attended, $absent, $excused];
    }

    private static function occurrenceKey(int $engagementId, string $date): string
    {
        return $engagementId . '|' . $date;
    }

    private static function matchesRehearsalFilter(?string $type, ?bool $rehearsal): bool
    {
        return $rehearsal === null || ($type === 'rehearsal') === $rehearsal;
    }

    /** @return array{counted: int, attended: int, rate: ?float} */
    private static function breakdown(int $attended, int $absent, int $excused): array
    {
        $counted = $attended + $absent + intdiv($excused, 3);

        return [
            'counted' => $counted,
            'attended' => $attended,
            'rate' => $counted > 0 ? ($attended / $counted) * 100 : null,
        ];
    }

    /** @return array{0: Carbon, 1: Carbon} */
    private static function termWindow(string $semester, int $year): array
    {
        $months = config('semesters.semesters.' . strtolower(trim($semester)) . '.months');
        if (! is_array($months) || $months === []) {
            return [Carbon::create($year, 1, 1)->startOfDay(), Carbon::create($year, 12, 31)->endOfDay()];
        }

        return [
            Carbon::create($year, min($months), 1)->startOfDay(),
            Carbon::create($year, max($months), 1)->endOfMonth(),
        ];
    }
}
