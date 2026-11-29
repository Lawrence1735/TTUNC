<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('scholarship_contracts', 'reschedule_reason')) {
            Schema::table('scholarship_contracts', function (Blueprint $table): void {
                $table->text('reschedule_reason')->nullable()->after('evaluation_venue');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('scholarship_contracts', 'reschedule_reason')) {
            Schema::table('scholarship_contracts', function (Blueprint $table): void {
                $table->dropColumn('reschedule_reason');
            });
        }
    }
};
