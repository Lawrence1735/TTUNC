<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Application;
use App\Models\Evaluation;
use App\Models\Scholarship;
use App\Models\ScholarshipContract;
use App\Models\Trainee;
use App\Models\User;
use Carbon\Carbon;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;

final class WorkflowTransitionService
{
    private const TRAINING_CHAPTER_COUNT = 30;
    private const MINIMUM_TRAINING_ATTENDANCE = ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT / 100;

    /**
     * Approve an application and guarantee a single trainee record per application/user.
     *
     * @return array{application: Application, user: User, trainee: Trainee}
     */
    public function approveApplicationToTrainee(
        Application $application,
        string $temporaryPassword,
        ?string $approvalNotes = null,
        bool $isProbationary = false,
    ): array {
        return DB::transaction(function () use ($application, $temporaryPassword, $approvalNotes, $isProbationary): array {
            /** @var Application $lockedApplication */
            $lockedApplication = Application::query()->whereKey($application->id)->lockForUpdate()->firstOrFail();

            // Accept legacy "scheduled" status as equivalent to "interview_scheduled".
            if (! in_array((string) $lockedApplication->status, ['pending', 'interview_scheduled', 'scheduled'], true)) {
                throw new DomainException('Only pending or scheduled applications can be approved.');
            }

            $user = User::query()
                ->where('email', (string) $lockedApplication->applicant_email)
                ->lockForUpdate()
                ->first();

            $isNewUser = $user === null;
            if ($isNewUser) {
                $user = new User();
            }

            $resolvedRole = $this->resolveRoleForTraineeTransition((string) ($user->role ?? 'student'));

            if (! $isNewUser && in_array((string) $user->member_status, ['inactive', 'deactivated'], true)) {
                throw new DomainException('This account is deactivated and cannot be re-approved into the trainee workflow.');
            }

            $profile = [
                'talent_group' => $lockedApplication->talent_group,
                'student_id' => $lockedApplication->applicant_student_id,
                'phone' => $lockedApplication->applicant_phone,
                'birthdate' => $lockedApplication->applicant_birthdate,
                'gender' => $lockedApplication->applicant_gender,
                'year_level' => $lockedApplication->applicant_year_level,
                'course' => $lockedApplication->applicant_course,
                'department' => $lockedApplication->applicant_department,
                'address' => $lockedApplication->applicant_address ?? $lockedApplication->residing_address,
                'residing_address' => $lockedApplication->residing_address,
                'emergency_contact_name' => $lockedApplication->guardian_name,
                'emergency_contact_relationship' => $lockedApplication->guardian_relationship,
                'emergency_contact_mobile' => $lockedApplication->guardian_phone,
            ];

            if ($isNewUser) {
                $user->forceFill([
                    'name' => $lockedApplication->applicant_name,
                    'email' => $lockedApplication->applicant_email,
                    'password' => Hash::make($temporaryPassword),
                    'role' => $resolvedRole,
                ] + array_filter($profile, static fn ($value): bool => $value !== null && $value !== ''))->save();
            } else {
                // Existing accounts keep their password and any profile data already on file.
                $fillable = array_filter(
                    $profile,
                    static fn ($value, string $key): bool => $value !== null && $value !== ''
                        && in_array($user->getAttribute($key), [null, ''], true),
                    ARRAY_FILTER_USE_BOTH,
                );
                $user->forceFill(['role' => $resolvedRole] + $fillable)->save();
            }

            $lockedApplication->user_id = $user->id;
            $lockedApplication->status = 'approved';
            $lockedApplication->approval_notes = $approvalNotes;
            $lockedApplication->save();

            $traineeForApplication = Trainee::query()
                ->where('application_id', (int) $lockedApplication->id)
                ->lockForUpdate()
                ->first();

            if ($traineeForApplication !== null && (int) $traineeForApplication->user_id !== (int) $user->id) {
                throw new DomainException('Application is already linked to a different trainee record.');
            }

            $trainee = Trainee::query()
                ->where('user_id', (int) $user->id)
                ->lockForUpdate()
                ->first();

            if ($trainee !== null) {
                if ($trainee->application_id !== null && (int) $trainee->application_id !== (int) $lockedApplication->id) {
                    throw new DomainException('User is already linked to a different application as trainee.');
                }

                $trainee->forceFill([
                    'application_id' => (int) $lockedApplication->id,
                    'status' => $trainee->status ?: 'active',
                    'current_status' => $trainee->current_status ?: 'active',
                    'total_expected_sessions' => $trainee->total_expected_sessions ?: 30,
                    'date_joined' => $trainee->date_joined ?: now()->toDateString(),
                    'is_probationary' => $isProbationary,
                ])->save();
            } else {
                $trainee = Trainee::query()->create([
                    'user_id' => (int) $user->id,
                    'application_id' => (int) $lockedApplication->id,
                    'completion_rate' => 0,
                    'status' => 'active',
                    'current_status' => 'active',
                    'instrument' => null,
                    'voice' => null,
                    'total_expected_sessions' => 30,
                    'date_joined' => now()->toDateString(),
                    'is_probationary' => $isProbationary,
                ]);
            }

            return [
                'application' => $lockedApplication->fresh() ?? $lockedApplication,
                'user' => $user->fresh() ?? $user,
                'trainee' => $trainee->fresh() ?? $trainee,
            ];
        });
    }

