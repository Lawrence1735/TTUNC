<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trainees', function (Blueprint $table): void {
            if (! Schema::hasColumn('trainees', 'renewal_evaluation_semester')) {
                $table->string('renewal_evaluation_semester', 50)->nullable()->after('renewal_evaluation_venue');
            }
            if (! Schema::hasColumn('trainees', 'renewal_evaluation_year')) {
                $table->unsignedSmallInteger('renewal_evaluation_year')->nullable()->after('renewal_evaluation_semester');
            }
        });
    }

    public function down(): void
    {
        Schema::table('trainees', function (Blueprint $table): void {
            if (Schema::hasColumn('trainees', 'renewal_evaluation_year')) {
                $table->dropColumn('renewal_evaluation_year');
            }
            if (Schema::hasColumn('trainees', 'renewal_evaluation_semester')) {
                $table->dropColumn('renewal_evaluation_semester');
            }
        });
    }
};
