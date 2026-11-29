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

        $duplicateRows = DB::table('scholarships')
            ->select('evaluation_id', DB::raw('COUNT(*) AS cnt'))
            ->whereNotNull('evaluation_id')
            ->groupBy('evaluation_id')
            ->havingRaw('COUNT(*) > 1')
            ->get();

        if ($duplicateRows->isNotEmpty()) {
            $sample = $duplicateRows->take(5)->map(
                fn ($row): string => (string) $row->evaluation_id . ' (x' . (string) $row->cnt . ')'
            )->implode(', ');

            throw new RuntimeException(
                'Cannot add unique scholarships.evaluation_id index; duplicate values exist. '
                . 'Sample: ' . $sample
            );
        }

        if ($this->hasUniqueIndexOnEvaluationId()) {
            return;
        }

        Schema::table('scholarships', function (Blueprint $table): void {
            $table->unique('evaluation_id', 'scholarships_evaluation_id_unique');
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('scholarships')) {
            return;
        }

        if (! $this->indexExists('scholarships', 'scholarships_evaluation_id_unique')) {
            return;
        }

        Schema::table('scholarships', function (Blueprint $table): void {
            $table->dropUnique('scholarships_evaluation_id_unique');
        });
    }

    private function hasUniqueIndexOnEvaluationId(): bool
    {
        $schema = (string) DB::getDatabaseName();

        return DB::table('information_schema.statistics')
            ->where('table_schema', $schema)
            ->where('table_name', 'scholarships')
            ->where('column_name', 'evaluation_id')
            ->where('non_unique', 0)
            ->exists();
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
