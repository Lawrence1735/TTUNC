<?php

namespace Database\Seeders;

use App\Models\Application;
use App\Models\Trainee;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class SyncApprovedApplicationsToTraineesSeeder extends Seeder
{
    public function run(): void
    {
        $defaultPassword = (string) env('TTUNC_DEFAULT_TRAINEE_PASSWORD', 'TempPass#2026');

        $createdUsers = 0;
        $updatedUsers = 0;
        $createdTrainees = 0;
        $updatedTrainees = 0;

        $approvedApplications = Application::query()
            ->where('status', 'approved')
            ->orderBy('id')
            ->get();

        foreach ($approvedApplications as $application) {
            DB::transaction(function () use (
                $application,
                $defaultPassword,
                &$createdUsers,
                &$updatedUsers,
                &$createdTrainees,
                &$updatedTrainees
            ): void {
                $user = User::query()->where('email', $application->applicant_email)->first();

                if ($user) {
                    $user->forceFill([
                        'name' => $application->applicant_name,
                        'email' => $application->applicant_email,
                        'role' => 'trainee',
                        'talent_group' => $application->talent_group,
                        'student_id' => $application->applicant_student_id,
                        'birthdate' => $application->applicant_birthdate,
                        'age' => is_numeric((string) $application->applicant_age) ? (int) $application->applicant_age : null,
                        'gender' => $application->applicant_gender,
                        'phone' => $application->applicant_phone,
                        'year_level' => $application->applicant_year_level,
                        'course' => $application->applicant_course,
                        'department' => $application->applicant_department,
                        'address' => $application->applicant_address,
                        'residing_address' => $application->residing_address,
                    ])->save();

                    $updatedUsers++;
                } else {
                    $user = User::query()->create([
                        'name' => $application->applicant_name,
                        'email' => $application->applicant_email,
                        'password' => Hash::make($defaultPassword),
                        'role' => 'trainee',
                        'talent_group' => $application->talent_group,
                        'student_id' => $application->applicant_student_id,
                        'birthdate' => $application->applicant_birthdate,
                        'age' => is_numeric((string) $application->applicant_age) ? (int) $application->applicant_age : null,
                        'gender' => $application->applicant_gender,
                        'phone' => $application->applicant_phone,
                        'year_level' => $application->applicant_year_level,
                        'course' => $application->applicant_course,
                        'department' => $application->applicant_department,
                        'address' => $application->applicant_address,
                        'residing_address' => $application->residing_address,
                    ]);

                    $createdUsers++;
                }

                if ((int) ($application->user_id ?? 0) !== (int) $user->id) {
                    $application->user_id = $user->id;
                    $application->save();
                }

                $trainee = Trainee::query()->where('user_id', $user->id)->first();

                if ($trainee) {
                    $trainee->fill([
                        'application_id' => $application->id,
                        'status' => 'active',
                        'current_status' => 'active',
                        'total_expected_sessions' => $trainee->total_expected_sessions ?? 30,
                        'date_joined' => $trainee->date_joined ?? now()->toDateString(),
                    ])->save();

                    $updatedTrainees++;
                } else {
                    Trainee::query()->create([
                        'user_id' => $user->id,
                        'application_id' => $application->id,
                        'completion_rate' => 0,
                        'status' => 'active',
                        'current_status' => 'active',
                        'chapter' => null,
                        'instrument' => null,
                        'voice' => null,
                        'total_expected_sessions' => 30,
                        'date_joined' => now()->toDateString(),
                    ]);

                    $createdTrainees++;
                }
            });
        }

        $this->command?->info(
            "Approved application sync complete. Users created: {$createdUsers}, users updated: {$updatedUsers}, trainees created: {$createdTrainees}, trainees updated: {$updatedTrainees}"
        );
    }
}
