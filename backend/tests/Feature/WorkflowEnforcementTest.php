<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Announcement;
use App\Models\Application;
use App\Models\AcademicRecord;
use App\Models\AttendanceRecord;
use App\Models\Evaluation;
use App\Models\EvaluationRevision;
use App\Models\Scholarship;
use App\Models\ScholarshipContract;
use App\Models\ScholarshipRenewalReport;
use App\Models\ScholarshipGradeRequest;
use App\Models\Trainee;
use App\Models\User;
use App\Services\AccountDeactivationService;
use App\Services\ScholarshipRenewalAttendance;
use App\Services\ScholarshipRenewalEligibility;
use App\Services\SemesterService;
use App\Services\WorkflowTransitionService;
use DomainException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class WorkflowEnforcementTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->ensureMinimalSchema();
        $this->resetTables();
    }

    private function ensureMinimalSchema(): void
    {
        if (! Schema::hasTable('users')) {
            Schema::create('users', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->string('suffix', 100)->nullable();
                $table->string('email')->unique();
                $table->timestamp('email_verified_at')->nullable();
                $table->string('password');
                $table->string('role', 30)->default('student');
                $table->string('member_status', 20)->nullable();
                $table->string('talent_group', 60)->nullable();
                $table->string('student_id', 30)->nullable();
                $table->date('birthdate')->nullable();
                $table->string('gender', 30)->nullable();
                $table->string('phone', 20)->nullable();
                $table->string('year_level', 30)->nullable();
                $table->string('course', 120)->nullable();
                $table->string('department', 120)->nullable();
                $table->text('address')->nullable();
                $table->text('residing_address')->nullable();
                $table->string('emergency_contact_name')->nullable();
                $table->string('emergency_contact_relationship')->nullable();
                $table->string('emergency_contact_mobile', 30)->nullable();
                $table->rememberToken();
                $table->timestamps();
            });
        }

        if (! Schema::hasColumn('users', 'member_status')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->string('member_status', 20)->nullable();
            });
        }

        if (! Schema::hasColumn('users', 'deactivation_due_at')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->timestamp('deactivation_due_at')->nullable();
            });
        }

        if (! Schema::hasTable('personal_access_tokens')) {
            Schema::create('personal_access_tokens', function (Blueprint $table): void {
                $table->id();
                $table->morphs('tokenable');
                $table->string('name');
                $table->string('token', 64)->unique();
                $table->text('abilities')->nullable();
                $table->timestamp('last_used_at')->nullable();
                $table->timestamp('expires_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('announcements')) {
            Schema::create('announcements', function (Blueprint $table): void {
                $table->id();
                $table->string('category', 60);
                $table->string('icon', 60)->nullable();
                $table->date('date');
                $table->string('title');
                $table->text('description');
                $table->string('talent_group', 60)->nullable();
                $table->unsignedBigInteger('created_by')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('applications')) {
            Schema::create('applications', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id')->nullable();
                $table->string('talent_group', 60)->nullable();
                $table->string('status', 40)->default('pending');
                $table->string('applicant_name')->nullable();
                $table->string('applicant_email')->nullable();
                $table->string('applicant_student_id', 30)->nullable();
                $table->string('applicant_phone', 20)->nullable();
                $table->date('applicant_birthdate')->nullable();
                $table->string('applicant_gender', 30)->nullable();
                $table->string('applicant_year_level', 30)->nullable();
                $table->string('applicant_course', 120)->nullable();
                $table->string('applicant_department', 120)->nullable();
                $table->text('applicant_address')->nullable();
                $table->text('residing_address')->nullable();
                $table->string('guardian_name')->nullable();
                $table->string('guardian_phone')->nullable();
                $table->string('guardian_relationship')->nullable();
                $table->text('approval_notes')->nullable();
                $table->string('email_delivery_type', 40)->nullable();
                $table->string('email_delivery_status', 20)->nullable();
                $table->timestamp('email_sent_at')->nullable();
                $table->timestamp('applied_at')->nullable();
                $table->timestamps();
                $table->softDeletes();
            });
        }

        Schema::table('applications', function (Blueprint $table): void {
            if (! Schema::hasColumn('applications', 'email_delivery_type')) {
                $table->string('email_delivery_type', 40)->nullable();
            }
            if (! Schema::hasColumn('applications', 'email_delivery_status')) {
                $table->string('email_delivery_status', 20)->nullable();
            }
            if (! Schema::hasColumn('applications', 'email_sent_at')) {
                $table->timestamp('email_sent_at')->nullable();
            }
        });

        if (! Schema::hasColumn('applications', 'photo_path')) {
            Schema::table('applications', function (Blueprint $table): void {
                $table->string('photo_path')->nullable();
            });
        }

        if (! Schema::hasTable('password_reset_tokens')) {
            Schema::create('password_reset_tokens', function (Blueprint $table): void {
                $table->string('email')->primary();
                $table->string('token');
                $table->timestamp('created_at')->nullable();
            });
        }

        if (! Schema::hasTable('interviews')) {
            Schema::create('interviews', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('application_id');
                $table->unsignedBigInteger('reviewer_id');
                $table->dateTime('scheduled_at')->nullable();
                $table->string('venue', 200)->nullable();
                $table->text('notes')->nullable();
                $table->string('outcome', 30)->default('pending');
                $table->text('outcome_notes')->nullable();
                $table->json('evaluation')->nullable();
                $table->timestamp('completed_at')->nullable();
                $table->string('attendance', 20)->nullable();
                $table->timestamp('attendance_recorded_at')->nullable();
                $table->unsignedBigInteger('attendance_recorded_by')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('interview_evaluation_histories')) {
            Schema::create('interview_evaluation_histories', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('interview_id');
                $table->unsignedBigInteger('reviewer_id')->nullable();
                $table->string('outcome', 20)->nullable();
                $table->text('outcome_notes')->nullable();
                $table->json('evaluation')->nullable();
                $table->timestamp('completed_at')->nullable();
                $table->timestamp('superseded_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('trainees')) {
            Schema::create('trainees', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->unsignedBigInteger('application_id')->nullable();
                $table->unsignedTinyInteger('completion_rate')->nullable();
                $table->string('status', 30)->default('active');
                $table->string('current_status', 30)->default('active');
                $table->timestamp('became_scholar_at')->nullable();
                $table->text('chapter')->nullable();
                $table->text('chapters_completed')->nullable();
                $table->string('instrument')->nullable();
                $table->string('voice')->nullable();
                $table->text('deactivation_note')->nullable();
                $table->unsignedInteger('total_expected_sessions')->nullable();
                $table->date('date_joined')->nullable();
                $table->timestamp('final_evaluation_scheduled_at')->nullable();
                $table->string('final_evaluation_venue')->nullable();
                $table->timestamp('renewal_evaluation_scheduled_at')->nullable();
                $table->string('renewal_evaluation_venue')->nullable();
                $table->boolean('is_probationary')->default(false);
                $table->timestamps();
                $table->softDeletes();
            });
        }

        if (! Schema::hasTable('evaluations')) {
            Schema::create('evaluations', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('trainee_id')->nullable();
                $table->unsignedBigInteger('evaluator_id')->nullable();
                $table->unsignedTinyInteger('rating')->nullable();
                $table->unsignedTinyInteger('scholarship_percentage')->nullable();
                $table->string('recommendation', 30)->nullable();
                $table->boolean('recommend_for_renewal')->nullable();
                $table->date('evaluation_date')->nullable();
                $table->string('evaluation_type', 30)->nullable();
                $table->string('semester', 50)->nullable();
                $table->string('academic_year', 10)->nullable();
                $table->unsignedTinyInteger('chapter_number')->nullable();
                $table->unsignedTinyInteger('attempt_no')->nullable();
                $table->text('notes')->nullable();
                $table->text('strengths')->nullable();
                $table->text('improvements')->nullable();
                $table->string('status', 30)->nullable();
                $table->timestamps();
                $table->softDeletes();
            });
        }
        if (! Schema::hasColumn('evaluations', 'scholarship_percentage')) {
            Schema::table('evaluations', function (Blueprint $table): void {
                $table->unsignedTinyInteger('scholarship_percentage')->nullable();
            });
        }

        if (! Schema::hasTable('evaluation_revisions')) {
            Schema::create('evaluation_revisions', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('evaluation_id');
                $table->unsignedBigInteger('changed_by')->nullable();
                $table->string('action', 20);
                $table->json('before')->nullable();
                $table->json('after');
                $table->timestamp('created_at')->nullable();
            });
        }

        if (! Schema::hasTable('attendance_records')) {
            Schema::create('attendance_records', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('trainee_id');
                $table->date('session_date');
                $table->boolean('no_practice')->default(false);
                $table->string('status', 20)->default('absent');
                $table->text('notes')->nullable();
                $table->timestamps();
                $table->unique(['trainee_id', 'session_date']);
            });
        }

        if (! Schema::hasTable('training_sessions')) {
            Schema::create('training_sessions', function (Blueprint $table): void {
                $table->id();
                $table->date('session_date');
                $table->string('talent_group', 100)->default('*');
                $table->boolean('no_practice')->default(false);
                $table->timestamps();
                $table->unique(['talent_group', 'session_date']);
            });
        }

        if (! Schema::hasTable('talent_groups')) {
            Schema::create('talent_groups', function (Blueprint $table): void {
                $table->id();
                $table->string('slug')->unique();
                $table->string('name')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('training_attendance_excuses')) {
            Schema::create('training_attendance_excuses', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('trainee_id');
                $table->date('session_date');
                $table->string('status', 20)->default('pending');
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('engagement_excuses')) {
            Schema::create('engagement_excuses', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('engagement_id');
                $table->unsignedBigInteger('user_id');
                $table->date('session_date');
                $table->text('reason')->nullable();
                $table->string('status', 20)->default('pending');
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('scholarships')) {
            Schema::create('scholarships', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->unsignedBigInteger('evaluation_id')->nullable();
                $table->string('semester');
                $table->unsignedSmallInteger('year');
                $table->decimal('gpa', 4, 2)->nullable();
                $table->json('documents')->nullable();
                $table->string('status', 20)->default('pending');
                $table->timestamp('reviewed_at')->nullable();
                $table->text('review_notes')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('academic_records')) {
            Schema::create('academic_records', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->string('student_id', 50);
                $table->string('semester', 50);
                $table->unsignedSmallInteger('year');
                $table->string('course')->nullable();
                $table->decimal('gpa', 4, 2)->nullable();
                $table->json('grades');
                $table->string('source_file')->nullable();
                $table->string('import_batch_id');
                $table->unsignedBigInteger('imported_by');
                $table->timestamps();
                $table->unique(['user_id', 'semester', 'year']);
            });
        }

        if (! Schema::hasTable('academic_record_audits')) {
            Schema::create('academic_record_audits', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('academic_record_id');
                $table->unsignedBigInteger('actor_id')->nullable();
                $table->string('action', 16);
                $table->json('before_data')->nullable();
                $table->json('after_data');
                $table->string('source_file')->nullable();
                $table->unsignedInteger('row_number')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('notifications')) {
            Schema::create('notifications', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->string('title');
                $table->text('message');
                $table->string('type', 50)->default('general');
                $table->boolean('read')->default(false);
                $table->string('related_id')->nullable();
                $table->string('action_url')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('scholarship_renewal_reports')) {
            Schema::create('scholarship_renewal_reports', function (Blueprint $table): void {
                $table->id();
                $table->string('talent_group', 80);
                $table->string('semester', 50);
                $table->unsignedSmallInteger('year');
                $table->json('results');
                $table->string('status', 20)->default('submitted');
                $table->unsignedBigInteger('submitted_by');
                $table->timestamp('submitted_at');
                $table->unsignedBigInteger('confirmed_by')->nullable();
                $table->timestamp('confirmed_at')->nullable();
                $table->unsignedBigInteger('approved_by')->nullable();
                $table->timestamp('approved_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('scholarship_grade_requests')) {
            Schema::create('scholarship_grade_requests', function (Blueprint $table): void {
                $table->id();
                $table->string('talent_group', 80);
                $table->string('semester', 50);
                $table->unsignedSmallInteger('year');
                $table->string('status', 20)->default('pending');
                $table->unsignedBigInteger('requested_by');
                $table->timestamp('requested_at');
                $table->unsignedBigInteger('fulfilled_by')->nullable();
                $table->timestamp('fulfilled_at')->nullable();
                $table->json('summer_scholar_ids')->nullable();
                $table->timestamps();
                $table->unique(['talent_group', 'semester', 'year']);
            });
        }

        if (! Schema::hasTable('scholarship_grade_request_scholars')) {
            Schema::create('scholarship_grade_request_scholars', function (Blueprint $table): void {
                $table->unsignedBigInteger('grade_request_id');
                $table->unsignedBigInteger('user_id');
                $table->primary(['grade_request_id', 'user_id']);
            });
        }

        if (! Schema::hasTable('scholarship_contracts')) {
            Schema::create('scholarship_contracts', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->string('semester', 50);
                $table->unsignedSmallInteger('year');
                $table->string('status', 40)->default('grades_requested');
                $table->timestamp('evaluation_scheduled_at')->nullable();
                $table->string('evaluation_venue')->nullable();
                $table->timestamp('evaluated_at')->nullable();
                $table->unsignedTinyInteger('scholarship_percentage')->nullable();
                $table->timestamp('requested_at')->nullable();
                $table->unsignedBigInteger('supplied_by')->nullable();
                $table->timestamp('supplied_at')->nullable();
                $table->unsignedBigInteger('scheduled_by')->nullable();
                $table->unsignedBigInteger('evaluated_by')->nullable();
                $table->string('signature_path')->nullable();
                $table->timestamp('signed_at')->nullable();
                $table->string('director_signature_path')->nullable();
                $table->timestamp('director_signed_at')->nullable();
                $table->unsignedBigInteger('director_signed_by')->nullable();
                $table->unsignedBigInteger('endorsed_by')->nullable();
                $table->timestamp('endorsed_at')->nullable();
                $table->string('endorser_signature_path')->nullable();
                $table->unsignedBigInteger('approved_by')->nullable();
                $table->timestamp('approved_at')->nullable();
                $table->string('approver_signature_path')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('engagements')) {
            Schema::create('engagements', function (Blueprint $table): void {
                $table->id();
                $table->string('event_name')->nullable();
                $table->string('type', 32)->nullable();
                $table->date('date');
                $table->string('time', 10);
                $table->time('end_time')->nullable();
                $table->string('venue');
                $table->string('recurrence_frequency', 16)->default('none');
                $table->json('recurrence_days')->nullable();
                $table->date('recurrence_until')->nullable();
                $table->json('recurrence_exceptions')->nullable();
                $table->enum('status', ['scheduled', 'completed', 'cancelled'])->default('scheduled');
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('engagement_attendances')) {
            Schema::create('engagement_attendances', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('engagement_id');
                $table->unsignedBigInteger('user_id');
                $table->date('session_date');
                $table->string('status', 20)->default('absent');
                $table->timestamps();
                $table->unique(['engagement_id', 'session_date', 'user_id']);
            });
        }

        if (! Schema::hasTable('academic_terms')) {
            Schema::create('academic_terms', function (Blueprint $table): void {
                $table->id();
                $table->string('semester', 20);
                $table->unsignedSmallInteger('year');
                $table->boolean('is_current')->default(false);
                $table->timestamps();
                $table->unique(['semester', 'year']);
            });
        }
    }

    private function resetTables(): void
    {
        DB::table('academic_terms')->delete();
        DB::table('engagement_attendances')->delete();
        DB::table('engagements')->delete();
        DB::table('scholarship_grade_requests')->delete();
        DB::table('scholarship_renewal_reports')->delete();
        DB::table('scholarship_contracts')->delete();
        DB::table('notifications')->delete();
        DB::table('attendance_records')->delete();
        DB::table('training_sessions')->delete();
        DB::table('talent_groups')->delete();
        DB::table('academic_record_audits')->delete();
        DB::table('scholarships')->delete();
        DB::table('academic_records')->delete();
        DB::table('evaluations')->delete();
        DB::table('trainees')->delete();
        DB::table('interviews')->delete();
        DB::table('applications')->delete();
        DB::table('personal_access_tokens')->delete();
        DB::table('users')->delete();
    }

    private function seedAcademicRecord(User $user, string $semester, int $year, float $gpa): void
    {
        DB::table('academic_records')->insert([
            'user_id' => (int) $user->id,
            'student_id' => (string) ($user->student_id ?: 'STU-' . $user->id),
            'semester' => $semester,
            'year' => $year,
            'course' => null,
            'gpa' => $gpa,
            'grades' => json_encode(['Test Subject' => (string) $gpa], JSON_THROW_ON_ERROR),
            'source_file' => 'registrar.csv',
            'import_batch_id' => 'test-' . $user->id . '-' . $semester . '-' . $year,
            'imported_by' => (int) $user->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function seedEventAttendance(User $user, string $semester, int $year, array $statuses): void
    {
        $firstMonth = ['1st' => 9, '2nd' => 2, 'summer' => 6][$semester] ?? 9;
        foreach ($statuses as $index => $status) {
            $sessionDate = Carbon::create($year, $firstMonth, 1 + $index)->toDateString();
            // Engagements without talent groups apply to every scholar, so scholars share one event per date.
            $engagementId = DB::table('engagements')->where('date', $sessionDate)->value('id')
                ?? DB::table('engagements')->insertGetId([
                    'event_name' => 'Rehearsal ' . $index,
                    'date' => $sessionDate,
                    'time' => '10:00',
                    'venue' => 'Music Room',
                    'type' => 'rehearsal',
                    'status' => 'completed',
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            DB::table('engagement_attendances')->insert([
                'engagement_id' => $engagementId,
                'user_id' => (int) $user->id,
                'session_date' => $sessionDate,
                'status' => $status,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function test_approve_interview_rejects_invalid_application_status_transition(): void
    {
        $actor = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);

        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'rejected',
            'applicant_name' => 'Applicant One',
            'applicant_email' => 'applicant1@example.com',
        ]);
        $this->createPastInterview($application->id, $actor->id);
        $this->completeInterviewEvaluation($application->id);

        Sanctum::actingAs($actor);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Only pending or scheduled applications can be approved.');
    }

    public function test_application_profile_details_carry_to_trainee_and_are_editable_after_scholar_promotion(): void
    {
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'applicant_name' => 'Applicant Profile',
            'applicant_email' => 'profile-trainee@example.com',
            'applicant_student_id' => 'STU-100',
            'applicant_phone' => '09123456789',
            'applicant_birthdate' => '2005-04-03',
            'applicant_gender' => 'Female',
            'applicant_year_level' => '2nd Year',
            'applicant_course' => 'Music',
            'applicant_department' => 'Performing Arts',
            'applicant_address' => 'Permanent address',
            'residing_address' => 'Current address',
            'guardian_name' => 'Guardian One',
            'guardian_phone' => '09987654321',
            'guardian_relationship' => 'Parent',
        ]);

        $result = app(\App\Services\WorkflowTransitionService::class)
            ->approveApplicationToTrainee($application, 'TemporaryPass123!');
        $traineeUser = $result['user'];

        $this->assertSame('trainee', $traineeUser->role);
        $this->assertSame('2005-04-03', Carbon::parse($traineeUser->birthdate)->toDateString());
        $this->assertSame('Female', $traineeUser->gender);
        $this->assertSame('Current address', $traineeUser->residing_address);
        $this->assertSame('Guardian One', $traineeUser->emergency_contact_name);
        $this->assertSame('Parent', $traineeUser->emergency_contact_relationship);
        $this->assertSame('09987654321', $traineeUser->emergency_contact_mobile);

        Sanctum::actingAs($traineeUser);
        $this->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('birthdate', '2005-04-03')
            ->assertJsonPath('gender', 'Female')
            ->assertJsonPath('residing_address', 'Current address')
            ->assertJsonPath('emergency_contact_name', 'Guardian One')
            ->assertJsonPath('emergency_contact_relationship', 'Parent')
            ->assertJsonPath('emergency_contact_mobile', '09987654321');

        $this->patchJson('/api/v1/me', ['phone' => '00000000000'])
            ->assertForbidden()
            ->assertJsonPath('message', 'Trainee profile details can be edited after promotion to scholar.');
        $this->assertSame('09123456789', $traineeUser->fresh()->phone);

        Evaluation::query()->create([
            'trainee_id' => $result['trainee']->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 85,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($result['trainee']);
        $admin = User::factory()->create(['role' => 'ssfgo']);
        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/training/trainees/{$result['trainee']->id}/promote", [])
            ->assertOk()
            ->assertJsonPath('user.role', 'trainee');
        $promotedScholarshipId = (int) DB::table('scholarships')
            ->where('user_id', $traineeUser->id)
            ->value('id');
        $this->setPromotionContractStatus($promotedScholarshipId, 'completed');
        $this->patchJson("/api/v1/scholarship/promotions/{$promotedScholarshipId}/approve")->assertOk();

        Sanctum::actingAs($traineeUser->fresh());
        $this->patchJson('/api/v1/me', ['phone' => '00000000000'])
            ->assertOk()
            ->assertJsonPath('phone', '00000000000');

        $this->assertDatabaseHas('applications', [
            'id' => $application->id,
            'applicant_phone' => '09123456789',
        ]);
    }

    public function test_approve_interview_rejects_when_application_is_linked_to_different_trainee(): void
    {
        $actor = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);

        $existingTraineeUser = User::factory()->create([
            'role' => 'trainee',
            'talent_group' => 'marching-band',
            'email' => 'existing-trainee@example.com',
        ]);

        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'applicant_name' => 'Different Applicant',
            // Different email forces approval flow to resolve/create a different user than existing trainee user.
            'applicant_email' => 'different-applicant@example.com',
        ]);

        Trainee::query()->create([
            'user_id' => $existingTraineeUser->id,
            'application_id' => $application->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        $this->createPastInterview($application->id, $actor->id);
        $this->completeInterviewEvaluation($application->id);

        Sanctum::actingAs($actor);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Application is already linked to a different trainee record.');
    }

    public function test_approve_interview_rejects_when_email_belongs_to_privileged_account(): void
    {
        $actor = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);

        User::factory()->create([
            'name' => 'Existing Admin',
            'email' => 'privileged@example.com',
            'role' => 'ssfgo',
            'talent_group' => 'marching-band',
        ]);

        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'applicant_name' => 'Privileged Match',
            'applicant_email' => 'privileged@example.com',
        ]);
        $this->createPastInterview($application->id, $actor->id);
        $this->completeInterviewEvaluation($application->id);

        Sanctum::actingAs($actor);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Privileged accounts cannot be used for applicant-to-trainee approval.');
    }

    public function test_approve_interview_rejects_when_email_belongs_to_scholar_account(): void
    {
        $actor = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);

        User::factory()->create([
            'name' => 'Existing Scholar',
            'email' => 'existing-scholar@example.com',
            'role' => 'scholar',
            'talent_group' => 'marching-band',
        ]);

        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'applicant_name' => 'Scholar Match',
            'applicant_email' => 'existing-scholar@example.com',
        ]);
        $this->createPastInterview($application->id, $actor->id);
        $this->completeInterviewEvaluation($application->id);

        Sanctum::actingAs($actor);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertStatus(422)
            ->assertJsonPath('message', 'A scholar account cannot be re-approved into trainee workflow.');
    }

    public function test_interview_cannot_be_scheduled_in_the_past(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'applicant_name' => 'Applicant Past',
            'applicant_email' => 'past-schedule@example.com',
        ]);

        Sanctum::actingAs($director);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/schedule-interview", [
            'scheduled_at' => Carbon::now()->subDay()->toDateTimeString(),
        ])->assertStatus(422)->assertJsonValidationErrors(['scheduled_at']);

        $this->assertDatabaseHas('applications', ['id' => $application->id, 'status' => 'pending']);
    }

    public function test_approval_requires_an_accepting_interview_recommendation(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Applicant Waitlisted',
            'applicant_email' => 'waitlisted@example.com',
        ]);
        DB::table('interviews')->insert([
            'application_id' => $application->id,
            'reviewer_id' => $director->id,
            'scheduled_at' => Carbon::now()->subDay(),
            'completed_at' => now(),
            'outcome' => 'pending',
            'evaluation' => json_encode(['recommendation' => 'waitlisted']),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertStatus(422);

        $this->assertDatabaseHas('applications', ['id' => $application->id, 'status' => 'interview_scheduled']);
        $this->assertDatabaseMissing('trainees', ['application_id' => $application->id]);
    }

    public function test_approval_keeps_the_password_of_an_existing_account(): void
    {
        Mail::fake();
        $existing = User::factory()->create([
            'role' => 'student',
            'email' => 'existing-applicant@example.com',
            'password' => 'existing-secret-password',
        ]);
        $originalHash = (string) $existing->getRawOriginal('password');
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Existing Applicant',
            'applicant_email' => 'existing-applicant@example.com',
        ]);
        DB::table('interviews')->insert([
            'application_id' => $application->id,
            'reviewer_id' => $director->id,
            'scheduled_at' => Carbon::now()->subDay(),
            'completed_at' => now(),
            'outcome' => 'passed',
            'attendance' => 'attended',
            'evaluation' => json_encode(['recommendation' => 'accepted']),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertOk();

        $existing->refresh();
        $this->assertSame($originalHash, (string) $existing->getRawOriginal('password'));
        $this->assertSame('trainee', $existing->role);
    }

    public function test_approval_email_includes_a_temporary_password_and_a_setup_link(): void
    {
        config(['mail.default' => 'array']);
        Mail::forgetMailers();
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'New Applicant',
            'applicant_email' => 'new-applicant@example.com',
        ]);
        DB::table('interviews')->insert([
            'application_id' => $application->id,
            'reviewer_id' => $director->id,
            'scheduled_at' => Carbon::now()->subDay(),
            'completed_at' => now(),
            'outcome' => 'passed',
            'attendance' => 'attended',
            'evaluation' => json_encode(['recommendation' => 'accepted']),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertOk();

        $messages = Mail::mailer('array')->getSymfonyTransport()->messages();
        $this->assertCount(1, $messages);
        $body = (string) $messages[0]->getOriginalMessage()->getTextBody();
        $this->assertStringContainsString('Email: new-applicant@example.com', $body);
        $this->assertMatchesRegularExpression('/Temporary password: \S{8,}/', $body);
        $this->assertStringContainsString('/?page=reset-password&token=', $body);
    }

    public function test_approval_rejects_a_deactivated_existing_account(): void
    {
        Mail::fake();
        User::factory()->create([
            'role' => 'trainee',
            'email' => 'deactivated-applicant@example.com',
            'member_status' => 'inactive',
        ]);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Deactivated Applicant',
            'applicant_email' => 'deactivated-applicant@example.com',
        ]);
        DB::table('interviews')->insert([
            'application_id' => $application->id,
            'reviewer_id' => $director->id,
            'scheduled_at' => Carbon::now()->subDay(),
            'completed_at' => now(),
            'outcome' => 'passed',
            'attendance' => 'attended',
            'evaluation' => json_encode(['recommendation' => 'accepted']),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertStatus(422);

        $this->assertDatabaseHas('applications', ['id' => $application->id, 'status' => 'interview_scheduled']);
    }

    public function test_approval_requires_interview_attendance_recorded_as_attended(): void
    {
        Mail::fake();
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'No Show Applicant',
            'applicant_email' => 'no-show-applicant@example.com',
        ]);
        DB::table('interviews')->insert([
            'application_id' => $application->id,
            'reviewer_id' => $director->id,
            'scheduled_at' => Carbon::now()->subDay(),
            'completed_at' => now(),
            'outcome' => 'passed',
            'attendance' => 'no_show',
            'evaluation' => json_encode(['recommendation' => 'accepted']),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertStatus(422);

        DB::table('interviews')->where('application_id', $application->id)->update(['attendance' => null]);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertStatus(422);
        $this->assertDatabaseMissing('users', ['email' => 'no-show-applicant@example.com']);
    }

    public function test_evaluation_is_blocked_until_attendance_is_recorded_and_reevaluation_keeps_history(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'History Applicant',
            'applicant_email' => 'history-applicant@example.com',
        ]);
        DB::table('interviews')->insert([
            'application_id' => $application->id,
            'reviewer_id' => $director->id,
            'scheduled_at' => Carbon::now()->subDay(),
            'outcome' => 'pending',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $interviewId = (int) DB::table('interviews')->where('application_id', $application->id)->value('id');
        $payload = [
            'outcome_notes' => 'First pass.',
            'evaluation' => [
                'section_a' => [3, 3, 3, 3, 3, 3],
                'section_b' => [3, 3, 3, 3, 3],
                'section_c' => [3, 3, 3, 3],
                'recommendation' => 'waitlisted',
                'summary_notes' => 'Needs another look.',
            ],
        ];

        Sanctum::actingAs($director);

        $this->patchJson("/api/v1/recruitment/interviews/{$interviewId}", $payload)->assertStatus(422);

        $this->patchJson("/api/v1/recruitment/interviews/{$interviewId}/attendance", ['attendance' => 'attended'])
            ->assertOk()
            ->assertJsonPath('interview.attendance', 'attended');

        $this->patchJson("/api/v1/recruitment/interviews/{$interviewId}", $payload)->assertOk();

        $payload['outcome_notes'] = 'Second pass.';
        $payload['evaluation']['recommendation'] = 'accepted';
        $this->patchJson("/api/v1/recruitment/interviews/{$interviewId}", $payload)->assertOk();

        $this->assertDatabaseCount('interview_evaluation_histories', 1);
        $this->assertDatabaseHas('interview_evaluation_histories', [
            'interview_id' => $interviewId,
            'outcome_notes' => 'First pass.',
        ]);
    }

    public function test_director_can_only_update_or_delete_announcements_in_their_own_group(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $makeAnnouncement = fn (?string $group) => Announcement::create([
            'category' => 'general',
            'date' => Carbon::today()->toDateString(),
            'title' => 'Notice',
            'description' => 'Body',
            'talent_group' => $group,
            'created_by' => $director->id,
        ]);
        $own = $makeAnnouncement('marching-band');
        $otherGroup = $makeAnnouncement('dance-club');
        $global = $makeAnnouncement(null);

        Sanctum::actingAs($director);

        $this->patchJson('/api/v1/announcements/' . $global->id, ['title' => 'Hijacked'])->assertForbidden();
        $this->patchJson('/api/v1/announcements/' . $otherGroup->id, ['title' => 'Hijacked'])->assertForbidden();
        $this->patchJson('/api/v1/announcements/' . $own->id, ['talent_group' => 'dance-club'])->assertForbidden();
        $this->deleteJson('/api/v1/announcements/' . $global->id)->assertForbidden();
        $this->deleteJson('/api/v1/announcements/' . $otherGroup->id)->assertForbidden();

        $this->patchJson('/api/v1/announcements/' . $own->id, ['title' => 'Updated'])->assertOk();
        $this->deleteJson('/api/v1/announcements/' . $own->id)->assertOk();
    }

    private function createPastInterview(int $applicationId, int $reviewerId): void
    {
        DB::table('interviews')->insert([
            'application_id' => $applicationId,
            'reviewer_id' => $reviewerId,
            'scheduled_at' => Carbon::now()->subDay(),
            'outcome' => 'pending',
            'attendance' => 'attended',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function completeInterviewEvaluation(int $applicationId): void
    {
        DB::table('interviews')
            ->where('application_id', $applicationId)
            ->update([
                'outcome' => 'passed',
                'outcome_notes' => 'Completed interview evaluation',
                'evaluation' => json_encode([
                    'section_a' => [3, 3, 3, 3, 3, 3],
                    'section_b' => [3, 3, 3, 3, 3],
                    'section_c' => [3, 3, 3, 3],
                    'recommendation' => 'accepted',
                    'summary_notes' => 'Applicant is ready for training.',
                ], JSON_THROW_ON_ERROR),
                'completed_at' => now(),
                'updated_at' => now(),
            ]);
    }

    private function setPromotionContractStatus(int $scholarshipId, string $status): void
    {
        $scholarship = DB::table('scholarships')->where('id', $scholarshipId)->first();
        DB::table('scholarship_contracts')->updateOrInsert(
            ['user_id' => $scholarship->user_id, 'semester' => $scholarship->semester, 'year' => $scholarship->year],
            ['status' => $status, 'created_at' => now(), 'updated_at' => now()],
        );
    }

    private function preparePromotionRequirements(
        Trainee $trainee,
        int $presentCount = 3,
        int $absentCount = 1,
        int $excusedCount = 1,
        bool $allChaptersComplete = true,
    ): void {
        DB::table('attendance_records')->where('trainee_id', (int) $trainee->id)->delete();
        Evaluation::query()
            ->where('trainee_id', (int) $trainee->id)
            ->where('evaluation_type', 'chapter')
            ->delete();

        $chapters = [];
        for ($chapter = 1; $chapter <= 30; $chapter++) {
            $chapters[(string) $chapter] = $allChaptersComplete || $chapter < 30;
            Evaluation::query()->create([
                'trainee_id' => $trainee->id,
                'evaluation_type' => 'chapter',
                'chapter_number' => $chapter,
                'rating' => 75,
                'recommendation' => 'continue',
                'evaluation_date' => Carbon::today()->toDateString(),
            ]);
        }
        $trainee->update([
            'chapters_completed' => $chapters,
            'date_joined' => Carbon::today()->subDays(10)->toDateString(),
        ]);

        $records = [];
        $date = Carbon::today()->subDays(5);
        foreach (array_merge(
            array_fill(0, $presentCount, 'present'),
            array_fill(0, $absentCount, 'absent'),
            array_fill(0, $excusedCount, 'excused'),
        ) as $status) {
            $records[] = [
                'trainee_id' => (int) $trainee->id,
                'session_date' => $date->toDateString(),
                'no_practice' => false,
                'status' => $status,
                'created_at' => now(),
                'updated_at' => now(),
            ];
            $date->addDay();
        }
        $records[] = [
            'trainee_id' => (int) $trainee->id,
            'session_date' => $date->toDateString(),
            'no_practice' => true,
            'status' => 'absent',
            'created_at' => now(),
            'updated_at' => now(),
        ];
        DB::table('attendance_records')->insert($records);
    }

    public function test_only_the_applicants_talent_group_director_can_make_the_final_decision(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $otherDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'applicant_name' => 'Applicant One',
            'applicant_email' => 'applicant1@example.com',
        ]);
        $this->createPastInterview($application->id, $otherDirector->id);

        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertForbidden();

        Sanctum::actingAs($otherDirector);
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertForbidden()
            ->assertJsonPath('message', "Only the applicant's talent-group director can make the final decision.");
    }

    public function test_approval_succeeds_and_records_failure_when_setup_email_cannot_be_sent(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Applicant One',
            'applicant_email' => 'applicant1@example.com',
        ]);
        $this->createPastInterview($application->id, $director->id);
        $this->completeInterviewEvaluation($application->id);

        Mail::shouldReceive('raw')
            ->once()
            ->andThrow(new \RuntimeException('Mail transport unavailable'));
        Sanctum::actingAs($director);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertOk()
            ->assertJsonPath('account_created', true)
            ->assertJsonPath('email_delivery_status', 'failed')
            ->assertJsonPath('message', 'Application approved and trainee account created, but the setup email failed. Use Resend Invitation to try again.');

        $this->assertDatabaseHas('applications', [
            'id' => $application->id,
            'status' => 'approved',
            'email_delivery_type' => 'account_setup',
            'email_delivery_status' => 'failed',
        ]);
        $this->assertDatabaseHas('users', [
            'email' => 'applicant1@example.com',
            'role' => 'trainee',
        ]);

    }

    public function test_approved_application_invitation_can_be_resent_by_its_director(): void
    {
        Mail::fake();
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $otherDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $trainee = User::factory()->create([
            'role' => 'trainee',
            'talent_group' => 'marching-band',
            'email' => 'applicant1@example.com',
        ]);
        $application = Application::query()->create([
            'user_id' => $trainee->id,
            'talent_group' => 'marching-band',
            'status' => 'approved',
            'applicant_name' => 'Applicant One',
            'applicant_email' => 'applicant1@example.com',
        ]);

        Sanctum::actingAs($otherDirector);
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/resend-invitation")
            ->assertForbidden();

        Sanctum::actingAs($director);
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/resend-invitation")
            ->assertOk()
            ->assertJsonPath('email_delivery_status', 'sent');

        $this->assertDatabaseHas('applications', [
            'id' => $application->id,
            'email_delivery_type' => 'account_setup',
            'email_delivery_status' => 'sent',
        ]);
    }

    public function test_director_cannot_access_or_manage_another_groups_application_or_interview(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Band Applicant',
            'applicant_email' => 'band-applicant@example.com',
        ]);
        $this->createPastInterview($application->id, $director->id);
        $interviewId = (int) DB::table('interviews')
            ->where('application_id', $application->id)
            ->value('id');

        Sanctum::actingAs($director);

        $this->getJson("/api/v1/recruitment/applications/{$application->id}")
            ->assertForbidden();
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/schedule-interview", [
            'scheduled_at' => Carbon::now()->addDay()->toDateTimeString(),
        ])->assertForbidden();
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/reschedule-interview", [
            'scheduled_at' => Carbon::now()->addDay()->toDateTimeString(),
        ])->assertForbidden();
        $this->patchJson("/api/v1/recruitment/interviews/{$interviewId}", [
            'outcome_notes' => 'Unauthorized update',
        ])->assertForbidden();
    }

    public function test_director_application_list_contains_only_their_talent_group(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $groupApplication = Application::query()->create([
            'talent_group' => 'glee-club',
            'status' => 'pending',
            'applicant_name' => 'Glee Applicant',
            'applicant_email' => 'glee-applicant@example.com',
        ]);
        Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'applicant_name' => 'Band Applicant',
            'applicant_email' => 'band-applicant@example.com',
        ]);

        Sanctum::actingAs($director);

        $this->getJson('/api/v1/recruitment/applications')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $groupApplication->id)
            ->assertJsonPath('data.0.talent_group', 'glee-club');
    }

    public function test_applicant_with_applications_in_multiple_groups_is_listed_per_group(): void
    {
        $gleeDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $bandDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $gleeApplication = Application::query()->create([
            'talent_group' => 'glee-club',
            'status' => 'pending',
            'applicant_name' => 'Avery Mendoza',
            'applicant_email' => 'avery@example.com',
        ]);
        $bandApplication = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'applicant_name' => 'Avery Mendoza',
            'applicant_email' => 'avery@example.com',
        ]);

        Sanctum::actingAs($gleeDirector);
        $this->getJson('/api/v1/recruitment/applications')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $gleeApplication->id);

        Sanctum::actingAs($bandDirector);
        $this->getJson('/api/v1/recruitment/applications')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $bandApplication->id);
    }

    public function test_majorettes_director_only_sees_female_applications_and_interviews(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'majorettes',
        ]);
        $femaleApplication = Application::query()->create([
            'talent_group' => 'majorettes',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Female Applicant',
            'applicant_email' => 'female-applicant@example.com',
            'applicant_gender' => 'Female',
        ]);
        $maleApplication = Application::query()->create([
            'talent_group' => 'majorettes',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Male Applicant',
            'applicant_email' => 'male-applicant@example.com',
            'applicant_gender' => 'Male',
        ]);
        $this->createPastInterview($femaleApplication->id, $director->id);
        $this->createPastInterview($maleApplication->id, $director->id);

        Sanctum::actingAs($director);

        $this->getJson('/api/v1/recruitment/applications')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $femaleApplication->id);
        $this->getJson('/api/v1/recruitment/interviews')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.application_id', $femaleApplication->id);
    }

    public function test_majorettes_applications_reject_non_female_gender(): void
    {
        Mail::fake();
        User::factory()->create([
            'role' => 'director',
            'talent_group' => 'majorettes',
        ]);

        $this->postJson('/api/v1/applications', [
            'talent_group' => 'majorettes',
            'applicant_name' => 'Male Applicant',
            'applicant_email' => 'male-applicant@example.com',
            'applicant_gender' => 'Male',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('applicant_gender');

        $this->postJson('/api/v1/applications', [
            'talent_group' => 'majorettes',
            'applicant_name' => 'Female Applicant',
            'applicant_email' => 'female-applicant@example.com',
            'applicant_gender' => 'Female',
        ])->assertCreated()
            ->assertJsonPath('data.applicant_gender', 'Female');
    }

    public function test_applicant_cannot_hold_open_applications_for_two_groups(): void
    {
        Mail::fake();
        Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'applicant_name' => 'Multi Applicant',
            'applicant_email' => 'multi-applicant@example.com',
        ]);

        $this->postJson('/api/v1/applications', [
            'talent_group' => 'majorettes',
            'applicant_name' => 'Multi Applicant',
            'applicant_email' => 'multi-applicant@example.com',
            'applicant_gender' => 'Female',
        ])->assertStatus(409);
    }

    public function test_director_without_a_talent_group_sees_no_applications_or_interviews(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => null]);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Band Applicant',
            'applicant_email' => 'band-applicant@example.com',
        ]);
        $this->createPastInterview($application->id, $director->id);

        Sanctum::actingAs($director);

        $this->getJson('/api/v1/recruitment/applications')
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/recruitment/interviews')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_admin_can_view_but_cannot_manage_group_interviews(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Applicant One',
            'applicant_email' => 'applicant1@example.com',
        ]);
        $this->createPastInterview($application->id, $director->id);
        $interviewId = (int) DB::table('interviews')
            ->where('application_id', $application->id)
            ->value('id');

        Sanctum::actingAs($admin);

        $this->getJson("/api/v1/recruitment/applications/{$application->id}")
            ->assertOk();
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/schedule-interview", [
            'scheduled_at' => Carbon::now()->addDay()->toDateTimeString(),
        ])->assertForbidden();
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/reschedule-interview", [
            'scheduled_at' => Carbon::now()->addDay()->toDateTimeString(),
        ])->assertForbidden();
        $this->patchJson("/api/v1/recruitment/interviews/{$interviewId}", [
            'outcome_notes' => 'Unauthorized update',
        ])->assertForbidden();
    }

    public function test_rejected_application_cannot_be_scheduled_or_rescheduled(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'rejected',
            'applicant_name' => 'Rejected Applicant',
            'applicant_email' => 'rejected@example.com',
        ]);
        $this->createPastInterview($application->id, $director->id);

        Sanctum::actingAs($director);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/schedule-interview", [
            'scheduled_at' => Carbon::now()->addDay()->toDateTimeString(),
        ])->assertStatus(422);
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/reschedule-interview", [
            'scheduled_at' => Carbon::now()->addDay()->toDateTimeString(),
        ])->assertStatus(422);
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/reject", [
            'denial_reason' => 'Repeated decision',
        ])->assertStatus(422);
    }

    public function test_director_can_reschedule_an_interview_and_gets_email_delivery_status(): void
    {
        Mail::fake();
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Applicant One',
            'applicant_email' => 'applicant1@example.com',
        ]);
        $this->createPastInterview($application->id, $director->id);
        $this->completeInterviewEvaluation($application->id);

        Sanctum::actingAs($director);

        $newSchedule = Carbon::now()->addDays(2)->setTime(14, 30);
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/reschedule-interview", [
            'scheduled_at' => $newSchedule->toDateTimeString(),
            'venue' => 'Music Building Room 201',
            'email_subject' => 'Updated interview schedule',
            'email_body' => 'Your interview schedule has changed.',
        ])
            ->assertOk()
            ->assertJsonPath('message', 'Interview rescheduled.')
            ->assertJsonPath('confirmation_email_sent', true)
            ->assertJsonPath('interview.venue', 'Music Building Room 201');

        $this->assertDatabaseHas('interviews', [
            'application_id' => $application->id,
            'venue' => 'Music Building Room 201',
            'outcome' => 'pending',
            'completed_at' => null,
            'evaluation' => null,
        ]);
        $this->assertEquals(
            $newSchedule->toDateTimeString(),
            Carbon::parse((string) DB::table('interviews')->where('application_id', $application->id)->value('scheduled_at'))->toDateTimeString(),
        );
    }

    public function test_training_attendance_requires_a_trainee_id_and_does_not_accept_user_only_rows(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $scholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'marching-band',
        ]);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/training/attendance/batch', [
            'session_date' => Carbon::today()->toDateString(),
            'records' => [
                ['user_id' => $scholar->id, 'status' => 'present'],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['records.0.trainee_id']);
    }

    public function test_director_cannot_decide_until_interview_evaluation_is_completed(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Applicant One',
            'applicant_email' => 'applicant1@example.com',
        ]);
        $this->createPastInterview($application->id, $director->id);

        Sanctum::actingAs($director);

        $this->postJson("/api/v1/recruitment/applications/{$application->id}/approve", [])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Cannot decide application until its interview evaluation is completed.');
        $this->postJson("/api/v1/recruitment/applications/{$application->id}/reject", [
            'denial_reason' => 'Did not meet requirements',
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Cannot decide application until its interview evaluation is completed.');
    }

    public function test_interview_evaluation_requires_all_ratings_recommendation_and_summary_notes(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $application = Application::query()->create([
            'talent_group' => 'marching-band',
            'status' => 'interview_scheduled',
            'applicant_name' => 'Applicant One',
            'applicant_email' => 'applicant1@example.com',
        ]);
        $this->createPastInterview($application->id, $director->id);
        $interviewId = (int) DB::table('interviews')
            ->where('application_id', $application->id)
            ->value('id');

        Sanctum::actingAs($director);

        $this->patchJson("/api/v1/recruitment/interviews/{$interviewId}", [
            'outcome_notes' => 'Incomplete evaluation',
            'evaluation' => ['section_a' => [4]],
        ])->assertStatus(422)
            ->assertJsonValidationErrors([
                'evaluation.section_a',
                'evaluation.section_b',
                'evaluation.section_c',
                'evaluation.recommendation',
                'evaluation.summary_notes',
            ]);

        $this->patchJson("/api/v1/recruitment/interviews/{$interviewId}", [
            'outcome_notes' => 'Full interview evaluation.',
            'evaluation' => [
                'section_a' => [4, 3, 3, 3, 3, 3],
                'section_b' => [4, 3, 3, 3, 3],
                'section_c' => [4, 3, 3, 3],
                'recommendation' => 'accepted',
                'summary_notes' => 'Applicant demonstrated readiness.',
            ],
        ])->assertOk()
            ->assertJsonPath('interview.outcome', 'passed')
            ->assertJsonPath('interview.evaluation.recommendation', 'accepted');

        $this->assertDatabaseHas('interviews', [
            'id' => $interviewId,
            'outcome' => 'passed',
            'completed_at' => DB::table('interviews')->where('id', $interviewId)->value('completed_at'),
        ]);
    }

    public function test_promote_to_scholar_rejects_without_passing_final_evaluation(): void
    {
        $actor = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);

        $traineeUser = User::factory()->create([
            'role' => 'trainee',
            'talent_group' => 'marching-band',
        ]);

        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);

        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 60,
            'recommendation' => 'probation',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);

        Sanctum::actingAs($actor);

        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Promotion requires a passing trainee_final evaluation.');
    }

    public function test_admin_acceptance_of_promotion_graduates_trainee_and_sets_scholar_role(): void
    {
        $actor = User::factory()->create([
            'role' => 'ssfgo',
            'talent_group' => 'marching-band',
        ]);

        $traineeUser = User::factory()->create([
            'role' => 'trainee',
            'talent_group' => 'marching-band',
        ]);

        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);

        $evaluation = Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 82,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee);

        Sanctum::actingAs($actor);

        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])
            ->assertOk()
            ->assertJsonPath('evaluation_id', $evaluation->id)
            ->assertJsonPath('scholarship_id', fn (mixed $value): bool => is_int($value) && $value > 0)
            ->assertJsonPath('user.role', 'trainee');

        // Promotion only queues the scholarship; the trainee is not completed until admin accepts.
        $this->assertDatabaseHas('trainees', [
            'id' => $trainee->id,
            'status' => 'active',
        ]);
        $this->assertNull(Trainee::query()->findOrFail($trainee->id)->became_scholar_at);

        $scholarship = DB::table('scholarships')->where('evaluation_id', $evaluation->id)->first();
        $this->assertNotNull($scholarship);
        $this->assertSame('pending', $scholarship->status);
        $this->assertNull($scholarship->gpa);
        $this->assertSame(SemesterService::getCurrentSemester()['key'], $scholarship->semester);

        Sanctum::actingAs($admin = User::factory()->create(['role' => 'ssfgo', 'talent_group' => 'marching-band']));
        $this->setPromotionContractStatus($scholarship->id, 'completed');
        $this->patchJson("/api/v1/scholarship/promotions/{$scholarship->id}/approve")->assertOk();

        $this->assertDatabaseHas('trainees', [
            'id' => $trainee->id,
            'status' => 'completed',
            'current_status' => 'completed',
            'final_evaluation_scheduled_at' => null,
            'final_evaluation_venue' => null,
        ]);
        $this->assertNotNull(Trainee::query()->findOrFail($trainee->id)->became_scholar_at);
        $this->assertSame('scholar', $traineeUser->fresh()->role);
        $this->assertSame('active', $traineeUser->fresh()->member_status);

        $this->assertDatabaseHas('scholarships', [
            'user_id' => $traineeUser->id,
            'evaluation_id' => $evaluation->id,
            'status' => 'approved',
        ]);
    }

    /** @return array{traineeUser: User, scholarshipId: int} */
    private function promoteTraineeForContractTest(): array
    {
        Storage::fake('private');

        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 82,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee);

        Sanctum::actingAs(User::factory()->create(['role' => 'ssfgo', 'talent_group' => 'marching-band']));
        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])->assertOk();

        $scholarshipId = (int) DB::table('scholarships')->where('user_id', $traineeUser->id)->value('id');

        return ['traineeUser' => $traineeUser, 'scholarshipId' => $scholarshipId];
    }

    public function test_promoted_trainee_can_sign_their_evaluated_contract(): void
    {
        ['traineeUser' => $traineeUser, 'scholarshipId' => $scholarshipId] = $this->promoteTraineeForContractTest();
        $contractId = (int) DB::table('scholarship_contracts')->where('user_id', $traineeUser->id)->value('id');

        Sanctum::actingAs($traineeUser);
        $this->postJson("/api/v1/scholarship/contracts/{$contractId}/sign", [
            'signature' => UploadedFile::fake()->create('trainee.png', 10, 'image/png'),
        ])->assertOk();

        $this->assertNotNull(DB::table('scholarship_contracts')->where('id', $contractId)->value('signature_path'));
        $this->assertSame('pending', DB::table('scholarships')->where('id', $scholarshipId)->value('status'));
    }

    public function test_director_can_view_a_promoted_trainees_signature_on_their_contract(): void
    {
        ['traineeUser' => $traineeUser] = $this->promoteTraineeForContractTest();
        $contractId = (int) DB::table('scholarship_contracts')->where('user_id', $traineeUser->id)->value('id');

        Sanctum::actingAs($traineeUser);
        $this->postJson("/api/v1/scholarship/contracts/{$contractId}/sign", [
            'signature' => UploadedFile::fake()->create('trainee.png', 10, 'image/png'),
        ])->assertOk();

        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => $traineeUser->talent_group]));
        $this->getJson("/api/v1/scholarship/contracts/{$contractId}/signature?type=scholar")->assertOk();
    }

    public function test_ssfgo_approval_of_a_promotion_contract_makes_the_trainee_a_scholar(): void
    {
        ['traineeUser' => $traineeUser, 'scholarshipId' => $scholarshipId] = $this->promoteTraineeForContractTest();
        $this->setPromotionContractStatus($scholarshipId, 'pending_ssfgo_approval');
        $contractId = (int) DB::table('scholarship_contracts')->where('user_id', $traineeUser->id)->value('id');

        Sanctum::actingAs(User::factory()->create(['role' => 'ssfgo', 'talent_group' => 'marching-band']));
        $this->postJson("/api/v1/scholarship/contracts/{$contractId}/approve", [
            'signature' => UploadedFile::fake()->create('approver.png', 10, 'image/png'),
        ])->assertOk();

        $this->assertSame('completed', DB::table('scholarship_contracts')->where('id', $contractId)->value('status'));
        $this->assertSame('approved', DB::table('scholarships')->where('id', $scholarshipId)->value('status'));
        $this->assertSame('scholar', $traineeUser->fresh()->role);
    }

    public function test_director_changes_scholar_member_status_without_changing_completed_training_status(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $scholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'marching-band',
            'member_status' => 'active',
        ]);
        $trainee = Trainee::query()->create([
            'user_id' => $scholar->id,
            'status' => 'completed',
            'current_status' => 'completed',
        ]);

        Sanctum::actingAs($director);

        $this->patchJson("/api/v1/training/trainees/{$trainee->id}", [
            'member_status' => 'inactive',
        ])->assertOk();

        $this->assertSame('inactive', $scholar->fresh()->member_status);
        $this->assertSame('completed', $trainee->fresh()->current_status);
    }

    public function test_promotion_scholarship_waits_for_admin_and_stays_out_of_renewal_list(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo', 'talent_group' => 'marching-band']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        $evaluation = Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 82,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee);

        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])->assertOk();
        $scholarshipId = (int) DB::table('scholarships')->where('evaluation_id', $evaluation->id)->value('id');

        $this->getJson('/api/v1/scholarship/promotions')
            ->assertOk()
            ->assertJsonPath('data.0.id', $scholarshipId)
            ->assertJsonPath('data.0.status', 'pending');

        Sanctum::actingAs($director);
        $this->getJson('/api/v1/scholarship/renewals')
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/scholarship/promotions')
            ->assertOk()
            ->assertJsonPath('data.0.id', $scholarshipId);

        $otherDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        Sanctum::actingAs($otherDirector);
        $this->getJson('/api/v1/scholarship/promotions')
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->patchJson("/api/v1/scholarship/promotions/{$scholarshipId}/approve", [])->assertForbidden();

        Sanctum::actingAs($admin);
        $this->getJson('/api/v1/scholarship/renewals')
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->setPromotionContractStatus($scholarshipId, 'completed');
        $this->patchJson("/api/v1/scholarship/promotions/{$scholarshipId}/approve")
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');
        $this->patchJson("/api/v1/scholarship/promotions/{$scholarshipId}/approve")
            ->assertUnprocessable();

        $this->assertDatabaseHas('notifications', [
            'user_id' => $traineeUser->id,
            'title' => 'Scholarship approved',
        ]);
    }

    public function test_promotion_accept_is_refused_until_its_contract_is_completed(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo', 'talent_group' => 'marching-band']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 82,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee);

        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])->assertOk();
        $scholarshipId = (int) DB::table('scholarships')->where('user_id', $traineeUser->id)->value('id');

        $this->getJson('/api/v1/scholarship/promotions')
            ->assertOk()
            ->assertJsonPath('data.0.contract.status', 'evaluated');
        $this->patchJson("/api/v1/scholarship/promotions/{$scholarshipId}/approve")->assertUnprocessable();
        $this->assertDatabaseHas('scholarships', ['id' => $scholarshipId, 'status' => 'pending']);

        $this->setPromotionContractStatus($scholarshipId, 'completed');
        $this->patchJson("/api/v1/scholarship/promotions/{$scholarshipId}/approve")
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');
    }

    public function test_promotion_cannot_be_accepted_twice_from_concurrent_requests(): void
    {
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 82,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee);
        $admin = User::factory()->create(['role' => 'ssfgo', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])->assertOk();
        $scholarshipId = (int) DB::table('scholarships')->where('user_id', $traineeUser->id)->value('id');
        $this->setPromotionContractStatus($scholarshipId, 'completed');

        // Two requests that both loaded the scholarship before either one accepted it.
        $firstRequest = Scholarship::query()->findOrFail($scholarshipId);
        $secondRequest = Scholarship::query()->findOrFail($scholarshipId);
        $transitions = app(WorkflowTransitionService::class);
        $transitions->acceptPromotion($firstRequest);

        $this->expectException(DomainException::class);
        $transitions->acceptPromotion($secondRequest);
    }

    public function test_draft_final_evaluation_cannot_promote_trainee(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 82,
            'recommendation' => 'continue',
            'status' => 'draft',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee);

        Sanctum::actingAs($admin);

        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Promotion requires a passing trainee_final evaluation.');
    }

    public function test_draft_chapter_evaluation_does_not_satisfy_promotion_gate(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 82,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee);
        Evaluation::query()
            ->where('trainee_id', (int) $trainee->id)
            ->where('evaluation_type', 'chapter')
            ->where('chapter_number', 30)
            ->update(['status' => 'draft']);

        Sanctum::actingAs($admin);

        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Promotion requires a passing evaluation for all 30 training chapters.');
    }

    public function test_promotion_requires_all_chapters_and_at_least_75_percent_attendance(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 82,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee, 3, 1, 0, false);

        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Promotion requires completion of all 30 training chapters.');

        $this->preparePromotionRequirements($trainee, 2, 2, 1);
        $futureRecords = [];
        for ($offset = 1; $offset <= 10; $offset++) {
            $futureRecords[] = [
                'trainee_id' => (int) $trainee->id,
                'session_date' => Carbon::today()->addDays($offset)->toDateString(),
                'no_practice' => false,
                'status' => 'present',
                'created_at' => now(),
                'updated_at' => now(),
            ];
        }
        DB::table('attendance_records')->insert($futureRecords);
        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Promotion requires at least 75% training attendance. Every three excused sessions count as one absence, and no-practice sessions are excluded.');
    }

    public function test_unmarked_past_no_practice_session_is_not_counted_as_absent(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 82,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee, 3, 1, 0);
        DB::table('training_sessions')->insert([
            'session_date' => Carbon::today()->subDays(7)->toDateString(),
            'talent_group' => '*',
            'no_practice' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])
            ->assertJsonMissing(['message' => 'Promotion requires at least 75% training attendance. Every three excused sessions count as one absence, and no-practice sessions are excluded.']);
    }

    public function test_promotion_rejects_a_low_score_even_when_final_recommendation_says_continue(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'trainee_final',
            'rating' => 60,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
        ]);
        $this->preparePromotionRequirements($trainee);

        Sanctum::actingAs($admin);

        $this->postJson("/api/v1/training/trainees/{$trainee->id}/promote", [])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Promotion requires a passing trainee_final evaluation.');

        $this->assertDatabaseHas('users', [
            'id' => $traineeUser->id,
            'role' => 'trainee',
        ]);
    }

    public function test_editing_a_trainee_final_evaluation_applies_probation_and_deactivation_rules(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'final_evaluation_scheduled_at' => now(),
        ]);
        $this->preparePromotionRequirements($trainee);
        Sanctum::actingAs($admin);

        $evaluationId = (int) $this->postJson('/api/v1/training/evaluations', [
            'trainee_id' => $trainee->id,
            'rating' => 50,
            'recommendation' => 'discontinue',
            'evaluation_date' => Carbon::today()->toDateString(),
            'evaluation_type' => 'trainee_final',
        ])->assertCreated()->json('data.id');
        $this->assertNotNull($traineeUser->fresh()->deactivation_due_at);
        $this->assertFalse((bool) $trainee->fresh()->is_probationary);

        $this->patchJson("/api/v1/training/evaluations/{$evaluationId}", [
            'rating' => 90,
            'recommendation' => 'continue',
        ])->assertOk();
        $this->assertNull($traineeUser->fresh()->deactivation_due_at);
        $this->assertFalse((bool) $trainee->fresh()->is_probationary);

        $this->patchJson("/api/v1/training/evaluations/{$evaluationId}", [
            'rating' => 80,
            'recommendation' => 'probation',
        ])->assertOk();
        $this->assertNull($traineeUser->fresh()->deactivation_due_at);
        $this->assertTrue((bool) $trainee->fresh()->is_probationary);

        $this->patchJson("/api/v1/training/evaluations/{$evaluationId}", [
            'rating' => 50,
            'recommendation' => 'discontinue',
        ])->assertOk();
        $this->assertNotNull($traineeUser->fresh()->deactivation_due_at);
        $this->assertFalse((bool) $trainee->fresh()->is_probationary);

        $this->patchJson("/api/v1/training/evaluations/{$evaluationId}", [
            'status' => 'draft',
        ])->assertOk();
        $this->assertNull($traineeUser->fresh()->deactivation_due_at);
        $this->assertFalse((bool) $trainee->fresh()->is_probationary);
    }

    public function test_trainee_final_recommendation_must_match_score_ranges(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'final_evaluation_scheduled_at' => now(),
        ]);
        $this->preparePromotionRequirements($trainee);

        Sanctum::actingAs($admin);

        $this->postJson('/api/v1/training/evaluations', [
            'trainee_id' => $trainee->id,
            'rating' => 90,
            'recommendation' => 'waitlisted',
            'evaluation_date' => Carbon::today()->toDateString(),
            'evaluation_type' => 'trainee_final',
        ])->assertUnprocessable()->assertJsonValidationErrors('recommendation');

        $this->postJson('/api/v1/training/evaluations', [
            'trainee_id' => $trainee->id,
            'rating' => 65,
            'recommendation' => 'waitlisted',
            'evaluation_date' => Carbon::today()->toDateString(),
            'evaluation_type' => 'trainee_final',
        ])->assertCreated()->assertJsonPath('data.recommendation', 'waitlisted');

        $this->postJson('/api/v1/training/evaluations', [
            'trainee_id' => $trainee->id,
            'rating' => 65,
            'recommendation' => 'discontinue',
            'evaluation_date' => Carbon::today()->toDateString(),
            'evaluation_type' => 'trainee_final',
        ])->assertUnprocessable()->assertJsonValidationErrors('recommendation');
    }

    public function test_trainee_final_evaluation_can_only_be_submitted_on_its_scheduled_date(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'final_evaluation_scheduled_at' => Carbon::tomorrow()->setTime(12, 0),
        ]);
        $payload = [
            'trainee_id' => $trainee->id,
            'rating' => 80,
            'recommendation' => 'continue',
            'evaluation_date' => Carbon::today()->toDateString(),
            'evaluation_type' => 'trainee_final',
        ];

        Sanctum::actingAs($admin);

        $this->postJson('/api/v1/training/evaluations', $payload)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('scheduled_at');

        $trainee->update(['final_evaluation_scheduled_at' => now()]);
        $this->preparePromotionRequirements($trainee);
        $response = $this->postJson('/api/v1/training/evaluations', $payload)
            ->assertCreated()
            ->assertJsonPath('data.evaluation_type', 'trainee_final');

        $evaluationId = (int) $response->json('data.id');
        $trainee->update(['final_evaluation_scheduled_at' => Carbon::tomorrow()]);

        $this->patchJson("/api/v1/training/evaluations/{$evaluationId}", [
            'rating' => 90,
            'evaluation_type' => 'chapter',
            'chapter_number' => 1,
            'attempt_no' => 3,
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('scheduled_at');

        $this->assertDatabaseHas('evaluations', [
            'id' => $evaluationId,
            'evaluation_type' => 'trainee_final',
            'chapter_number' => null,
            'attempt_no' => 1,
        ]);
    }

    public function test_final_evaluation_assigns_scholarship_by_score_threshold(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        Sanctum::actingAs($admin);

        foreach ([74 => 0, 75 => 50, 84 => 50, 85 => 100] as $score => $expectedScholarship) {
            $traineeUser = User::factory()->create([
                'role' => 'trainee',
                'talent_group' => 'marching-band',
            ]);
            $trainee = Trainee::query()->create([
                'user_id' => $traineeUser->id,
                'current_status' => 'active',
                'final_evaluation_scheduled_at' => now(),
            ]);
            $this->preparePromotionRequirements($trainee);

            $response = $this->postJson('/api/v1/training/evaluations', [
                'trainee_id' => $trainee->id,
                'rating' => $score,
                'scholarship_percentage' => 50,
                'recommendation' => $score < 75 ? 'waitlisted' : 'continue',
                'evaluation_date' => Carbon::today()->toDateString(),
                'evaluation_type' => 'trainee_final',
            ])->assertCreated()
                ->assertJsonPath('data.scholarship_percentage', $expectedScholarship);

            $this->assertDatabaseHas('evaluations', [
                'id' => (int) $response->json('data.id'),
                'rating' => $score,
                'scholarship_percentage' => $expectedScholarship,
            ]);

            if ($score === 74) {
                $this->patchJson('/api/v1/training/evaluations/' . $response->json('data.id'), [
                    'rating' => 75,
                    'recommendation' => 'continue',
                    'scholarship_percentage' => 100,
                ])->assertOk()
                    ->assertJsonPath('data.scholarship_percentage', 50);
            }
        }
    }

    public function test_evaluation_edits_are_recorded_with_before_and_after_values(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        Sanctum::actingAs($admin);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'final_evaluation_scheduled_at' => now(),
        ]);
        $this->preparePromotionRequirements($trainee);

        $evaluationId = (int) $this->postJson('/api/v1/training/evaluations', [
            'trainee_id' => $trainee->id,
            'rating' => 74,
            'recommendation' => 'waitlisted',
            'evaluation_date' => Carbon::today()->toDateString(),
            'evaluation_type' => 'trainee_final',
        ])->assertCreated()->json('data.id');

        $this->patchJson('/api/v1/training/evaluations/' . $evaluationId, [
            'rating' => 75,
            'recommendation' => 'continue',
        ])->assertOk();

        $revisions = EvaluationRevision::query()->where('evaluation_id', $evaluationId)->orderBy('id')->get();
        $this->assertCount(2, $revisions);
        $this->assertSame('created', $revisions[0]->action);
        $this->assertNull($revisions[0]->before);
        $this->assertSame('updated', $revisions[1]->action);
        $this->assertSame($admin->id, $revisions[1]->changed_by);
        $this->assertSame(74, $revisions[1]->before['rating']);
        $this->assertSame(75, $revisions[1]->after['rating']);
    }

    public function test_scholars_cannot_submit_individual_renewal_applications(): void
    {
        $scholar = User::factory()->create(['role' => 'scholar']);
        Sanctum::actingAs($scholar);

        $this->postJson('/api/v1/scholarship/renewals', [])->assertMethodNotAllowed();
    }

    public function test_scholars_cannot_import_academic_records(): void
    {
        $scholar = User::factory()->create(['role' => 'scholar']);
        Sanctum::actingAs($scholar);

        $this->postJson('/api/v1/academic-records/import')->assertForbidden();
    }

    public function test_renewal_eligibility_uses_course_grades_and_prioritizes_d_over_ip(): void
    {
        $assess = static fn (array $grades, ?float $gpa = null): array => ScholarshipRenewalEligibility::assess(
            new AcademicRecord(['grades' => $grades, 'gpa' => $gpa])
        );

        $this->assertSame('eligible', $assess(['Course A' => '1.0', 'Course B' => '3.0'], 2.0)['status']);
        $this->assertSame('not_eligible', $assess(['Course A' => '3.1'], 2.0)['status']);
        $this->assertSame('not_eligible', $assess(['Course A' => '5.0'], 2.0)['status']);
        $this->assertSame('not_eligible', $assess(['Course A' => '2.0'], 3.1)['status']);
        $this->assertSame('not_eligible', $assess(['Course A' => '2.0'], 5.0)['status']);
        $this->assertSame('not_eligible', $assess(['Course A' => '3.1'])['status']);
        $this->assertSame('not_eligible', $assess([], 3.1)['status']);
        $this->assertSame('waiting', $assess(['Course A' => 'IP'], 2.0)['status']);
        $this->assertSame('not_eligible', $assess(['Course A' => 'IP', 'Course B' => 'D'], 2.0)['status']);
        $this->assertSame('waiting', $assess(['Course A' => '2.0'])['status']);
        $this->assertSame('waiting', $assess([], 2.0)['status']);
        $this->assertSame('eligible', $assess(['Course A' => '3.0'], 3.0)['status']);
        $this->assertSame('waiting', $assess(['Course A' => 'Pass'], 2.0)['status']);
        $this->assertSame(
            'Failed subject: Course A (3.25), which is over 3.0 and below the passing grade.',
            $assess(['Course A' => '3.25', 'Course B' => '2.0'], 2.5)['reason'],
        );
        $this->assertSame(
            'Failed subjects: Course A (3.25), Course B (3.50), which is over 3.0 and below the passing grade.',
            $assess(['Course A' => '3.25', 'Course B' => '3.5'], 2.5)['reason'],
        );
    }

    public function test_scholar_renewal_evaluation_allows_three_attempts_per_semester_and_failed_result_needs_reason(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $scholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
        ]);
        $this->seedAcademicRecord($scholar, '1st', 2026, 3.0);
        $this->seedEventAttendance($scholar, '1st', 2026, ['present', 'present', 'present', 'present']);
        $trainee = Trainee::query()->create([
            'user_id' => $scholar->id,
            'status' => 'active',
            'current_status' => 'active',
            'renewal_evaluation_scheduled_at' => Carbon::today(),
        ]);

        Sanctum::actingAs($director);
        $payload = [
            'trainee_id' => $trainee->id,
            'rating' => 60,
            'recommendation' => 'discontinue',
            'recommend_for_renewal' => false,
            'evaluation_date' => Carbon::today()->toDateString(),
            'evaluation_type' => 'scholar_renewal',
            'semester' => '1st',
            'academic_year' => '2026',
        ];

        $this->postJson('/api/v1/training/evaluations', $payload)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('notes');

        $payload['notes'] = 'The scholar did not meet the required evaluation standard.';
        $this->postJson('/api/v1/training/evaluations', $payload)
            ->assertCreated()
            ->assertJsonPath('data.attempt_no', 1);

        $this->getJson('/api/v1/training/evaluations')
            ->assertOk()
            ->assertJsonPath('data.0.attempts_remaining', 2);

        $this->postJson('/api/v1/training/evaluations', $payload)
            ->assertCreated()
            ->assertJsonPath('data.attempt_no', 2);
        $this->postJson('/api/v1/training/evaluations', $payload)
            ->assertCreated()
            ->assertJsonPath('data.attempt_no', 3);

        $this->postJson('/api/v1/training/evaluations', $payload)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('attempt_limit');
    }

    public function test_director_can_schedule_dropped_scholar_for_renewal_evaluation(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $scholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
        ]);
        $this->seedAcademicRecord($scholar, '1st', 2026, 2.0);
        DB::table('academic_records')->where('user_id', $scholar->id)
            ->update(['grades' => json_encode(['Subject' => 'D'], JSON_THROW_ON_ERROR)]);
        $trainee = Trainee::query()->create([
            'user_id' => $scholar->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);

        Sanctum::actingAs($director);
        $this->patchJson('/api/v1/training/trainees/' . $trainee->id, [
            'renewal_evaluation_scheduled_at' => Carbon::tomorrow()->setTime(10, 0)->toDateTimeString(),
            'renewal_evaluation_venue' => 'Music Room',
        ])
            ->assertOk();

        $this->assertDatabaseHas('trainees', [
            'id' => $trainee->id,
            'renewal_evaluation_venue' => 'Music Room',
        ]);
    }

    public function test_director_submits_group_report_and_admin_only_confirms_receipt(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $passedScholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'name' => 'Scholar Passed',
        ]);
        $failedScholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'name' => 'Scholar Failed',
        ]);
        $droppedScholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'name' => 'Scholar Dropped',
        ]);
        $inProgressScholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'name' => 'Scholar In Progress',
        ]);

        $this->seedAcademicRecord($passedScholar, '1st', 2026, 2.5);
        $this->seedAcademicRecord($failedScholar, '1st', 2026, 3.0);
        $this->seedAcademicRecord($droppedScholar, '1st', 2026, 3.0);
        $this->seedAcademicRecord($inProgressScholar, '1st', 2026, 3.0);
        DB::table('academic_records')->where('user_id', $droppedScholar->id)
            ->update(['grades' => json_encode(['Subject' => 'D'], JSON_THROW_ON_ERROR)]);
        DB::table('academic_records')->where('user_id', $inProgressScholar->id)
            ->update(['grades' => json_encode(['Subject' => 'IP'], JSON_THROW_ON_ERROR)]);

        foreach ([$passedScholar, $failedScholar] as $scholar) {
            $trainee = Trainee::query()->create([
                'user_id' => $scholar->id,
                'status' => 'active',
                'current_status' => 'active',
            ]);
            Evaluation::query()->create([
                'trainee_id' => $trainee->id,
                'evaluation_type' => 'scholar_renewal',
                'semester' => '1st',
                'academic_year' => '2026',
                'rating' => $scholar->id === $passedScholar->id ? 80 : 60,
                'recommendation' => $scholar->id === $passedScholar->id ? 'continue' : 'discontinue',
                'recommend_for_renewal' => $scholar->id === $passedScholar->id,
                'notes' => $scholar->id === $passedScholar->id ? null : 'The scholar did not meet the required standard.',
                'evaluation_date' => Carbon::today()->toDateString(),
                'attempt_no' => 1,
                'status' => 'submitted',
            ]);
        }

        $this->seedEventAttendance($passedScholar, '1st', 2026, ['present', 'present', 'present', 'present']);
        $this->seedEventAttendance($failedScholar, '1st', 2026, ['present', 'present', 'present', 'present']);

        Sanctum::actingAs($director);
        $reportPayload = [
            'semester' => '1st',
            'year' => 2026,
        ];
        $response = $this->postJson('/api/v1/scholarship/renewal-reports', $reportPayload)->assertCreated();

        $report = ScholarshipRenewalReport::query()->findOrFail($response->json('data.id'));
        $resultByScholarId = collect($report->results)->keyBy('scholar_id');
        $this->assertSame('passed', $resultByScholarId[$passedScholar->id]['evaluation_result']);
        $this->assertSame('failed', $resultByScholarId[$failedScholar->id]['evaluation_result']);
        $this->assertSame('Director marked this scholar as not recommended for renewal.', $resultByScholarId[$failedScholar->id]['evaluation_reason']);
        $this->assertSame('not_eligible', $resultByScholarId[$droppedScholar->id]['eligibility']);
        $this->assertSame('not_evaluated', $resultByScholarId[$droppedScholar->id]['evaluation_result']);
        $this->assertSame('waiting', $resultByScholarId[$inProgressScholar->id]['eligibility']);
        $this->assertSame('not_evaluated', $resultByScholarId[$inProgressScholar->id]['evaluation_result']);

        $cultural = User::factory()->create(['role' => 'cultural_arts_head']);
        Sanctum::actingAs($cultural);
        $this->patchJson('/api/v1/scholarship/renewal-reports/' . $report->id . '/confirm', [])
            ->assertOk()
            ->assertJsonPath('data.status', 'confirmed')
            ->assertJsonPath('data.confirmed_by', $cultural->id);
    }

    public function test_renewal_report_uses_the_latest_attempt_for_each_scholar(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club', 'name' => 'Scholar Retake']);
        $this->seedAcademicRecord($scholar, '1st', 2026, 2.5);
        $trainee = Trainee::query()->create([
            'user_id' => $scholar->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);

        // The passing attempt is inserted first so an unordered query would return the failed attempt last.
        foreach ([[2, 80], [1, 60]] as [$attemptNo, $rating]) {
            Evaluation::query()->create([
                'trainee_id' => $trainee->id,
                'evaluation_type' => 'scholar_renewal',
                'semester' => '1st',
                'academic_year' => '2026',
                'rating' => $rating,
                'recommendation' => $rating >= 75 ? 'continue' : 'discontinue',
                'recommend_for_renewal' => $rating >= 75,
                'notes' => $rating >= 75 ? null : 'Below the required standard.',
                'evaluation_date' => Carbon::today()->toDateString(),
                'attempt_no' => $attemptNo,
                'status' => 'submitted',
            ]);
        }
        $this->seedEventAttendance($scholar, '1st', 2026, ['present', 'present', 'present', 'present']);

        Sanctum::actingAs($director);
        $response = $this->postJson('/api/v1/scholarship/renewal-reports', ['semester' => '1st', 'year' => 2026])->assertCreated();

        $report = ScholarshipRenewalReport::query()->findOrFail($response->json('data.id'));
        $result = collect($report->results)->firstWhere('scholar_id', $scholar->id);
        $this->assertSame('passed', $result['evaluation_result']);
    }

    public function test_renewal_eligibility_requires_seventy_five_percent_event_attendance(): void
    {
        $record = new AcademicRecord([
            'gpa' => 2.5,
            'grades' => ['Subject' => '2.5'],
        ]);

        $this->assertSame('eligible', ScholarshipRenewalEligibility::assess($record, ['counted' => 4, 'attended' => 3, 'rate' => 75.0])['status']);
        $this->assertSame('not_eligible', ScholarshipRenewalEligibility::assess($record, ['counted' => 4, 'attended' => 2, 'rate' => 50.0])['status']);
        $this->assertSame('waiting', ScholarshipRenewalEligibility::assess($record, ['counted' => 0, 'attended' => 0, 'rate' => null])['status']);
        $this->assertSame('eligible', ScholarshipRenewalEligibility::assess($record)['status']);
    }

    public function test_renewal_evaluation_is_blocked_when_pending_or_when_grades_and_attendance_both_fail(): void
    {
        $pendingScholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $this->seedAcademicRecord($pendingScholar, '1st', 2026, 2.5);
        $this->assertNotNull(ScholarshipRenewalEligibility::evaluationBlockReason(
            AcademicRecord::query()->where('user_id', $pendingScholar->id)->first(),
        ));

        $bothFailed = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $this->seedAcademicRecord($bothFailed, '1st', 2026, 3.5);
        $this->seedEventAttendance($bothFailed, '1st', 2026, ['absent', 'absent', 'present', 'absent']);
        $this->assertNotNull(ScholarshipRenewalEligibility::evaluationBlockReason(
            AcademicRecord::query()->where('user_id', $bothFailed->id)->first(),
        ));

        $gradeOnlyFailed = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $this->seedAcademicRecord($gradeOnlyFailed, '1st', 2026, 3.5);
        $this->seedEventAttendance($gradeOnlyFailed, '1st', 2026, ['present', 'present', 'present', 'absent']);
        $this->assertNull(ScholarshipRenewalEligibility::evaluationBlockReason(
            AcademicRecord::query()->where('user_id', $gradeOnlyFailed->id)->first(),
        ));
    }

    public function test_renewal_evaluation_is_director_only_and_not_repeated_after_a_pass(): void
    {
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $this->seedAcademicRecord($scholar, '1st', 2026, 3.0);
        $this->seedEventAttendance($scholar, '1st', 2026, ['present', 'present', 'present', 'present']);
        $trainee = Trainee::query()->create([
            'user_id' => $scholar->id,
            'status' => 'active',
            'current_status' => 'active',
            'renewal_evaluation_scheduled_at' => Carbon::today(),
        ]);

        $payload = [
            'trainee_id' => $trainee->id,
            'rating' => 80,
            'recommendation' => 'continue',
            'recommend_for_renewal' => true,
            'evaluation_date' => Carbon::today()->toDateString(),
            'evaluation_type' => 'scholar_renewal',
            'semester' => '1st',
            'academic_year' => '2026',
        ];

        Sanctum::actingAs($ssfgo);
        $this->postJson('/api/v1/training/evaluations', $payload)->assertForbidden();

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/training/evaluations', $payload)->assertCreated();

        $this->postJson('/api/v1/training/evaluations', [
            ...$payload,
            'rating' => 60,
            'recommendation' => 'discontinue',
            'recommend_for_renewal' => false,
            'notes' => 'Second attempt after a pass.',
        ])->assertUnprocessable();
    }

    public function test_renewal_evaluation_endpoint_rejects_pending_scholar_before_saving(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $pendingScholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $this->seedAcademicRecord($pendingScholar, '1st', 2026, 2.5);
        $trainee = Trainee::query()->create([
            'user_id' => $pendingScholar->id,
            'status' => 'active',
            'current_status' => 'active',
            'renewal_evaluation_scheduled_at' => Carbon::today(),
        ]);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/training/evaluations', [
            'trainee_id' => $trainee->id,
            'rating' => 80,
            'recommendation' => 'continue',
            'recommend_for_renewal' => true,
            'evaluation_date' => Carbon::today()->toDateString(),
            'evaluation_type' => 'scholar_renewal',
            'semester' => '1st',
            'academic_year' => '2026',
            'notes' => 'Grades are not final yet.',
        ])->assertUnprocessable();

        $this->assertDatabaseMissing('evaluations', ['trainee_id' => $trainee->id]);
    }

    public function test_renewal_evaluation_date_is_always_today_regardless_of_client_value(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $this->seedAcademicRecord($scholar, '1st', 2026, 3.0);
        $this->seedEventAttendance($scholar, '1st', 2026, ['present', 'present', 'present', 'present']);
        $trainee = Trainee::query()->create([
            'user_id' => $scholar->id,
            'status' => 'active',
            'current_status' => 'active',
            'renewal_evaluation_scheduled_at' => Carbon::today(),
        ]);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/training/evaluations', [
            'trainee_id' => $trainee->id,
            'rating' => 60,
            'recommendation' => 'discontinue',
            'recommend_for_renewal' => false,
            'evaluation_date' => Carbon::yesterday()->toDateString(),
            'evaluation_type' => 'scholar_renewal',
            'semester' => '1st',
            'academic_year' => '2026',
            'notes' => 'Did not meet the standard this term.',
        ])->assertCreated();

        $stored = Evaluation::query()->where('trainee_id', $trainee->id)->firstOrFail()->evaluation_date;
        $this->assertTrue(Carbon::parse((string) $stored)->isToday());
    }

    public function test_academic_records_expose_grade_only_eligibility_separately_from_attendance(): void
    {
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $this->seedAcademicRecord($scholar, '1st', 2026, 2.5);
        $this->seedEventAttendance($scholar, '1st', 2026, ['present', 'present', 'absent', 'absent']);

        $row = collect($this->actingAs($ssfgo)->getJson('/api/v1/academic-records')->json('data'))
            ->firstWhere('user_id', $scholar->id);

        $this->assertSame('eligible', $row['renewal_grade_eligibility']['status']);
        $this->assertSame('not_eligible', $row['renewal_eligibility']['status']);
        $this->assertFalse($row['renewal_attendance']['met']);
    }

    public function test_renewal_attendance_counts_engagements_and_rehearsals_but_ignores_training_sessions(): void
    {
        $user = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $trainee = Trainee::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        $this->seedEventAttendance($user, '2nd', 2024, ['present', 'present', 'present', 'present', 'absent', 'excused']);
        AttendanceRecord::query()->create(['trainee_id' => $trainee->id, 'session_date' => '2024-02-20', 'status' => 'absent', 'no_practice' => false]);

        $summary = ScholarshipRenewalAttendance::summarize($user->id, '2nd', 2024);

        $this->assertSame(5, $summary['counted']);
        $this->assertSame(4, $summary['attended']);
        $this->assertEqualsWithDelta(80.0, $summary['rate'], 0.01);
        $this->assertCount(1, $summary['absences']);
    }

    public function test_renewal_attendance_counts_every_three_excused_as_one_absence_from_term_start(): void
    {
        $user = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $trainee = Trainee::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        $trainee->forceFill(['became_scholar_at' => '2024-02-05'])->save();
        $this->seedEventAttendance($user, '2nd', 2024, ['absent', 'present', 'present', 'present', 'present', 'present', 'present', 'excused', 'excused', 'excused']);

        $summary = ScholarshipRenewalAttendance::summarize($user->id, '2nd', 2024);

        $this->assertSame(8, $summary['counted']);
        $this->assertSame(6, $summary['attended']);
        $this->assertEqualsWithDelta(75.0, $summary['rate'], 0.01);
    }

    public function test_admin_approval_creates_approved_scholarship_linked_to_passed_evaluation(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $passedScholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'name' => 'Scholar Passed',
        ]);
        $lowAttendanceScholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'name' => 'Scholar Low Attendance',
        ]);
        $failedScholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'name' => 'Scholar Failed Renewal',
        ]);

        $this->seedAcademicRecord($passedScholar, '1st', 2026, 2.5);
        $this->seedAcademicRecord($lowAttendanceScholar, '1st', 2026, 2.5);
        $this->seedAcademicRecord($failedScholar, '1st', 2026, 2.5);
        $this->seedEventAttendance($passedScholar, '1st', 2026, ['present', 'present', 'present', 'present']);
        $this->seedEventAttendance($lowAttendanceScholar, '1st', 2026, ['present', 'present', 'absent', 'absent']);
        $this->seedEventAttendance($failedScholar, '1st', 2026, ['present', 'present', 'present', 'present']);

        $trainee = Trainee::query()->create([
            'user_id' => $passedScholar->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        $evaluation = Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'scholar_renewal',
            'semester' => '1st',
            'academic_year' => '2026',
            'rating' => 85,
            'recommendation' => 'continue',
            'recommend_for_renewal' => true,
            'scholarship_percentage' => 50,
            'evaluation_date' => Carbon::today()->toDateString(),
            'attempt_no' => 1,
            'status' => 'submitted',
        ]);
        ScholarshipContract::query()->create([
            'user_id' => $passedScholar->id,
            'semester' => '1st',
            'year' => 2026,
            'status' => ScholarshipContract::STATUS_COMPLETED,
        ]);
        $failedTrainee = Trainee::query()->create([
            'user_id' => $failedScholar->id,
            'status' => 'active',
            'current_status' => 'active',
        ]);
        Evaluation::query()->create([
            'trainee_id' => $failedTrainee->id,
            'evaluation_type' => 'scholar_renewal',
            'semester' => '1st',
            'academic_year' => '2026',
            'rating' => 60,
            'recommendation' => 'discontinue',
            'recommend_for_renewal' => false,
            'scholarship_percentage' => 0,
            'evaluation_date' => Carbon::today()->toDateString(),
            'attempt_no' => 1,
            'status' => 'submitted',
        ]);

        Sanctum::actingAs($director);
        $response = $this->postJson('/api/v1/scholarship/renewal-reports', [
            'semester' => '1st',
            'year' => 2026,
        ])->assertCreated();

        $resultByScholarId = collect($response->json('data.results'))->keyBy('scholar_id');
        $this->assertSame('not_eligible', $resultByScholarId[$lowAttendanceScholar->id]['eligibility']);
        $this->assertSame('passed', $resultByScholarId[$passedScholar->id]['evaluation_result']);
        $this->assertSame('failed', $resultByScholarId[$failedScholar->id]['evaluation_result']);

        $cultural = User::factory()->create(['role' => 'cultural_arts_head']);
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        Sanctum::actingAs($ssfgo);
        $this->patchJson('/api/v1/scholarship/renewal-reports/' . $response->json('data.id') . '/approve', [])
            ->assertConflict();

        Sanctum::actingAs($cultural);
        $this->patchJson('/api/v1/scholarship/renewal-reports/' . $response->json('data.id') . '/confirm', [])->assertOk();

        Sanctum::actingAs($cultural);
        $this->patchJson('/api/v1/scholarship/renewal-reports/' . $response->json('data.id') . '/approve', [])
            ->assertForbidden();

        Sanctum::actingAs($ssfgo);
        $this->patchJson('/api/v1/scholarship/renewal-reports/' . $response->json('data.id') . '/approve', [])
            ->assertOk()
            ->assertJsonPath('approved_count', 1)
            ->assertJsonPath('deactivation_scheduled_count', 1)
            ->assertJsonPath('data.status', 'approved');

        $this->assertDatabaseHas('scholarships', [
            'user_id' => $passedScholar->id,
            'evaluation_id' => $evaluation->id,
            'semester' => '2nd',
            'year' => 2027,
            'status' => 'approved',
        ]);
        $this->assertDatabaseMissing('scholarships', ['user_id' => $lowAttendanceScholar->id]);
        $this->assertSame('active', $passedScholar->fresh()->member_status);
        $this->assertNotSame('inactive', $failedScholar->fresh()->member_status);
        $this->assertNotNull($failedScholar->fresh()->deactivation_due_at);
        $this->assertNull($passedScholar->fresh()->deactivation_due_at);
    }

    public function test_summer_approval_saves_summer_alongside_the_first_semester_renewal(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $cultural = User::factory()->create(['role' => 'cultural_arts_head']);
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);

        $this->seedAcademicRecord($scholar, '2nd', 2026, 2.5);
        $this->seedEventAttendance($scholar, '2nd', 2026, ['present', 'present', 'present', 'present']);
        $trainee = Trainee::query()->create(['user_id' => $scholar->id, 'status' => 'active', 'current_status' => 'active']);
        $evaluation = Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'scholar_renewal',
            'semester' => '2nd',
            'academic_year' => '2026',
            'rating' => 85,
            'recommendation' => 'continue',
            'recommend_for_renewal' => true,
            'scholarship_percentage' => 50,
            'evaluation_date' => Carbon::today()->toDateString(),
            'attempt_no' => 1,
            'status' => 'submitted',
        ]);
        ScholarshipContract::query()->create([
            'user_id' => $scholar->id,
            'semester' => '2nd',
            'year' => 2026,
            'status' => ScholarshipContract::STATUS_COMPLETED,
        ]);

        Sanctum::actingAs($director);
        $reportId = $this->postJson('/api/v1/scholarship/renewal-reports', [
            'semester' => '2nd',
            'year' => 2026,
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($cultural);
        $this->patchJson('/api/v1/scholarship/renewal-reports/' . $reportId . '/confirm', [])->assertOk();

        Sanctum::actingAs($ssfgo);
        $this->patchJson('/api/v1/scholarship/renewal-reports/' . $reportId . '/approve', [
            'summer_scholar_ids' => [$scholar->id],
        ])->assertOk();

        $this->assertDatabaseHas('scholarships', [
            'user_id' => $scholar->id,
            'evaluation_id' => $evaluation->id,
            'semester' => 'Summer',
            'year' => 2026,
            'status' => 'approved',
        ]);
        $this->assertDatabaseHas('scholarships', [
            'user_id' => $scholar->id,
            'evaluation_id' => $evaluation->id,
            'semester' => '1st',
            'year' => 2026,
            'status' => 'approved',
        ]);
    }

    public function test_failed_scholar_is_deactivated_only_after_the_seven_day_grace_period(): void
    {
        $scholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'member_status' => 'active',
        ]);
        $deactivation = app(AccountDeactivationService::class);
        $deactivation->schedule($scholar);

        Carbon::setTestNow(Carbon::now()->addDays(6));
        $this->artisan('accounts:deactivate-failed')->assertSuccessful();
        $this->assertSame('active', $scholar->fresh()->member_status);

        Carbon::setTestNow(Carbon::now()->addDays(2));
        $this->artisan('accounts:deactivate-failed')->assertSuccessful();
        $this->assertSame('inactive', $scholar->fresh()->member_status);
        $this->assertNull($scholar->fresh()->deactivation_due_at);

        Carbon::setTestNow();
    }

    public function test_director_requests_term_grades_and_ssfgo_fulfills_after_import(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        $scholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'student_id' => 'STU-RENEWAL',
        ]);
        User::factory()->create([
            'role' => 'trainee',
            'talent_group' => 'glee-club',
            'name' => 'Trainee Not In Renewal',
        ]);

        Sanctum::actingAs($director);
        $requestResponse = $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '1st',
            'year' => 2026,
            'incoming_semester' => '2nd',
            'incoming_year' => 2027,
            'scholar_ids' => [$scholar->id],
        ])->assertCreated();
        $gradeRequestId = $requestResponse->json('data.id');

        Sanctum::actingAs($ssfgo);
        $this->getJson('/api/v1/scholarship/grade-requests')
            ->assertOk()
            ->assertJsonPath('data.0.id', $gradeRequestId)
            ->assertJsonPath('data.0.needs_grades.0.name', $scholar->name)
            ->assertJsonCount(1, 'data.0.needs_grades');
        $this->patchJson('/api/v1/scholarship/grade-requests/' . $gradeRequestId . '/fulfill', [])
            ->assertUnprocessable()
            ->assertJsonPath('missing_scholars.0', $scholar->name);

        $wrongTermFile = UploadedFile::fake()->createWithContent(
            'wrong-term.csv',
            "student_id,semester,year,gpa,Mathematics\nSTU-RENEWAL,2nd,2026,2.5,2.0\n",
        );
        $this->withHeaders(['Accept' => 'application/json'])->post('/api/v1/academic-records/import', [
            'file' => $wrongTermFile,
            'grade_request_id' => $gradeRequestId,
        ])->assertUnprocessable();

        $gradeFile = UploadedFile::fake()->createWithContent(
            'renewal-grades.csv',
            "student_id,semester,year,gpa,Mathematics\nSTU-RENEWAL,1st,2026,2.5,2.0\n",
        );
        $this->post('/api/v1/academic-records/import', [
            'file' => $gradeFile,
            'grade_request_id' => $gradeRequestId,
        ])->assertCreated();

        $this->getJson('/api/v1/scholarship/grade-requests')
            ->assertOk()
            ->assertJsonPath('data.0.needs_grades', []);
        $this->patchJson('/api/v1/scholarship/grade-requests/' . $gradeRequestId . '/fulfill', [])
            ->assertOk()
            ->assertJsonPath('data.status', 'fulfilled')
            ->assertJsonPath('data.fulfilled_by', $ssfgo->id);

        $this->assertDatabaseHas('notifications', [
            'user_id' => $director->id,
            'title' => 'Scholarship grades are available',
            'related_id' => (string) $gradeRequestId,
        ]);
    }

    public function test_cultural_arts_head_cannot_fulfill_grade_requests(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $cultural = User::factory()->create(['role' => 'cultural_arts_head']);
        $scholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'student_id' => 'STU-CAH-FULFILL',
        ]);

        Sanctum::actingAs($director);
        $gradeRequestId = $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '1st',
            'year' => 2026,
            'incoming_semester' => '2nd',
            'incoming_year' => 2027,
            'scholar_ids' => [$scholar->id],
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($cultural);
        $this->patchJson('/api/v1/scholarship/grade-requests/' . $gradeRequestId . '/fulfill', [])
            ->assertForbidden();
    }

    public function test_grade_requests_are_visible_only_within_the_requesting_talent_group(): void
    {
        $requestingDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $sameGroupDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $otherGroupDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $gleeScholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $bandScholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);

        Sanctum::actingAs($requestingDirector);
        $requestId = $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '1st',
            'year' => 2026,
            'incoming_semester' => '2nd',
            'incoming_year' => 2027,
            'scholar_ids' => [$gleeScholar->id],
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($sameGroupDirector);
        $this->getJson('/api/v1/scholarship/grade-requests')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $requestId);

        Sanctum::actingAs($otherGroupDirector);
        $this->getJson('/api/v1/scholarship/grade-requests')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '1st',
            'year' => 2026,
            'incoming_semester' => '2nd',
            'incoming_year' => 2027,
            'scholar_ids' => [$bandScholar->id],
        ])->assertCreated()
            ->assertJsonPath('data.talent_group', 'marching-band');

        $this->assertDatabaseCount('scholarship_grade_requests', 2);
    }

    public function test_grade_requests_only_include_active_scholars(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        $activeScholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'member_status' => 'active',
            'name' => 'Active Scholar',
        ]);
        $inactiveScholar = User::factory()->create([
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'member_status' => 'inactive',
            'name' => 'Inactive Scholar',
        ]);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '1st',
            'year' => 2026,
            'incoming_semester' => '2nd',
            'incoming_year' => 2027,
            'scholar_ids' => [$inactiveScholar->id],
        ])->assertUnprocessable()
            ->assertJsonPath('invalid_scholar_ids.0', $inactiveScholar->id);
        $this->assertDatabaseCount('scholarship_grade_requests', 0);

        $gradeRequestId = $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '1st',
            'year' => 2026,
            'incoming_semester' => '2nd',
            'incoming_year' => 2027,
            'scholar_ids' => [$activeScholar->id],
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($ssfgo);
        $this->getJson('/api/v1/scholarship/grade-requests')
            ->assertOk()
            ->assertJsonPath('data.0.id', $gradeRequestId)
            ->assertJsonCount(1, 'data.0.needs_grades')
            ->assertJsonPath('data.0.needs_grades.0.name', 'Active Scholar');
    }

    public function test_grade_request_must_come_from_the_term_before_the_incoming_renewal(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '2nd',
            'year' => 2027,
            'incoming_semester' => '2nd',
            'incoming_year' => 2027,
            'scholar_ids' => [$scholar->id],
        ])->assertUnprocessable()
            ->assertJsonPath('message', 'To renew scholars for 2nd 2027, grades must be requested from 1st 2026.');
        $this->assertDatabaseCount('scholarship_grade_requests', 0);
    }

    public function test_summer_renewal_requires_second_semester_grades_of_the_same_year(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '1st',
            'year' => 2026,
            'incoming_semester' => 'summer',
            'incoming_year' => 2026,
            'scholar_ids' => [$scholar->id],
        ])->assertUnprocessable()
            ->assertJsonPath('message', 'To renew scholars for summer 2026, grades must be requested from 2nd 2026.');

        $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '2nd',
            'year' => 2026,
            'incoming_semester' => 'summer',
            'incoming_year' => 2026,
            'scholar_ids' => [$scholar->id],
        ])->assertCreated()
            ->assertJsonPath('data.semester', '2nd')
            ->assertJsonPath('data.year', 2026);
    }

    public function test_first_semester_renewal_does_not_require_summer(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '2nd',
            'year' => 2026,
            'incoming_semester' => '1st',
            'incoming_year' => 2026,
            'scholar_ids' => [$scholar->id],
        ])->assertCreated()
            ->assertJsonPath('data.semester', '2nd')
            ->assertJsonPath('data.year', 2026);
    }

    public function test_summer_selection_is_saved_on_the_grade_request_and_prefills_the_approval(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $cultural = User::factory()->create(['role' => 'cultural_arts_head']);
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);

        $this->seedAcademicRecord($scholar, '2nd', 2026, 2.5);
        $this->seedEventAttendance($scholar, '2nd', 2026, ['present', 'present', 'present', 'present']);
        $trainee = Trainee::query()->create(['user_id' => $scholar->id, 'status' => 'active', 'current_status' => 'active']);
        Evaluation::query()->create([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'scholar_renewal',
            'semester' => '2nd',
            'academic_year' => '2026',
            'rating' => 85,
            'recommendation' => 'continue',
            'recommend_for_renewal' => true,
            'scholarship_percentage' => 50,
            'evaluation_date' => Carbon::today()->toDateString(),
            'attempt_no' => 1,
            'status' => 'submitted',
        ]);
        ScholarshipContract::query()->create([
            'user_id' => $scholar->id,
            'semester' => '2nd',
            'year' => 2026,
            'status' => ScholarshipContract::STATUS_COMPLETED,
        ]);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '2nd',
            'year' => 2026,
            'incoming_semester' => 'summer',
            'incoming_year' => 2026,
            'scholar_ids' => [$scholar->id],
        ])->assertCreated();

        $this->assertSame(
            [$scholar->id],
            ScholarshipGradeRequest::query()->where('semester', '2nd')->where('year', 2026)->firstOrFail()->summer_scholar_ids,
        );

        $reportId = $this->postJson('/api/v1/scholarship/renewal-reports', [
            'semester' => '2nd',
            'year' => 2026,
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($cultural);
        $this->patchJson('/api/v1/scholarship/renewal-reports/' . $reportId . '/confirm', [])->assertOk();

        // No summer_scholar_ids in the body: the approval uses the Director's saved selection.
        Sanctum::actingAs($ssfgo);
        $this->patchJson('/api/v1/scholarship/renewal-reports/' . $reportId . '/approve', [])->assertOk();

        $this->assertDatabaseHas('scholarships', ['user_id' => $scholar->id, 'semester' => 'Summer', 'year' => 2026, 'status' => 'approved']);
        $this->assertDatabaseHas('scholarships', ['user_id' => $scholar->id, 'semester' => '1st', 'year' => 2026, 'status' => 'approved']);
        $this->assertDatabaseMissing('scholarships', ['user_id' => $scholar->id, 'year' => 2027]);
    }

    public function test_summer_selection_is_recorded_after_second_semester_grades_are_fulfilled(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        $gradeRequest = ScholarshipGradeRequest::query()->create([
            'talent_group' => 'glee-club',
            'semester' => '2nd',
            'year' => 2026,
            'status' => 'fulfilled',
            'requested_by' => $director->id,
            'requested_at' => Carbon::now(),
        ]);
        $gradeRequest->scholars()->attach($scholar->id);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '2nd',
            'year' => 2026,
            'incoming_semester' => 'summer',
            'incoming_year' => 2026,
            'scholar_ids' => [$scholar->id],
        ])->assertOk()->assertJsonPath('already_requested', true);

        $this->assertSame([$scholar->id], $gradeRequest->fresh()->summer_scholar_ids);

        $this->postJson('/api/v1/scholarship/grade-requests', [
            'semester' => '2nd',
            'year' => 2026,
            'incoming_semester' => '1st',
            'incoming_year' => 2026,
            'scholar_ids' => [$scholar->id],
        ])->assertConflict();
    }

    public function test_ssfgo_import_accepts_bom_and_spaced_header_names(): void
    {
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        User::factory()->create([
            'role' => 'scholar',
            'student_id' => 'STU-2001',
        ]);
        Sanctum::actingAs($ssfgo);

        $file = UploadedFile::fake()->createWithContent(
            'grades.csv',
            "\xEF\xBB\xBF\"Student ID\",Semester,Year,GPA,Mathematics\nSTU-2001,1st,2026,2.5,2.0\n",
        );

        $this->post('/api/v1/academic-records/import', ['file' => $file])
            ->assertStatus(201);
    }

    public function test_ssfgo_import_lists_found_columns_when_student_id_is_missing(): void
    {
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        Sanctum::actingAs($ssfgo);

        $file = UploadedFile::fake()->createWithContent(
            'grades.csv',
            "Name,Semester,Year,GPA\nJuan,1st,2026,2.5\n",
        );

        $this->post('/api/v1/academic-records/import', ['file' => $file])
            ->assertUnprocessable()
            ->assertJsonPath('message', "CSV is missing the required 'student_id' column. Found columns: name, semester, year, gpa.");
    }

    public function test_ssfgo_import_updates_records_and_audits_each_change(): void
    {
        $ssfgo = User::factory()->create(['role' => 'ssfgo']);
        $scholar = User::factory()->create([
            'role' => 'scholar',
            'student_id' => 'STU-1001',
        ]);
        if (Schema::hasTable('talent_groups') && Schema::hasColumn('users', 'talent_group_id')) {
            $talentGroupId = DB::table('talent_groups')->insertGetId([
                'slug' => 'marching-band',
                'name' => 'Marching Band',
            ]);
            $scholar->update(['talent_group_id' => $talentGroupId]);
        }
        Sanctum::actingAs($ssfgo);

        foreach (['1.50', '1.80'] as $gpa) {
            $file = UploadedFile::fake()->createWithContent(
                'ssfgo-grades.csv',
                "student_id,semester,year,gpa,Mathematics\nSTU-1001,1st,2026,{$gpa},A\n",
            );

            $this->post('/api/v1/academic-records/import', ['file' => $file])
                ->assertStatus(201);
        }

        $response = $this->getJson('/api/v1/academic-records')
            ->assertOk()
            ->assertJsonPath('data.0.gpa', 1.8)
            ->assertJsonPath('data.0.grades.mathematics', 'A')
            ->assertJsonPath('data.0.user.name', $scholar->name);
        if (Schema::hasTable('talent_groups') && Schema::hasColumn('users', 'talent_group_id')) {
            $response->assertJsonPath('data.0.user.talent_group', 'marching-band');
        }

        $this->assertDatabaseHas('academic_records', [
            'user_id' => $scholar->id,
            'semester' => '1st',
            'year' => 2026,
            'gpa' => 1.80,
        ]);
        $this->assertSame(2, DB::table('academic_record_audits')->count());
        $this->assertDatabaseHas('academic_record_audits', [
            'actor_id' => $ssfgo->id,
            'action' => 'updated',
            'row_number' => 2,
        ]);
    }

    public function test_director_without_talent_group_is_refused_group_scoped_lists(): void
    {
        $unassigned = User::factory()->create(['role' => 'director', 'talent_group' => null]);
        Sanctum::actingAs($unassigned);

        $this->getJson('/api/v1/announcements')->assertForbidden();
        $this->getJson('/api/v1/scholarship/renewals')->assertForbidden();
    }

    public function test_profile_photo_upload_without_an_application_does_not_fabricate_one(): void
    {
        Storage::fake('public');
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($scholar);

        $onePixelPng = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=');
        $this->patchJson('/api/v1/me', [
            'photo' => UploadedFile::fake()->createWithContent('photo.png', $onePixelPng),
        ])->assertUnprocessable();

        $this->assertDatabaseMissing('applications', ['user_id' => $scholar->id]);
    }

    public function test_applicant_photo_signing_is_limited_to_authorized_viewers(): void
    {
        Storage::fake('private');
        $path = 'application-photos/applicant.png';
        Storage::disk('private')->put($path, 'png-bytes');

        $applicant = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        DB::table('applications')->insert([
            'user_id' => $applicant->id,
            'talent_group' => 'marching-band',
            'status' => 'pending',
            'photo_path' => $path,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->getJson('/api/v1/photos/sign?path=' . urlencode($path))->assertUnauthorized();

        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => 'dance-club']));
        $this->getJson('/api/v1/photos/sign?path=' . urlencode($path))->assertForbidden();

        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']));
        $signedUrl = $this->getJson('/api/v1/photos/sign?path=' . urlencode($path))
            ->assertOk()
            ->json('data.url');
        $this->assertNotEmpty($signedUrl);

        $this->getJson('/api/v1/photos/view?path=' . urlencode($path))->assertForbidden();
    }

    public function test_only_officer_roles_save_a_profile_suffix(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'dance-club']);
        Sanctum::actingAs($director);

        $this->patchJson('/api/v1/me', ['suffix' => ' PhD '])
            ->assertOk()
            ->assertJsonPath('suffix', 'PhD')
            ->assertJsonPath('display_name', $director->name.', PhD');
        $this->assertSame('PhD', $director->fresh()->suffix);

        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'dance-club']);
        Sanctum::actingAs($scholar);

        $this->patchJson('/api/v1/me', ['suffix' => 'PhD'])->assertOk();
        $this->assertNull($scholar->fresh()->suffix);
    }

    public function test_evaluator_without_talent_group_sees_trainees_from_every_group(): void
    {
        $bandTrainee = $this->createTraineeInGroup('marching-band');
        $gleeTrainee = $this->createTraineeInGroup('glee-club');

        Sanctum::actingAs(User::factory()->create(['role' => 'evaluator', 'talent_group' => null]));

        $ids = collect($this->getJson('/api/v1/training/trainees')->assertOk()->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($bandTrainee->id));
        $this->assertTrue($ids->contains($gleeTrainee->id));
    }

    public function test_director_trainee_list_stays_limited_to_their_talent_group(): void
    {
        $bandTrainee = $this->createTraineeInGroup('marching-band');
        $gleeTrainee = $this->createTraineeInGroup('glee-club');

        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']));

        $ids = collect($this->getJson('/api/v1/training/trainees')->assertOk()->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($bandTrainee->id));
        $this->assertFalse($ids->contains($gleeTrainee->id));
    }

    public function test_director_without_talent_group_is_still_forbidden_from_training(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => null]));

        $this->getJson('/api/v1/training/trainees')->assertForbidden();
    }

    public function test_evaluator_announcement_is_filed_under_payload_group_not_their_own(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'evaluator', 'talent_group' => null]));

        $this->postJson('/api/v1/announcements', [
            'category' => 'General',
            'date' => '2026-01-10',
            'title' => 'Glee rehearsal moved',
            'description' => 'Rehearsal moved to Room 2.',
            'talent_group' => 'glee-club',
        ])->assertCreated()->assertJsonPath('data.talent_group', 'glee-club');
    }

    public function test_director_announcement_is_stamped_with_their_own_group(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']));

        $this->postJson('/api/v1/announcements', [
            'category' => 'General',
            'date' => '2026-01-10',
            'title' => 'Band call time',
            'description' => 'Call time is 3 PM.',
            'talent_group' => 'glee-club',
        ])->assertCreated()->assertJsonPath('data.talent_group', 'marching-band');
    }

    public function test_evaluator_attendance_session_requires_a_valid_talent_group(): void
    {
        $this->seedTalentGroups(['marching-band']);
        Sanctum::actingAs(User::factory()->create(['role' => 'evaluator', 'talent_group' => null]));

        $this->postJson('/api/v1/training/attendance/sessions', ['session_date' => '2026-01-10'])
            ->assertStatus(422);
        $this->postJson('/api/v1/training/attendance/sessions', [
            'session_date' => '2026-01-10',
            'talent_group' => 'not-a-group',
        ])->assertStatus(422);
        $this->assertSame(0, DB::table('training_sessions')->count());

        $this->postJson('/api/v1/training/attendance/sessions', [
            'session_date' => '2026-01-10',
            'talent_group' => 'marching-band',
        ])->assertOk();
        $this->assertTrue(DB::table('training_sessions')
            ->where('talent_group', 'marching-band')
            ->whereDate('session_date', '2026-01-10')
            ->exists());
    }

    public function test_evaluator_attendance_batch_rejects_trainees_from_another_group(): void
    {
        $this->seedTalentGroups(['marching-band', 'glee-club']);
        $bandTrainee = $this->createTraineeInGroup('marching-band');
        $gleeTrainee = $this->createTraineeInGroup('glee-club');
        Sanctum::actingAs(User::factory()->create(['role' => 'evaluator', 'talent_group' => null]));

        $this->postJson('/api/v1/training/attendance/batch', [
            'session_date' => '2026-01-10',
            'talent_group' => 'marching-band',
            'records' => [
                ['trainee_id' => $bandTrainee->id, 'status' => 'present'],
                ['trainee_id' => $gleeTrainee->id, 'status' => 'present'],
            ],
        ])->assertStatus(422);
        $this->assertSame(0, DB::table('attendance_records')->count());
    }

    public function test_evaluator_attendance_delete_requires_group_and_removes_only_that_group(): void
    {
        $this->seedTalentGroups(['marching-band', 'glee-club']);
        $bandTrainee = $this->createTraineeInGroup('marching-band');
        $gleeTrainee = $this->createTraineeInGroup('glee-club');
        $this->seedAttendanceForDate($bandTrainee->id, 'marching-band', '2026-01-10');
        $this->seedAttendanceForDate($gleeTrainee->id, 'glee-club', '2026-01-10');
        Sanctum::actingAs(User::factory()->create(['role' => 'evaluator', 'talent_group' => null]));

        $this->deleteJson('/api/v1/training/attendance/session/2026-01-10')->assertStatus(422);
        $this->deleteJson('/api/v1/training/attendance/session/2026-01-10?talent_group=not-a-group')->assertStatus(422);
        $this->assertSame(2, DB::table('attendance_records')->count());

        $this->deleteJson('/api/v1/training/attendance/session/2026-01-10?talent_group=marching-band')->assertOk();
        $this->assertSame(1, DB::table('attendance_records')->count());
        $this->assertSame($gleeTrainee->id, (int) DB::table('attendance_records')->value('trainee_id'));
        $this->assertTrue(DB::table('training_sessions')
            ->where('talent_group', 'glee-club')
            ->whereDate('session_date', '2026-01-10')
            ->exists());
    }

    public function test_evaluator_clear_attendance_requires_group_and_clears_only_that_group(): void
    {
        $this->seedTalentGroups(['marching-band', 'glee-club']);
        $bandTrainee = $this->createTraineeInGroup('marching-band');
        $gleeTrainee = $this->createTraineeInGroup('glee-club');
        $this->seedAttendanceForDate($bandTrainee->id, 'marching-band', '2026-01-10');
        $this->seedAttendanceForDate($gleeTrainee->id, 'glee-club', '2026-01-10');
        Sanctum::actingAs(User::factory()->create(['role' => 'evaluator', 'talent_group' => null]));

        $this->deleteJson('/api/v1/training/attendance')->assertStatus(422);
        $this->assertSame(2, DB::table('attendance_records')->count());

        $this->deleteJson('/api/v1/training/attendance?talent_group=glee-club')->assertOk();
        $this->assertSame(1, DB::table('attendance_records')->count());
        $this->assertSame($bandTrainee->id, (int) DB::table('attendance_records')->value('trainee_id'));
    }

    public function test_evaluator_attendance_session_list_filters_by_talent_group_and_directors_stay_scoped(): void
    {
        $this->seedTalentGroups(['marching-band', 'glee-club']);
        $bandTrainee = $this->createTraineeInGroup('marching-band');
        $gleeTrainee = $this->createTraineeInGroup('glee-club');
        $this->seedAttendanceForDate($bandTrainee->id, 'marching-band', '2026-01-10');
        $this->seedAttendanceForDate($gleeTrainee->id, 'glee-club', '2026-01-11');

        Sanctum::actingAs(User::factory()->create(['role' => 'evaluator', 'talent_group' => null]));
        $this->getJson('/api/v1/training/attendance/sessions')
            ->assertOk()
            ->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/training/attendance/sessions?talent_group=glee-club')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.session_date', '2026-01-11');
        $this->getJson('/api/v1/training/attendance/sessions?talent_group=not-a-group')->assertStatus(422);

        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']));
        $this->getJson('/api/v1/training/attendance/sessions?talent_group=glee-club')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.session_date', '2026-01-10');
    }

    private function seedTalentGroups(array $slugs): void
    {
        foreach ($slugs as $slug) {
            DB::table('talent_groups')->insertOrIgnore([
                'slug' => $slug,
                'name' => $slug,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    private function seedAttendanceForDate(int $traineeId, string $group, string $date): void
    {
        DB::table('training_sessions')->insert([
            'session_date' => $date,
            'talent_group' => $group,
            'no_practice' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('attendance_records')->insert([
            'trainee_id' => $traineeId,
            'session_date' => $date,
            'no_practice' => false,
            'status' => 'present',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function createTraineeInGroup(string $group): object
    {
        $user = User::factory()->create(['role' => 'trainee', 'talent_group' => $group]);
        $traineeId = DB::table('trainees')->insertGetId([
            'user_id' => $user->id,
            'status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return (object) ['id' => $traineeId];
    }
}

