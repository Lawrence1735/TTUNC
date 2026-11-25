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
        Schema::create('user_talent_groups', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('talent_group', 60);
            $table->timestamps();

            $table->unique(['user_id', 'talent_group']);
        });

        if (! Schema::hasColumn('users', 'talent_group_id') || ! Schema::hasTable('talent_groups')) {
            return;
        }

        $now = Carbon::now();
        DB::table('users')
            ->join('talent_groups', 'talent_groups.id', '=', 'users.talent_group_id')
            ->where('users.role', 'director')
            ->orderBy('users.id')
            ->get(['users.id', 'talent_groups.slug'])
            ->each(function (object $user) use ($now): void {
                DB::table('user_talent_groups')->insert([
                    'user_id' => $user->id,
                    'talent_group' => $user->slug,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_talent_groups');
    }
};
