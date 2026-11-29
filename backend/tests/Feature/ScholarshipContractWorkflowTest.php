<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\ScholarshipContract;
use App\Models\Trainee;
use App\Models\User;
use App\Services\NotificationService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class ScholarshipContractWorkflowTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->ensureSchema();
        DB::table('scholarship_contracts')->delete();
        DB::table('academic_records')->delete();
        DB::table('engagement_attendances')->delete();
        DB::table('notifications')->delete();
        DB::table('users')->delete();

        Storage::fake('private');
    }

    private function ensureSchema(): void
    {
        if (! Schema::hasTable('users')) {
            Schema::create('users', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->string('email')->unique();
                $table->timestamp('email_verified_at')->nullable();
                $table->string('password');
                $table->string('role', 30)->default('student');
                $table->string('member_status', 20)->nullable();
                $table->string('talent_group', 60)->nullable();
                $table->string('student_id', 50)->nullable();
                $table->string('phone', 30)->nullable();
                $table->string('year_level', 30)->nullable();
                $table->string('course', 120)->nullable();
                $table->string('department', 120)->nullable();
                $table->rememberToken();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('trainees')) {
            Schema::create('trainees', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->unsignedBigInteger('application_id')->nullable();
                $table->timestamp('became_scholar_at')->nullable();
                $table->string('current_status', 30)->nullable();
                $table->date('date_joined')->nullable();
                $table->timestamp('deleted_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('talent_groups')) {
            Schema::create('talent_groups', function (Blueprint $table): void {
                $table->id();
                $table->string('slug', 60)->unique();
                $table->string('name', 120);
            });
        }

        if (! Schema::hasTable('applications')) {
            Schema::create('applications', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id')->nullable();
                $table->string('talent_group', 60)->nullable();
                $table->unsignedBigInteger('talent_group_id')->nullable();
                $table->string('status', 40)->default('pending');
                $table->timestamp('deleted_at')->nullable();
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

        if (! Schema::hasTable('scholarship_contracts')) {
            $migration = require database_path('migrations/2026_11_18_000002_create_scholarship_contracts_table.php');
            $migration->up();
        }

        if (! Schema::hasColumn('scholarship_contracts', 'director_signature_path')) {
            $migration = require database_path('migrations/2026_11_18_000003_add_director_signature_to_scholarship_contracts_table.php');
            $migration->up();
        }

        if (! Schema::hasColumn('scholarship_contracts', 'director_signed_by')) {
            $migration = require database_path('migrations/2026_11_18_000004_add_signers_to_scholarship_contracts_table.php');
            $migration->up();
        }

        if (! Schema::hasColumn('scholarship_contracts', 'endorser_signature_path')) {
            $migration = require database_path('migrations/2026_11_18_000005_add_endorser_signature_to_scholarship_contracts_table.php');
            $migration->up();
        }

        if (! Schema::hasColumn('scholarship_contracts', 'evaluation_venue')) {
            $migration = require database_path('migrations/2026_11_18_000006_add_evaluation_venue_to_scholarship_contracts_table.php');
            $migration->up();
        }

        if (! Schema::hasColumn('scholarship_contracts', 'acknowledged_at')) {
            $migration = require database_path('migrations/2026_11_19_000002_add_acknowledged_at_to_scholarship_contracts_table.php');
            $migration->up();
        }

        if (! Schema::hasColumn('scholarship_contracts', 'signing_deadline_at')) {
            $migration = require database_path('migrations/2026_11_21_000002_add_signing_deadline_to_scholarship_contracts_table.php');
            $migration->up();
        }

        if (! Schema::hasColumn('scholarship_contracts', 'last_reminded_at')) {
            $migration = require database_path('migrations/2026_11_21_000003_add_last_reminded_at_to_scholarship_contracts_table.php');
            $migration->up();
        }

        if (! Schema::hasColumn('scholarship_contracts', 'reschedule_reason')) {
            $migration = require database_path('migrations/2026_11_22_000001_add_reschedule_reason_to_scholarship_contracts_table.php');
            $migration->up();
        }

        if (! Schema::hasColumn('trainees', 'renewal_evaluation_scheduled_at')) {
            $migration = require database_path('migrations/2026_08_28_120000_add_renewal_evaluation_schedule_to_trainees_table.php');
            $migration->up();
        }

        if (! Schema::hasTable('evaluations')) {
            Schema::create('evaluations', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('trainee_id')->nullable();
                $table->string('evaluation_type', 40);
                $table->string('semester', 50)->nullable();
                $table->string('academic_year', 10)->nullable();
                $table->unsignedTinyInteger('rating')->nullable();
                $table->timestamp('deleted_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('scholarships')) {
            Schema::create('scholarships', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->unsignedBigInteger('evaluation_id')->nullable();
                $table->string('semester', 50);
                $table->unsignedSmallInteger('year');
                $table->string('status', 40)->default('pending');
                $table->timestamp('reviewed_at')->nullable();
                $table->text('review_notes')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('engagements')) {
            Schema::create('engagements', function (Blueprint $table): void {
                $table->id();
                $table->string('status')->default('scheduled');
                $table->date('date')->nullable();
                $table->string('time')->nullable();
                $table->string('end_time')->nullable();
                $table->string('venue')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('interviews')) {
            Schema::create('interviews', function (Blueprint $table): void {
                $table->id();
                $table->dateTime('scheduled_at')->nullable();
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

        if (! Schema::hasTable('engagement_excuses')) {
            Schema::create('engagement_excuses', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('engagement_id');
                $table->unsignedBigInteger('user_id');
                $table->date('session_date')->nullable();
                $table->text('reason');
                $table->string('status', 20)->default('pending');
                $table->timestamps();
            });
        }
    }

    private function makeUser(string $role, ?string $talentGroup = null, array $attributes = []): User
    {
        return User::query()->create(array_merge([
            'name' => ucfirst($role) . ' User',
            'email' => uniqid($role, true) . '@example.test',
            'password' => 'password',
            'role' => $role,
            'talent_group' => $talentGroup,
            'student_id' => 'STU-' . uniqid(),
            'department' => 'College of Arts',
            'year_level' => '2nd Year',
        ], $attributes));
    }

    private function seedRecord(User $scholar, array $grades, ?float $gpa): void
    {
        DB::table('academic_records')->insert([
            'user_id' => (int) $scholar->id,
            'student_id' => (string) $scholar->student_id,
            'semester' => '1st Semester',
            'year' => 2026,
            'gpa' => $gpa,
            'grades' => json_encode($grades, JSON_THROW_ON_ERROR),
            'import_batch_id' => 'test-' . $scholar->id,
            'imported_by' => (int) $scholar->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->seedAttendance($scholar, present: 4, absent: 0);
    }

    private function seedAttendance(User $scholar, int $present, int $absent): void
    {
        DB::table('engagement_attendances')->where('user_id', (int) $scholar->id)->delete();

        $statuses = array_merge(array_fill(0, $present, 'present'), array_fill(0, $absent, 'absent'));
        foreach ($statuses as $index => $status) {
            DB::table('engagement_attendances')->insert([
                'engagement_id' => $index + 1,
                'user_id' => (int) $scholar->id,
                'session_date' => now()->subDays($index + 1)->toDateString(),
                'status' => $status,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    private function seedRenewalEvaluation(User $scholar, int $rating = 80): void
    {
        $traineeId = DB::table('trainees')->insertGetId([
            'user_id' => (int) $scholar->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('evaluations')->insert([
            'trainee_id' => $traineeId,
            'evaluation_type' => 'scholar_renewal',
            'semester' => '1st Semester',
            'academic_year' => '2026',
            'rating' => $rating,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function requestContract(User $director, User $scholar): ScholarshipContract
    {
        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/contracts', [
            'scholar_ids' => [$scholar->id],
            'semester' => '1st Semester',
            'year' => 2026,
        ])->assertCreated();

        return ScholarshipContract::query()->where('user_id', $scholar->id)->firstOrFail();
    }

    public function test_director_can_only_request_scholars_in_their_talent_group(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $ownScholar = $this->makeUser('scholar', 'marching-band');
        $otherScholar = $this->makeUser('scholar', 'glee-club');

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/contracts', [
            'scholar_ids' => [$otherScholar->id],
            'semester' => '1st Semester',
            'year' => 2026,
        ])->assertStatus(422);

        $this->assertDatabaseCount('scholarship_contracts', 0);

        $this->postJson('/api/v1/scholarship/contracts', [
            'scholar_ids' => [$ownScholar->id],
            'semester' => '1st Semester',
            'year' => 2026,
        ])->assertCreated();

        $this->assertDatabaseHas('scholarship_contracts', [
            'user_id' => $ownScholar->id,
            'status' => ScholarshipContract::STATUS_GRADES_REQUESTED,
        ]);
    }

    public function test_scholar_cannot_be_requested_again_for_the_same_term_until_the_next_term(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        Sanctum::actingAs($director);

        $payload = ['scholar_ids' => [$scholar->id], 'semester' => '1st Semester', 'year' => 2026];
        $this->postJson('/api/v1/scholarship/contracts', $payload)->assertCreated();

        $this->postJson('/api/v1/scholarship/contracts', $payload)
            ->assertOk()
            ->assertJsonPath('created', 0)
            ->assertJsonPath('skipped.0', $scholar->id);
        $this->assertDatabaseCount('scholarship_contracts', 1);

        $this->postJson('/api/v1/scholarship/contracts', [
            'scholar_ids' => [$scholar->id],
            'semester' => 'Summer',
            'year' => 2026,
        ])->assertCreated();
    }

    public function test_marking_grades_supplied_makes_only_scholars_with_final_requirements_ready_for_evaluation(): void
    {
        $ssfgo = $this->makeUser('ssfgo');
        $director = $this->makeUser('director', 'marching-band');
        $ipScholar = $this->makeUser('scholar', 'marching-band');
        $cleanScholar = $this->makeUser('scholar', 'marching-band');

        $this->seedRecord($ipScholar, ['Math' => 'IP'], null);
        $this->seedRecord($cleanScholar, ['Math' => '2.0', 'English' => '1.75'], 1.88);
        $this->seedAttendance($cleanScholar, 4, 0);

        $ipContract = $this->requestContract($director, $ipScholar);
        $cleanContract = $this->requestContract($director, $cleanScholar);

        Sanctum::actingAs($ssfgo);
        $this->patchJson("/api/v1/scholarship/contracts/{$ipContract->id}/supplied")
            ->assertStatus(422)
            ->assertJsonPath('message', 'Evaluation is blocked until the grades and event attendance are both recorded and final.');

        $this->patchJson("/api/v1/scholarship/contracts/{$cleanContract->id}/supplied")
            ->assertOk()
            ->assertJsonPath('data.status', ScholarshipContract::STATUS_READY);
    }


    public function test_contract_list_flags_scholars_with_no_grades_submitted_yet(): void
    {
        $ssfgo = $this->makeUser('ssfgo');
        $director = $this->makeUser('director', 'marching-band');
        $withGrades = $this->makeUser('scholar', 'marching-band');
        $withoutGrades = $this->makeUser('scholar', 'marching-band');

        $this->seedRecord($withGrades, ['Math' => '2.0'], 2.0);
        $this->requestContract($director, $withGrades);
        $this->requestContract($director, $withoutGrades);

        Sanctum::actingAs($ssfgo);
        $contracts = collect($this->getJson('/api/v1/scholarship/contracts')->assertOk()->json('data'));

        $this->assertTrue($contracts->firstWhere('user_id', $withGrades->id)['has_grades']);
        $this->assertFalse($contracts->firstWhere('user_id', $withoutGrades->id)['has_grades']);
    }

    public function test_evaluation_is_recorded_without_waiting_for_any_signature(): void
    {
        $ssfgo = $this->makeUser('ssfgo');
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRenewalEvaluation($scholar);
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);

        $contract = $this->requestContract($director, $scholar);

        Sanctum::actingAs($ssfgo);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/supplied")->assertOk();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
        ])->assertOk();

        Sanctum::actingAs($director);
        $this->startEvaluationSlot($contract);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate", [
            'scholarship_percentage' => 50,
        ])->assertOk()->assertJsonPath('data.status', ScholarshipContract::STATUS_EVALUATED);
    }

    public function test_director_can_cancel_a_scheduled_evaluation_before_the_scholar_signs(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);

        $contract = $this->requestContract($director, $scholar);
        $contract->forceFill(['status' => 'ready_for_evaluation'])->save();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ])->assertOk();

        $this->assertDatabaseHas('scholarship_contracts', [
            'id' => $contract->id,
            'evaluation_venue' => 'Music Hall',
        ]);

        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/cancel-schedule")->assertOk();

        $this->assertDatabaseHas('scholarship_contracts', [
            'id' => $contract->id,
            'status' => 'ready_for_evaluation',
            'evaluation_scheduled_at' => null,
        ]);

        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/cancel-schedule")->assertStatus(409);
    }

    public function test_overdue_evaluation_can_be_rescheduled_without_a_reason(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);

        $contract = $this->requestContract($director, $scholar);
        $contract->forceFill(['status' => 'ready_for_evaluation'])->save();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ])->assertOk();

        $contract->refresh()->forceFill([
            'evaluation_scheduled_at' => now()->subHour()->startOfHour(),
        ])->save();

        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(8)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ])->assertOk();

        $this->assertDatabaseHas('scholarship_contracts', [
            'id' => $contract->id,
            'status' => 'evaluation_scheduled',
            'reschedule_reason' => null,
        ]);
    }

    public function test_rescheduling_requires_a_reason_and_stores_it(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);

        $contract = $this->requestContract($director, $scholar);
        $contract->forceFill(['status' => 'ready_for_evaluation'])->save();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ])->assertOk();

        $rescheduled = [
            'evaluation_at' => now()->addDays(8)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ];
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", $rescheduled)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['reschedule_reason']);

        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", $rescheduled + [
            'reschedule_reason' => 'Conflicts with the Regional showcase',
        ])->assertOk();

        $this->assertDatabaseHas('scholarship_contracts', [
            'id' => $contract->id,
            'status' => 'evaluation_scheduled',
            'reschedule_reason' => 'Conflicts with the Regional showcase',
        ]);
    }

    public function test_scheduling_a_scholar_without_a_contract_ignores_another_scholars_contract_for_the_term(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $other = $this->makeUser('scholar', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);
        $this->seedAttendance($scholar, 4, 0);

        ScholarshipContract::query()->create([
            'user_id' => $other->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'status' => ScholarshipContract::STATUS_SCHEDULED,
            'evaluation_scheduled_at' => now()->addDays(3)->startOfHour(),
            'evaluation_venue' => 'Band Room',
        ]);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/contracts/schedule-scholar', [
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Band Room',
        ])
            ->assertOk();

        $this->assertDatabaseHas('scholarship_contracts', [
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'status' => ScholarshipContract::STATUS_SCHEDULED,
        ]);
        $this->assertDatabaseHas('scholarship_contracts', [
            'user_id' => $other->id,
            'evaluation_venue' => 'Band Room',
            'status' => ScholarshipContract::STATUS_SCHEDULED,
        ]);
    }

    public function test_contract_stuck_in_grades_requested_shows_ready_once_grades_are_on_file(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);
        $contract = ScholarshipContract::query()->create([
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'status' => ScholarshipContract::STATUS_GRADES_REQUESTED,
        ]);

        Sanctum::actingAs($director);
        $this->getJson('/api/v1/scholarship/contracts')
            ->assertOk()
            ->assertJsonFragment(['id' => $contract->id, 'status' => ScholarshipContract::STATUS_READY, 'has_grades' => true]);
    }

    public function test_listing_contracts_does_not_persist_ready_status_and_the_scheduled_command_does(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);
        $contract = ScholarshipContract::query()->create([
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'status' => ScholarshipContract::STATUS_GRADES_REQUESTED,
        ]);

        Sanctum::actingAs($director);
        $this->getJson('/api/v1/scholarship/contracts')
            ->assertOk()
            ->assertJsonFragment(['id' => $contract->id, 'status' => ScholarshipContract::STATUS_READY]);
        $this->assertDatabaseHas($contract->getTable(), ['id' => $contract->id, 'status' => ScholarshipContract::STATUS_GRADES_REQUESTED]);

        $this->artisan('scholarship:mark-ready-contracts')->assertSuccessful();
        $this->assertDatabaseHas($contract->getTable(), ['id' => $contract->id, 'status' => ScholarshipContract::STATUS_READY]);
    }

    public function test_scheduled_evaluation_is_flagged_overdue_once_its_slot_has_passed(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');

        $contract = ScholarshipContract::query()->create([
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'status' => ScholarshipContract::STATUS_SCHEDULED,
            'evaluation_scheduled_at' => now()->subHour(),
            'evaluation_venue' => 'Band Room',
            'scheduled_by' => $director->id,
        ]);

        Sanctum::actingAs($director);
        $this->getJson('/api/v1/scholarship/contracts')
            ->assertOk()
            ->assertJsonFragment(['id' => $contract->id, 'is_overdue' => true]);

        $contract->forceFill(['evaluation_scheduled_at' => now()->addDay()])->save();

        $this->getJson('/api/v1/scholarship/contracts')
            ->assertOk()
            ->assertJsonFragment(['id' => $contract->id, 'is_overdue' => false]);
    }

    public function test_scholar_with_no_contract_is_scheduled_directly_once_grades_are_recorded(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');

        Sanctum::actingAs($director);
        $payload = [
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ];

        $this->postJson('/api/v1/scholarship/contracts/schedule-scholar', $payload)
            ->assertStatus(409);
        $this->assertDatabaseHas('scholarship_contracts', [
            'user_id' => $scholar->id,
            'status' => ScholarshipContract::STATUS_GRADES_REQUESTED,
        ]);

        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);
        $this->seedAttendance($scholar, 4, 0);

        $this->postJson('/api/v1/scholarship/contracts/schedule-scholar', $payload)
            ->assertOk()
            ->assertJsonPath('data.status', ScholarshipContract::STATUS_SCHEDULED);
        $this->assertDatabaseHas('scholarship_contracts', [
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'evaluation_venue' => 'Music Hall',
        ]);
    }

    public function test_scholar_who_is_not_eligible_can_still_be_scheduled_with_complete_records(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($scholar, ['Math' => '3.5'], 3.5);
        $this->seedAttendance($scholar, 4, 0);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/contracts/schedule-scholar', [
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ])->assertOk();
        $this->assertDatabaseHas('scholarship_contracts', ['user_id' => $scholar->id]);
    }

    public function test_scholar_with_uploaded_final_grades_is_scheduled_without_mark_supplied_even_if_attendance_is_pending(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/contracts/schedule-scholar', [
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ])->assertOk();

        $this->assertDatabaseHas('scholarship_contracts', [
            'user_id' => $scholar->id,
            'status' => ScholarshipContract::STATUS_SCHEDULED,
            'supplied_at' => null,
        ]);
    }

    public function test_scholar_below_attendance_requirement_can_still_be_scheduled_and_evaluated(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRenewalEvaluation($scholar);
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);
        $this->seedAttendance($scholar, present: 4, absent: 0);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/contracts/schedule-scholar', [
            'user_id' => $scholar->id,
            'semester' => '1st Semester',
            'year' => 2026,
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ])->assertOk();
        $contract = ScholarshipContract::query()->where('user_id', $scholar->id)->firstOrFail();

        $this->seedAttendance($scholar, present: 1, absent: 3);
        $this->startEvaluationSlot($contract);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate", [
            'scholarship_percentage' => 50,
        ])->assertOk();
        $this->assertSame(ScholarshipContract::STATUS_EVALUATED, $contract->fresh()->status);
    }

    public function test_evaluation_slots_are_15_minutes_and_taken_slots_are_rejected(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $first = $this->makeUser('scholar', 'marching-band');
        $second = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($first, ['Math' => '2.0'], 2.0);
        $this->seedRecord($second, ['Math' => '2.0'], 2.0);

        $firstContract = $this->requestContract($director, $first);
        $firstContract->forceFill(['status' => 'ready_for_evaluation'])->save();
        $secondContract = $this->requestContract($director, $second);
        $secondContract->forceFill(['status' => 'ready_for_evaluation'])->save();

        $slot = now()->addDays(7)->setTime(9, 0);

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$firstContract->id}/schedule", [
            'evaluation_at' => $slot->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ])->assertOk();

        $this->patchJson("/api/v1/scholarship/contracts/{$secondContract->id}/schedule", [
            'evaluation_at' => $slot->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
        ])->assertStatus(409);

        $this->patchJson("/api/v1/scholarship/contracts/{$secondContract->id}/schedule", [
           'evaluation_at' => $slot->toDateTimeString(),
           'evaluation_venue' => 'Other Hall',
           'reschedule_reason' => 'Room change',
        ])->assertOk();

        $this->patchJson("/api/v1/scholarship/contracts/{$secondContract->id}/schedule", [
            'evaluation_at' => $slot->copy()->addMinutes(5)->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
            'reschedule_reason' => 'Time conflict',
        ])->assertStatus(422);

        $this->patchJson("/api/v1/scholarship/contracts/{$secondContract->id}/schedule", [
            'evaluation_at' => $slot->copy()->addMinutes(15)->toDateTimeString(),
            'evaluation_venue' => 'Music Hall',
            'reschedule_reason' => 'Time conflict',
        ])->assertOk();
    }

    public function test_director_and_scholar_can_edit_the_scheduled_form_until_the_director_signs(): void
    {
        $ssfgo = $this->makeUser('ssfgo');
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRenewalEvaluation($scholar);
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);
        $contract = $this->requestContract($director, $scholar);

        Sanctum::actingAs($ssfgo);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/supplied")->assertOk();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
        ])->assertOk();

        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/form", [
            'department' => 'College of Music',
        ])->assertOk()->assertJsonPath('data.form_snapshot.department', 'College of Music');

        Sanctum::actingAs($scholar);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/form", [
            'mobile_phone' => '09171234567',
        ])->assertOk()->assertJsonPath('data.form_snapshot.mobile_phone', '09171234567');

        Sanctum::actingAs($director);
        $this->startEvaluationSlot($contract);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate", [
            'scholarship_percentage' => 50,
        ])->assertOk();

        Sanctum::actingAs($scholar);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/sign", [
            'signature' => $this->signatureFile(),
        ])->assertOk()->assertJsonPath('data.status', ScholarshipContract::STATUS_EVALUATED);

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/form", [
            'department' => 'Changed after signing',
        ])->assertStatus(409);
    }

    public function test_director_cannot_sign_before_the_scholar_and_scholar_signature_is_stored_separately(): void
    {
        $ssfgo = $this->makeUser('ssfgo');
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRenewalEvaluation($scholar);
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);
        $contract = $this->requestContract($director, $scholar);

        Sanctum::actingAs($ssfgo);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/supplied")->assertOk();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
        ])->assertOk();

        Sanctum::actingAs($director);
        $this->startEvaluationSlot($contract);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate", [
            'scholarship_percentage' => 50,
        ])->assertOk()->assertJsonPath('data.status', ScholarshipContract::STATUS_EVALUATED);

        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/director-sign", [
            'signature' => $this->signatureFile(),
        ])->assertStatus(422);

        Sanctum::actingAs($scholar);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/sign", [
            'signature' => $this->signatureFile(),
        ])->assertOk()
            ->assertJsonPath('data.status', ScholarshipContract::STATUS_EVALUATED)
            ->assertJsonPath('data.signature_path', fn ($path) => is_string($path));

        Sanctum::actingAs($director);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/director-sign", [
            'signature' => $this->signatureFile(),
        ])->assertOk()
            ->assertJsonPath('data.status', ScholarshipContract::STATUS_PENDING_ENDORSEMENT)
            ->assertJsonPath('data.director_signature_path', fn ($path) => is_string($path));

        $this->getJson("/api/v1/scholarship/contracts/{$contract->id}/signature?type=director")->assertOk();
        $fresh = ScholarshipContract::find($contract->id);
        $this->assertNotSame($fresh->signature_path, $fresh->director_signature_path);
    }


    private function makeEvaluatedContract(): array
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRenewalEvaluation($scholar);
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);
        $contract = $this->requestContract($director, $scholar);

        Sanctum::actingAs($this->makeUser('ssfgo'));
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/supplied")->assertOk();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
        ])->assertOk();
        $this->startEvaluationSlot($contract);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate", [
            'scholarship_percentage' => 50,
        ])->assertOk();

        return [ScholarshipContract::find($contract->id), $scholar];
    }

    /** Marks the scheduled evaluation slot as started so the result can be recorded. */
    private function startEvaluationSlot(ScholarshipContract $contract): void
    {
        ScholarshipContract::query()->whereKey($contract->id)->update(['evaluation_scheduled_at' => now()->subMinute()]);
    }

    public function test_evaluated_form_has_no_signing_deadline(): void
    {
        [$contract] = $this->makeEvaluatedContract();

        $this->assertNull($contract->signing_deadline_at);
    }

    public function test_scholar_can_still_sign_long_after_the_evaluation(): void
    {
        [$contract, $scholar] = $this->makeEvaluatedContract();
        $contract->forceFill(['evaluated_at' => now()->subDays(10)])->save();

        Sanctum::actingAs($scholar);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/sign", [
            'signature' => $this->signatureFile(),
        ])->assertOk();

        $this->assertNotNull($contract->fresh()->signature_path);
    }

    public function test_reminder_command_notifies_the_scholar_while_the_form_is_unsigned(): void
    {
        [$contract, $scholar] = $this->makeEvaluatedContract();
        $contract->forceFill(['evaluated_at' => now()->subHours(13)])->save();

        $this->artisan('scholarship:remind-unsigned-contracts')->assertSuccessful();

        $this->assertDatabaseHas('notifications', ['user_id' => $scholar->id, 'title' => 'Scholarship form awaiting your signature']);
        $this->assertSame(ScholarshipContract::STATUS_EVALUATED, $contract->fresh()->status);
    }

    public function test_reminder_repeats_only_once_every_twelve_hours(): void
    {
        [$contract, $scholar] = $this->makeEvaluatedContract();
        $contract->forceFill(['evaluated_at' => now()->subHours(13)])->save();
        $count = fn (): int => DB::table('notifications')->where('user_id', $scholar->id)->where('title', 'Scholarship form awaiting your signature')->count();

        $this->artisan('scholarship:remind-unsigned-contracts')->assertSuccessful();
        $this->artisan('scholarship:remind-unsigned-contracts')->assertSuccessful();
        $this->assertSame(1, $count());

        $contract->forceFill(['last_reminded_at' => now()->subHours(13)])->save();
        $this->artisan('scholarship:remind-unsigned-contracts')->assertSuccessful();
        $this->assertSame(2, $count());
    }

    public function test_reminder_waits_twelve_hours_after_evaluation_before_the_first_one(): void
    {
        [, $scholar] = $this->makeEvaluatedContract();

        $this->artisan('scholarship:remind-unsigned-contracts')->assertSuccessful();

        $this->assertDatabaseMissing('notifications', ['user_id' => $scholar->id, 'title' => 'Scholarship form awaiting your signature']);
    }

    public function test_renewal_reminder_notifies_scholar_and_director_within_24_hours_of_schedule(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        Trainee::query()->create([
            'user_id' => $scholar->id,
            'status' => 'active',
            'current_status' => 'active',
            'renewal_evaluation_scheduled_at' => now()->addHours(2),
        ]);

        $this->artisan('scholarship:remind-renewal-requirements')->assertSuccessful();

        $this->assertDatabaseHas('notifications', ['user_id' => $scholar->id, 'title' => 'Renewal requirements reminder']);
        $this->assertDatabaseHas('notifications', ['user_id' => $director->id, 'title' => 'Scholar missing renewal requirements']);
    }

    public function test_renewal_reminder_skips_scholars_scheduled_more_than_24_hours_out(): void
    {
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        Trainee::query()->create([
            'user_id' => $scholar->id,
            'status' => 'active',
            'current_status' => 'active',
            'renewal_evaluation_scheduled_at' => now()->addDays(2),
        ]);

        $this->artisan('scholarship:remind-renewal-requirements')->assertSuccessful();

        $this->assertDatabaseMissing('notifications', ['user_id' => $scholar->id, 'title' => 'Renewal requirements reminder']);
    }

    public function test_inactive_and_graduated_scholars_cannot_be_requested_for_evaluation(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $inactive = $this->makeUser('scholar', 'marching-band', ['member_status' => 'inactive']);
        $graduated = $this->makeUser('scholar', 'marching-band', ['member_status' => 'graduated']);

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/scholarship/contracts', [
            'scholar_ids' => [$inactive->id, $graduated->id],
            'semester' => '1st Semester',
            'year' => 2026,
        ])->assertStatus(422);

        $this->assertFalse(ScholarshipContract::query()->whereIn('user_id', [$inactive->id, $graduated->id])->exists());
    }

    public function test_scholar_can_decline_the_evaluated_form_which_lapses_it(): void
    {
        [$contract, $scholar] = $this->makeEvaluatedContract();

        Sanctum::actingAs($scholar);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/decline")
            ->assertOk()
            ->assertJsonPath('data.status', ScholarshipContract::STATUS_LAPSED);

        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/sign", [
            'signature' => $this->signatureFile(),
        ])->assertStatus(409);
    }

    private function signatureFile(): UploadedFile
    {
        // 1x1 PNG so the mimes rule passes without the GD extension.
        $path = tempnam(sys_get_temp_dir(), 'sig');
        file_put_contents($path, base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        ));

        return new UploadedFile($path, 'signature.png', 'image/png', null, true);
    }

    public function test_full_workflow_ends_completed_after_endorsement_and_approval(): void
    {
        $ssfgo = $this->makeUser('ssfgo');
        $cultural = $this->makeUser('cultural_arts_head');
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRenewalEvaluation($scholar);
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);

        $contract = $this->requestContract($director, $scholar);

        Sanctum::actingAs($ssfgo);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/supplied")->assertOk();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
        ])->assertOk();

        Sanctum::actingAs($director);
        $this->startEvaluationSlot($contract);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate", [
            'scholarship_percentage' => 50,
        ])->assertOk()->assertJsonPath('data.status', ScholarshipContract::STATUS_EVALUATED);

        Sanctum::actingAs($scholar);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/sign", [
            'signature' => $this->signatureFile(),
        ])->assertOk()->assertJsonPath('data.status', ScholarshipContract::STATUS_EVALUATED);

        Sanctum::actingAs($director);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/director-sign", [
            'signature' => $this->signatureFile(),
        ])->assertOk()->assertJsonPath('data.status', ScholarshipContract::STATUS_PENDING_ENDORSEMENT);

        Sanctum::actingAs($cultural);
        $this->post("/api/v1/scholarship/contracts/{$contract->id}/endorse", [
            'signature' => UploadedFile::fake()->create('endorser.png', 10, 'image/png'),
        ])
            ->assertOk()
            ->assertJsonPath('data.status', ScholarshipContract::STATUS_PENDING_APPROVAL);

        Sanctum::actingAs($ssfgo);
        $this->post("/api/v1/scholarship/contracts/{$contract->id}/approve", [
            'signature' => UploadedFile::fake()->create('approver.png', 10, 'image/png'),
        ])
            ->assertOk()
            ->assertJsonPath('data.status', ScholarshipContract::STATUS_COMPLETED)
            ->assertJsonPath('data.approver.name', $ssfgo->name);

        Sanctum::actingAs($scholar);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/acknowledge")
            ->assertOk()
            ->assertJsonPath('data.acknowledged_at', fn ($value) => is_string($value));
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/acknowledge")->assertStatus(409);
    }

    public function test_members_list_shows_completed_renewal_percentage_as_current_scholarship(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $contract = $this->requestContract($director, $scholar);

        ScholarshipContract::query()->whereKey($contract->id)->update([
            'status' => ScholarshipContract::STATUS_EVALUATED,
            'scholarship_percentage' => 75,
        ]);

        Sanctum::actingAs($director);
        $users = collect($this->getJson('/api/v1/users')->assertOk()->json());
        $this->assertNull($users->firstWhere('id', $scholar->id)['scholarship_percentage']);

        ScholarshipContract::query()->whereKey($contract->id)->update([
            'status' => ScholarshipContract::STATUS_COMPLETED,
            'approved_at' => now(),
        ]);

        $users = collect($this->getJson('/api/v1/users')->assertOk()->json());
        $this->assertSame(75, $users->firstWhere('id', $scholar->id)['scholarship_percentage']);
    }

    public function test_listing_users_shows_resolved_talent_group_without_writing_to_the_database(): void
    {
        $admin = $this->makeUser('ssfgo');
        $scholar = $this->makeUser('scholar', null);
        $talentGroupId = DB::table('talent_groups')->insertGetId(['slug' => 'glee-club', 'name' => 'Glee Club']);
        DB::table('applications')->insert([
            'user_id' => $scholar->id,
            'talent_group_id' => $talentGroupId,
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $writes = [];
        DB::listen(function ($query) use (&$writes): void {
            if (preg_match('/^\s*(insert|update|delete)\b/i', $query->sql) === 1) {
                $writes[] = $query->sql;
            }
        });

        Sanctum::actingAs($admin);
        $users = collect($this->getJson('/api/v1/users')->assertOk()->json());

        $this->assertSame('glee-club', $users->firstWhere('id', $scholar->id)['talent_group']);
        $this->assertSame([], $writes);
        $this->assertNull(User::query()->find($scholar->id)->talent_group);
    }

    public function test_backfill_command_persists_resolved_talent_group_for_legacy_users(): void
    {
        $scholar = $this->makeUser('scholar', null);
        $talentGroupId = DB::table('talent_groups')->insertGetId(['slug' => 'glee-club', 'name' => 'Glee Club']);
        DB::table('applications')->insert([
            'user_id' => $scholar->id,
            'talent_group_id' => $talentGroupId,
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->artisan('users:backfill-talent-groups')->assertSuccessful();

        $this->assertSame('glee-club', User::query()->find($scholar->id)->talent_group);
    }

    public function test_cultural_arts_head_cannot_give_final_approval(): void
    {
        $cultural = $this->makeUser('cultural_arts_head');
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $contract = $this->requestContract($director, $scholar);

        Sanctum::actingAs($cultural);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/approve")->assertForbidden();
    }

    public function test_contract_evaluation_requires_a_saved_renewal_evaluation(): void
    {
        $ssfgo = $this->makeUser('ssfgo');
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);

        $contract = $this->requestContract($director, $scholar);

        Sanctum::actingAs($ssfgo);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/supplied")->assertOk();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
        ])->assertOk();

        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate")
            ->assertStatus(422);
        $this->assertSame(ScholarshipContract::STATUS_SCHEDULED, $contract->fresh()->status);
    }

    /** @return array{0: ScholarshipContract, 1: User, 2: User} */
    private function makeScheduledContract(int $rating = 80): array
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $this->seedRenewalEvaluation($scholar, $rating);
        $this->seedRecord($scholar, ['Math' => '2.0'], 2.0);
        $contract = $this->requestContract($director, $scholar);

        Sanctum::actingAs($this->makeUser('ssfgo'));
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/supplied")->assertOk();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(7)->startOfHour()->toDateTimeString(),
        ])->assertOk();

        return [ScholarshipContract::find($contract->id), $scholar, $director];
    }

    public function test_result_cannot_be_recorded_before_the_scheduled_slot_starts(): void
    {
        [$contract] = $this->makeScheduledContract();

        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate", [
            'scholarship_percentage' => 50,
        ])->assertStatus(422);

        $this->assertSame(ScholarshipContract::STATUS_SCHEDULED, $contract->fresh()->status);
    }

    public function test_failing_renewal_score_lapses_the_scholarship_and_notifies_the_scholar(): void
    {
        [$contract, $scholar] = $this->makeScheduledContract(rating: 60);
        $this->startEvaluationSlot($contract);

        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate")
            ->assertOk()
            ->assertJsonPath('data.status', ScholarshipContract::STATUS_LAPSED)
            ->assertJsonPath('data.scholarship_percentage', 0);

        $this->assertDatabaseHas('notifications', ['user_id' => $scholar->id, 'title' => 'Scholarship lapsed']);
    }

    public function test_lapsed_scholarship_can_be_rescheduled_and_must_be_signed_again(): void
    {
        [$contract, $scholar, $director] = $this->makeScheduledContract();
        $this->startEvaluationSlot($contract);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/evaluate")->assertOk();

        Sanctum::actingAs($scholar);
        $this->postJson("/api/v1/scholarship/contracts/{$contract->id}/decline")->assertOk();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/scholarship/contracts/{$contract->id}/schedule", [
            'evaluation_at' => now()->addDays(8)->startOfHour()->toDateTimeString(),
        ])->assertOk()
            ->assertJsonPath('data.status', ScholarshipContract::STATUS_SCHEDULED)
            ->assertJsonPath('data.signing_deadline_at', null);

        $fresh = $contract->fresh();
        $this->assertNull($fresh->signature_path);
        $this->assertNull($fresh->scholarship_percentage);
    }

    public function test_scholar_only_sees_their_own_contracts(): void
    {
        $director = $this->makeUser('director', 'marching-band');
        $scholar = $this->makeUser('scholar', 'marching-band');
        $otherScholar = $this->makeUser('scholar', 'marching-band');
        $this->requestContract($director, $scholar);
        $this->requestContract($director, $otherScholar);

        Sanctum::actingAs($scholar);
        $this->getJson('/api/v1/scholarship/contracts')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.user_id', $scholar->id);
    }

    public function test_evaluator_requests_and_sees_scholars_across_talent_groups(): void
    {
        $evaluator = $this->makeUser('evaluator', null);
        $bandScholar = $this->makeUser('scholar', 'marching-band');
        $gleeScholar = $this->makeUser('scholar', 'glee-club');

        Sanctum::actingAs($evaluator);
        $this->postJson('/api/v1/scholarship/contracts', [
            'scholar_ids' => [$bandScholar->id, $gleeScholar->id],
            'semester' => '1st Semester',
            'year' => 2026,
        ])->assertCreated();

        $this->getJson('/api/v1/scholarship/contracts')
            ->assertOk()
            ->assertJsonCount(2, 'data');
    }

    public function test_director_contract_list_stays_limited_to_their_talent_group(): void
    {
        $evaluator = $this->makeUser('evaluator', null);
        $director = $this->makeUser('director', 'marching-band');
        $bandScholar = $this->makeUser('scholar', 'marching-band');
        $gleeScholar = $this->makeUser('scholar', 'glee-club');
        $this->requestContract($director, $bandScholar);
        $this->requestContract($evaluator, $gleeScholar);

        Sanctum::actingAs($director);
        $this->getJson('/api/v1/scholarship/contracts')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.user_id', $bandScholar->id);
    }

    public function test_evaluator_receives_director_notifications_once_across_groups(): void
    {
        $evaluator = $this->makeUser('evaluator', null);
        $bandDirector = $this->makeUser('director', 'marching-band');
        $gleeDirector = $this->makeUser('director', 'glee-club');
        $notifications = app(NotificationService::class);

        $notifications->notifyRoles(['director'], 'Band only', 'Message', 'general', null, null, 'marching-band');
        $notifications->notifyRoles(['director', 'evaluator'], 'Both roles', 'Message', 'general');

        $countFor = fn (User $user, string $title): int => DB::table('notifications')
            ->where('user_id', $user->id)->where('title', $title)->count();

        $this->assertSame(1, $countFor($evaluator, 'Band only'));
        $this->assertSame(1, $countFor($bandDirector, 'Band only'));
        $this->assertSame(0, $countFor($gleeDirector, 'Band only'));
        $this->assertSame(1, $countFor($evaluator, 'Both roles'));
    }

    public function test_evaluator_sees_every_talent_group_and_can_switch_to_any(): void
    {
        DB::table('talent_groups')->insert([
            ['slug' => 'marching-band', 'name' => 'Marching Band'],
            ['slug' => 'glee-club', 'name' => 'Glee Club'],
        ]);
        $evaluator = $this->makeUser('evaluator', null);
        $director = $this->makeUser('director', 'marching-band');

        Sanctum::actingAs($evaluator);
        $this->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('talent_groups', ['marching-band', 'glee-club']);

        $this->patchJson('/api/v1/me/talent-group', ['talent_group' => 'glee-club'])
            ->assertOk()
            ->assertJsonPath('talent_group', 'glee-club');

        Sanctum::actingAs($director);
        $this->patchJson('/api/v1/me/talent-group', ['talent_group' => 'glee-club'])
            ->assertForbidden();
    }
}
