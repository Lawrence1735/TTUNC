<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\AcademicTerm;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class AcademicTermTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->ensureSchema();
        DB::table('academic_terms')->delete();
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

    public function test_current_term_comes_from_the_stored_term(): void
    {
        $user = User::factory()->create(['role' => 'student']);
        AcademicTerm::query()->create(['semester' => '2nd', 'year' => 2027, 'is_current' => true]);

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/academic-terms/current')
            ->assertOk()
            ->assertJsonPath('data.current.key', '2nd')
            ->assertJsonPath('data.current.year', 2027)
            ->assertJsonPath('data.current.academic_year', '2026-2027')
            ->assertJsonPath('data.semesters.0.key', '1st');
    }

    public function test_admin_sets_current_term_and_only_one_term_stays_current(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        AcademicTerm::query()->create(['semester' => '1st', 'year' => 2026, 'is_current' => true]);

        Sanctum::actingAs($admin);

        $this->putJson('/api/v1/academic-terms/current', ['semester' => 'summer', 'year' => 2027])
            ->assertOk()
            ->assertJsonPath('data.current.key', 'summer')
            ->assertJsonPath('data.current.year', 2027)
            ->assertJsonPath('data.semesters.0.key', '1st');

        $this->assertSame(1, AcademicTerm::query()->where('is_current', true)->count());
        $this->assertTrue(AcademicTerm::query()->where(['semester' => 'summer', 'year' => 2027])->value('is_current'));
        $this->assertFalse(AcademicTerm::query()->where(['semester' => '1st', 'year' => 2026])->value('is_current'));
    }

    public function test_non_admin_cannot_set_current_term(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);

        Sanctum::actingAs($director);

        $this->putJson('/api/v1/academic-terms/current', ['semester' => '2nd', 'year' => 2027])
            ->assertStatus(403);
    }

    public function test_cultural_arts_head_cannot_set_current_term(): void
    {
        $cultural = User::factory()->create(['role' => 'cultural_arts_head']);

        Sanctum::actingAs($cultural);

        $this->putJson('/api/v1/academic-terms/current', ['semester' => '2nd', 'year' => 2027])
            ->assertStatus(403);
    }

    public function test_unknown_semester_is_rejected(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);

        Sanctum::actingAs($admin);

        $this->putJson('/api/v1/academic-terms/current', ['semester' => 'fall', 'year' => 2027])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['semester']);
    }
}
