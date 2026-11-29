<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('training_sessions', function (Blueprint $table): void {
            $table->id();
            $table->date('session_date');
            $table->string('talent_group', 100)->default('*');
            $table->boolean('no_practice')->default(false);
            $table->timestamps();
            $table->unique(['talent_group', 'session_date']);
            $table->index('session_date');
        });

        if (! Schema::hasTable('attendance_records') || ! Schema::hasTable('trainees')) {
            return;
        }

        $query = DB::table('attendance_records as ar')
            ->leftJoin('trainees as t', 't.id', '=', 'ar.trainee_id');
        $groupExpression = "'*'";

        if (Schema::hasTable('users') && Schema::hasColumn('trainees', 'user_id')) {
            $query->leftJoin('users as u', 'u.id', '=', 't.user_id');
            if (Schema::hasColumn('users', 'talent_group')) {
                $groupExpression = "COALESCE(NULLIF(u.talent_group, ''), '*')";
            }
        }

        $noPracticeExpression = Schema::hasColumn('attendance_records', 'no_practice')
            ? 'MAX(ar.no_practice)'
            : '0';

        $sessions = $query
            ->select('ar.session_date')
            ->selectRaw("{$groupExpression} as talent_group")
            ->selectRaw("{$noPracticeExpression} as no_practice")
            ->groupBy('ar.session_date')
            ->groupByRaw($groupExpression)
            ->get();

        foreach ($sessions as $session) {
            DB::table('training_sessions')->insertOrIgnore([
                'session_date' => $session->session_date,
                'talent_group' => $session->talent_group,
                'no_practice' => (bool) $session->no_practice,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('training_sessions');
    }
};
