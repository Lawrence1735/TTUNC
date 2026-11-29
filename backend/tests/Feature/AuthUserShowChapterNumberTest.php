<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class AuthUserShowChapterNumberTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->ensureSchema();
        DB::table('trainees')->delete();
        DB::table('users')->delete();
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
                $table->string('talent_group', 60)->nullable();
                $table->string('student_id', 50)->nullable();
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
                $table->unsignedTinyInteger('chapter_number')->nullable();
                $table->timestamp('became_scholar_at')->nullable();
                $table->unsignedTinyInteger('completion_rate')->nullable();
                $table->string('current_status', 30)->nullable();
                $table->string('instrument')->nullable();
                $table->string('voice')->nullable();
                $table->date('date_joined')->nullable();
                $table->timestamp('deleted_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('evaluations')) {
            Schema::create('evaluations', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('trainee_id')->nullable();
                $table->unsignedBigInteger('evaluator_id')->nullable();
                $table->unsignedTinyInteger('rating')->nullable();
                $table->string('adjectival_rating')->nullable();
                $table->boolean('recommend_for_renewal')->nullable();
                $table->unsignedTinyInteger('scholarship_percentage')->nullable();
                $table->date('evaluation_date')->nullable();
                $table->string('status')->nullable();
                $table->timestamp('deleted_at')->nullable();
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
                $table->decimal('gpa', 4, 2);
                $table->json('documents')->nullable();
                $table->string('status', 20)->default('pending');
                $table->timestamp('reviewed_at')->nullable();
                $table->text('review_notes')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('documents')) {
            Schema::create('documents', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id')->nullable();
                $table->string('title');
                $table->string('file_name')->nullable();
                $table->string('file_type')->nullable();
                $table->string('category')->nullable();
                $table->string('status')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('engagements')) {
            Schema::create('engagements', function (Blueprint $table): void {
                $table->id();
                $table->string('event_name');
                $table->date('date');
                $table->string('time', 10);
                $table->string('venue');
                $table->string('status', 40)->default('scheduled');
                $table->unsignedBigInteger('created_by')->nullable();
                $table->timestamps();
            });
        }
    }

    public function test_user_show_aliases_chapter_number_after_legacy_column_removal(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $scholar = User::factory()->create(['role' => 'scholar']);
        DB::table('trainees')->insert([
            'user_id' => $scholar->id,
            'chapter_number' => 4,
            'date_joined' => '2025-08-15',
            'became_scholar_at' => '2026-03-20 12:00:00',
            'completion_rate' => 60,
            'current_status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($admin);

        $response = $this->getJson("/api/v1/users/{$scholar->id}")
            ->assertOk()
            ->assertJsonPath('data.connections.trainee_profile.chapter', 4)
            ->assertJsonPath('data.connections.trainee_profile.date_joined', '2025-08-15');

        $this->assertStringStartsWith(
            '2026-03-20 12:00:00',
            (string) $response->json('data.connections.trainee_profile.became_scholar_at'),
        );
    }
}