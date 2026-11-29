<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scholarship_contracts', function (Blueprint $table) {
            $table->string('director_signature_path')->nullable()->after('signed_at');
            $table->timestamp('director_signed_at')->nullable()->after('director_signature_path');
        });
    }

    public function down(): void
    {
        Schema::table('scholarship_contracts', function (Blueprint $table) {
            $table->dropColumn(['director_signature_path', 'director_signed_at']);
        });
    }
};
