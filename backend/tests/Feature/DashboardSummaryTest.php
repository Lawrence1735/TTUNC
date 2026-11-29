<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Trainee;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class DashboardSummaryTest extends TestCase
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

        if (! Schema::hasTable('interviews')) {
            Schema::create('interviews', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('application_id')->nullable();
                $table->timestamp('scheduled_at')->nullable();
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
    }

    private function resetTables(): void
    {
        DB::table('interviews')->delete();
        DB::table('trainees')->delete();
        DB::table('applications')->delete();
        DB::table('personal_access_tokens')->delete();
        DB::table('users')->delete();
    }

    public function test_dashboard_summary_uses_derived_completion_rate_with_fallback(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);

        Sanctum::actingAs($director);

        $traineeUserA = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);

        $traineeUserB = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);

        $otherGroupUser = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'glee-club',
        ]);

        // Derived from chapters_completed over the 30-chapter total: 15 of 30 true => 50%
        $halfChapters = [];
        for ($chapter = 1; $chapter <= 30; $chapter++) {
            $halfChapters[(string) $chapter] = $chapter <= 15;
        }

        Trainee::query()->create([
            'user_id' => $traineeUserA->id,
            'current_status' => 'active',
            'chapters_completed' => $halfChapters,
            'completion_rate' => 100,
        ]);

        // Fallback to cached completion_rate when chapter map is empty/null => 80%
        Trainee::query()->create([
            'user_id' => $traineeUserB->id,
            'current_status' => 'active',
            'chapters_completed' => null,
            'completion_rate' => 80,
        ]);

        // Should be excluded by talent-group scope
        Trainee::query()->create([
            'user_id' => $otherGroupUser->id,
            'current_status' => 'active',
            'chapters_completed' => ['1' => true],
            'completion_rate' => 100,
        ]);

        $response = $this->getJson('/api/v1/dashboard/summary');

        $response
            ->assertOk()
            ->assertJsonPath('data.active_trainees_count', 2)
            ->assertJsonPath('data.avg_completion_rate', 65);
    }
}
