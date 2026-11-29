<?php

namespace App\Services;

use App\Models\AcademicRecord;
use App\Models\Trainee;
use App\Models\User;

final class ScholarshipRenewalEligibility
{
    public const PASSING_SCORE = 75;

    /** @return array{status: string, reason: string} */
    public static function assessForRecord(?AcademicRecord $record): array
    {
        if ($record === null) {
            return self::assess(null);
        }

        return self::assess($record, ScholarshipRenewalAttendance::summarize(
            (int) $record->user_id,
            (string) $record->semester,
            (int) $record->year,
        ));
    }

    public static function scholarshipPercentageForScore(int $score): int
    {
        if ($score < self::PASSING_SCORE) {
            return 0;
        }

        return $score >= 85 ? 100 : 50;
    }

    /** Inactive and graduated accounts cannot get a contract or be evaluated for renewal or final evaluation. */
    public static function accountBlockReason(?User $user, ?Trainee $trainee = null): ?string
    {
        if ($user !== null && in_array((string) $user->member_status, ['inactive', 'graduated'], true)) {
            return 'Inactive or graduated accounts are not eligible for evaluation.';
        }

        if ($trainee !== null && (string) $trainee->current_status === 'inactive') {
            return 'Inactive trainees are not eligible for final evaluation.';
        }

        return null;
    }

    /**
     * Pending scholars (grades or attendance not final yet) and scholars who failed both grades and
     * performance cannot be evaluated. Scholars who fail only one part can still be evaluated.
     */
    /**
     * Uploaded grades that are final are enough to schedule; attendance may still be pending.
     * Missing or waiting grades, or a known attendance rate that fails together with failing grades, block.
     */
    public static function schedulingBlockReason(?AcademicRecord $record): ?string
    {
        if ($record === null) {
            return 'Scheduling is blocked until SSFGO uploads the scholar\'s grades for this term.';
        }

        $gradeStatus = self::assess($record)['status'];
        if (in_array($gradeStatus, ['missing', 'waiting'], true)) {
            return 'Scheduling is blocked until all of the scholar\'s grades are final.';
        }

        $attendance = ScholarshipRenewalAttendance::summarize(
            (int) $record->user_id,
            (string) $record->semester,
            (int) $record->year,
        );
        $rate = $attendance['rate'];

        if ($gradeStatus === 'not_eligible' && $rate !== null && $rate < ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT) {
            return 'Evaluation is blocked because the scholar failed both grades and performance.';
        }

        return null;
    }

    public static function evaluationBlockReason(?AcademicRecord $record): ?string
    {
        if ($record === null) {
            return 'Evaluation is blocked until the official grades and event attendance are recorded.';
        }

        $gradeStatus = self::assess($record)['status'];
        $attendance = ScholarshipRenewalAttendance::summarize(
            (int) $record->user_id,
            (string) $record->semester,
            (int) $record->year,
        );
        $rate = $attendance['rate'];

        if (in_array($gradeStatus, ['missing', 'waiting'], true) || $rate === null) {
            return 'Evaluation is blocked until the grades and event attendance are both recorded and final.';
        }

        $gradeFailed = $gradeStatus === 'not_eligible';
        $performanceFailed = $rate < ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT;

        if ($gradeFailed && $performanceFailed) {
            return 'Evaluation is blocked because the scholar failed both grades and performance.';
        }

        return null;
    }

    /**
     * @param array{counted: int, attended: int, rate: ?float}|null $attendance Null skips the attendance rule.
     * @return array{status: string, reason: string}
     */
    public static function assess(?AcademicRecord $record, ?array $attendance = null): array
    {
        if ($record === null) {
            return [
                'status' => 'missing',
                'reason' => 'Waiting for official grades (SSFGO).',
            ];
        }

        $grades = is_array($record->grades) ? array_values($record->grades) : [];
        $normalizedGrades = array_map(
            static fn ($grade): string => is_scalar($grade) ? strtoupper(trim((string) $grade)) : '',
            $grades,
        );

        if (in_array('D', $normalizedGrades, true)) {
            return [
                'status' => 'not_eligible',
                'reason' => 'A course is marked D (Dropped).',
            ];
        }

        if (in_array('IP', $normalizedGrades, true)) {
            return [
                'status' => 'waiting',
                'reason' => 'At least one course is still in progress.',
            ];
        }

        if ($record->gpa !== null) {
            if ((float) $record->gpa < 1.0 || (float) $record->gpa > 5.0) {
                return [
                    'status' => 'waiting',
                    'reason' => 'Term GWA must be within the 1.0–5.0 grading scale.',
                ];
            }

            if ((float) $record->gpa > 3.0) {
                return [
                    'status' => 'not_eligible',
                    'reason' => sprintf('Term GWA %s is over 3.0, which is below the passing grade.', number_format((float) $record->gpa, 2)),
                ];
            }
        }

        $numericGrades = array_values(array_filter(
            $grades,
            static fn ($grade): bool => is_numeric($grade),
        ));

        if (count($numericGrades) !== count($grades)) {
            return [
                'status' => 'waiting',
                'reason' => 'Waiting for all subject grades to be finalized.',
            ];
        }

        if (array_filter($numericGrades, static fn ($grade): bool => (float) $grade < 1.0 || (float) $grade > 5.0) !== []) {
            return [
                'status' => 'waiting',
                'reason' => 'Subject grades must be within the 1.0–5.0 grading scale.',
            ];
        }

        $failingSubjects = [];
        foreach (is_array($record->grades) ? $record->grades : [] as $subject => $grade) {
            if (is_numeric($grade) && (float) $grade > 3.0) {
                $failingSubjects[] = sprintf('%s (%s)', $subject, number_format((float) $grade, 2));
            }
        }

        if ($failingSubjects !== []) {
            return [
                'status' => 'not_eligible',
                'reason' => sprintf(
                    '%s %s, which is over 3.0 and below the passing grade.',
                    count($failingSubjects) === 1 ? 'Failed subject:' : 'Failed subjects:',
                    implode(', ', $failingSubjects),
                ),
            ];
        }

        if ($record->gpa === null || $grades === []) {
            return [
                'status' => 'waiting',
                'reason' => 'Waiting for both term GWA and subject grades.',
            ];
        }

        if ($attendance !== null) {
            if (($attendance['counted'] ?? 0) === 0 || $attendance['rate'] === null) {
                return [
                    'status' => 'waiting',
                    'reason' => 'Waiting for event attendance (rehearsals and engagements) to be recorded for this term.',
                ];
            }

            if ($attendance['rate'] < ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT) {
                return [
                    'status' => 'not_eligible',
                    'reason' => sprintf(
                        'Event attendance is %.0f%%, below the %d%% requirement.',
                        $attendance['rate'],
                        (int) ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT,
                    ),
                ];
            }
        }

        return [
            'status' => 'eligible',
            'reason' => $attendance === null
                ? 'Term GWA and all subject grades meet the 3.0 passing threshold.'
                : 'Term GWA, subject grades, and event attendance meet the renewal requirements.',
        ];
    }
}