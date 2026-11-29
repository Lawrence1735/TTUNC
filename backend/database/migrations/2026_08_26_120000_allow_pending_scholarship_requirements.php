<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('scholarships') && Schema::hasColumn('scholarships', 'evaluation_id')) {
            DB::statement('ALTER TABLE scholarships MODIFY evaluation_id BIGINT UNSIGNED NULL');
        }
    }

    public function down(): void
    {
        // Existing pending rows must be linked before restoring NOT NULL.
    }
};