<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('users') || ! Schema::hasColumn('users', 'role')) {
            return;
        }

        DB::statement(
            "ALTER TABLE `users` MODIFY `role` ENUM('student','applicant','trainee','scholar','evaluator','director','admin','registrar','ssfgo','cultural_arts_head') NOT NULL DEFAULT 'student'"
        );

        DB::table('users')
            ->where('role', 'admin')
            ->where('email', 'kenjie.jimenea@unc.edu.ph')
            ->update(['role' => 'cultural_arts_head']);

        DB::table('users')
            ->where('role', 'admin')
            ->update(['role' => 'ssfgo']);

        DB::statement(
            "ALTER TABLE `users` MODIFY `role` ENUM('student','applicant','trainee','scholar','evaluator','director','registrar','ssfgo','cultural_arts_head') NOT NULL DEFAULT 'student'"
        );
    }

    public function down(): void
    {
        if (! Schema::hasTable('users') || ! Schema::hasColumn('users', 'role')) {
            return;
        }

        DB::statement(
            "ALTER TABLE `users` MODIFY `role` ENUM('student','applicant','trainee','scholar','evaluator','director','admin','registrar','ssfgo','cultural_arts_head') NOT NULL DEFAULT 'student'"
        );

        DB::table('users')
            ->whereIn('role', ['ssfgo', 'cultural_arts_head'])
            ->update(['role' => 'admin']);

        DB::statement(
            "ALTER TABLE `users` MODIFY `role` ENUM('student','applicant','trainee','scholar','evaluator','director','admin','registrar') NOT NULL DEFAULT 'student'"
        );
    }
};
