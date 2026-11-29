<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scholarship_contracts', function (Blueprint $table) {
            $table->foreignId('director_signed_by')->nullable()->after('director_signed_at')->constrained('users')->nullOnDelete();
            $table->string('approver_signature_path')->nullable()->after('approved_at');
        });
    }

    public function down(): void
    {
        Schema::table('scholarship_contracts', function (Blueprint $table) {
            $table->dropForeign(['director_signed_by']);
            $table->dropColumn(['director_signed_by', 'approver_signature_path']);
        });
    }
};
