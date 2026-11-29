<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trainees', function (Blueprint $table): void {
            if (! Schema::hasColumn('trainees', 'final_evaluation_scheduled_at')) {
                $table->dateTime('final_evaluation_scheduled_at')->nullable()->after('date_joined');
            }

            if (! Schema::hasColumn('trainees', 'final_evaluation_venue')) {
                $table->string('final_evaluation_venue', 200)->nullable()->after('final_evaluation_scheduled_at');
            }
        });
    }

    public function down(): void
    {
        Schema::table('trainees', function (Blueprint $table): void {
            if (Schema::hasColumn('trainees', 'final_evaluation_venue')) {
                $table->dropColumn('final_evaluation_venue');
            }

            if (Schema::hasColumn('trainees', 'final_evaluation_scheduled_at')) {
                $table->dropColumn('final_evaluation_scheduled_at');
            }
        });
    }
};
