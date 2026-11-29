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
        if (! Schema::hasTable('documents') || ! Schema::hasColumn('documents', 'user_id')) {
            return;
        }

        $orphanCount = DB::table('documents as d')
            ->leftJoin('users as u', 'u.id', '=', 'd.user_id')
            ->whereNull('u.id')
            ->count();

        if ($orphanCount > 0) {
            throw new RuntimeException(
                'Cannot add documents.user_id FK: '
                . $orphanCount
                . ' document row(s) reference missing users.id values.'
            );
        }

        Schema::table('documents', function (Blueprint $table): void {
            if (! $this->indexExists('documents', 'documents_user_id_index')) {
                $table->index('user_id', 'documents_user_id_index');
            }
        });

        if (! $this->foreignKeyExists('documents', 'documents_user_id_foreign')) {
            DB::statement(
                'ALTER TABLE `documents` '
                . 'ADD CONSTRAINT `documents_user_id_foreign` '
                . 'FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE'
            );
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('documents')) {
            return;
        }

        if ($this->foreignKeyExists('documents', 'documents_user_id_foreign')) {
            DB::statement('ALTER TABLE `documents` DROP FOREIGN KEY `documents_user_id_foreign`');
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
