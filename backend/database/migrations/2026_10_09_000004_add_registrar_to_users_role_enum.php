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
            "ALTER TABLE `users` MODIFY `role` ENUM('student','applicant','trainee','scholar','evaluator','director','admin','registrar') NOT NULL DEFAULT 'student'"
        );
    }

    public function down(): void
    {
        if (! Schema::hasTable('users') || ! Schema::hasColumn('users', 'role')) {
            return;
        }

        if (DB::table('users')->where('role', 'registrar')->exists()) {
            throw new RuntimeException('Cannot remove the registrar role while registrar accounts exist.');
        }

        DB::statement(
            "ALTER TABLE `users` MODIFY `role` ENUM('student','applicant','trainee','scholar','evaluator','director','admin') NOT NULL DEFAULT 'student'"
        );
    }
};