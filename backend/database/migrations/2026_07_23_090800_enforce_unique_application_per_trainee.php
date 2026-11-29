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
        if (! Schema::hasTable('trainees') || ! Schema::hasColumn('trainees', 'application_id')) {
            return;
        }

        $duplicateRows = DB::table('trainees')
            ->select('application_id', DB::raw('COUNT(*) AS cnt'))
            ->whereNotNull('application_id')
            ->groupBy('application_id')
            ->havingRaw('COUNT(*) > 1')
            ->get();

        if ($duplicateRows->isNotEmpty()) {
            $sample = $duplicateRows->take(5)->map(
                fn ($row): string => (string) $row->application_id . ' (x' . (string) $row->cnt . ')'
            )->implode(', ');

            throw new RuntimeException(
                'Cannot enforce trainees.application_id uniqueness; duplicate application_id values exist. '
                . 'Sample: ' . $sample
            );
        }

        Schema::table('trainees', function (Blueprint $table): void {
            if (! $this->indexExists('trainees', 'trainees_application_id_unique')) {
                $table->unique('application_id', 'trainees_application_id_unique');
            }
        });

        // Drop legacy non-unique index after unique index exists.
        if (
            $this->indexExists('trainees', 'trainees_application_id_foreign')
            && ! $this->isUniqueIndex('trainees', 'trainees_application_id_foreign')
        ) {
            Schema::table('trainees', function (Blueprint $table): void {
                $table->dropIndex('trainees_application_id_foreign');
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('trainees') || ! Schema::hasColumn('trainees', 'application_id')) {
            return;
        }

        if ($this->indexExists('trainees', 'trainees_application_id_unique')) {
            Schema::table('trainees', function (Blueprint $table): void {
                $table->dropUnique('trainees_application_id_unique');
            });
        }

        if (! $this->indexExists('trainees', 'trainees_application_id_foreign')) {
            Schema::table('trainees', function (Blueprint $table): void {
                $table->index('application_id', 'trainees_application_id_foreign');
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

    private function isUniqueIndex(string $table, string $index): bool
    {
        $schema = (string) DB::getDatabaseName();

        $row = DB::table('information_schema.statistics')
            ->select('non_unique')
            ->where('table_schema', $schema)
            ->where('table_name', $table)
            ->where('index_name', $index)
            ->first();

        return $row !== null && (int) $row->non_unique === 0;
    }
};
