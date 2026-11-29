<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('scholarship_contracts', 'last_reminded_at')) {
            Schema::table('scholarship_contracts', function (Blueprint $table): void {
                $table->timestamp('last_reminded_at')->nullable()->after('signing_deadline_at');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('scholarship_contracts', 'last_reminded_at')) {
            Schema::table('scholarship_contracts', function (Blueprint $table): void {
                $table->dropColumn('last_reminded_at');
            });
        }
    }
};
