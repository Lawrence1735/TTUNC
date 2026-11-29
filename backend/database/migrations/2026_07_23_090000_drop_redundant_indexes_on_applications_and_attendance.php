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
        if (Schema::hasTable('applications')) {
            Schema::table('applications', function (Blueprint $table): void {
                if ($this->indexExists('applications', 'applications_talent_group_index')) {
                    $table->dropIndex('applications_talent_group_index');
                }

                if ($this->indexExists('applications', 'applications_status_index')) {
                    $table->dropIndex('applications_status_index');
                }
            });
        }

        if (Schema::hasTable('attendance_records')) {
            Schema::table('attendance_records', function (Blueprint $table): void {
                if ($this->indexExists('attendance_records', 'attendance_records_session_date_index')) {
                    $table->dropIndex('attendance_records_session_date_index');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('applications')) {
            Schema::table('applications', function (Blueprint $table): void {
                if (
                    Schema::hasColumn('applications', 'talent_group')
                    && ! $this->indexExists('applications', 'applications_talent_group_index')
                ) {
                    $table->index('talent_group', 'applications_talent_group_index');
                }

                if (
                    Schema::hasColumn('applications', 'status')
                    && ! $this->indexExists('applications', 'applications_status_index')
                ) {
                    $table->index('status', 'applications_status_index');
                }
            });
        }

        if (Schema::hasTable('attendance_records')) {
            Schema::table('attendance_records', function (Blueprint $table): void {
                if (
                    Schema::hasColumn('attendance_records', 'session_date')
                    && ! $this->indexExists('attendance_records', 'attendance_records_session_date_index')
                ) {
                    $table->index('session_date', 'attendance_records_session_date_index');
                }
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
