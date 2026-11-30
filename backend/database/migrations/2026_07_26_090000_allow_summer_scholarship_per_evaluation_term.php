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
        if (! Schema::hasTable('scholarships') || ! Schema::hasColumn('scholarships', 'evaluation_id')) {
            return;
        }

        // Add the composite key before dropping the single-column key so evaluation_id stays indexed.
        if (! $this->indexExists('scholarships', 'scholarships_evaluation_term_unique')) {
            Schema::table('scholarships', function (Blueprint $table): void {
                $table->unique(['evaluation_id', 'semester', 'year'], 'scholarships_evaluation_term_unique');
            });
        }

        if ($this->indexExists('scholarships', 'scholarships_evaluation_id_unique')) {
            Schema::table('scholarships', function (Blueprint $table): void {
                $table->dropUnique('scholarships_evaluation_id_unique');
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('scholarships')) {
            return;
        }

        if ($this->indexExists('scholarships', 'scholarships_evaluation_term_unique')) {
            Schema::table('scholarships', function (Blueprint $table): void {
                $table->dropUnique('scholarships_evaluation_term_unique');
            });
        }
    }

    private function indexExists(string $table, string $index): bool
    {
        $schema = (string) DB::getDatabaseName();

        return DB::table('information_schema.statistics')
            ->where('table_schema', $schema)
            ->where('table_name', $table)
            ->where('index_name', $index)
            ->exists();
    }
};
