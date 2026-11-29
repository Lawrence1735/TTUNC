<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->dropForeignKeysForColumn('users', 'talent_group_id');
        $this->dropForeignKeysForColumn('documents', 'talent_group_id');

        $dropUsers = array_values(array_filter([
            'talent_group_id',
        ], fn (string $column): bool => Schema::hasColumn('users', $column)));

        if ($dropUsers !== []) {
            Schema::table('users', function (Blueprint $table) use ($dropUsers): void {
                $table->dropColumn($dropUsers);
            });
        }

        $dropDocuments = array_values(array_filter([
            'talent_group_id',
            'related_type',
        ], fn (string $column): bool => Schema::hasColumn('documents', $column)));

        if ($dropDocuments !== []) {
            Schema::table('documents', function (Blueprint $table) use ($dropDocuments): void {
                $table->dropColumn($dropDocuments);
            });
        }
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            if (!Schema::hasColumn('users', 'talent_group_id')) {
                $table->unsignedBigInteger('talent_group_id')->nullable()->after('talent_group');
            }
        });

        Schema::table('documents', function (Blueprint $table): void {
            if (!Schema::hasColumn('documents', 'talent_group_id')) {
                $table->unsignedBigInteger('talent_group_id')->nullable()->after('talent_group');
            }

            if (!Schema::hasColumn('documents', 'related_type')) {
                $table->string('related_type', 80)->nullable()->after('related_id');
            }
        });
    }

    private function dropForeignKeysForColumn(string $table, string $column): void
    {
        if (!Schema::hasColumn($table, $column)) {
            return;
        }

        $database = DB::getDatabaseName();
        $foreignKeys = DB::table('information_schema.KEY_COLUMN_USAGE')
            ->where('TABLE_SCHEMA', $database)
            ->where('TABLE_NAME', $table)
            ->where('COLUMN_NAME', $column)
            ->whereNotNull('REFERENCED_TABLE_NAME')
            ->pluck('CONSTRAINT_NAME')
            ->all();

        if ($foreignKeys === []) {
            return;
        }

        Schema::table($table, function (Blueprint $tableBlueprint) use ($foreignKeys): void {
            foreach ($foreignKeys as $foreignKey) {
                $tableBlueprint->dropForeign($foreignKey);
            }
        });
    }
};
