<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Trainee;
use App\Models\User;
use App\Services\ScholarshipRenewalAttendance;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class TrainingProgressUpdateTest extends TestCase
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
                $table->string('email')->unique();
                $table->timestamp('email_verified_at')->nullable();
                $table->string('password');
                $table->string('role', 30)->default('student');
                $table->string('talent_group', 60)->nullable();
                $table->string('student_id', 30)->nullable();
                $table->string('phone', 20)->nullable();
                $table->string('year_level', 30)->nullable();
                $table->string('course', 120)->nullable();
                $table->string('department', 120)->nullable();
                $table->text('address')->nullable();
                $table->rememberToken();
                $table->timestamps();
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

        if (! Schema::hasTable('trainees')) {
            Schema::create('trainees', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->unsignedBigInteger('application_id')->nullable();
                $table->unsignedTinyInteger('completion_rate')->nullable();
                $table->string('current_status', 30)->default('active');
                $table->text('chapter')->nullable();
                $table->text('chapters_completed')->nullable();
                $table->string('instrument')->nullable();
                $table->string('voice')->nullable();
                $table->text('deactivation_note')->nullable();
                $table->unsignedInteger('total_expected_sessions')->nullable();
                $table->date('date_joined')->nullable();
                $table->timestamps();
                $table->softDeletes();
            });
        }

        if (! Schema::hasTable('applications')) {
            Schema::create('applications', function (Blueprint $table): void {
                $table->id();
                $table->string('talent_group', 60)->nullable();
                $table->string('status', 40)->default('pending');
                $table->timestamp('applied_at')->nullable();
                $table->timestamps();
                $table->softDeletes();
            });
        }

        if (! Schema::hasTable('attendance_records')) {
            Schema::create('attendance_records', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('trainee_id')->nullable();
                $table->unsignedBigInteger('user_id')->nullable();
                $table->date('session_date')->nullable();
                $table->string('status', 20)->default('absent');
                $table->boolean('no_practice')->default(false);
                $table->timestamps();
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

        if (! Schema::hasTable('evaluations')) {
            Schema::create('evaluations', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('trainee_id')->nullable();
                $table->unsignedBigInteger('evaluator_id')->nullable();
                $table->timestamp('evaluation_date')->nullable();
                $table->unsignedTinyInteger('rating')->nullable();
                $table->string('adjectival_rating')->nullable();
                $table->string('evaluation_type', 40)->nullable();
                $table->unsignedTinyInteger('chapter_number')->nullable();
                $table->string('status', 20)->default('draft');
                $table->text('notes')->nullable();
                $table->timestamps();
                $table->softDeletes();
            });
        }

        if (! Schema::hasTable('training_attendance_excuses')) {
            Schema::create('training_attendance_excuses', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('trainee_id');
                $table->date('session_date');
                $table->text('reason');
                $table->string('attachment_path')->nullable();
                $table->string('attachment_name')->nullable();
                $table->string('attachment_mime', 120)->nullable();
                $table->unsignedBigInteger('attachment_size')->nullable();
                $table->string('status', 20)->default('pending');
                $table->timestamp('submitted_at')->nullable();
                $table->timestamp('reviewed_at')->nullable();
                $table->unsignedBigInteger('reviewed_by')->nullable();
                $table->text('review_notes')->nullable();
                $table->timestamps();
                $table->unique(['trainee_id', 'session_date']);
            });
        }

        if (! Schema::hasTable('engagements')) {
            Schema::create('engagements', function (Blueprint $table): void {
                $table->id();
                $table->string('event_name')->nullable();
                $table->date('date');
                $table->string('recurrence_frequency', 20)->default('none');
                $table->json('recurrence_days')->nullable();
                $table->date('recurrence_until')->nullable();
                $table->json('recurrence_exceptions')->nullable();
                $table->json('talent_groups')->nullable();
                $table->string('status', 30)->default('scheduled');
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
    }

    private function resetTables(): void
    {
        DB::table('notifications')->delete();
        DB::table('training_attendance_excuses')->delete();
        DB::table('engagement_excuses')->delete();
        DB::table('engagement_attendances')->delete();
        DB::table('engagements')->delete();
        DB::table('evaluations')->delete();
        DB::table('attendance_records')->delete();
        DB::table('training_sessions')->delete();
        DB::table('trainees')->delete();
        DB::table('applications')->delete();
        DB::table('personal_access_tokens')->delete();
        DB::table('users')->delete();
    }

    public function test_training_endpoints_return_resolved_completion_rate_when_cached_value_is_stale(): void
    {
        $actor = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);

        $traineeUser = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);

        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            // Intentionally stale cached value; derived value should be used in API responses.
            'completion_rate' => 100,
            'chapters_completed' => ['1' => true, '2' => false],
            'total_expected_sessions' => 2,
        ]);

        Sanctum::actingAs($actor);

        $this->getJson('/api/v1/training/trainees')
            ->assertOk()
            ->assertJsonPath('data.0.id', $trainee->id)
            ->assertJsonPath('data.0.resolved_completion_rate', 50)
            ->assertJsonPath('data.0.completion_rate', 50);

        $this->getJson("/api/v1/training/trainees/{$trainee->id}")
            ->assertOk()
            ->assertJsonPath('data.id', $trainee->id)
            ->assertJsonPath('data.resolved_completion_rate', 50)
            ->assertJsonPath('data.completion_rate', 50);

        $this->getJson("/api/v1/training/trainees/{$trainee->id}/stats")
            ->assertOk()
            ->assertJsonPath('data.trainee.resolved_completion_rate', 50)
            ->assertJsonPath('data.completion_rate', 50);
    }

    public function test_trainee_stats_exclude_unmarked_excused_no_practice_and_future_attendance(): void
    {
        $traineeUser = User::factory()->create(['role' => 'trainee']);
        $joinedAt = now()->subDays(6)->toDateString();
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'date_joined' => $joinedAt,
        ]);

        $records = [
            ['date' => now()->subDays(1), 'status' => 'present', 'no_practice' => false],
            ['date' => now()->subDays(2), 'status' => 'absent', 'no_practice' => false],
            ['date' => now()->subDays(3), 'status' => 'unmarked', 'no_practice' => false],
            ['date' => now()->subDays(4), 'status' => 'excused', 'no_practice' => false],
            ['date' => now()->subDays(5), 'status' => 'present', 'no_practice' => true],
            ['date' => now()->addDay(), 'status' => 'present', 'no_practice' => false],
            ['date' => now()->subDays(8), 'status' => 'present', 'no_practice' => false],
        ];
        foreach ($records as $record) {
            DB::table('attendance_records')->insert([
                'trainee_id' => $trainee->id,
                'session_date' => $record['date']->toDateString(),
                'status' => $record['status'],
                'no_practice' => $record['no_practice'],
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        Sanctum::actingAs($traineeUser);

        // The unmarked past day is scheduled, so it counts as absent: 1 attended out of 3 counted sessions.
        DB::table('training_sessions')->insert([
            'session_date' => now()->subDays(3)->toDateString(),
            'talent_group' => '*',
            'no_practice' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $response = $this->getJson("/api/v1/training/trainees/{$trainee->id}/stats")
            ->assertOk()
            ->assertJsonPath('data.attended', 1)
            ->assertJsonPath('data.total_sessions', 3);
        $this->assertEqualsWithDelta(33.33, $response->json('data.attendance_rate'), 0.01);
    }

    public function test_rehearsal_counts_unmarked_past_sessions_as_absent_unless_an_excuse_is_pending(): void
    {
        $traineeUser = User::factory()->create(['role' => 'student', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create(['user_id' => $traineeUser->id, 'current_status' => 'active']);
        $past = [now()->subDays(3)->toDateString(), now()->subDays(2)->toDateString(), now()->subDays(1)->toDateString()];
        foreach ([...$past, now()->toDateString()] as $date) {
            DB::table('training_sessions')->insert([
                'session_date' => $date,
                'talent_group' => 'marching-band',
                'no_practice' => false,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        DB::table('attendance_records')->insert([
            'trainee_id' => $trainee->id,
            'session_date' => $past[0],
            'status' => 'present',
            'no_practice' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('training_attendance_excuses')->insert([
            'trainee_id' => $trainee->id,
            'session_date' => $past[1],
            'reason' => 'Family event',
            'status' => 'pending',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        [$attended, $absent, $excused] = ScholarshipRenewalAttendance::rehearsalCounts(
            $trainee,
            $past[0],
            now()->toDateString(),
        );

        $this->assertSame([1, 1, 0], [$attended, $absent, $excused]);
    }

    public function test_engagement_counts_unmarked_past_occurrences_as_absent_for_the_scholar_group(): void
    {
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $this->insertEngagement(now()->subDays(3)->toDateString(), ['marching-band']);
        $presentId = $this->insertEngagement(now()->subDays(2)->toDateString(), ['marching-band']);
        $excusedId = $this->insertEngagement(now()->subDays(1)->toDateString(), ['marching-band']);
        $this->insertEngagement(now()->subDays(3)->toDateString(), ['glee-club']);
        $this->insertEngagement(now()->toDateString(), ['marching-band']);

        DB::table('engagement_attendances')->insert([
            'engagement_id' => $presentId,
            'user_id' => $scholar->id,
            'session_date' => now()->subDays(2)->toDateString(),
            'status' => 'present',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('engagement_excuses')->insert([
            'engagement_id' => $excusedId,
            'user_id' => $scholar->id,
            'session_date' => now()->subDays(1)->toDateString(),
            'reason' => 'Family event',
            'status' => 'pending',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        [$attended, $absent, $excused] = ScholarshipRenewalAttendance::engagementCounts(
            $scholar->id,
            now()->subDays(10)->toDateString(),
            now()->toDateString(),
        );

        $this->assertSame([1, 1, 0], [$attended, $absent, $excused]);
    }

    public function test_director_can_only_record_rehearsal_attendance_on_the_day_of_the_rehearsal(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'date_joined' => now()->subDays(10)->toDateString(),
        ]);
        $payload = fn (string $date): array => [
            'session_date' => $date,
            'records' => [['trainee_id' => $trainee->id, 'status' => 'present']],
        ];

        Sanctum::actingAs($director);

        $this->postJson('/api/v1/training/attendance/batch', $payload(now()->subDay()->toDateString()))->assertStatus(422);
        $this->postJson('/api/v1/training/attendance/batch', $payload(now()->addDay()->toDateString()))->assertStatus(422);
        $this->postJson('/api/v1/training/attendance/batch', $payload(now()->toDateString()))->assertOk();
    }

    public function test_director_cannot_manually_mark_attendance_as_excused(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'date_joined' => now()->subDays(10)->toDateString(),
        ]);

        Sanctum::actingAs($director);

        $this->postJson('/api/v1/training/attendance/batch', [
            'session_date' => now()->toDateString(),
            'records' => [['trainee_id' => $trainee->id, 'status' => 'excused']],
        ])->assertUnprocessable();

        $this->assertDatabaseMissing('attendance_records', [
            'trainee_id' => $trainee->id,
            'status' => 'excused',
        ]);
    }

    private function insertEngagement(string $date, array $talentGroups): int
    {
        return DB::table('engagements')->insertGetId([
            'event_name' => 'Practice',
            'date' => $date,
            'recurrence_frequency' => 'none',
            'talent_groups' => json_encode($talentGroups),
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_attendance_excuse_is_approved_to_excused_and_never_overwrites_present(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'date_joined' => now()->subDays(10)->toDateString(),
        ]);

        $absentDate = now()->subDay()->toDateString();
        $presentDate = now()->subDays(2)->toDateString();
        foreach ([[$absentDate, 'absent'], [$presentDate, 'present']] as [$date, $status]) {
            DB::table('attendance_records')->insert([
                'trainee_id' => $trainee->id,
                'session_date' => $date,
                'status' => $status,
                'no_practice' => false,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        Sanctum::actingAs($traineeUser);
        $reason = 'Family emergency this afternoon.';
        $excuseId = $this->postJson('/api/v1/training/excuses', ['session_date' => $absentDate, 'reason' => $reason])
            ->assertCreated()
            ->assertJsonPath('data.status', 'pending')
            ->json('data.id');

        $this->postJson('/api/v1/training/excuses', ['session_date' => $presentDate, 'reason' => $reason])
            ->assertUnprocessable();
        $this->postJson('/api/v1/training/excuses', ['session_date' => $absentDate, 'reason' => $reason])
            ->assertUnprocessable();

        $this->patchJson("/api/v1/training/excuses/{$excuseId}/review", ['status' => 'approved'])
            ->assertForbidden();

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/training/excuses/{$excuseId}/review", ['status' => 'approved'])
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');

        $this->assertDatabaseHas('attendance_records', [
            'trainee_id' => $trainee->id,
            'session_date' => $absentDate,
            'status' => 'excused',
        ]);
        $this->assertDatabaseHas('attendance_records', [
            'trainee_id' => $trainee->id,
            'session_date' => $presentDate,
            'status' => 'present',
        ]);
    }

    public function test_trainee_cannot_request_excuse_once_two_days_have_passed(): void
    {
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'date_joined' => now()->subDays(10)->toDateString(),
        ]);

        Sanctum::actingAs($traineeUser);
        $this->postJson('/api/v1/training/excuses', [
            'session_date' => now()->subDays(2)->toDateString(),
            'reason' => 'Doctor appointment during practice.',
        ])->assertUnprocessable()->assertJsonPath('message', 'The two-day excuse window for this session has passed.');
    }

    public function test_trainee_can_request_excuse_for_unmarked_session_and_approval_creates_excused_record(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'date_joined' => now()->subDays(10)->toDateString(),
        ]);

        $sessionDate = now()->toDateString();
        Sanctum::actingAs($traineeUser);
        $excuseId = $this->postJson('/api/v1/training/excuses', [
            'session_date' => $sessionDate,
            'reason' => 'Doctor appointment during practice.',
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/training/excuses/{$excuseId}/review", ['status' => 'approved'])
            ->assertOk();

        $this->assertTrue(DB::table('attendance_records')
            ->where('trainee_id', $trainee->id)
            ->whereDate('session_date', $sessionDate)
            ->where('status', 'excused')
            ->exists());
    }

    public function test_attendance_excuse_rejection_requires_notes_and_keeps_session_absent(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'date_joined' => now()->subDays(10)->toDateString(),
        ]);
        $date = now()->subDay()->toDateString();
        DB::table('attendance_records')->insert([
            'trainee_id' => $trainee->id,
            'session_date' => $date,
            'status' => 'absent',
            'no_practice' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($traineeUser);
        $excuseId = $this->postJson('/api/v1/training/excuses', [
            'session_date' => $date,
            'reason' => 'Doctor visit with a scheduled checkup.',
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/training/excuses/{$excuseId}/review", ['status' => 'rejected'])
            ->assertUnprocessable();
        $this->patchJson("/api/v1/training/excuses/{$excuseId}/review", [
            'status' => 'rejected',
            'review_notes' => 'No supporting document was attached.',
        ])->assertOk()->assertJsonPath('data.status', 'rejected');

        $this->assertDatabaseHas('attendance_records', [
            'trainee_id' => $trainee->id,
            'session_date' => $date,
            'status' => 'absent',
        ]);
    }

    public function test_director_cannot_review_trainee_excuse_more_than_two_days_after_session(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $traineeUser = User::factory()->create(['role' => 'trainee', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'date_joined' => now()->subDays(10)->toDateString(),
        ]);
        $date = now()->subDays(1)->toDateString();
        DB::table('attendance_records')->insert([
            'trainee_id' => $trainee->id,
            'session_date' => $date,
            'status' => 'absent',
            'no_practice' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($traineeUser);
        $excuseId = $this->postJson('/api/v1/training/excuses', [
            'session_date' => $date,
            'reason' => 'Doctor visit with a scheduled checkup.',
        ])->assertCreated()->json('data.id');

        $this->travel(2)->days();
        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/training/excuses/{$excuseId}/review", ['status' => 'approved'])
            ->assertUnprocessable();

        $this->assertDatabaseHas('attendance_records', [
            'trainee_id' => $trainee->id,
            'session_date' => $date,
            'status' => 'absent',
        ]);
    }

    public function test_update_trainee_ignores_client_completion_rate_when_chapters_are_sent(): void
    {
        $actor = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);

        $traineeUser = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);

        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'completion_rate' => 10,
            'total_expected_sessions' => 4,
            'instrument' => 'Clarinet',
            'chapters_completed' => ['1' => false, '2' => false, '3' => false, '4' => false],
        ]);

        Sanctum::actingAs($actor);

        foreach ([1, 2, 4] as $chapter) {
            $this->insertChapterEvaluation($trainee, $chapter, 80, 'submitted');
        }

        $payload = [
            'chapters_completed' => [
                '1' => true,
                '2' => true,
                '3' => false,
                '4' => true,
            ],
            // Intentionally incorrect; backend should override this from chapters_completed.
            'completion_rate' => 1,
            'total_expected_sessions' => 4,
        ];

        $response = $this->patchJson("/api/v1/training/trainees/{$trainee->id}", $payload);

        $response
            ->assertOk()
            ->assertJsonPath('data.completion_rate', 75);

        $this->assertDatabaseHas('trainees', [
            'id' => $trainee->id,
            'completion_rate' => 75,
        ]);
    }

    private function insertChapterEvaluation(Trainee $trainee, int $chapter, int $rating, string $status): void
    {
        DB::table('evaluations')->insert([
            'trainee_id' => $trainee->id,
            'evaluation_type' => 'chapter',
            'chapter_number' => $chapter,
            'rating' => $rating,
            'status' => $status,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_chapter_completion_requires_a_passing_submitted_chapter_evaluation(): void
    {
        $actor = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $traineeUser = User::factory()->create(['role' => 'student', 'talent_group' => 'marching-band']);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
            'instrument' => 'Clarinet',
            'chapters_completed' => ['1' => false, '2' => false],
        ]);
        $this->insertChapterEvaluation($trainee, 1, 60, 'submitted');
        $this->insertChapterEvaluation($trainee, 2, 80, 'draft');

        Sanctum::actingAs($actor);

        $this->patchJson("/api/v1/training/trainees/{$trainee->id}", [
            'chapters_completed' => ['1' => true, '2' => false],
        ])->assertStatus(422)
            ->assertJsonPath('errors.chapters_completed.0', 'Chapters can only be marked complete after a passing chapter evaluation: 1.');

        $this->patchJson("/api/v1/training/trainees/{$trainee->id}", [
            'chapters_completed' => ['1' => false, '2' => true],
        ])->assertStatus(422)
            ->assertJsonPath('errors.chapters_completed.0', 'Chapters can only be marked complete after a passing chapter evaluation: 2.');
    }

    public function test_chapter_progress_requires_band_instrument_and_glee_voice_allocation(): void
    {
        $bandDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $bandMember = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);
        $bandTrainee = Trainee::query()->create(['user_id' => $bandMember->id, 'current_status' => 'active']);

        Sanctum::actingAs($bandDirector);
        $this->patchJson("/api/v1/training/trainees/{$bandTrainee->id}", [
            'chapters_completed' => ['1' => true],
        ])->assertStatus(422)
            ->assertJsonPath('errors.instrument.0', 'Assign an instrument before recording Marching Band chapter progress.');

        $gleeDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $gleeMember = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'glee-club',
        ]);
        $gleeTrainee = Trainee::query()->create(['user_id' => $gleeMember->id, 'current_status' => 'active']);

        Sanctum::actingAs($gleeDirector);
        $this->patchJson("/api/v1/training/trainees/{$gleeTrainee->id}", [
            'chapters_completed' => ['1' => true],
        ])->assertStatus(422)
            ->assertJsonPath('errors.voice.0', 'Assign a voice part before recording Glee Club chapter progress.');
    }

    public function test_member_cannot_read_another_members_training_records(): void
    {
        $actor = User::factory()->create(['role' => 'student']);
        $otherUser = User::factory()->create(['role' => 'student']);
        $otherTrainee = Trainee::query()->create([
            'user_id' => $otherUser->id,
            'current_status' => 'active',
        ]);

        Sanctum::actingAs($actor);

        $this->getJson("/api/v1/training/trainees/{$otherTrainee->id}")
            ->assertForbidden();
        $this->getJson("/api/v1/training/trainees/{$otherTrainee->id}/stats")
            ->assertForbidden();
    }

    public function test_director_cannot_access_or_update_trainees_outside_their_group(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $otherUser = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'glee-club',
        ]);
        $otherTrainee = Trainee::query()->create([
            'user_id' => $otherUser->id,
            'current_status' => 'active',
        ]);

        Sanctum::actingAs($director);

        $this->getJson("/api/v1/training/trainees/{$otherTrainee->id}")
            ->assertForbidden();
        $this->patchJson("/api/v1/training/trainees/{$otherTrainee->id}", [
            'current_status' => 'inactive',
        ])->assertForbidden();

        $this->assertDatabaseHas('trainees', [
            'id' => $otherTrainee->id,
            'current_status' => 'active',
        ]);
    }

    public function test_listing_scholars_does_not_write_trainee_profiles_until_sync_is_called(): void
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

        $this->getJson('/api/v1/training/trainees?include_scholars=1')->assertOk();
        $this->assertDatabaseMissing('trainees', ['user_id' => $scholar->id]);

        $this->postJson('/api/v1/training/trainees/sync-scholars')->assertOk();
        $this->assertDatabaseHas('trainees', [
            'user_id' => $scholar->id,
            'current_status' => 'active',
        ]);

        $this->postJson('/api/v1/training/trainees/sync-scholars')->assertOk();
        $this->assertSame(1, Trainee::withTrashed()->where('user_id', $scholar->id)->count());

        $student = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);
        Sanctum::actingAs($student);
        $this->postJson('/api/v1/training/trainees/sync-scholars')->assertForbidden();
    }

    public function test_highest_attempt_flags_the_best_rated_evaluation_not_the_latest(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $traineeUser = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
        ]);

        $attempts = [
            ['rating' => 80, 'date' => '2026-01-10'],
            ['rating' => 90, 'date' => '2026-02-10'],
            ['rating' => 70, 'date' => '2026-03-10'],
        ];
        $ids = [];
        foreach ($attempts as $attempt) {
            $ids[$attempt['rating']] = DB::table('evaluations')->insertGetId([
                'trainee_id' => $trainee->id,
                'evaluator_id' => $director->id,
                'evaluation_date' => $attempt['date'],
                'rating' => $attempt['rating'],
                'evaluation_type' => 'chapter',
                'chapter_number' => 1,
                'status' => 'submitted',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        Sanctum::actingAs($director);
        $rows = collect($this->getJson('/api/v1/training/evaluations')->assertOk()->json('data'))
            ->keyBy('rating');

        $this->assertTrue($rows[90]['is_highest_attempt']);
        $this->assertFalse($rows[80]['is_highest_attempt']);
        $this->assertFalse($rows[70]['is_highest_attempt']);
        $this->assertSame(3, $rows[70]['attempts_used']);
    }

    public function test_members_cannot_write_training_or_attendance_records(): void
    {
        $actor = User::factory()->create(['role' => 'student']);
        $trainee = Trainee::query()->create([
            'user_id' => $actor->id,
            'current_status' => 'active',
        ]);

        Sanctum::actingAs($actor);

        $this->patchJson("/api/v1/training/trainees/{$trainee->id}", [
            'current_status' => 'inactive',
        ])->assertForbidden();
        $this->postJson('/api/v1/training/attendance/batch', [
            'session_date' => '2026-01-01',
            'records' => [],
        ])->assertForbidden();
        $this->deleteJson('/api/v1/training/attendance')
            ->assertForbidden();
    }

    public function test_director_can_save_unmarked_attendance_until_a_session_is_held(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $traineeUser = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
        ]);

        Sanctum::actingAs($director);

        $this->postJson('/api/v1/training/attendance/batch', [
            'session_date' => now()->toDateString(),
            'records' => [
                ['trainee_id' => $trainee->id, 'status' => 'unmarked'],
            ],
        ])->assertOk();

        $this->assertTrue(DB::table('attendance_records')
            ->where('trainee_id', $trainee->id)
            ->whereDate('session_date', now()->toDateString())
            ->where('status', 'unmarked')
            ->exists());
        $this->assertDatabaseMissing('notifications', [
            'user_id' => $traineeUser->id,
            'title' => 'Attendance updated',
        ]);
    }

    public function test_director_can_persist_a_training_date_without_attendance_rows(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/training/attendance/sessions', [
            'session_date' => '2026-11-09',
        ])->assertOk();

        $this->assertTrue(DB::table('training_sessions')
            ->whereDate('session_date', '2026-11-09')
            ->where('talent_group', 'marching-band')
            ->where('no_practice', false)
            ->exists());
        $this->assertDatabaseCount('attendance_records', 0);

        $this->getJson('/api/v1/training/attendance/sessions')
            ->assertOk()
            ->assertJsonPath('data.0.session_date', '2026-11-09');

        $this->deleteJson('/api/v1/training/attendance/session/2026-11-09')
            ->assertOk()
            ->assertJsonPath('deleted', 0)
            ->assertJsonPath('session_deleted', true);

        $this->assertFalse(DB::table('training_sessions')
            ->whereDate('session_date', '2026-11-09')
            ->where('talent_group', 'marching-band')
            ->exists());
    }

    public function test_trainee_can_view_all_practice_dates_for_their_group_without_other_trainee_attendance(): void
    {
        $traineeUser = User::factory()->create([
            'role' => 'trainee',
            'talent_group' => 'marching-band',
        ]);
        $otherTraineeUser = User::factory()->create([
            'role' => 'trainee',
            'talent_group' => 'dance-club',
        ]);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
        ]);
        $otherTrainee = Trainee::query()->create([
            'user_id' => $otherTraineeUser->id,
            'current_status' => 'active',
        ]);

        DB::table('training_sessions')->insert([
            [
                'session_date' => '2026-11-12',
                'talent_group' => 'marching-band',
                'no_practice' => false,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'session_date' => '2026-11-13',
                'talent_group' => '*',
                'no_practice' => false,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'session_date' => '2026-11-14',
                'talent_group' => 'dance-club',
                'no_practice' => false,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);
        DB::table('attendance_records')->insert([
            [
                'trainee_id' => $trainee->id,
                'session_date' => '2026-11-12',
                'status' => 'present',
                'no_practice' => false,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'trainee_id' => $otherTrainee->id,
                'session_date' => '2026-11-12',
                'status' => 'absent',
                'no_practice' => false,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);

        Sanctum::actingAs($traineeUser);

        $this->getJson('/api/v1/training/attendance/sessions')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.session_date', '2026-11-12')
            ->assertJsonPath('data.0.attendees.' . $trainee->id, 'present')
            ->assertJsonMissingPath('data.0.attendees.' . $otherTrainee->id);
    }

    public function test_saving_attendance_also_persists_its_training_date_and_status(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $traineeUser = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);
        $trainee = Trainee::query()->create([
            'user_id' => $traineeUser->id,
            'current_status' => 'active',
        ]);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/training/attendance/batch', [
            'session_date' => now()->toDateString(),
            'records' => [
                ['trainee_id' => $trainee->id, 'status' => 'present'],
            ],
        ])->assertOk();

        $this->assertTrue(DB::table('training_sessions')
            ->whereDate('session_date', now()->toDateString())
            ->where('talent_group', 'marching-band')
            ->exists());
        $this->assertTrue(DB::table('attendance_records')
            ->whereDate('session_date', now()->toDateString())
            ->where('trainee_id', $trainee->id)
            ->where('status', 'present')
            ->exists());
        $this->getJson('/api/v1/training/attendance/sessions')
            ->assertOk()
            ->assertJsonPath('data.0.attendees.' . $trainee->id, 'present');
    }

    public function test_director_only_sees_training_dates_of_their_own_talent_group(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'dance-club',
        ]);
        DB::table('training_sessions')->insert([
            ['session_date' => '2026-11-12', 'talent_group' => 'marching-band', 'no_practice' => false, 'created_at' => now(), 'updated_at' => now()],
            ['session_date' => '2026-11-13', 'talent_group' => '*', 'no_practice' => false, 'created_at' => now(), 'updated_at' => now()],
            ['session_date' => '2026-11-14', 'talent_group' => 'dance-club', 'no_practice' => false, 'created_at' => now(), 'updated_at' => now()],
        ]);
        Sanctum::actingAs($director);

        $this->getJson('/api/v1/training/attendance/sessions')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.session_date', '2026-11-14');
    }
}
