<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('evaluations', 'legacy_scale')) {
            Schema::table('evaluations', function (Blueprint $table): void {
                $table->boolean('legacy_scale')->default(false)->after('attempt_no')->index();
            });
        }

        DB::table('evaluations')
            ->select(['id', 'section_a', 'section_b', 'section_c'])
            ->orderBy('id')
            ->chunkById(200, function ($rows): void {
                $legacyIds = [];

                foreach ($rows as $row) {
                    if (
                        $this->containsLegacyScaleScores($row->section_a)
                        || $this->containsLegacyScaleScores($row->section_b)
                        || $this->containsLegacyScaleScores($row->section_c)
                    ) {
                        $legacyIds[] = (int) $row->id;
                    }
                }

                if (count($legacyIds) > 0) {
                    DB::table('evaluations')
                        ->whereIn('id', $legacyIds)
                        ->update(['legacy_scale' => true]);
                }
            });
    }

    public function down(): void
    {
        if (Schema::hasColumn('evaluations', 'legacy_scale')) {
            Schema::table('evaluations', function (Blueprint $table): void {
                $table->dropColumn('legacy_scale');
            });
        }
    }

    private function containsLegacyScaleScores(mixed $section): bool
    {
        if ($section === null || $section === '') {
            return false;
        }

        if (is_string($section)) {
            $decoded = json_decode($section, true);
            if (! is_array($decoded)) {
                return false;
            }
            $section = $decoded;
        }

        if (! is_array($section)) {
            return false;
        }

        foreach ($section as $value) {
            $score = is_numeric($value) ? (float) $value : null;
            if ($score !== null && $score > 4.0) {
                return true;
            }
        }

        return false;
    }
};
