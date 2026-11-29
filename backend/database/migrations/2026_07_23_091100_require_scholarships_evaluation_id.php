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

        // Safe backfill: for legacy rows with null evaluation_id, link to the
        // latest relevant evaluation for the same user via trainees.user_id.
        if (Schema::hasTable('trainees') && Schema::hasTable('evaluations') && Schema::hasColumn('scholarships', 'user_id')) {
            DB::statement(
                'UPDATE `scholarships` s '
                . 'SET s.`evaluation_id` = ( '
                . 'SELECT e.`id` '
                . 'FROM `trainees` t '
                . 'JOIN `evaluations` e ON e.`trainee_id` = t.`id` '
                . 'WHERE t.`user_id` = s.`user_id` '
                . 'AND e.`evaluation_type` IN ("scholar_renewal", "trainee_final", "member_renewal") '
                . 'ORDER BY '
                . 'CASE '
                . 'WHEN e.`evaluation_type` = "scholar_renewal" THEN 1 '
                . 'WHEN e.`evaluation_type` = "trainee_final" THEN 2 '
                . 'ELSE 3 '
                . 'END, '
                . 'e.`evaluation_date` DESC, '
                . 'e.`id` DESC '
                . 'LIMIT 1 '
                . ') '
                . 'WHERE s.`evaluation_id` IS NULL'
            );
        }

        $nullRows = (int) DB::table('scholarships')->whereNull('evaluation_id')->count();
        if ($nullRows > 0) {
            $sampleIds = DB::table('scholarships')
                ->whereNull('evaluation_id')
                ->limit(10)
                ->pluck('id')
                ->map(fn ($id): string => (string) $id)
                ->implode(', ');

            throw new RuntimeException(
                'Cannot set scholarships.evaluation_id to NOT NULL; '
                . $nullRows
                . ' row(s) currently have evaluation_id = NULL. '
                . 'Remaining scholarship IDs: '
                . $sampleIds
            );
        }

        if ($this->foreignKeyExists('scholarships', 'scholarships_evaluation_id_foreign')) {
            DB::statement('ALTER TABLE `scholarships` DROP FOREIGN KEY `scholarships_evaluation_id_foreign`');
        }

        DB::statement('ALTER TABLE `scholarships` MODIFY `evaluation_id` BIGINT UNSIGNED NOT NULL');

        if (! $this->foreignKeyExists('scholarships', 'scholarships_evaluation_id_foreign')) {
            Schema::table('scholarships', function (Blueprint $table): void {
                $table->foreign('evaluation_id', 'scholarships_evaluation_id_foreign')
                    ->references('id')
                    ->on('evaluations')
                    ->restrictOnDelete();
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('scholarships') || ! Schema::hasColumn('scholarships', 'evaluation_id')) {
            return;
        }

        if ($this->foreignKeyExists('scholarships', 'scholarships_evaluation_id_foreign')) {
            DB::statement('ALTER TABLE `scholarships` DROP FOREIGN KEY `scholarships_evaluation_id_foreign`');
        }

        DB::statement('ALTER TABLE `scholarships` MODIFY `evaluation_id` BIGINT UNSIGNED NULL');

        if (! $this->foreignKeyExists('scholarships', 'scholarships_evaluation_id_foreign')) {
            Schema::table('scholarships', function (Blueprint $table): void {
                $table->foreign('evaluation_id', 'scholarships_evaluation_id_foreign')
                    ->references('id')
                    ->on('evaluations')
                    ->nullOnDelete();
            });
        }
    }

    private function foreignKeyExists(string $table, string $constraint): bool
    {
        $schema = (string) DB::getDatabaseName();

        return DB::table('information_schema.table_constraints')
            ->where('constraint_schema', $schema)
            ->where('table_name', $table)
            ->where('constraint_name', $constraint)
            ->where('constraint_type', 'FOREIGN KEY')
            ->exists();
    }
};
