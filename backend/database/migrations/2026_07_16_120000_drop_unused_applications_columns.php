<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('applications', 'talent_group_id')) {
            $database = DB::getDatabaseName();
            $foreignKeys = DB::table('information_schema.KEY_COLUMN_USAGE')
                ->where('TABLE_SCHEMA', $database)
                ->where('TABLE_NAME', 'applications')
                ->where('COLUMN_NAME', 'talent_group_id')
                ->whereNotNull('REFERENCED_TABLE_NAME')
                ->pluck('CONSTRAINT_NAME')
                ->all();

            if ($foreignKeys !== []) {
                Schema::table('applications', function (Blueprint $table) use ($foreignKeys): void {
                    foreach ($foreignKeys as $foreignKey) {
                        $table->dropForeign($foreignKey);
                    }
                });
            }
        }

        $drop = array_values(array_filter([
            'active_app_guard',
            'talent_group_id',
            'applications_this_week_tracker',
        ], fn (string $column): bool => Schema::hasColumn('applications', $column)));

        if ($drop === []) {
            return;
        }

        Schema::table('applications', function (Blueprint $table) use ($drop): void {
            $table->dropColumn($drop);
        });
    }

    public function down(): void
    {
        Schema::table('applications', function (Blueprint $table): void {
            if (!Schema::hasColumn('applications', 'active_app_guard')) {
                $table->boolean('active_app_guard')->default(true)->after('status');
            }

            if (!Schema::hasColumn('applications', 'talent_group_id')) {
                $table->unsignedBigInteger('talent_group_id')->nullable()->after('talent_group');
            }

            if (!Schema::hasColumn('applications', 'applications_this_week_tracker')) {
                $table->unsignedSmallInteger('applications_this_week_tracker')->default(0)->after('status');
            }
        });
    }
};
