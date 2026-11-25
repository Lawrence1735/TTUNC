<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Mail\PositionTurnoverMail;
use App\Models\PositionAssignment;
use App\Models\User;
use App\Models\UserTalentGroup;
use App\Services\MemberAccessPolicy;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class TalentGroupAssignmentTest extends TestCase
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
                $table->string('talent_group', 60)->nullable();
                $table->boolean('is_active')->default(true);
                $table->boolean('must_change_password')->default(false);
                $table->rememberToken();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('user_talent_groups')) {
            Schema::create('user_talent_groups', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->string('talent_group', 60);
                $table->timestamps();
                $table->unique(['user_id', 'talent_group']);
            });
        }

        if (! Schema::hasTable('position_assignments')) {
            Schema::create('position_assignments', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->string('position', 50);
                $table->string('talent_group', 60)->nullable();
                $table->timestamp('starts_at');
                $table->timestamp('ends_at')->nullable();
                $table->foreignId('changed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('trainees')) {
            Schema::create('trainees', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id')->nullable();
                $table->softDeletes();
                $table->timestamps();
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

        DB::table('personal_access_tokens')->delete();
        DB::table('position_assignments')->delete();
        DB::table('user_talent_groups')->delete();
        DB::table('users')->delete();
    }

    private function makeUser(string $role, ?string $talentGroup): User
    {
        return User::query()->create([
            'name' => ucfirst($role) . ' User',
            'email' => $role . '-' . uniqid() . '@example.test',
            'password' => 'secret-password',
            'role' => $role,
            'talent_group' => $talentGroup,
        ]);
    }

    public function test_reassigning_a_director_closes_the_old_tenure_and_keeps_its_record(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $director = $this->makeUser('director', 'dance-club');
        PositionAssignment::query()->create([
            'user_id' => $director->id,
            'position' => 'director',
            'talent_group' => 'dance-club',
            'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($ssfgo);

        $this->patchJson("/api/v1/users/{$director->id}", ['talent_group' => 'majorettes'])
            ->assertOk();

        $old = PositionAssignment::query()->where('user_id', $director->id)->where('talent_group', 'dance-club')->first();
        $this->assertNotNull($old);
        $this->assertNotNull($old->ends_at, 'The previous tenure must be closed, not deleted.');

        $current = PositionAssignment::query()->where('user_id', $director->id)->whereNull('ends_at')->first();
        $this->assertNotNull($current);
        $this->assertSame('majorettes', $current->talent_group);
        $this->assertSame($ssfgo->id, $current->changed_by_user_id);

        $this->assertTrue(UserTalentGroup::query()
            ->where('user_id', $director->id)
            ->where('talent_group', 'majorettes')
            ->exists());
    }

    public function test_director_can_switch_between_assigned_groups_with_one_login(): void
    {
        $director = $this->makeUser('director', 'dance-club');
        UserTalentGroup::query()->create(['user_id' => $director->id, 'talent_group' => 'majorettes']);
        Sanctum::actingAs($director);

        $this->patchJson('/api/v1/me/talent-group', ['talent_group' => 'majorettes'])
            ->assertOk()
            ->assertJsonPath('talent_group', 'majorettes');

        $this->assertSame('majorettes', $director->fresh()->talent_group);

        // The group being left is kept, so the director can switch back.
        $this->patchJson('/api/v1/me/talent-group', ['talent_group' => 'dance-club'])
            ->assertOk();
        $this->assertTrue(UserTalentGroup::query()
            ->where('user_id', $director->id)
            ->where('talent_group', 'majorettes')
            ->exists());
    }

    public function test_director_cannot_switch_to_a_group_they_are_not_assigned_to(): void
    {
        $director = $this->makeUser('director', 'dance-club');
        Sanctum::actingAs($director);

        $this->patchJson('/api/v1/me/talent-group', ['talent_group' => 'glee-club'])
            ->assertForbidden();

        $this->assertSame('dance-club', $director->fresh()->talent_group);
    }

    public function test_position_history_lists_past_and_current_tenures_for_position_holders(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $director = $this->makeUser('director', 'majorettes');
        PositionAssignment::query()->create([
            'user_id' => $director->id,
            'position' => 'director',
            'talent_group' => 'dance-club',
            'starts_at' => now()->subYear(),
            'ends_at' => now()->subMonth(),
            'changed_by_user_id' => $ssfgo->id,
        ]);
        PositionAssignment::query()->create([
            'user_id' => $director->id,
            'position' => 'director',
            'talent_group' => 'majorettes',
            'starts_at' => now()->subMonth(),
            'changed_by_user_id' => $ssfgo->id,
        ]);
        Sanctum::actingAs($director);

        // The director only sees the tenure for their own group.
        $this->getJson('/api/v1/position-history')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.talent_group', 'majorettes')
            ->assertJsonPath('data.0.ends_at', null)
            ->assertJsonPath('data.0.holder_name', $director->name)
            ->assertJsonPath('data.0.changed_by', $ssfgo->name);
    }

    public function test_position_history_is_hidden_from_other_roles(): void
    {
        Sanctum::actingAs($this->makeUser('student', null));

        $this->getJson('/api/v1/position-history')->assertForbidden();
    }

    public function test_director_only_sees_history_for_their_own_talent_groups(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $band = $this->makeUser('director', 'marching-band');
        PositionAssignment::query()->create([
            'user_id' => $band->id,
            'position' => 'director',
            'talent_group' => 'marching-band',
            'starts_at' => now()->subYear(),
        ]);
        PositionAssignment::query()->create([
            'user_id' => $this->makeUser('director', 'dance-club')->id,
            'position' => 'director',
            'talent_group' => 'dance-club',
            'starts_at' => now()->subYear(),
        ]);
        PositionAssignment::query()->create([
            'user_id' => $ssfgo->id,
            'position' => 'ssfgo',
            'talent_group' => null,
            'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($band);

        $this->getJson('/api/v1/position-history')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.talent_group', 'marching-band');
    }

    public function test_ssfgo_only_sees_the_ssfgo_position_history(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $cah = $this->makeUser('cultural_arts_head', null);
        $director = $this->makeUser('director', 'dance-club');
        PositionAssignment::query()->create([
            'user_id' => $ssfgo->id, 'position' => 'ssfgo', 'talent_group' => null, 'starts_at' => now()->subYear(),
        ]);
        PositionAssignment::query()->create([
            'user_id' => $cah->id, 'position' => 'cultural_arts_head', 'talent_group' => null, 'starts_at' => now()->subYear(),
        ]);
        PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($ssfgo);

        $this->getJson('/api/v1/position-history')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.position', 'ssfgo');
    }

    public function test_director_turnover_hands_one_group_to_a_new_holder_and_keeps_the_other_group(): void
    {
        $director = $this->makeUser('director', 'dance-club');
        UserTalentGroup::query()->create(['user_id' => $director->id, 'talent_group' => 'majorettes']);
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'New Dance Director',
            'email' => 'new-dance@example.test',
            'password' => 'new-password-123',
            'talent_group' => 'dance-club',
        ])->assertCreated();

        $newHolder = User::query()->where('email', 'new-dance@example.test')->firstOrFail();
        $this->assertSame('director', $newHolder->role);
        $this->assertSame('dance-club', $newHolder->talent_group);
        $this->assertTrue((bool) $newHolder->is_active);

        $closed = PositionAssignment::query()->where('user_id', $director->id)->where('talent_group', 'dance-club')->first();
        $this->assertNotNull($closed->ends_at, 'The outgoing tenure must be closed, not deleted.');

        $current = PositionAssignment::query()->where('user_id', $newHolder->id)->whereNull('ends_at')->first();
        $this->assertNotNull($current);
        $this->assertSame($director->id, $current->changed_by_user_id);

        $outgoing = $director->fresh();
        $this->assertTrue((bool) $outgoing->is_active, 'Outgoing director still holds majorettes, so stays active.');
        $this->assertSame('majorettes', $outgoing->talent_group);
        $this->assertFalse(UserTalentGroup::query()->where('user_id', $director->id)->where('talent_group', 'dance-club')->exists());
    }

    public function test_new_holder_is_emailed_login_details_and_a_password_change_notice(): void
    {
        Mail::fake();
        $director = $this->makeUser('director', 'dance-club');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'New Dance Director',
            'email' => 'new-dance@example.test',
            'password' => 'new-password-123',
        ])->assertCreated();

        Mail::assertSent(PositionTurnoverMail::class, 1);
        Mail::assertSent(PositionTurnoverMail::class, function (PositionTurnoverMail $mail): bool {
            $body = $mail->render();

            return $mail->hasTo('new-dance@example.test')
                && str_contains($body, 'Director for Dance Club')
                && str_contains($body, 'Login email: new-dance@example.test')
                && str_contains($body, 'Temporary password: new-password-123')
                && str_contains($body, 'required to change your password');
        });
    }

    public function test_existing_holder_is_emailed_their_assignment_without_a_password(): void
    {
        Mail::fake();
        $director = $this->makeUser('director', 'dance-club');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        $existing = $this->makeUser('director', 'marching-band');
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'existing_user_id' => $existing->id,
        ])->assertCreated();

        Mail::assertSent(PositionTurnoverMail::class, function (PositionTurnoverMail $mail) use ($existing): bool {
            $body = $mail->render();

            return $mail->hasTo($existing->email)
                && str_contains($body, 'Director for Dance Club')
                && ! str_contains($body, 'password:');
        });
    }

    public function test_a_mail_failure_is_logged_and_does_not_roll_back_the_turnover(): void
    {
        Mail::shouldReceive('to')->andThrow(new \RuntimeException('Mail server unreachable'));
        $director = $this->makeUser('director', 'dance-club');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'New Dance Director',
            'email' => 'new-dance@example.test',
            'password' => 'new-password-123',
        ])->assertCreated();

        $newHolder = User::query()->where('email', 'new-dance@example.test')->firstOrFail();
        $this->assertNotNull(PositionAssignment::query()->where('user_id', $newHolder->id)->whereNull('ends_at')->first());
        $this->assertNotNull($assignment->fresh()->ends_at);
    }

    public function test_ssfgo_can_fix_an_officer_suffix_through_the_admin_update(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $director = $this->makeUser('director', 'dance-club');
        Sanctum::actingAs($ssfgo);

        $this->patchJson("/api/v1/users/{$director->id}", ['suffix' => ' MAEd '])
            ->assertOk()
            ->assertJsonPath('data.display_name', "{$director->name}, MAEd");

        $trainee = $this->makeUser('trainee', 'dance-club');
        $this->patchJson("/api/v1/users/{$trainee->id}", ['suffix' => 'PhD'])->assertOk();
        $this->assertNull($trainee->fresh()->suffix, 'Non-officer roles must not keep a suffix.');
    }

    public function test_officer_suffix_is_saved_on_create_and_shown_in_display_name(): void
    {
        Sanctum::actingAs($this->makeUser('ssfgo', null));

        $this->postJson('/api/v1/users', [
            'name' => 'Carl Ariel Fausto',
            'email' => 'carl@example.test',
            'role' => 'director',
            'talent_group' => 'dance-club',
            'password' => 'new-password-123',
            'suffix' => ' LPT ',
        ])->assertCreated()
            ->assertJsonPath('data.suffix', 'LPT')
            ->assertJsonPath('data.display_name', 'Carl Ariel Fausto, LPT');

        $this->assertSame('LPT', User::query()->where('email', 'carl@example.test')->value('suffix'));
        $this->assertSame('Carl Ariel Fausto', (new User(['name' => 'Carl Ariel Fausto']))->display_name);
    }

    public function test_suffix_is_ignored_for_roles_without_credentials(): void
    {
        Sanctum::actingAs($this->makeUser('ssfgo', null));

        $this->postJson('/api/v1/users', [
            'name' => 'Scholar Person',
            'email' => 'scholar@example.test',
            'role' => 'scholar',
            'talent_group' => 'dance-club',
            'password' => 'new-password-123',
            'suffix' => 'MAEd',
        ])->assertCreated();

        $this->assertNull(User::query()->where('email', 'scholar@example.test')->value('suffix'));
    }

    public function test_registrar_role_is_no_longer_assignable(): void
    {
        Sanctum::actingAs($this->makeUser('ssfgo', null));

        $this->postJson('/api/v1/users', [
            'name' => 'Legacy Registrar',
            'email' => 'legacy-registrar@example.test',
            'role' => 'registrar',
            'talent_group' => 'dance-club',
            'password' => 'new-password-123',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('role');

        $this->assertDatabaseMissing('users', ['email' => 'legacy-registrar@example.test']);
    }

    public function test_turnover_new_holder_keeps_the_suffix(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $assignment = PositionAssignment::query()->create([
            'user_id' => $ssfgo->id, 'position' => 'ssfgo', 'talent_group' => null, 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($ssfgo);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'New SSFGO',
            'email' => 'new-ssfgo@example.test',
            'password' => 'new-password-123',
            'suffix' => 'LPT',
        ])->assertCreated();

        $this->assertSame('LPT', User::query()->where('email', 'new-ssfgo@example.test')->value('suffix'));
    }

    public function test_ssfgo_turnover_deactivates_the_outgoing_account(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $assignment = PositionAssignment::query()->create([
            'user_id' => $ssfgo->id, 'position' => 'ssfgo', 'talent_group' => null, 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($ssfgo);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'New SSFGO',
            'email' => 'new-ssfgo@example.test',
            'password' => 'new-password-123',
        ])->assertCreated();

        $newHolder = User::query()->where('email', 'new-ssfgo@example.test')->firstOrFail();
        $this->assertSame('ssfgo', $newHolder->role);
        $this->assertFalse((bool) $ssfgo->fresh()->is_active);
        $this->assertNotNull(app(MemberAccessPolicy::class)->blockedMessage($ssfgo->fresh()));
        $this->assertNull(app(MemberAccessPolicy::class)->blockedMessage($newHolder));
        $this->assertTrue(PositionAssignment::query()->where('user_id', $newHolder->id)->whereNull('ends_at')->exists());
    }

    public function test_director_cannot_turn_over_another_holders_position(): void
    {
        $director = $this->makeUser('director', 'dance-club');
        $other = $this->makeUser('director', 'marching-band');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $other->id, 'position' => 'director', 'talent_group' => 'marching-band', 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'Intruder',
            'email' => 'intruder@example.test',
            'password' => 'new-password-123',
        ])->assertForbidden();

        $this->assertFalse(User::query()->where('email', 'intruder@example.test')->exists());
        $this->assertTrue((bool) $other->fresh()->is_active);
    }

    public function test_other_roles_cannot_turn_over_a_position(): void
    {
        $scholar = $this->makeUser('scholar', null);
        $director = $this->makeUser('director', 'dance-club');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($scholar);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'Nope',
            'email' => 'nope@example.test',
            'password' => 'new-password-123',
        ])->assertForbidden();

        $this->assertFalse(User::query()->where('email', 'nope@example.test')->exists());
    }

    public function test_ssfgo_can_turn_over_any_current_position_as_an_admin_override(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $director = $this->makeUser('director', 'dance-club');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($ssfgo);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'Replacement Director',
            'email' => 'replacement-director@example.test',
            'password' => 'new-password-123',
        ])->assertCreated()->assertJsonPath('signed_out', false);

        $replacement = User::query()->where('email', 'replacement-director@example.test')->firstOrFail();
        $this->assertSame('director', $replacement->role);
        $this->assertSame('dance-club', $replacement->talent_group);
        $this->assertFalse((bool) $director->fresh()->is_active);
        $this->assertNotNull($assignment->fresh()->ends_at);
        $this->assertSame($ssfgo->id, PositionAssignment::query()->where('user_id', $replacement->id)->value('changed_by_user_id'));
    }

    public function test_turnover_can_attach_an_existing_user_without_a_duplicate_email_error(): void
    {
        $director = $this->makeUser('director', 'dance-club');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        $existing = $this->makeUser('director', 'marching-band');
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'existing_user_id' => $existing->id,
        ])->assertCreated()->assertJsonPath('user_id', $existing->id);

        $this->assertSame(1, User::query()->where('email', $existing->email)->count());
        $this->assertTrue(UserTalentGroup::query()->where('user_id', $existing->id)->where('talent_group', 'dance-club')->exists());
        $this->assertTrue(PositionAssignment::query()->where('user_id', $existing->id)->where('talent_group', 'dance-club')->whereNull('ends_at')->exists());
        $this->assertFalse((bool) $existing->fresh()->must_change_password);
    }

    public function test_director_lists_active_same_role_candidates_for_their_own_position(): void
    {
        $director = $this->makeUser('director', 'dance-club');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        $activeCandidate = $this->makeUser('director', 'marching-band');
        $inactiveCandidate = $this->makeUser('director', 'glee-club');
        $inactiveCandidate->forceFill(['is_active' => false])->save();
        $scholar = $this->makeUser('scholar', null);
        $otherDirector = $this->makeUser('director', 'glee-club');
        Sanctum::actingAs($director);

        $ids = collect($this->getJson("/api/v1/position-turnover/candidates?assignment_id={$assignment->id}")
            ->assertOk()
            ->json('data'))->pluck('id')->all();

        $this->assertContains($activeCandidate->id, $ids);
        $this->assertContains($otherDirector->id, $ids);
        $this->assertNotContains($director->id, $ids);
        $this->assertNotContains($inactiveCandidate->id, $ids);
        $this->assertNotContains($scholar->id, $ids);

        Sanctum::actingAs($otherDirector);
        $this->getJson("/api/v1/position-turnover/candidates?assignment_id={$assignment->id}")
            ->assertForbidden();
    }

    public function test_existing_user_must_have_the_position_role(): void
    {
        $director = $this->makeUser('director', 'dance-club');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        $scholar = $this->makeUser('scholar', null);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'existing_user_id' => $scholar->id,
        ])->assertUnprocessable();

        $this->assertNull(PositionAssignment::query()->where('user_id', $scholar->id)->first());
        $this->assertNull($assignment->fresh()->ends_at);
    }

    public function test_self_turnover_signs_the_outgoing_account_out_and_revokes_its_tokens(): void
    {
        $director = $this->makeUser('director', 'dance-club');
        $assignment = PositionAssignment::query()->create([
            'user_id' => $director->id, 'position' => 'director', 'talent_group' => 'dance-club', 'starts_at' => now()->subYear(),
        ]);
        $director->createToken('api-token');
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'Successor',
            'email' => 'successor@example.test',
            'password' => 'new-password-123',
        ])->assertCreated()->assertJsonPath('signed_out', true);

        $this->assertFalse((bool) $director->fresh()->is_active);
        $this->assertSame(0, DB::table('personal_access_tokens')->where('tokenable_id', $director->id)->count());

        Sanctum::actingAs($director->fresh());
        $this->getJson('/api/v1/position-history')
            ->assertUnauthorized()
            ->assertJsonPath('code', 'account_access_disabled');
    }

    public function test_turnover_account_must_change_its_temporary_password_before_using_the_app(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $assignment = PositionAssignment::query()->create([
            'user_id' => $ssfgo->id, 'position' => 'ssfgo', 'talent_group' => null, 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($ssfgo);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'secret-password',
            'name' => 'Temporary Holder',
            'email' => 'temporary-holder@example.test',
            'password' => 'temp-password-123',
        ])->assertCreated();

        $newHolder = User::query()->where('email', 'temporary-holder@example.test')->firstOrFail();
        $this->assertTrue((bool) $newHolder->must_change_password);

        Sanctum::actingAs($newHolder);
        $this->getJson('/api/v1/position-history')
            ->assertForbidden()
            ->assertJsonPath('code', 'password_change_required');

        $this->postJson('/api/v1/auth/change-password', [
            'current_password' => 'temp-password-123',
            'new_password' => 'brand-new-123',
            'new_password_confirmation' => 'brand-new-123',
        ])->assertOk();

        $this->assertFalse((bool) $newHolder->fresh()->must_change_password);
    }

    public function test_turnover_rejects_a_wrong_current_password_and_creates_no_user(): void
    {
        $ssfgo = $this->makeUser('ssfgo', null);
        $assignment = PositionAssignment::query()->create([
            'user_id' => $ssfgo->id, 'position' => 'ssfgo', 'talent_group' => null, 'starts_at' => now()->subYear(),
        ]);
        Sanctum::actingAs($ssfgo);

        $this->postJson('/api/v1/position-turnover', [
            'assignment_id' => $assignment->id,
            'current_password' => 'wrong-password',
            'name' => 'Blocked Holder',
            'email' => 'blocked-holder@example.test',
            'password' => 'temp-password-123',
        ])->assertUnprocessable()->assertJsonValidationErrors(['current_password']);

        $this->assertFalse(User::query()->where('email', 'blocked-holder@example.test')->exists());
        $this->assertTrue((bool) $ssfgo->fresh()->is_active);
    }

    public function test_confirm_password_accepts_the_correct_password_and_rejects_a_wrong_one(): void
    {
        $director = $this->makeUser('director', 'dance-club');
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/auth/confirm-password', ['password' => 'secret-password'])
            ->assertOk()
            ->assertJsonPath('message', 'Password confirmed.');

        $this->postJson('/api/v1/auth/confirm-password', ['password' => 'wrong-password'])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Your password is incorrect.');
    }
}
