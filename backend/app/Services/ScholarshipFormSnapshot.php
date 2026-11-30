<?php

namespace App\Services;

use App\Models\ScholarshipContract;

/**
 * The scholarship form shown on a contract. Shared by every endpoint that returns contracts so that
 * the trainee, scholar, and director see the same form.
 */
final class ScholarshipFormSnapshot
{
    /** @return array<string, string|null> */
    public function build(ScholarshipContract $contract): array
    {
        $user = $contract->user;
        $talentGroup = (string) $user->talent_group;

        return [
            'name' => (string) $user->name,
            'student_number' => $user->student_id,
            'department' => $user->department,
            'year_level' => $user->year_level,
            'mobile_phone' => $user->phone,
            'email' => $user->email,
            'scholarship' => $talentGroup !== ''
                ? ucwords(str_replace('-', ' ', $talentGroup)) . ' Scholarship'
                : 'Talent Group Scholarship',
            'semester_school_year' => $this->semesterSchoolYearLabel($contract),
        ];
    }

    /**
     * Contracts scheduled before the snapshot was stored have no form. Build it for display only so every
     * role sees the same form; it is persisted on the next write.
     * Profile fields that were blank when the snapshot was stored are filled from the current profile.
     */
    public function present(ScholarshipContract $contract): void
    {
        $formStatuses = [
            ScholarshipContract::STATUS_SCHEDULED,
            ScholarshipContract::STATUS_EVALUATED,
            ScholarshipContract::STATUS_PENDING_ENDORSEMENT,
            ScholarshipContract::STATUS_PENDING_APPROVAL,
            ScholarshipContract::STATUS_COMPLETED,
            ScholarshipContract::STATUS_LAPSED,
        ];
        if (! in_array($contract->status, $formStatuses, true)) {
            return;
        }

        $contract->loadMissing('user');
        $profile = $this->build($contract);

        if ($contract->form_snapshot === null) {
            $contract->setAttribute('form_snapshot', $profile);
            return;
        }

        $snapshot = $contract->form_snapshot;
        foreach (['department', 'year_level', 'mobile_phone', 'email'] as $key) {
            if (blank($snapshot[$key] ?? null) && filled($profile[$key] ?? null)) {
                $snapshot[$key] = $profile[$key];
            }
        }
        $contract->setAttribute('form_snapshot', $snapshot);
    }

    private function semesterSchoolYearLabel(ScholarshipContract $contract): string
    {
        $term = SemesterService::describeTerm((string) $contract->semester, (int) $contract->year);

        return $term !== null
            ? "{$term['name']}, SY {$term['academic_year']}"
            : $contract->semester . ' Semester, SY ' . $contract->year;
    }
}
