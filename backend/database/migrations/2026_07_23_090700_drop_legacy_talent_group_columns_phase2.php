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
        $this->assertTalentGroupIdsBackfilled('applications', 'talent_group');
        $this->assertTalentGroupIdsBackfilled('users', 'talent_group');
        $this->assertTalentGroupIdsBackfilled('announcements', 'talent_group');
        $this->assertTalentGroupIdsBackfilled('documents', 'talent_group');
        $this->assertTalentGroupIdsBackfilled('products', 'talent_group');
        $this->assertEngagementLegacyGroupsBackfilled();

        // Rebuild indexes so they target talent_group_id, then drop legacy columns.
        if (Schema::hasTable('applications')) {
            Schema::table('applications', function (Blueprint $table): void {
                if ($this->indexExists('applications', 'applications_talent_group_status_index')) {
                    $table->dropIndex('applications_talent_group_status_index');
                }
                if (Schema::hasColumn('applications', 'talent_group')) {
                    $table->dropColumn('talent_group');
                }
                if (
                    Schema::hasColumn('applications', 'talent_group_id')
                    && Schema::hasColumn('applications', 'status')
                    && ! $this->indexExists('applications', 'applications_talent_group_status_index')
                ) {
                    $table->index(['talent_group_id', 'status'], 'applications_talent_group_status_index');
                }
            });
        }

        if (Schema::hasTable('announcements')) {
            Schema::table('announcements', function (Blueprint $table): void {
                if ($this->indexExists('announcements', 'announcements_talent_group_date_index')) {
                    $table->dropIndex('announcements_talent_group_date_index');
                }
                if (Schema::hasColumn('announcements', 'talent_group')) {
                    $table->dropColumn('talent_group');
                }
                if (
                    Schema::hasColumn('announcements', 'talent_group_id')
                    && Schema::hasColumn('announcements', 'date')
                    && ! $this->indexExists('announcements', 'announcements_talent_group_date_index')
                ) {
                    $table->index(['talent_group_id', 'date'], 'announcements_talent_group_date_index');
                }
            });
        }

        $this->dropLegacyTalentGroupColumn('users');
        $this->dropLegacyTalentGroupColumn('documents');
        $this->dropLegacyTalentGroupColumn('products');

        if (Schema::hasTable('engagements') && Schema::hasColumn('engagements', 'talent_groups')) {
            Schema::table('engagements', function (Blueprint $table): void {
                $table->dropColumn('talent_groups');
            });
        }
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

        $this->backfillLegacyTalentGroupColumn('applications');
        $this->backfillLegacyTalentGroupColumn('users');
        $this->backfillLegacyTalentGroupColumn('announcements');
        $this->backfillLegacyTalentGroupColumn('documents');
        $this->backfillLegacyTalentGroupColumn('products');

        if (Schema::hasTable('engagements') && ! Schema::hasColumn('engagements', 'talent_groups')) {
            Schema::table('engagements', function (Blueprint $table): void {
                $table->json('talent_groups')->nullable();
            });
        }

        $this->backfillEngagementLegacyJsonFromPivot();
    }

    private function dropLegacyTalentGroupColumn(string $table): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, 'talent_group')) {
            return;
        }

        Schema::table($table, function (Blueprint $blueprint): void {
            $blueprint->dropColumn('talent_group');
        });
    }

    private function assertTalentGroupIdsBackfilled(string $table, string $legacyColumn): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, $legacyColumn)) {
            return;
        }

        if (! Schema::hasColumn($table, 'talent_group_id')) {
            throw new RuntimeException('Missing required column: ' . $table . '.talent_group_id');
        }

        $unmapped = DB::table($table)
            ->whereNotNull($legacyColumn)
            ->whereRaw('TRIM(`' . $legacyColumn . '`) <> ""')
            ->whereNull('talent_group_id')
            ->count();

        if ($unmapped > 0) {
            throw new RuntimeException(
                'Cannot drop ' . $table . '.' . $legacyColumn . ': '
                . $unmapped
                . ' row(s) still have legacy talent_group values without talent_group_id.'
            );
        }
    }

    private function assertEngagementLegacyGroupsBackfilled(): void
    {
        if (! Schema::hasTable('engagements') || ! Schema::hasColumn('engagements', 'talent_groups')) {
            return;
        }

        if (! Schema::hasTable('engagement_talent_group')) {
            throw new RuntimeException('Missing required pivot table: engagement_talent_group');
        }

        $missingPivotCount = 0;

        DB::table('engagements')
            ->select(['id', 'talent_groups'])
            ->orderBy('id')
            ->chunkById(200, function ($rows) use (&$missingPivotCount): void {
                foreach ($rows as $row) {
                    $raw = $row->talent_groups;
                    if (! is_string($raw) || trim($raw) === '') {
                        continue;
                    }

                    $decoded = json_decode($raw, true);
                    if (! is_array($decoded) || count($decoded) === 0) {
                        continue;
                    }

                    $hasPivot = DB::table('engagement_talent_group')
                        ->where('engagement_id', (int) $row->id)
                        ->exists();

                    if (! $hasPivot) {
                        $missingPivotCount++;
                    }
                }
            }, 'id');

        if ($missingPivotCount > 0) {
            throw new RuntimeException(
                'Cannot drop engagements.talent_groups: '
                . $missingPivotCount
                . ' row(s) have legacy group JSON but no pivot rows.'
            );
        }
    }

    private function backfillLegacyTalentGroupColumn(string $table): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, 'talent_group') || ! Schema::hasColumn($table, 'talent_group_id')) {
            return;
        }

        DB::statement(
            'UPDATE `' . $table . '` t '
            . 'JOIN `talent_groups` tg ON tg.`id` = t.`talent_group_id` '
            . 'SET t.`talent_group` = tg.`slug` '
            . 'WHERE t.`talent_group_id` IS NOT NULL'
        );
    }

    private function backfillEngagementLegacyJsonFromPivot(): void
    {
        if (! Schema::hasTable('engagements') || ! Schema::hasColumn('engagements', 'talent_groups')) {
            return;
        }

        if (! Schema::hasTable('engagement_talent_group') || ! Schema::hasTable('talent_groups')) {
            return;
        }

        $grouped = [];

        DB::table('engagement_talent_group as etg')
            ->join('talent_groups as tg', 'tg.id', '=', 'etg.talent_group_id')
            ->select(['etg.engagement_id', 'tg.slug'])
            ->orderBy('etg.engagement_id')
            ->chunk(500, function ($rows) use (&$grouped): void {
                foreach ($rows as $row) {
                    $engagementId = (int) $row->engagement_id;
                    $slug = (string) $row->slug;

                    if ($engagementId <= 0 || $slug === '') {
                        continue;
                    }

                    $grouped[$engagementId] ??= [];
                    $grouped[$engagementId][] = $slug;
                }
            });

        foreach ($grouped as $engagementId => $slugs) {
            $normalized = array_values(array_unique(array_filter(array_map('strval', $slugs))));
            DB::table('engagements')
                ->where('id', $engagementId)
                ->update(['talent_groups' => json_encode($normalized)]);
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
