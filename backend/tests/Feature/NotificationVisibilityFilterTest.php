<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Models\UserNotification;
use App\Support\Roles;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class NotificationVisibilityFilterTest extends TestCase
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
                $table->rememberToken();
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
    }

    private function resetTables(): void
    {
        DB::table('notifications')->delete();
        DB::table('users')->delete();
    }

    public function test_admin_like_role_only_sees_engagement_and_scholarship_notifications(): void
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

        $this->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.unread_count', 1)
            ->assertJsonFragment(['id' => $engagement->id])
            ->assertJsonFragment(['id' => $scholarship->id])
            ->assertJsonMissing(['id' => $interview->id]);
    }

    public function test_trainee_role_hides_engagement_and_request_notifications(): void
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

    public function test_scholar_role_hides_legacy_training_evaluation_notifications(): void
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

    public function test_director_role_sees_all_of_their_notifications(): void
    {
        $user = User::factory()->create(['role' => Roles::DIRECTOR]);
        Sanctum::actingAs($user);

        $interview = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Interview Assigned',
            'message' => 'Interview schedule available.',
            'type' => 'interview',
            'read' => false,
        ]);
        $inventory = UserNotification::create([
            'user_id' => $user->id,
            'title' => 'Inventory Update',
            'message' => 'Instrument inventory changed.',
            'type' => 'inventory',
            'read' => true,
        ]);

        $this->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.unread_count', 1)
            ->assertJsonFragment(['id' => $interview->id])
            ->assertJsonFragment(['id' => $inventory->id]);
    }
}
