<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scholarship_grade_requests', function (Blueprint $table): void {
            $table->json('summer_scholar_ids')->nullable()->after('fulfilled_at');
        });
    }

    public function down(): void
    {
        Schema::table('scholarship_grade_requests', function (Blueprint $table): void {
            $table->dropColumn('summer_scholar_ids');
        });
    }
};