    /**
     * Promote trainee to scholar using a passing final evaluation gate.
     *
     * @return array{trainee: Trainee, user: User, evaluation: Evaluation, scholarship: Scholarship}
     */
    public function promoteTraineeToScholar(Trainee $trainee): array
    {
        return DB::transaction(function () use ($trainee): array {
            /** @var Trainee $lockedTrainee */
            $lockedTrainee = Trainee::query()
                ->with('user')
                ->whereKey($trainee->id)
                ->lockForUpdate()
                ->firstOrFail();

            $user = $lockedTrainee->user;
            if ($user === null) {
                throw new DomainException('Trainee user record not found.');
            }

            $evaluation = Evaluation::query()
                ->where('trainee_id', (int) $lockedTrainee->id)
                ->where('evaluation_type', 'trainee_final')
                ->where('rating', '>=', ScholarshipRenewalEligibility::PASSING_SCORE)
                ->where(function ($query): void {
                    $query->whereNull('status')
                        ->orWhereRaw('LOWER(status) <> ?', ['draft']);
                })
                ->orderByDesc('evaluation_date')
                ->orderByDesc('id')
                ->first();

            if ($evaluation === null) {
                throw new DomainException('Promotion requires a passing trainee_final evaluation.');
            }

            $this->assertTraineeReadyForFinalEvaluation($lockedTrainee);

            if (! in_array((string) $user->role, ['student', 'applicant', 'trainee', 'scholar'], true)) {
                throw new DomainException('Current user role cannot transition to scholar through trainee promotion.');
            }

            // The trainee stays a trainee until an admin accepts the promotion; see activateTraineeAsScholar().
            $existingScholarship = Scholarship::query()
                ->where('evaluation_id', (int) $evaluation->id)
                ->first();
            $scholarship = Scholarship::query()->updateOrCreate(
                ['evaluation_id' => (int) $evaluation->id],
                [
                    'user_id' => (int) $user->id,
                    'semester' => SemesterService::getCurrentSemester()['key'],
                    'year' => (int) SemesterService::getCurrentSemester()['year'],
                    // GPA comes from the registrar's grades at the next renewal, so it is unknown here.
                    'gpa' => null,
                    'documents' => [],
                    'status' => $existingScholarship?->status === 'approved' ? 'approved' : 'pending',
                    'reviewed_at' => $existingScholarship?->reviewed_at,
                    'review_notes' => 'Awaiting admin review of trainee promotion.',
                ]
            );

            // The trainee_final evaluation already happened, so the contract starts at "evaluated" for the director to fill in and sign.
            ScholarshipContract::query()->firstOrCreate(
                [
                    'user_id' => (int) $user->id,
                    'semester' => $scholarship->semester,
                    'year' => (int) $scholarship->year,
                ],
                [
                    'status' => ScholarshipContract::STATUS_EVALUATED,
                    'scholarship_percentage' => ScholarshipRenewalEligibility::scholarshipPercentageForScore((int) $evaluation->rating),
                    'evaluated_at' => now(),
                ]
            );

            return [
                'trainee' => $lockedTrainee->fresh('user') ?? $lockedTrainee,
                'user' => $user->fresh() ?? $user,
                'evaluation' => $evaluation,
                'scholarship' => $scholarship,
            ];
        });
    }

