<?php

declare(strict_types=1);

use Carbon\Carbon;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('position_assignments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('position', 50);
            $table->string('talent_group', 60)->nullable();
            $table->timestamp('starts_at');
            $table->timestamp('ends_at')->nullable();
            $table->foreignId('changed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['user_id', 'ends_at']);
        });

        $now = Carbon::now();
        DB::table('users')
            ->leftJoin('talent_groups', 'talent_groups.id', '=', 'users.talent_group_id')
            ->whereIn('users.role', ['ssfgo', 'cultural_arts_head', 'director'])
            ->orderBy('users.id')
            ->get(['users.id', 'users.role', 'talent_groups.slug as talent_group'])
            ->each(function (object $user) use ($now): void {
                DB::table('position_assignments')->insert([
                    'user_id' => $user->id,
                    'position' => $user->role,
                    'talent_group' => $user->talent_group,
                    'starts_at' => $now,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            });
    }

    public function down(): void
    {
        Schema::dropIfExists('position_assignments');
    }
};
