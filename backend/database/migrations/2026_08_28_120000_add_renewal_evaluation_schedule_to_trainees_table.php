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
            if (! Schema::hasColumn('trainees', 'renewal_evaluation_scheduled_at')) {
                $table->timestamp('renewal_evaluation_scheduled_at')->nullable()->after('final_evaluation_venue');
            }
            if (! Schema::hasColumn('trainees', 'renewal_evaluation_venue')) {
                $table->string('renewal_evaluation_venue', 200)->nullable()->after('renewal_evaluation_scheduled_at');
            }
        });
    }

    public function down(): void
    {
        Schema::table('trainees', function (Blueprint $table): void {
            if (Schema::hasColumn('trainees', 'renewal_evaluation_venue')) {
                $table->dropColumn('renewal_evaluation_venue');
            }
            if (Schema::hasColumn('trainees', 'renewal_evaluation_scheduled_at')) {
                $table->dropColumn('renewal_evaluation_scheduled_at');
            }
        });
    }
};
