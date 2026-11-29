<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::statement("ALTER TABLE `evaluations` MODIFY `recommendation` ENUM('continue','probation','waitlisted','discontinue') NOT NULL DEFAULT 'continue'");
    }

    public function down(): void
    {
        DB::statement("ALTER TABLE `evaluations` MODIFY `recommendation` ENUM('continue','probation','discontinue') NOT NULL DEFAULT 'continue'");
    }
};
