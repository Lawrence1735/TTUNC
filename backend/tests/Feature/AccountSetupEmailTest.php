<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class AccountSetupEmailTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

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
                $table->rememberToken();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('password_reset_tokens')) {
            Schema::create('password_reset_tokens', function (Blueprint $table): void {
                $table->string('email')->primary();
                $table->string('token');
                $table->timestamp('created_at')->nullable();
            });
        }

        if (! Schema::hasTable('personal_access_tokens')) {
            Schema::create('personal_access_tokens', function (Blueprint $table): void {
                $table->id();
                $table->morphs('tokenable');
                $table->text('name');
                $table->string('token', 64)->unique();
                $table->text('abilities')->nullable();
                $table->timestamp('last_used_at')->nullable();
                $table->timestamp('expires_at')->nullable();
                $table->timestamps();
            });
        }

        DB::table('password_reset_tokens')->delete();
        DB::table('users')->delete();

        $director = User::query()->create([
            'name' => 'Director',
            'email' => 'director@example.test',
            'password' => 'password-123',
            'role' => 'director',
            'talent_group' => 'music',
        ]);
        Sanctum::actingAs($director);
    }

    public function test_new_member_without_password_gets_setup_email_with_a_temporary_password(): void
    {
        Mail::fake();

        $response = $this->postJson('/api/v1/users', [
            'name' => 'New Scholar',
            'email' => 'new@example.test',
            'role' => 'scholar',
        ])->assertCreated();

        $response->assertJsonPath('password_setup_email_sent', true);
        $this->assertNotEmpty($response->json('temporary_password'));

        $this->assertDatabaseHas('password_reset_tokens', ['email' => 'new@example.test']);
    }

    public function test_failed_setup_email_is_reported_without_failing_the_request(): void
    {
        Mail::shouldReceive('raw')->once()->andThrow(new \RuntimeException('smtp down'));

        $this->postJson('/api/v1/users', [
            'name' => 'New Scholar',
            'email' => 'new@example.test',
            'role' => 'scholar',
        ])
            ->assertCreated()
            ->assertJsonPath('password_setup_email_sent', false);

        $this->assertDatabaseHas('users', ['email' => 'new@example.test']);
    }

    public function test_setup_link_token_lets_a_new_member_set_their_password(): void
    {
        Mail::fake();
        $member = User::query()->create([
            'name' => 'New Scholar',
            'email' => 'setup@example.test',
            'password' => 'temporary-123',
            'role' => 'scholar',
            'talent_group' => 'music',
        ]);
        $token = Password::broker()->createToken($member);

        $this->postJson('/api/v1/auth/reset-password', [
            'email' => 'setup@example.test',
            'token' => $token,
            'password' => 'new-password-456',
            'password_confirmation' => 'new-password-456',
        ])->assertOk();

        $this->assertTrue(Hash::check('new-password-456', $member->fresh()->password));
    }

    public function test_setup_link_with_an_invalid_token_is_rejected(): void
    {
        Mail::fake();
        User::query()->create([
            'name' => 'New Scholar',
            'email' => 'setup@example.test',
            'password' => 'temporary-123',
            'role' => 'scholar',
            'talent_group' => 'music',
        ]);

        $this->postJson('/api/v1/auth/reset-password', [
            'email' => 'setup@example.test',
            'token' => 'not-a-real-token',
            'password' => 'new-password-456',
            'password_confirmation' => 'new-password-456',
        ])->assertUnprocessable();
    }
}
