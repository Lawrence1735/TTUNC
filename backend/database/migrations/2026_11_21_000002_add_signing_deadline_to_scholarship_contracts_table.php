<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('scholarship_contracts', 'signing_deadline_at')) {
            Schema::table('scholarship_contracts', function (Blueprint $table): void {
                $table->timestamp('signing_deadline_at')->nullable()->after('evaluated_at');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('scholarship_contracts', 'signing_deadline_at')) {
            Schema::table('scholarship_contracts', function (Blueprint $table): void {
                $table->dropColumn('signing_deadline_at');
            });
        }
    }
};