    /**
     * Called when an admin accepts a promotion: graduates the trainee and makes the user an official scholar.
     */
    public function activateTraineeAsScholar(Trainee $trainee, User $user): void
    {
        DB::transaction(function () use ($trainee, $user): void {
            $traineePayload = [
                'status' => 'completed',
                'current_status' => 'completed',
            ];

            // A trainee final-evaluation schedule must not carry over as a scholar renewal schedule.
            if (Schema::hasColumn('trainees', 'final_evaluation_scheduled_at')) {
                $traineePayload['final_evaluation_scheduled_at'] = null;
            }
            if (Schema::hasColumn('trainees', 'final_evaluation_venue')) {
                $traineePayload['final_evaluation_venue'] = null;
            }
            if (Schema::hasColumn('trainees', 'renewal_evaluation_scheduled_at')) {
                $traineePayload['renewal_evaluation_scheduled_at'] = null;
            }
            if (Schema::hasColumn('trainees', 'renewal_evaluation_venue')) {
                $traineePayload['renewal_evaluation_venue'] = null;
            }

            if (Schema::hasColumn('trainees', 'became_scholar_at') && $trainee->became_scholar_at === null) {
                $traineePayload['became_scholar_at'] = now();
            }

            $trainee->forceFill($traineePayload)->save();

            $userPayload = ['role' => 'scholar'];
            if (Schema::hasColumn('users', 'member_status')) {
                $userPayload['member_status'] = 'active';
            }
            $user->forceFill($userPayload)->save();
        });
    }

    /**
     * Accepts a trainee promotion scholarship once its contract is completed: graduates the trainee and approves the scholarship.
     */
    public function acceptPromotion(Scholarship $scholarship): void
    {
        $trainee = $scholarship->evaluation?->trainee;
        $user = $scholarship->user;
        if ($trainee === null || $user === null) {
            throw new DomainException('Promotion trainee or user record not found.');
        }

        DB::transaction(function () use ($scholarship, $trainee, $user): void {
            $current = Scholarship::query()->whereKey($scholarship->getKey())->lockForUpdate()->firstOrFail();
            if ($current->status === 'approved') {
                throw new DomainException('This promotion scholarship is already approved.');
            }

            $this->activateTraineeAsScholar($trainee, $user);

            $scholarship->forceFill([
                'status' => 'approved',
                'reviewed_at' => now(),
                'review_notes' => null,
            ])->save();
        });
    }

    public function assertTraineeReadyForFinalEvaluation(Trainee $trainee): void
    {
        $trainee->loadMissing('user');
        if ($blockReason = ScholarshipRenewalEligibility::accountBlockReason($trainee->user, $trainee)) {
            throw new DomainException($blockReason);
        }

        $completedChapters = is_array($trainee->chapters_completed)
            ? $trainee->chapters_completed
            : [];
        for ($chapter = 1; $chapter <= self::TRAINING_CHAPTER_COUNT; $chapter++) {
            if (! (bool) ($completedChapters[(string) $chapter] ?? $completedChapters[$chapter] ?? false)) {
                throw new DomainException('Promotion requires completion of all 30 training chapters.');
            }
        }

        $passedChapters = Evaluation::query()
            ->where('trainee_id', (int) $trainee->id)
            ->where('rating', '>=', ScholarshipRenewalEligibility::PASSING_SCORE)
            ->where(function ($query): void {
                $query->whereNull('status')
                    ->orWhereRaw('LOWER(status) <> ?', ['draft']);
            })
            ->pluck('chapter_number')
            ->map(static fn ($chapter): int => (int) $chapter)
            ->unique()
            ->all();
        if (count(array_intersect(range(1, self::TRAINING_CHAPTER_COUNT), $passedChapters)) < self::TRAINING_CHAPTER_COUNT) {
            throw new DomainException('Promotion requires a passing evaluation for all 30 training chapters.');
        }

        $attendanceFrom = $trainee->date_joined !== null
            ? Carbon::parse($trainee->date_joined)->toDateString()
            : '1970-01-01';
        [$presentCount, $absentCount, $excusedCount] = ScholarshipRenewalAttendance::rehearsalCounts(
            $trainee,
            $attendanceFrom,
            today()->toDateString(),
        );
        $attendanceCount = $presentCount + $absentCount + intdiv($excusedCount, 3);
        if (
            $attendanceCount === 0
            || ($presentCount / $attendanceCount) < self::MINIMUM_TRAINING_ATTENDANCE
        ) {
            throw new DomainException('Promotion requires at least '.(int) ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT.'% training attendance. Every three excused sessions count as one absence, and no-practice sessions are excluded.');
        }
    }

    private function resolveRoleForTraineeTransition(string $existingRole): string
    {
        $role = strtolower(trim($existingRole));

        if (in_array($role, ['', 'student', 'applicant', 'trainee'], true)) {
            return 'trainee';
        }

        if ($role === 'scholar') {
            throw new DomainException('A scholar account cannot be re-approved into trainee workflow.');
        }

        if (in_array($role, ['ssfgo', 'cultural_arts_head', 'director', 'evaluator'], true)) {
            throw new DomainException('Privileged accounts cannot be used for applicant-to-trainee approval.');
        }

        throw new DomainException('Unsupported existing role for trainee transition: ' . $existingRole);
    }
}
