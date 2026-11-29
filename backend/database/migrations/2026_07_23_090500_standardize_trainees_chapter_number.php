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
        if (! Schema::hasTable('trainees')) {
            return;
        }

        Schema::table('trainees', function (Blueprint $table): void {
            if (! Schema::hasColumn('trainees', 'chapter_number')) {
                $table->unsignedTinyInteger('chapter_number')->nullable()->after('chapter');
            }
        });

        if (Schema::hasColumn('trainees', 'chapter')) {
            DB::statement(
                'UPDATE `trainees` '
                . 'SET `chapter_number` = CAST(`chapter` AS UNSIGNED) '
                . 'WHERE `chapter` IS NOT NULL '
                . 'AND TRIM(`chapter`) <> "" '
                . 'AND `chapter` REGEXP "^[0-9]+$" '
                . 'AND `chapter_number` IS NULL'
            );

            // Normalize common legacy labels like "Chapter 3", "chapter: 2", or "#4".
            DB::statement(
                'UPDATE `trainees` '
                . 'SET `chapter_number` = CAST('
                . 'TRIM('
                . 'REPLACE('
                . 'REPLACE('
                . 'REPLACE(LOWER(`chapter`), "chapter", ""), '
                . '"#", ""), '
                . '":", "")'
                . ') AS UNSIGNED'
                . ') '
                . 'WHERE `chapter` IS NOT NULL '
                . 'AND TRIM(`chapter`) <> "" '
                . 'AND `chapter_number` IS NULL '
                . 'AND TRIM('
                . 'REPLACE('
                . 'REPLACE('
                . 'REPLACE(LOWER(`chapter`), "chapter", ""), '
                . '"#", ""), '
                . '":", "")'
                . ') REGEXP "^[0-9]+$"'
            );

            $nonNumericCount = DB::table('trainees')
                ->whereNotNull('chapter')
                ->whereRaw('TRIM(`chapter`) <> ""')
                ->whereNull('chapter_number')
                ->whereRaw('`chapter` NOT REGEXP "^[0-9]+$"')
                ->count();

            if ($nonNumericCount > 0) {
                $sample = DB::table('trainees')
                    ->whereNotNull('chapter')
                    ->whereRaw('TRIM(`chapter`) <> ""')
                    ->whereNull('chapter_number')
                    ->whereRaw('`chapter` NOT REGEXP "^[0-9]+$"')
                    ->limit(5)
                    ->pluck('chapter')
                    ->map(fn ($value): string => (string) $value)
                    ->implode(', ');

                throw new RuntimeException(
                    'Cannot drop trainees.chapter safely: '
                    . $nonNumericCount
                    . ' row(s) contain non-numeric chapter values. '
                    . 'Sample values: '
                    . $sample
                );
            }

            Schema::table('trainees', function (Blueprint $table): void {
                $table->dropColumn('chapter');
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('trainees')) {
            return;
        }

        Schema::table('trainees', function (Blueprint $table): void {
            if (! Schema::hasColumn('trainees', 'chapter')) {
                $table->string('chapter', 80)->nullable()->after('current_status');
            }
        });

        if (Schema::hasColumn('trainees', 'chapter_number')) {
            DB::statement(
                'UPDATE `trainees` '
                . 'SET `chapter` = CAST(`chapter_number` AS CHAR) '
                . 'WHERE `chapter_number` IS NOT NULL '
                . 'AND (`chapter` IS NULL OR TRIM(`chapter`) = "")'
            );

            Schema::table('trainees', function (Blueprint $table): void {
                $table->dropColumn('chapter_number');
            });
        }
    }
};
