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
        if (! Schema::hasTable('talent_groups')) {
            Schema::create('talent_groups', function (Blueprint $table): void {
                $table->id();
                $table->string('slug', 60)->unique();
                $table->string('name', 120);
            });
        }

        $seedRows = [
            ['slug' => 'marching-band', 'name' => 'Marching Band'],
            ['slug' => 'glee-club', 'name' => 'Glee Club'],
            ['slug' => 'dance-club', 'name' => 'Dance Club'],
            ['slug' => 'majorettes', 'name' => 'Majorettes'],
        ];

        foreach ($seedRows as $row) {
            DB::table('talent_groups')->updateOrInsert(
                ['slug' => $row['slug']],
                ['name' => $row['name']]
            );
        }

        $this->addTalentGroupIdColumn('applications');
        $this->addTalentGroupIdColumn('users');
        $this->addTalentGroupIdColumn('announcements');
        $this->addTalentGroupIdColumn('documents');
        $this->addTalentGroupIdColumn('products');

        $this->backfillTalentGroupId('applications', 'talent_group');
        $this->backfillTalentGroupId('users', 'talent_group');
        $this->backfillTalentGroupId('announcements', 'talent_group');
        $this->backfillTalentGroupId('documents', 'talent_group');
        $this->backfillTalentGroupId('products', 'talent_group');

        $this->assertNoUnmappedTalentGroups('applications', 'talent_group');
        $this->assertNoUnmappedTalentGroups('users', 'talent_group');
        $this->assertNoUnmappedTalentGroups('announcements', 'talent_group');
        $this->assertNoUnmappedTalentGroups('documents', 'talent_group');
        $this->assertNoUnmappedTalentGroups('products', 'talent_group');

        if (! Schema::hasTable('engagement_talent_group')) {
            Schema::create('engagement_talent_group', function (Blueprint $table): void {
                $table->unsignedBigInteger('engagement_id');
                $table->unsignedBigInteger('talent_group_id');

                $table->primary(['engagement_id', 'talent_group_id'], 'engagement_talent_group_primary');
                $table->foreign('engagement_id', 'engagement_talent_group_engagement_id_foreign')
                    ->references('id')
                    ->on('engagements')
                    ->cascadeOnDelete();
                $table->foreign('talent_group_id', 'engagement_talent_group_talent_group_id_foreign')
                    ->references('id')
                    ->on('talent_groups')
                    ->cascadeOnDelete();
            });
        }

        $this->backfillEngagementPivotFromJson();

        $this->addTalentGroupForeignKey('applications');
        $this->addTalentGroupForeignKey('users');
        $this->addTalentGroupForeignKey('announcements');
        $this->addTalentGroupForeignKey('documents');
        $this->addTalentGroupForeignKey('products');

        Schema::table('applications', function (Blueprint $table): void {
            if (
                Schema::hasColumn('applications', 'talent_group_id')
                && Schema::hasColumn('applications', 'status')
                && ! $this->indexExists('applications', 'applications_talent_group_status_index')
            ) {
                $table->index(['talent_group_id', 'status'], 'applications_talent_group_status_index');
            }
        });

        Schema::table('users', function (Blueprint $table): void {
            if (Schema::hasColumn('users', 'talent_group_id') && ! $this->indexExists('users', 'users_talent_group_id_index')) {
                $table->index('talent_group_id', 'users_talent_group_id_index');
            }
        });

        Schema::table('announcements', function (Blueprint $table): void {
            if (
                Schema::hasColumn('announcements', 'talent_group_id')
                && Schema::hasColumn('announcements', 'date')
                && ! $this->indexExists('announcements', 'announcements_talent_group_date_index')
            ) {
                $table->index(['talent_group_id', 'date'], 'announcements_talent_group_date_index');
            }
        });

        Schema::table('documents', function (Blueprint $table): void {
            if (Schema::hasColumn('documents', 'talent_group_id') && ! $this->indexExists('documents', 'documents_talent_group_id_index')) {
                $table->index('talent_group_id', 'documents_talent_group_id_index');
            }
        });

        Schema::table('products', function (Blueprint $table): void {
            if (Schema::hasColumn('products', 'talent_group_id') && ! $this->indexExists('products', 'products_talent_group_id_index')) {
                $table->index('talent_group_id', 'products_talent_group_id_index');
            }
        });

        // Phase 1 is intentionally non-destructive for app compatibility.
        // Legacy string/json columns are retained and should be removed in a
        // follow-up migration after all runtime code paths use *_id/pivot data.
    }

    public function down(): void
    {
        if (Schema::hasTable('applications') && ! Schema::hasColumn('applications', 'talent_group')) {
            Schema::table('applications', function (Blueprint $table): void {
                $table->enum('talent_group', ['marching-band', 'glee-club', 'dance-club', 'majorettes'])->nullable();
            });
        }

        if (Schema::hasTable('users') && ! Schema::hasColumn('users', 'talent_group')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->string('talent_group', 60)->nullable();
            });
        }

        if (Schema::hasTable('announcements') && ! Schema::hasColumn('announcements', 'talent_group')) {
            Schema::table('announcements', function (Blueprint $table): void {
                $table->string('talent_group', 60)->nullable();
            });
        }

        if (Schema::hasTable('documents') && ! Schema::hasColumn('documents', 'talent_group')) {
            Schema::table('documents', function (Blueprint $table): void {
                $table->string('talent_group')->nullable();
            });
        }

        if (Schema::hasTable('products') && ! Schema::hasColumn('products', 'talent_group')) {
            Schema::table('products', function (Blueprint $table): void {
                $table->string('talent_group')->nullable();
            });
        }

        $this->backfillLegacyTalentGroupColumn('applications', 'talent_group');
        $this->backfillLegacyTalentGroupColumn('users', 'talent_group');
        $this->backfillLegacyTalentGroupColumn('announcements', 'talent_group');
        $this->backfillLegacyTalentGroupColumn('documents', 'talent_group');
        $this->backfillLegacyTalentGroupColumn('products', 'talent_group');

        if (Schema::hasTable('engagements') && ! Schema::hasColumn('engagements', 'talent_groups')) {
            Schema::table('engagements', function (Blueprint $table): void {
                $table->json('talent_groups')->nullable();
            });
        }

        if (Schema::hasTable('engagement_talent_group') && Schema::hasTable('engagements') && Schema::hasTable('talent_groups')) {
            $slugsByEngagement = [];

            DB::table('engagement_talent_group as etg')
                ->join('talent_groups as tg', 'tg.id', '=', 'etg.talent_group_id')
                ->select(['etg.engagement_id', 'tg.slug'])
                ->orderBy('etg.engagement_id')
                ->chunk(500, function ($rows) use (&$slugsByEngagement): void {
                    foreach ($rows as $row) {
                        $engagementId = (int) $row->engagement_id;
                        $slug = (string) $row->slug;
                        if ($engagementId <= 0 || $slug === '') {
                            continue;
                        }

                        $slugsByEngagement[$engagementId] ??= [];
                        $slugsByEngagement[$engagementId][] = $slug;
                    }
                });

            foreach ($slugsByEngagement as $engagementId => $slugs) {
                $normalized = array_values(array_unique(array_filter(array_map('strval', $slugs))));
                DB::table('engagements')
                    ->where('id', $engagementId)
                    ->update(['talent_groups' => json_encode($normalized)]);
            }
        }

        $this->dropTalentGroupForeignKeyAndColumn('applications');
        $this->dropTalentGroupForeignKeyAndColumn('users');
        $this->dropTalentGroupForeignKeyAndColumn('announcements');
        $this->dropTalentGroupForeignKeyAndColumn('documents');
        $this->dropTalentGroupForeignKeyAndColumn('products');

        if (Schema::hasTable('engagement_talent_group')) {
            Schema::drop('engagement_talent_group');
        }

        if (Schema::hasTable('talent_groups')) {
            Schema::drop('talent_groups');
        }
    }

    private function addTalentGroupIdColumn(string $table): void
    {
        if (! Schema::hasTable($table)) {
            return;
        }

        Schema::table($table, function (Blueprint $blueprint) use ($table): void {
            if (! Schema::hasColumn($table, 'talent_group_id')) {
                $blueprint->unsignedBigInteger('talent_group_id')->nullable();
            }
        });
    }

    private function addTalentGroupForeignKey(string $table): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, 'talent_group_id')) {
            return;
        }

        $constraint = $table . '_talent_group_id_foreign';
        if ($this->foreignKeyExists($table, $constraint)) {
            return;
        }

        Schema::table($table, function (Blueprint $blueprint) use ($table, $constraint): void {
            $blueprint->foreign('talent_group_id', $constraint)
                ->references('id')
                ->on('talent_groups')
                ->nullOnDelete();
        });
    }

    private function dropLegacyTalentGroupColumn(string $table, string $column): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, $column)) {
            return;
        }

        Schema::table($table, function (Blueprint $blueprint) use ($column): void {
            $blueprint->dropColumn($column);
        });
    }

    private function dropTalentGroupForeignKeyAndColumn(string $table): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, 'talent_group_id')) {
            return;
        }

        $constraint = $table . '_talent_group_id_foreign';
        if ($this->foreignKeyExists($table, $constraint)) {
            DB::statement('ALTER TABLE `' . $table . '` DROP FOREIGN KEY `' . $constraint . '`');
        }

        Schema::table($table, function (Blueprint $blueprint) use ($table): void {
            if ($this->indexExists($table, $table . '_talent_group_id_index')) {
                $blueprint->dropIndex($table . '_talent_group_id_index');
            }

            if ($table === 'applications' && $this->indexExists('applications', 'applications_talent_group_status_index')) {
                $blueprint->dropIndex('applications_talent_group_status_index');
            }

            if ($table === 'announcements' && $this->indexExists('announcements', 'announcements_talent_group_date_index')) {
                $blueprint->dropIndex('announcements_talent_group_date_index');
            }

            $blueprint->dropColumn('talent_group_id');
        });
    }

    private function backfillTalentGroupId(string $table, string $column): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, $column) || ! Schema::hasColumn($table, 'talent_group_id')) {
            return;
        }

        DB::statement(
            'UPDATE `' . $table . '` t '
            . 'JOIN `talent_groups` tg '
            . 'ON tg.`slug` = REPLACE(REPLACE(LOWER(TRIM(t.`' . $column . '`)), " ", "-"), "_", "-") '
            . 'SET t.`talent_group_id` = tg.`id` '
            . 'WHERE t.`talent_group_id` IS NULL '
            . 'AND t.`' . $column . '` IS NOT NULL '
            . 'AND TRIM(t.`' . $column . '`) <> ""'
        );
    }

    private function assertNoUnmappedTalentGroups(string $table, string $column): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, $column) || ! Schema::hasColumn($table, 'talent_group_id')) {
            return;
        }

        $unmapped = DB::table($table)
            ->whereNotNull($column)
            ->whereRaw('TRIM(`' . $column . '`) <> ""')
            ->whereNull('talent_group_id')
            ->count();

        if ($unmapped > 0) {
            throw new RuntimeException(
                'Cannot normalize ' . $table . '.talent_group: '
                . $unmapped
                . ' row(s) contain unmapped values. Clean and rerun migration.'
            );
        }
    }

    private function backfillLegacyTalentGroupColumn(string $table, string $column): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, $column) || ! Schema::hasColumn($table, 'talent_group_id')) {
            return;
        }

        DB::statement(
            'UPDATE `' . $table . '` t '
            . 'JOIN `talent_groups` tg ON tg.`id` = t.`talent_group_id` '
            . 'SET t.`' . $column . '` = tg.`slug` '
            . 'WHERE t.`talent_group_id` IS NOT NULL'
        );
    }

    private function backfillEngagementPivotFromJson(): void
    {
        if (! Schema::hasTable('engagements') || ! Schema::hasColumn('engagements', 'talent_groups')) {
            return;
        }

        $slugToId = DB::table('talent_groups')->pluck('id', 'slug')->mapWithKeys(
            fn ($id, $slug) => [(string) $slug => (int) $id]
        )->all();

        DB::table('engagements')
            ->select(['id', 'talent_groups'])
            ->orderBy('id')
            ->chunkById(200, function ($rows) use ($slugToId): void {
                $inserts = [];

                foreach ($rows as $row) {
                    $engagementId = (int) $row->id;
                    if ($engagementId <= 0 || empty($row->talent_groups)) {
                        continue;
                    }

                    $decoded = json_decode((string) $row->talent_groups, true);
                    if (! is_array($decoded)) {
                        continue;
                    }

                    foreach ($decoded as $value) {
                        if (! is_string($value)) {
                            continue;
                        }

                        $slug = $this->normalizeSlug($value);
                        $talentGroupId = $slugToId[$slug] ?? null;
                        if (! $talentGroupId) {
                            continue;
                        }

                        $inserts[$engagementId . ':' . $talentGroupId] = [
                            'engagement_id' => $engagementId,
                            'talent_group_id' => $talentGroupId,
                        ];
                    }
                }

                if ($inserts !== []) {
                    DB::table('engagement_talent_group')->upsert(
                        array_values($inserts),
                        ['engagement_id', 'talent_group_id'],
                        []
                    );
                }
            }, 'id');
    }

    private function normalizeSlug(string $value): string
    {
        $normalized = strtolower(trim($value));
        $normalized = str_replace('_', '-', $normalized);
        $normalized = preg_replace('/\s+/', '-', $normalized) ?? $normalized;

        return $normalized;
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
