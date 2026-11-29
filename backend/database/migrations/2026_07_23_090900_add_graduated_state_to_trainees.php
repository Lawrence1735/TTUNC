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
        if (! Schema::hasTable('trainees')) {
            return;
        }

        if (Schema::hasColumn('trainees', 'current_status')) {
            DB::statement(
                "ALTER TABLE `trainees` MODIFY `current_status` ENUM('active','inactive','completed','dropped','graduated') NOT NULL DEFAULT 'active'"
            );
        }

        if (! Schema::hasColumn('trainees', 'became_scholar_at')) {
            Schema::table('trainees', function (Blueprint $table): void {
                $table->timestamp('became_scholar_at')->nullable()->after('current_status');
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('trainees')) {
            return;
        }

        if (Schema::hasColumn('trainees', 'became_scholar_at')) {
            Schema::table('trainees', function (Blueprint $table): void {
                $table->dropColumn('became_scholar_at');
            });
        }

        if (Schema::hasColumn('trainees', 'current_status')) {
            DB::statement(
                "ALTER TABLE `trainees` MODIFY `current_status` ENUM('active','inactive','completed','dropped') NOT NULL DEFAULT 'active'"
            );
        }
    }
};
