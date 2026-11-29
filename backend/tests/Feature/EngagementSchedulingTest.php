<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Engagement;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class EngagementSchedulingTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->ensureSchema();
        DB::table('notifications')->delete();
        if (Schema::hasTable('engagement_attendances')) {
            DB::table('engagement_attendances')->delete();
        }
        if (Schema::hasTable('engagement_excuses')) {
            DB::table('engagement_excuses')->delete();
        }
        if (Schema::hasTable('trainees')) {
            DB::table('trainees')->delete();
        }
        DB::table('engagement_user')->delete();
        DB::table('engagements')->delete();
        DB::table('users')->delete();
    }

    private function ensureSchema(): void
    {
        if (! Schema::hasTable('talent_groups')) {
            Schema::create('talent_groups', function (Blueprint $table): void {
                $table->id();
                $table->string('slug')->unique();
                $table->string('name');
                $table->timestamps();
            });
        }

        foreach ([
            'marching-band' => 'Marching Band',
            'glee-club' => 'Glee Club',
        ] as $slug => $name) {
            DB::table('talent_groups')->insertOrIgnore([
                'slug' => $slug,
                'name' => $name,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        if (! Schema::hasTable('users')) {
            Schema::create('users', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->string('email')->unique();
                $table->timestamp('email_verified_at')->nullable();
                $table->string('password');
                $table->string('role', 30)->default('student');
                $table->unsignedBigInteger('talent_group_id')->nullable();
                $table->string('student_id', 50)->nullable();
                $table->rememberToken();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('trainees')) {
            Schema::create('trainees', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id')->unique();
                $table->date('date_joined')->nullable();
                $table->timestamp('became_scholar_at')->nullable();
                $table->timestamps();
                $table->softDeletes();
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

        if (! Schema::hasTable('engagements')) {
            Schema::create('engagements', function (Blueprint $table): void {
                $table->id();
                $table->string('event_name');
                $table->text('description')->nullable();
                $table->date('date');
                $table->string('time', 10);
                $table->time('end_time')->nullable();
                $table->string('recurrence_frequency', 16)->default('none');
                $table->json('recurrence_days')->nullable();
                $table->date('recurrence_until')->nullable();
                $table->json('recurrence_exceptions')->nullable();
                $table->string('venue');
                $table->json('talent_groups')->nullable();
                $table->string('type', 24)->default('performance');
                $table->string('status', 40)->default('scheduled');
                $table->unsignedBigInteger('created_by')->nullable();
                $table->text('rejection_reason')->nullable();
                $table->json('attachments')->nullable();
                $table->timestamps();
            });
        } elseif (! Schema::hasColumn('engagements', 'rejection_reason')) {
            Schema::table('engagements', function (Blueprint $table): void {
                $table->text('rejection_reason')->nullable();
            });
        }

        if (! Schema::hasColumn('engagements', 'attachments')) {
            Schema::table('engagements', function (Blueprint $table): void {
                $table->json('attachments')->nullable();
            });
        }

        if (! Schema::hasTable('engagement_user')) {
            Schema::create('engagement_user', function (Blueprint $table): void {
                $table->unsignedBigInteger('engagement_id');
                $table->unsignedBigInteger('user_id');
                $table->unsignedBigInteger('assigned_by')->nullable();
                $table->timestamps();
                $table->primary(['engagement_id', 'user_id']);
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
                $table->string('attachment_path')->nullable();
                $table->string('attachment_name')->nullable();
                $table->string('attachment_mime')->nullable();
                $table->unsignedBigInteger('attachment_size')->nullable();
                $table->string('status', 20)->default('pending');
                $table->timestamp('submitted_at')->nullable();
                $table->timestamp('reviewed_at')->nullable();
                $table->unsignedBigInteger('reviewed_by')->nullable();
                $table->text('review_notes')->nullable();
                $table->timestamps();
                $table->unique(['engagement_id', 'user_id', 'session_date']);
            });
        }
    }

    public function test_excuse_review_marks_attendance_excused_or_absent(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $eventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Band rehearsal',
            'date' => now()->toDateString(),
            'time' => '09:00',
            'venue' => 'Band Room',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $excuseId = DB::table('engagement_excuses')->insertGetId([
            'engagement_id' => $eventId,
            'user_id' => $scholar->id,
            'session_date' => now()->toDateString(),
            'reason' => 'Family emergency this day',
            'status' => 'pending',
            'submitted_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/engagements/excuses/{$excuseId}/review", ['status' => 'approved'])
            ->assertOk();
        $this->assertDatabaseHas('engagement_attendances', [
            'engagement_id' => $eventId,
            'user_id' => $scholar->id,
            'session_date' => now()->toDateString(),
            'status' => 'excused',
        ]);

        $this->patchJson("/api/v1/engagements/excuses/{$excuseId}/review", [
            'status' => 'rejected',
            'review_notes' => 'Excuse does not match the attendance policy',
        ])->assertOk();
        $this->assertDatabaseHas('engagement_attendances', [
            'engagement_id' => $eventId,
            'user_id' => $scholar->id,
            'session_date' => now()->toDateString(),
            'status' => 'absent',
        ]);
    }

    public function test_director_cannot_manually_mark_engagement_attendance_as_excused(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $eventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Band rehearsal',
            'date' => now()->toDateString(),
            'time' => '09:00',
            'venue' => 'Band Room',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);
        $this->postJson("/api/v1/engagements/{$eventId}/attendance", [
            'session_date' => now()->toDateString(),
            'records' => [['user_id' => $scholar->id, 'status' => 'excused']],
        ])->assertUnprocessable();

        $this->assertDatabaseMissing('engagement_attendances', [
            'engagement_id' => $eventId,
            'user_id' => $scholar->id,
            'status' => 'excused',
        ]);
    }

    public function test_excuses_are_submitted_and_reviewed_per_occurrence(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        DB::table('trainees')->insert([
            'user_id' => $scholar->id,
            'date_joined' => now()->subYear()->toDateString(),
            'became_scholar_at' => now()->subDay()->toDateTimeString(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $first = now()->addDay()->startOfDay();
        $second = $first->copy()->addDay();
        $eventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Daily band rehearsal',
            'date' => $first->toDateString(),
            'time' => '09:00',
            'venue' => 'Band Room',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'recurrence_frequency' => 'daily',
            'recurrence_until' => $second->toDateString(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($scholar);
        $reason = 'Medical appointment for this session';
        $this->postJson("/api/v1/engagements/{$eventId}/excuses", [
            'reason' => $reason,
            'session_date' => $first->toDateString(),
        ])->assertCreated();
        $this->postJson("/api/v1/engagements/{$eventId}/excuses", [
            'reason' => $reason,
            'session_date' => $second->toDateString(),
        ])->assertCreated();

        $this->assertSame(2, DB::table('engagement_excuses')
            ->where('engagement_id', $eventId)
            ->where('user_id', $scholar->id)
            ->count());

        $this->postJson("/api/v1/engagements/{$eventId}/excuses", [
            'reason' => $reason,
            'session_date' => $first->copy()->addDays(5)->toDateString(),
        ])->assertUnprocessable();
        $this->postJson("/api/v1/engagements/{$eventId}/excuses", [
            'reason' => $reason,
            'session_date' => now()->subDay()->toDateString(),
        ])->assertUnprocessable();

        $firstExcuseId = DB::table('engagement_excuses')
            ->where('engagement_id', $eventId)
            ->where('user_id', $scholar->id)
            ->whereDate('session_date', $first->toDateString())
            ->value('id');

        Sanctum::actingAs($director);
        $this->patchJson("/api/v1/engagements/excuses/{$firstExcuseId}/review", ['status' => 'approved'])
            ->assertOk();
        $this->assertDatabaseHas('engagement_attendances', [
            'engagement_id' => $eventId,
            'user_id' => $scholar->id,
            'session_date' => $first->toDateString(),
            'status' => 'excused',
        ]);
        $this->assertDatabaseMissing('engagement_attendances', [
            'engagement_id' => $eventId,
            'user_id' => $scholar->id,
            'session_date' => $second->toDateString(),
        ]);
    }

    public function test_members_cannot_submit_excuses_for_pending_or_other_group_events(): void
    {
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        DB::table('trainees')->insert([
            'user_id' => $scholar->id,
            'date_joined' => now()->subYear()->toDateString(),
            'became_scholar_at' => now()->subDay()->toDateTimeString(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $sessionDate = now()->addDay()->toDateString();
        $pendingEventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Pending band performance',
            'date' => $sessionDate,
            'time' => '09:00',
            'venue' => 'Main Hall',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'performance',
            'status' => 'pending_admin_approval',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $otherGroupEventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Glee club rehearsal',
            'date' => $sessionDate,
            'time' => '10:00',
            'venue' => 'Practice Hall',
            'talent_groups' => json_encode(['glee-club']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($scholar);
        $payload = [
            'reason' => 'I have an appointment that day.',
            'session_date' => $sessionDate,
        ];
        $this->postJson("/api/v1/engagements/{$pendingEventId}/excuses", $payload)
            ->assertUnprocessable();
        $this->postJson("/api/v1/engagements/{$otherGroupEventId}/excuses", $payload)
            ->assertForbidden();

        $this->assertDatabaseCount('engagement_excuses', 0);
    }

    public function test_member_cannot_submit_excuse_once_two_days_have_passed(): void
    {
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        DB::table('trainees')->insert([
            'user_id' => $scholar->id,
            'date_joined' => now()->subYear()->toDateString(),
            'became_scholar_at' => now()->subYear()->toDateTimeString(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $sessionDate = now()->subDays(2)->toDateString();
        $eventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Recent band performance',
            'date' => $sessionDate,
            'time' => '09:00',
            'venue' => 'Main Hall',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'performance',
            'status' => 'completed',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($scholar);
        $this->postJson("/api/v1/engagements/{$eventId}/excuses", [
            'reason' => 'I had an emergency and could not attend.',
            'session_date' => $sessionDate,
        ])->assertUnprocessable();

        $this->assertDatabaseMissing('engagement_excuses', [
            'engagement_id' => $eventId,
            'user_id' => $scholar->id,
        ]);
    }

    public function test_event_attendance_is_saved_per_event_occurrence(): void
    {
        $this->assertFalse(Schema::hasColumn('users', 'talent_group'));
        $this->assertTrue(Schema::hasColumn('users', 'talent_group_id'));

        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        DB::table('trainees')->insert([
            'user_id' => $scholar->id,
            'date_joined' => now()->subDays(10)->toDateString(),
            'became_scholar_at' => now()->toDateTimeString(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $firstEventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Band rehearsal',
            'date' => now()->subDay()->toDateString(),
            'time' => '09:00',
            'recurrence_frequency' => 'daily',
            'recurrence_until' => now()->toDateString(),
            'venue' => 'Band Room',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $secondEventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Band engagement',
            'date' => now()->toDateString(),
            'time' => '13:00',
            'venue' => 'Main Hall',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'performance',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);
        $this->postJson("/api/v1/engagements/{$firstEventId}/attendance", [
            'session_date' => now()->subDay()->toDateString(),
            'records' => [
                ['user_id' => $scholar->id, 'status' => 'present'],
            ],
        ])->assertUnprocessable()
            ->assertJsonPath(
                'message',
                'Attendance can only be recorded on the day of the event.',
            );

        $this->postJson("/api/v1/engagements/{$firstEventId}/attendance", [
            'session_date' => now()->toDateString(),
            'records' => [
                ['user_id' => $scholar->id, 'status' => 'present'],
            ],
        ])->assertOk()
            ->assertJsonPath('engagement_id', $firstEventId);

        $this->getJson('/api/v1/engagements/attendance?engagement_id=' . $firstEventId)
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.user_id', $scholar->id)
            ->assertJsonPath('data.0.session_date', now()->toDateString())
            ->assertJsonPath('data.0.status', 'present');

        $this->getJson('/api/v1/engagements/attendance?engagement_id=' . $secondEventId)
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->assertDatabaseHas('engagement_attendances', [
            'engagement_id' => $firstEventId,
            'user_id' => $scholar->id,
            'session_date' => now()->toDateString(),
            'status' => 'present',
        ]);

        $this->postJson("/api/v1/engagements/{$firstEventId}/attendance", [
            'session_date' => now()->toDateString(),
            'records' => [
                ['user_id' => $scholar->id, 'status' => 'absent'],
            ],
        ])->assertOk();

        $this->assertDatabaseCount('engagement_attendances', 1);
        $this->assertDatabaseHas('engagement_attendances', [
            'engagement_id' => $firstEventId,
            'user_id' => $scholar->id,
            'session_date' => now()->toDateString(),
            'status' => 'absent',
        ]);
    }

    public function test_single_scholar_attendance_mark_does_not_change_other_scholars(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $scholarA = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $scholarB = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        foreach ([$scholarA, $scholarB] as $scholar) {
            DB::table('trainees')->insert([
                'user_id' => $scholar->id,
                'date_joined' => now()->subDays(10)->toDateString(),
                'became_scholar_at' => now()->toDateTimeString(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        $eventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Band rehearsal',
            'date' => now()->toDateString(),
            'time' => '09:00',
            'venue' => 'Band Room',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);
        $this->postJson("/api/v1/engagements/{$eventId}/attendance", [
            'session_date' => now()->toDateString(),
            'records' => [['user_id' => $scholarA->id, 'status' => 'present']],
        ])->assertOk();
        $this->postJson("/api/v1/engagements/{$eventId}/attendance", [
            'session_date' => now()->toDateString(),
            'records' => [['user_id' => $scholarB->id, 'status' => 'absent']],
        ])->assertOk();

        $this->assertDatabaseCount('engagement_attendances', 2);
        $this->assertDatabaseHas('engagement_attendances', [
            'engagement_id' => $eventId,
            'user_id' => $scholarA->id,
            'status' => 'present',
        ]);
        $this->assertDatabaseHas('engagement_attendances', [
            'engagement_id' => $eventId,
            'user_id' => $scholarB->id,
            'status' => 'absent',
        ]);
        $this->getJson('/api/v1/engagements/attendance?engagement_id=' . $eventId)
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.updated_at', fn ($value) => is_string($value) && $value !== '');
    }

    public function test_scholar_event_feeds_start_on_official_promotion_date(): void
    {
        $this->assertTrue(Schema::hasTable('trainees'));
        $this->assertTrue(Schema::hasColumn('trainees', 'date_joined'));
        $this->assertTrue(Schema::hasColumn('trainees', 'became_scholar_at'));

        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $joinedDate = now()->subDays(10)->toDateString();
        $promotionDate = now()->subDays(5)->toDateTimeString();
        DB::table('trainees')->insert([
            'user_id' => $scholar->id,
            'date_joined' => $joinedDate,
            'became_scholar_at' => $promotionDate,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $insertEvent = function (string $eventName, string $date, string $type): int {
            return DB::table('engagements')->insertGetId([
                'event_name' => $eventName,
                'date' => $date,
                'time' => '09:00',
                'venue' => 'Band Room',
                'talent_groups' => json_encode(['marching-band']),
                'type' => $type,
                'status' => 'scheduled',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        };

        $performanceBeforeOfficial = $insertEvent('Performance before official scholar date', now()->subDays(8)->toDateString(), 'performance');
        $performanceAfterOfficial = $insertEvent('Performance after official scholar date', now()->subDays(3)->toDateString(), 'performance');
        $rehearsalBeforeOfficial = $insertEvent('Rehearsal before official scholar date', now()->subDays(7)->toDateString(), 'rehearsal');
        $rehearsalAfterOfficial = $insertEvent('Rehearsal after official scholar date', now()->subDays(2)->toDateString(), 'rehearsal');
        $recurringStart = now()->subDays(8)->toDateString();
        $recurringEnd = now()->addDays(3)->toDateString();
        $recurringEventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Recurring rehearsal crossing promotion date',
            'date' => $recurringStart,
            'time' => '09:00',
            'recurrence_frequency' => 'daily',
            'recurrence_until' => $recurringEnd,
            'venue' => 'Band Room',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($scholar);
        $this->getJson('/api/v1/engagements')
            ->assertOk()
            ->assertJsonFragment(['id' => $performanceAfterOfficial])
            ->assertJsonMissing(['id' => $performanceBeforeOfficial]);

        $this->getJson('/api/v1/engagements/rehearsals')
            ->assertOk()
            ->assertJsonFragment(['id' => $rehearsalAfterOfficial])
            ->assertJsonMissing(['id' => $rehearsalBeforeOfficial])
            ->assertJsonFragment([
                'id' => $recurringEventId,
                'scholar_eligible_from' => now()->subDays(5)->toDateString(),
            ]);
    }

    public function test_director_cannot_record_event_attendance_for_another_group(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $eventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Band rehearsal',
            'date' => now()->toDateString(),
            'time' => '09:00',
            'venue' => 'Band Room',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);
        $this->postJson("/api/v1/engagements/{$eventId}/attendance", [
            'session_date' => now()->toDateString(),
            'records' => [
                ['user_id' => $scholar->id, 'status' => 'present'],
            ],
        ])->assertForbidden();

        $this->assertDatabaseCount('engagement_attendances', 0);
    }

    public function test_members_can_only_read_their_own_event_attendance(): void
    {
        $firstScholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $secondScholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        foreach ([$firstScholar, $secondScholar] as $scholar) {
            DB::table('trainees')->insert([
                'user_id' => $scholar->id,
                'date_joined' => now()->subDays(20)->toDateString(),
                'became_scholar_at' => now()->subDay()->toDateTimeString(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        $eventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Band rehearsal',
            'date' => now()->toDateString(),
            'time' => '09:00',
            'venue' => 'Band Room',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('engagement_attendances')->insert([
            [
                'engagement_id' => $eventId,
                'user_id' => $firstScholar->id,
                'session_date' => now()->toDateString(),
                'status' => 'present',
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'engagement_id' => $eventId,
                'user_id' => $secondScholar->id,
                'session_date' => now()->toDateString(),
                'status' => 'absent',
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);

        Sanctum::actingAs($firstScholar);
        $this->getJson('/api/v1/engagements/attendance')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.user_id', $firstScholar->id)
            ->assertJsonPath('data.0.status', 'present');
    }

    public function test_attendance_roster_lists_only_eligible_scholars_for_the_event_group(): void
    {
        $band = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $lateBand = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $glee = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        foreach ([[$band, now()->subDays(30)], [$lateBand, now()->addDays(5)], [$glee, now()->subDays(30)]] as [$scholar, $promotedAt]) {
            DB::table('trainees')->insert([
                'user_id' => $scholar->id,
                'date_joined' => now()->subDays(60)->toDateString(),
                'became_scholar_at' => $promotedAt->toDateTimeString(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        $bandDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $gleeDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $eventId = DB::table('engagements')->insertGetId([
            'event_name' => 'Band rehearsal',
            'date' => now()->toDateString(),
            'time' => '09:00',
            'venue' => 'Band Room',
            'talent_groups' => json_encode(['marching-band']),
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $query = ['engagement_id' => $eventId, 'session_date' => now()->toDateString()];

        Sanctum::actingAs($gleeDirector);
        $this->getJson('/api/v1/engagements/attendance/roster?'.http_build_query($query))->assertForbidden();

        Sanctum::actingAs($bandDirector);
        $response = $this->getJson('/api/v1/engagements/attendance/roster?'.http_build_query($query))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.user_id', $band->id)
            ->assertJsonPath('data.0.is_active', true);
        $this->assertEquals('active', $response->json('data.0.member_status'));
    }

    public function test_recurring_rehearsals_are_group_visible_and_conflicts_are_rejected(): void
    {
        $admin = User::factory()->create(['role' => 'cultural_arts_head']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $assignedScholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $groupScholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        $otherGroupScholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'glee-club']);
        foreach ([$groupScholar, $otherGroupScholar] as $scholar) {
            DB::table('trainees')->insert([
                'user_id' => $scholar->id,
                'date_joined' => now()->subYear()->toDateString(),
                'became_scholar_at' => now()->subDay()->toDateTimeString(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        $rehearsalDate = now()->addDay();
        $overlapDate = $rehearsalDate->copy()->addWeek();
        Sanctum::actingAs($director);

        $rehearsalId = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Band rehearsal',
            'date' => $rehearsalDate->toDateString(),
            'time' => '09:00',
            'end_time' => '10:00',
            'venue' => 'Band Room',
            'type' => 'rehearsal',
            'status' => 'completed',
            'recurrence_frequency' => 'weekly',
            'recurrence_days' => [strtolower($rehearsalDate->format('D'))],
            'recurrence_until' => $rehearsalDate->copy()->addWeeks(2)->toDateString(),
            'talent_groups' => ['glee-club'],
            'assigned_scholars' => [$assignedScholar->id],
        ])->assertCreated()->json('data.id');

        $this->assertDatabaseHas('engagement_user', [
            'user_id' => $assignedScholar->id,
            'assigned_by' => $director->id,
        ]);

        $this->assertDatabaseHas('engagements', [
            'id' => $rehearsalId,
            'talent_groups' => json_encode(['marching-band']),
        ]);

        $this->postJson('/api/v1/engagements', [
            'event_name' => 'Overlapping rehearsal',
            'date' => $overlapDate->toDateString(),
            'time' => '09:30',
            'end_time' => '10:30',
            'venue' => 'Studio B',
            'type' => 'rehearsal',
            'status' => 'completed',
            'talent_groups' => ['marching-band'],
            'assigned_scholars' => [$assignedScholar->id],
        ])->assertStatus(409)
            ->assertJsonPath('message', 'This scholar is already assigned to an overlapping event on ' . $overlapDate->toDateString() . '.');

        Sanctum::actingAs($groupScholar);
        $this->getJson('/api/v1/engagements/rehearsals')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.event_name', 'Band rehearsal')
            ->assertJsonMissingPath('data.0.assigned_to_current_user');

        Sanctum::actingAs($otherGroupScholar);
        $this->getJson('/api/v1/engagements/rehearsals')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        Sanctum::actingAs($director);
        $this->postJson('/api/v1/engagements', [
            'event_name' => 'Director attempt',
            'date' => $overlapDate->copy()->addWeek()->toDateString(),
            'time' => '09:00',
            'venue' => 'Band Room',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
        ])->assertForbidden();

        Sanctum::actingAs($admin);
        $this->postJson('/api/v1/engagements', [
            'event_name' => 'Head rehearsal attempt',
            'date' => $overlapDate->copy()->addWeek()->toDateString(),
            'time' => '09:00',
            'venue' => 'Band Room',
            'type' => 'rehearsal',
            'talent_groups' => ['marching-band'],
        ])->assertForbidden();
    }

    public function test_pending_requests_show_their_schedule_conflict_to_the_approver(): void
    {
        $admin = User::factory()->create(['role' => 'cultural_arts_head']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $eventDate = now()->addDays(30)->toDateString();

        Sanctum::actingAs($admin);
        $first = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Pending request A',
            'date' => $eventDate,
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
        ])->assertCreated()->json('data.id');
        $second = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Pending request B',
            'date' => $eventDate,
            'time' => '11:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
        ])->assertCreated()->json('data.id');
        $clear = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Pending request C',
            'date' => now()->addDays(31)->toDateString(),
            'time' => '09:00',
            'venue' => 'Other Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
        ])->assertCreated()->json('data.id');

        // The API rejects this overlap on create; setting it directly simulates a clash that predates the check.
        DB::table('engagements')->where('id', $second)->update(['time' => '09:00']);

        Sanctum::actingAs($director);
        $rows = collect($this->getJson('/api/v1/engagements')->assertOk()->json('data'))->keyBy('id');

        $this->assertStringContainsString('already booked', (string) $rows[$first]['availability_conflict']);
        $this->assertNull($rows[$clear]['availability_conflict']);
    }

    public function test_scholar_sees_only_accepted_engagements_for_their_own_talent_group(): void
    {
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        DB::table('trainees')->insert([
            'user_id' => $scholar->id,
            'date_joined' => now()->subDays(30)->toDateString(),
            'became_scholar_at' => now()->subDays(30)->toDateTimeString(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $admin = User::factory()->create(['role' => 'cultural_arts_head']);

        Sanctum::actingAs($admin);
        $pendingId = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Pending band gig',
            'date' => now()->addDays(20)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
        ])->assertCreated()->json('data.id');

        $acceptedId = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Accepted band gig',
            'date' => now()->addDays(21)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
            'status' => 'scheduled',
        ])->assertCreated()->json('data.id');

        $otherGroupId = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Glee only gig',
            'date' => now()->addDays(22)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['glee-club'],
            'status' => 'scheduled',
        ])->assertCreated()->json('data.id');

        $unscopedId = DB::table('engagements')->insertGetId([
            'event_name' => 'Legacy ungrouped gig',
            'date' => now()->addDays(23)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'status' => 'scheduled',
            'talent_groups' => null,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Engagement::query()->whereKey($pendingId)->update(['status' => 'pending_director_approval']);
        Engagement::query()->whereKey($acceptedId)->update(['status' => 'scheduled']);

        Sanctum::actingAs($scholar);
        $ids = collect($this->getJson('/api/v1/engagements')->assertOk()->json('data'))->pluck('id')->all();

        $this->assertContains($acceptedId, $ids);
        $this->assertNotContains($pendingId, $ids);
        $this->assertNotContains($otherGroupId, $ids);
        $this->assertNotContains($unscopedId, $ids);
    }

    public function test_director_approval_keeps_every_talent_group_on_a_multi_group_engagement(): void
    {
        $admin = User::factory()->create(['role' => 'cultural_arts_head']);
        $band = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);

        Sanctum::actingAs($admin);
        $id = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Joint showcase',
            'date' => now()->addDays(30)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band', 'majorettes'],
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($band);
        $this->patchJson('/api/v1/engagements/' . $id, ['status' => 'scheduled'])
            ->assertOk()
            ->assertJsonPath('data.status', 'scheduled');

        $groups = $this->getJson('/api/v1/engagements')->assertOk()->json('data.0.talent_groups');
        $this->assertEqualsCanonicalizing(['marching-band', 'majorettes'], $groups);
    }

    public function test_evaluator_approves_engagements_across_groups_and_files_new_ones_under_payload_groups(): void
    {
        $admin = User::factory()->create(['role' => 'cultural_arts_head']);
        $evaluator = User::factory()->create(['role' => 'evaluator', 'talent_group' => null]);
        $gleeDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $eventDate = now()->addDays(30)->toDateString();

        Sanctum::actingAs($admin);
        $bandId = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Band parade',
            'date' => $eventDate,
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($gleeDirector);
        $this->patchJson('/api/v1/engagements/' . $bandId, ['status' => 'scheduled'])->assertForbidden();

        Sanctum::actingAs($evaluator);
        $this->patchJson('/api/v1/engagements/' . $bandId, ['status' => 'scheduled'])
            ->assertOk()
            ->assertJsonPath('data.status', 'scheduled');

        $gleeId = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Glee rehearsal',
            'date' => $eventDate,
            'time' => '18:00',
            'venue' => 'Chapel',
            'type' => 'rehearsal',
            'talent_groups' => ['glee-club'],
        ])->assertCreated()->json('data.id');

        $this->assertSame(['glee-club'], \App\Models\Engagement::find($gleeId)->talent_groups);
        $this->assertSame(['marching-band'], \App\Models\Engagement::find($bandId)->talent_groups);
    }

    public function test_engagement_approval_requires_the_intended_role_and_rejection_reason(): void
    {
        $admin = User::factory()->create(['role' => 'cultural_arts_head']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        DB::table('trainees')->insert([
            'user_id' => $scholar->id,
            'date_joined' => now()->subYear()->toDateString(),
            'became_scholar_at' => now()->subDay()->toDateTimeString(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $eventDate = now()->addDays(30)->toDateString();

        Sanctum::actingAs($admin);
        $adminCreated = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Admin-created performance',
            'date' => $eventDate,
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'status' => 'scheduled',
            'talent_groups' => ['marching-band'],
        ])->assertCreated()
            ->assertJsonPath('data.status', 'pending_director_approval');
        $adminCreatedId = $adminCreated->json('data.id');
        $this->patchJson('/api/v1/engagements/' . $adminCreatedId, [
            'status' => 'scheduled',
        ])->assertForbidden();

        Sanctum::actingAs($scholar);
        $this->getJson('/api/v1/engagements')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($director);
        $this->patchJson('/api/v1/engagements/' . $adminCreatedId, [
            'status' => 'scheduled',
        ])->assertOk()->assertJsonPath('data.status', 'scheduled');

        Sanctum::actingAs($scholar);
        $this->getJson('/api/v1/engagements')->assertOk()->assertJsonCount(1, 'data');

        Sanctum::actingAs($admin);
        $adminRejected = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Admin-created request to reject',
            'date' => now()->addDays(31)->toDateString(),
            'time' => '11:00',
            'venue' => 'Auditorium',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
        ])->assertCreated();

        Sanctum::actingAs($director);
        $this->patchJson('/api/v1/engagements/' . $adminRejected->json('data.id'), [
            'status' => 'rejected',
        ])->assertUnprocessable();
        $this->patchJson('/api/v1/engagements/' . $adminRejected->json('data.id'), [
            'status' => 'rejected',
            'rejection_reason' => 'Insufficient preparation time.',
        ])->assertOk()->assertJsonPath('data.rejection_reason', 'Insufficient preparation time.');
        $this->assertTrue(DB::table('notifications')
            ->where('user_id', $admin->id)
            ->where('message', 'like', '%Reason: Insufficient preparation time.%')
            ->exists());
    }

    public function test_admin_engagement_attachments_are_uploaded_and_recorded(): void
    {
        Storage::fake('public');
        Storage::fake('private');
        $admin = User::factory()->create(['role' => 'cultural_arts_head']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);

        Sanctum::actingAs($admin);
        $response = $this->post('/api/v1/engagements', [
            'event_name' => 'Invitation event',
            'date' => now()->addDays(5)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
            'attachment_files' => [UploadedFile::fake()->create('INVITATION.pdf', 20, 'application/pdf')],
        ])->assertCreated();

        $attachment = $response->json('data.attachments.0');
        $this->assertSame('INVITATION.pdf', $attachment['name']);
        $this->assertSame(0, $attachment['attachment_index']);
        $this->assertStringContainsString('/api/v1/engagements/', $attachment['url']);
        $this->assertArrayNotHasKey('path', $attachment);
        $storedPath = DB::table('engagements')->where('id', $response->json('data.id'))->value('attachments');
        $storedAttachment = json_decode((string) $storedPath, true)[0];
        Storage::disk('private')->assertExists($storedAttachment['path']);
        Storage::disk('public')->assertMissing($storedAttachment['path']);

        $this->withHeaders(['Accept' => 'application/json'])->post('/api/v1/engagements', [
            'event_name' => 'Bad file event',
            'date' => now()->addDays(6)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
            'attachment_files' => [UploadedFile::fake()->create('script.exe', 20)],
        ])->assertUnprocessable()->assertJsonValidationErrors('attachment_files.0');

        Sanctum::actingAs($director);
    }

    public function test_event_attachment_downloads_require_access_to_the_engagement(): void
    {
        Storage::fake('private');
        $sameGroupDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $otherGroupDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $sameGroupStudent = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);
        $path = 'engagements/attachments/invitation.pdf';
        Storage::disk('private')->put($path, 'private event attachment');

        $engagement = \App\Models\Engagement::query()->create([
            'event_name' => 'Marching Band Performance',
            'date' => now()->addDays(3)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'status' => 'scheduled',
            'talent_groups' => ['marching-band'],
            'attachments' => [[
                'name' => 'invitation.pdf',
                'path' => $path,
                'type' => 'application/pdf',
                'size' => 100,
            ], [
                'name' => 'old-upload-without-file.pdf',
                'type' => 'application/pdf',
                'size' => 100,
            ]],
        ]);

        Sanctum::actingAs($sameGroupDirector);
        $this->getJson('/api/v1/engagements')
            ->assertOk()
            ->assertJsonCount(1, 'data.0.attachments')
            ->assertJsonPath('data.0.attachments.0.attachment_index', 0)
            ->assertJsonMissing(['name' => 'old-upload-without-file.pdf'])
            ->assertJsonMissingPath('data.0.attachments.0.path');
        $this->get("/api/v1/engagements/{$engagement->id}/attachments/0")
            ->assertOk()
            ->assertDownload('invitation.pdf');

        Sanctum::actingAs($otherGroupDirector);
        $this->get("/api/v1/engagements/{$engagement->id}/attachments/0")
            ->assertForbidden();

        Sanctum::actingAs($sameGroupStudent);
        $this->get("/api/v1/engagements/{$engagement->id}/attachments/0")
            ->assertOk()
            ->assertDownload('invitation.pdf');
    }

    public function test_private_files_command_migrates_existing_public_event_attachments(): void
    {
        Storage::fake('public');
        Storage::fake('private');
        $path = 'engagements/attachments/legacy-invitation.pdf';
        Storage::disk('public')->put($path, 'legacy event attachment');

        \App\Models\Engagement::query()->create([
            'event_name' => 'Legacy Performance',
            'date' => now()->addDays(3)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'status' => 'scheduled',
            'talent_groups' => ['marching-band'],
            'attachments' => [[
                'name' => 'legacy-invitation.pdf',
                'path' => $path,
            ]],
        ]);

        $this->assertSame(0, Artisan::call('private-files:secure'));
        Storage::disk('private')->assertExists($path);
        Storage::disk('public')->assertMissing($path);
        $this->assertSame('legacy event attachment', Storage::disk('private')->get($path));
    }

    public function test_pending_requests_and_excuses_are_rejected_once_their_date_passes(): void
    {
        $admin = User::factory()->create(['role' => 'cultural_arts_head']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $scholar = User::factory()->create(['role' => 'scholar', 'talent_group' => 'marching-band']);
        DB::table('trainees')->insert([
            'user_id' => $scholar->id,
            'date_joined' => now()->subYear()->toDateString(),
            'became_scholar_at' => now()->subDay()->toDateTimeString(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($admin);
        $request = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Admin request that goes stale',
            'date' => now()->addDays(2)->toDateString(),
            'time' => '09:00',
            'venue' => 'Main Hall',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
        ])->assertCreated();
        $requestId = $request->json('data.id');

        Sanctum::actingAs($director);
        $eventId = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Scholar excuse event',
            'date' => now()->addDays(2)->toDateString(),
            'time' => '10:00',
            'venue' => 'Practice Hall',
            'type' => 'rehearsal',
            'status' => 'scheduled',
            'recurrence_frequency' => 'none',
            'recurrence_days' => [],
            'talent_groups' => ['marching-band'],
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($director);
        $this->patchJson('/api/v1/engagements/' . $eventId, [
            'status' => 'scheduled',
        ])->assertOk();

        DB::table('engagements')->whereIn('id', [$requestId])->update(['date' => now()->subDay()->toDateString()]);
        Sanctum::actingAs($admin);
        $pendingEvent = $this->postJson('/api/v1/engagements', [
            'event_name' => 'Director request that goes stale',
            'date' => now()->addDays(3)->toDateString(),
            'time' => '11:00',
            'venue' => 'Band Room',
            'type' => 'performance',
            'talent_groups' => ['marching-band'],
        ])->assertCreated()->json('data.id');
        DB::table('engagements')->where('id', $pendingEvent)->update(['date' => now()->subDay()->toDateString()]);

        Sanctum::actingAs($scholar);
        $excuse = $this->postJson("/api/v1/engagements/{$eventId}/excuses", [
            'reason' => 'I have a medical appointment that day.',
            'session_date' => now()->addDays(2)->toDateString(),
        ])->assertCreated();
        DB::table('engagement_excuses')->where('id', $excuse->json('data.id'))
            ->update(['session_date' => now()->subDays(3)->toDateString()]);

        Sanctum::actingAs($director);
        $statusesBefore = DB::table('engagements')->whereIn('id', [$requestId, $pendingEvent])->pluck('status', 'id');
        $rows = collect($this->getJson('/api/v1/engagements')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame('rejected', $rows[$requestId]['status']);
        $this->assertSame('rejected', $rows[$pendingEvent]['status']);
        $this->assertSame(
            $statusesBefore->all(),
            DB::table('engagements')->whereIn('id', [$requestId, $pendingEvent])->pluck('status', 'id')->all(),
            'GET must not persist engagement expiry.',
        );
        $this->assertDatabaseHas('engagement_excuses', ['id' => $excuse->json('data.id'), 'status' => 'pending']);
        $this->assertFalse(DB::table('notifications')
            ->where('message', 'like', '%Reason: Event date passed before it was decided.%')
            ->exists());
        $this->patchJson('/api/v1/engagements/' . $requestId, ['status' => 'scheduled'])->assertUnprocessable();

        $this->artisan('engagements:expire-pending')->assertSuccessful();

        $this->assertDatabaseHas('engagements', ['id' => $requestId, 'status' => 'rejected']);
        $this->assertDatabaseHas('engagements', ['id' => $pendingEvent, 'status' => 'rejected']);
        $this->assertTrue(DB::table('notifications')
            ->where('user_id', $admin->id)
            ->where('related_id', (string) $requestId)
            ->where('message', 'like', '%Reason: Event date passed before it was decided.%')
            ->exists());
        $this->assertTrue(DB::table('notifications')
            ->where('user_id', $admin->id)
            ->where('related_id', (string) $pendingEvent)
            ->where('message', 'like', '%Reason: Event date passed before it was decided.%')
            ->exists());
        $this->assertDatabaseHas('engagement_excuses', [
            'id' => $excuse->json('data.id'),
            'status' => 'rejected',
            'review_notes' => 'The two-day excuse review window passed before the excuse was reviewed.',
        ]);
        $this->assertTrue(DB::table('notifications')
            ->where('user_id', $scholar->id)
            ->where('related_id', (string) $eventId)
            ->where('message', 'like', '%Reason: The two-day excuse review window passed before the excuse was reviewed.%')
            ->exists());
        $this->assertDatabaseHas('engagement_attendances', [
            'engagement_id' => $eventId,
            'user_id' => $scholar->id,
            'status' => 'absent',
        ]);

        $this->patchJson('/api/v1/engagements/' . $pendingEvent, [
            'status' => 'scheduled',
        ])->assertUnprocessable();

        $this->patchJson('/api/v1/engagements/excuses/' . $excuse->json('data.id') . '/review', [
            'status' => 'approved',
        ])->assertUnprocessable();
    }
}