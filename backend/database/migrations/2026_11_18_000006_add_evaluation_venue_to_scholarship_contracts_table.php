<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scholarship_contracts', function (Blueprint $table) {
            $table->string('evaluation_venue')->nullable()->after('evaluation_scheduled_at');
        });
    }

    public function down(): void
    {
        Schema::table('scholarship_contracts', function (Blueprint $table) {
            $table->dropColumn('evaluation_venue');
        });
    }
};
