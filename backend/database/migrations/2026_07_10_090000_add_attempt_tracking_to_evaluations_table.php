<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('evaluations', function (Blueprint $table): void {
            if (! Schema::hasColumn('evaluations', 'evaluation_type')) {
                $table->string('evaluation_type', 30)
                    ->default('trainee_final')
                    ->after('evaluation_date')
                    ->index();
            }

            if (! Schema::hasColumn('evaluations', 'chapter_number')) {
                $table->unsignedTinyInteger('chapter_number')
                    ->nullable()
                    ->after('evaluation_type')
                    ->index();
            }

            if (! Schema::hasColumn('evaluations', 'attempt_no')) {
                $table->unsignedTinyInteger('attempt_no')
                    ->default(1)
                    ->after('chapter_number');
            }
        });
    }

    public function down(): void
    {
        Schema::table('evaluations', function (Blueprint $table): void {
            if (Schema::hasColumn('evaluations', 'attempt_no')) {
                $table->dropColumn('attempt_no');
            }

            if (Schema::hasColumn('evaluations', 'chapter_number')) {
                $table->dropColumn('chapter_number');
            }

            if (Schema::hasColumn('evaluations', 'evaluation_type')) {
                $table->dropColumn('evaluation_type');
            }
        });
    }
};
