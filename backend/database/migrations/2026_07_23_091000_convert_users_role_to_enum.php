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

        // Keep director because the current app actively uses it.
        $allowed = ['student', 'applicant', 'trainee', 'scholar', 'evaluator', 'director', 'admin'];

        $existingRoles = DB::table('users')
            ->select('role')
            ->distinct()
            ->pluck('role')
            ->map(fn ($v): string => strtolower(trim((string) $v)))
            ->filter(fn (string $v): bool => $v !== '')
            ->values()
            ->all();

        $invalid = array_values(array_diff($existingRoles, $allowed));
        if ($invalid !== []) {
            throw new RuntimeException(
                'Cannot convert users.role to enum. Invalid values found: ' . implode(', ', $invalid)
            );
        }

        DB::statement("UPDATE `users` SET `role` = 'student' WHERE `role` IS NULL OR TRIM(`role`) = ''");

        DB::statement(
            "ALTER TABLE `users` MODIFY `role` ENUM('student','applicant','trainee','scholar','evaluator','director','admin') NOT NULL DEFAULT 'student'"
        );
    }

    public function down(): void
    {
        if (! Schema::hasTable('users') || ! Schema::hasColumn('users', 'role')) {
            return;
        }

        DB::statement("ALTER TABLE `users` MODIFY `role` VARCHAR(30) NOT NULL DEFAULT 'student'");
    }
};
