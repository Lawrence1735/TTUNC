<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const ENUM_WITH_REGISTRAR = "ENUM('student','applicant','trainee','scholar','evaluator','director','admin','registrar','ssfgo','cultural_arts_head')";

    private const ENUM_WITHOUT_REGISTRAR = "ENUM('student','applicant','trainee','scholar','evaluator','director','admin','ssfgo','cultural_arts_head')";

    public function up(): void
    {
        if (! Schema::hasTable('users') || ! Schema::hasColumn('users', 'role')) {
            return;
        }

        // Fail closed: deactivate any leftover registrar account, revoke its tokens, and move it to the lowest-privilege role.
        $registrarIds = DB::table('users')->where('role', 'registrar')->pluck('id');
        if ($registrarIds->isNotEmpty()) {
            DB::table('users')
                ->whereIn('id', $registrarIds)
                ->update(['role' => 'trainee', 'is_active' => false]);

            if (Schema::hasTable('personal_access_tokens')) {
                DB::table('personal_access_tokens')
                    ->where('tokenable_type', 'App\\Models\\User')
                    ->whereIn('tokenable_id', $registrarIds)
                    ->delete();
            }
        }

        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE `users` MODIFY `role` '.self::ENUM_WITHOUT_REGISTRAR." NOT NULL DEFAULT 'student'");
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('users') || ! Schema::hasColumn('users', 'role')) {
            return;
        }

        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE `users` MODIFY `role` '.self::ENUM_WITH_REGISTRAR." NOT NULL DEFAULT 'student'");
        }
    }
};
