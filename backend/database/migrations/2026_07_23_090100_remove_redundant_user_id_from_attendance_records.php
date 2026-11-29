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
        if (! Schema::hasTable('attendance_records') || ! Schema::hasColumn('attendance_records', 'user_id')) {
            return;
        }

        // Backfill trainee_id from user_id before dropping the redundant user_id column.
        DB::statement(
            'UPDATE `attendance_records` ar '
            . 'JOIN `trainees` t ON t.`user_id` = ar.`user_id` '
            . 'SET ar.`trainee_id` = t.`id` '
            . 'WHERE ar.`trainee_id` IS NULL AND ar.`user_id` IS NOT NULL'
        );

        $unresolvedRows = DB::table('attendance_records as ar')
            ->leftJoin('trainees as t', 't.user_id', '=', 'ar.user_id')
            ->whereNotNull('ar.user_id')
            ->whereNull('ar.trainee_id')
            ->whereNull('t.id')
            ->count();

        if ($unresolvedRows > 0) {
            throw new RuntimeException(
                'Cannot drop attendance_records.user_id: '
                . $unresolvedRows
                . ' row(s) have user_id values that do not map to trainees.user_id.'
            );
        }

        if ($this->foreignKeyExists('attendance_records', 'attendance_records_user_id_foreign')) {
            DB::statement('ALTER TABLE `attendance_records` DROP FOREIGN KEY `attendance_records_user_id_foreign`');
        }

        Schema::table('attendance_records', function (Blueprint $table): void {
            if ($this->indexExists('attendance_records', 'attendance_records_user_session_unique')) {
                $table->dropUnique('attendance_records_user_session_unique');
            }
        });

        Schema::table('attendance_records', function (Blueprint $table): void {
            $table->dropColumn('user_id');

            if (
                Schema::hasColumn('attendance_records', 'trainee_id')
                && Schema::hasColumn('attendance_records', 'session_date')
                && ! $this->indexExists('attendance_records', 'attendance_records_trainee_session_unique')
            ) {
                $table->unique(['trainee_id', 'session_date'], 'attendance_records_trainee_session_unique');
            }
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('attendance_records')) {
            return;
        }

        Schema::table('attendance_records', function (Blueprint $table): void {
            if (! Schema::hasColumn('attendance_records', 'user_id')) {
                $table->unsignedBigInteger('user_id')->nullable()->after('trainee_id');
            }
        });

        DB::statement(
            'UPDATE `attendance_records` ar '
            . 'JOIN `trainees` t ON t.`id` = ar.`trainee_id` '
            . 'SET ar.`user_id` = t.`user_id` '
            . 'WHERE ar.`trainee_id` IS NOT NULL'
        );

        Schema::table('attendance_records', function (Blueprint $table): void {
            if (! $this->indexExists('attendance_records', 'attendance_records_user_id_index')) {
                $table->index('user_id', 'attendance_records_user_id_index');
            }

            if (! $this->foreignKeyExists('attendance_records', 'attendance_records_user_id_foreign')) {
                $table->foreign('user_id', 'attendance_records_user_id_foreign')
                    ->references('id')
                    ->on('users')
                    ->nullOnDelete();
            }

            if (! $this->indexExists('attendance_records', 'attendance_records_user_session_unique')) {
                $table->unique(['user_id', 'session_date'], 'attendance_records_user_session_unique');
            }
        });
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
