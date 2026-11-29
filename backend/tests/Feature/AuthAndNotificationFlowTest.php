<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Models\UserNotification;
use App\Models\Trainee;
use App\Support\Roles;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class AuthAndNotificationFlowTest extends TestCase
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
                $table->string('member_status', 20)->nullable();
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

        if (! Schema::hasColumn('users', 'member_status')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->string('member_status', 20)->nullable();
            });
        }

        if (! Schema::hasColumn('users', 'must_change_password')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->boolean('must_change_password')->default(false);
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

                $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
                $table->index(['user_id', 'read']);
            });
        }

        if (! Schema::hasTable('applications')) {
            Schema::create('applications', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id')->nullable();
                $table->string('talent_group', 60)->nullable();
                $table->string('status', 40)->default('pending');
                $table->timestamp('applied_at')->nullable();
                $table->timestamps();
                $table->softDeletes();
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
    }

    private function resetTables(): void
    {
        DB::table('notifications')->delete();
        DB::table('trainees')->delete();
        DB::table('applications')->delete();
        DB::table('personal_access_tokens')->delete();
        DB::table('users')->delete();
    }

    public function test_login_rejects_mismatched_selected_role(): void
    {
        $password = 'Secret123!';

        $user = User::factory()->create([
            'email' => 'director@example.com',
            'password' => Hash::make($password),
            'role' => 'director',
        ]);

        $response = $this->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => $password,
            'role' => 'scholar',
        ]);

        $response
            ->assertStatus(422)
            ->assertJson([
                'message' => 'The selected Login As role does not match this account.',
            ]);
    }

    public function test_login_accepts_trainee_selection_for_student_role(): void
    {
        $password = 'Secret123!';

        $user = User::factory()->create([
            'email' => 'student@example.com',
            'password' => Hash::make($password),
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);

        $response = $this->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => $password,
            'role' => 'trainee',
        ]);

        $response
            ->assertOk()
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.role', 'student');
    }

    public function test_login_blocks_inactive_and_dropped_trainees(): void
    {
        foreach (['inactive', 'dropped'] as $status) {
            $password = 'Secret123!';
            $user = User::factory()->create([
                'email' => $status . '@example.com',
                'password' => Hash::make($password),
                'role' => 'trainee',
            ]);
            Trainee::query()->create([
                'user_id' => $user->id,
                'current_status' => $status,
            ]);

            $this->postJson('/api/v1/auth/login', [
                'email' => $user->email,
                'password' => $password,
                'role' => 'trainee',
            ])
                ->assertForbidden()
                ->assertJsonPath('code', 'account_access_disabled')
                ->assertJsonPath(
                    'message',
                    'Your trainee account is ' . $status . ' and sign-in is disabled. Contact your Director or Admin.'
                );
        }
    }

    public function test_active_scholar_can_login_with_completed_trainee_record(): void
    {
        $password = 'Secret123!';
        $user = User::factory()->create([
            'email' => 'active-scholar@example.com',
            'password' => Hash::make($password),
            'role' => 'scholar',
            'member_status' => 'active',
        ]);
        Trainee::query()->create([
            'user_id' => $user->id,
            'current_status' => 'completed',
        ]);

        $this->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => $password,
            'role' => 'scholar',
        ])
            ->assertOk()
            ->assertJsonPath('user.member_status', 'active')
            ->assertJsonPath('user.training_status', 'completed')
            ->assertJsonPath('user.is_active', true);
    }

    public function test_inactive_and_graduated_scholars_cannot_login(): void
    {
        foreach (['inactive', 'graduated'] as $status) {
            $password = 'Secret123!';
            $user = User::factory()->create([
                'email' => $status . '-scholar@example.com',
                'password' => Hash::make($password),
                'role' => 'scholar',
                'member_status' => $status,
            ]);

            $this->postJson('/api/v1/auth/login', [
                'email' => $user->email,
                'password' => $password,
                'role' => 'scholar',
            ])
                ->assertForbidden()
                ->assertJsonPath('code', 'account_access_disabled');
        }
    }

    public function test_disabled_trainee_token_is_revoked_on_next_request(): void
    {
        $user = User::factory()->create([
            'role' => 'trainee',
        ]);
        Trainee::query()->create([
            'user_id' => $user->id,
            'current_status' => 'dropped',
        ]);
        $token = $user->createToken('test-device');

        $this->withToken($token->plainTextToken)
            ->getJson('/api/v1/me')
            ->assertUnauthorized()
            ->assertJsonPath('code', 'account_access_disabled');

        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $token->accessToken->id]);
    }

    public function test_change_password_revokes_other_sessions_but_keeps_the_current_one(): void
    {
        $user = User::factory()->create([
            'password' => 'old-password-123',
        ]);
        $currentToken = $user->createToken('current-device')->plainTextToken;
        $oldToken = $user->createToken('old-device')->plainTextToken;

        $this->withToken($currentToken)
            ->postJson('/api/v1/auth/change-password', [
                'current_password' => 'old-password-123',
                'new_password' => 'new-password-456',
                'new_password_confirmation' => 'new-password-456',
            ])
            ->assertOk();

        $this->app['auth']->forgetGuards();
        $this->withToken($oldToken)
            ->getJson('/api/v1/me')
            ->assertUnauthorized();
        $this->app['auth']->forgetGuards();
        $this->withToken($currentToken)
            ->getJson('/api/v1/me')
            ->assertOk();
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_login_is_rate_limited_for_repeated_attempts(): void
    {
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->postJson('/api/v1/auth/login', [
                'email' => 'repeated@example.com',
                'password' => 'incorrect',
                'role' => 'student',
            ])->assertUnauthorized();
        }

        $this->postJson('/api/v1/auth/login', [
            'email' => 'repeated@example.com',
            'password' => 'incorrect',
            'role' => 'student',
        ])
            ->assertTooManyRequests()
            ->assertHeader('Retry-After');
    }

    public function test_notifications_mark_read_persists_and_is_returned_in_index(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $notification = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Engagement Update',
            'message' => 'You have a new event notice.',
            'type' => 'engagement',
            'read' => false,
        ]);

        $this->postJson("/api/v1/notifications/{$notification->id}/read")
            ->assertOk();

        $this->assertDatabaseHas('notifications', [
            'id' => $notification->id,
            'user_id' => $user->id,
            'read' => true,
        ]);

        $this->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonFragment([
                'id' => $notification->id,
                'read' => true,
            ]);
    }

    public function test_notifications_index_paginates_and_counts_unread_for_the_authenticated_user(): void
    {
        $user = User::factory()->create();
        $otherUser = User::factory()->create();
        Sanctum::actingAs($user);

        $olderNotification = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Older notification',
            'message' => 'Unread',
            'type' => 'general',
            'read' => false,
        ]);
        UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Newer notification',
            'message' => 'Already read',
            'type' => 'general',
            'read' => true,
        ]);
        UserNotification::create([
            'user_id' => $otherUser->id,
            'title' => 'Other user notification',
            'message' => 'Not visible to this user',
            'type' => 'general',
            'read' => false,
        ]);
        DB::table('notifications')
            ->where('id', $olderNotification->id)
            ->update(['created_at' => now()->subMinute()]);

        $this->getJson('/api/v1/notifications?per_page=1&page=2')
            ->assertOk()
            ->assertJsonPath('data.0.id', $olderNotification->id)
            ->assertJsonPath('meta.current_page', 2)
            ->assertJsonPath('meta.per_page', 1)
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('meta.unread_count', 1);
    }

    public function test_notifications_index_filters_admin_like_visibility_and_unread_count(): void
    {
        $user = User::factory()->create(['role' => Roles::SSFGO]);
        Sanctum::actingAs($user);

        $engagement = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Engagement Event',
            'message' => 'New event posted.',
            'type' => 'engagement',
            'read' => false,
        ]);
        $scholarship = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Scholarship Renewal',
            'message' => 'Renewal schedule released.',
            'type' => 'general',
            'read' => true,
        ]);
        $interview = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Interview Assigned',
            'message' => 'Interview schedule available.',
            'type' => 'interview',
            'read' => false,
        ]);
        $application = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Application submitted',
            'message' => 'A new applicant has submitted requirements.',
            'type' => 'general',
            'read' => false,
        ]);

        $this->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.unread_count', 1)
            ->assertJsonFragment(['id' => $engagement->id])
            ->assertJsonFragment(['id' => $scholarship->id])
            ->assertJsonMissing(['id' => $interview->id])
            ->assertJsonMissing(['id' => $application->id]);
    }

    public function test_notifications_index_filters_trainee_visibility_and_unread_count(): void
    {
        $user = User::factory()->create(['role' => Roles::TRAINEE]);
        Sanctum::actingAs($user);

        $general = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Training update',
            'message' => 'Module is ready.',
            'type' => 'general',
            'read' => false,
        ]);
        $request = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Engagement request',
            'message' => 'Please review request.',
            'type' => 'request',
            'read' => false,
        ]);

        $this->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('meta.unread_count', 1)
            ->assertJsonFragment(['id' => $general->id])
            ->assertJsonMissing(['id' => $request->id]);
    }

    public function test_notifications_index_filters_legacy_training_evaluation_for_scholar(): void
    {
        $user = User::factory()->create(['role' => Roles::SCHOLAR]);
        Sanctum::actingAs($user);

        $legacyTrainingEvaluation = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Final Evaluation Reminder',
            'message' => 'Complete your training module checklist.',
            'type' => 'evaluation',
            'action_url' => '/dashboard?view=training',
            'read' => false,
        ]);
        $currentScholar = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Scholarship Update',
            'message' => 'Your scholarship contract is available.',
            'type' => 'scholarship',
            'read' => false,
        ]);

        $this->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('meta.unread_count', 1)
            ->assertJsonFragment(['id' => $currentScholar->id])
            ->assertJsonMissing(['id' => $legacyTrainingEvaluation->id]);
    }

    public function test_forgot_password_refuses_to_build_reset_links_in_production_without_frontend_url(): void
    {
        config(['app.frontend_url' => null]);
        app()->detectEnvironment(fn (): string => 'production');
        $this->withoutExceptionHandling();

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('FRONTEND_URL must be configured');

        $this->postJson('/api/v1/auth/forgot-password', ['email' => 'user@example.com']);
    }

    public function test_login_and_me_return_expected_profile_fields(): void
    {
        $password = 'Secret123!';

        $user = User::factory()->create([
            'name' => 'Scholar User',
            'email' => 'scholar@example.com',
            'password' => Hash::make($password),
            'role' => 'scholar',
            'talent_group' => 'glee-club',
            'student_id' => '2026-0001',
            'phone' => '09123456789',
            'year_level' => '3rd Year',
            'course' => 'BSIT',
            'department' => 'CCS',
            'address' => 'Naga City',
        ]);

        $loginResponse = $this->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => $password,
            'role' => 'scholar',
        ]);

        $loginResponse
            ->assertOk()
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.name', 'Scholar User')
            ->assertJsonPath('user.email', 'scholar@example.com')
            ->assertJsonPath('user.role', 'scholar')
            ->assertJsonPath('user.talent_group', 'glee-club')
            ->assertJsonPath('user.student_id', '2026-0001')
            ->assertJsonPath('user.phone', '09123456789')
            ->assertJsonPath('user.year_level', '3rd Year')
            ->assertJsonPath('user.course', 'BSIT')
            ->assertJsonPath('user.department', 'CCS')
            ->assertJsonPath('user.address', 'Naga City');

        $token = (string) $loginResponse->json('token');

        $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('id', $user->id)
            ->assertJsonPath('name', 'Scholar User')
            ->assertJsonPath('email', 'scholar@example.com')
            ->assertJsonPath('role', 'scholar')
            ->assertJsonPath('talent_group', 'glee-club')
            ->assertJsonPath('student_id', '2026-0001')
            ->assertJsonPath('phone', '09123456789')
            ->assertJsonPath('year_level', '3rd Year')
            ->assertJsonPath('course', 'BSIT')
            ->assertJsonPath('department', 'CCS')
            ->assertJsonPath('address', 'Naga City');
    }
}
