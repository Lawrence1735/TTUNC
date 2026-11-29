<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('uniform_pieces', function (Blueprint $table): void {
            $table->timestamp('return_requested_at')->nullable()->after('disposal_approved_by');
            $table->timestamp('returned_at')->nullable()->after('return_requested_at');
        });
    }

    public function down(): void
    {
        Schema::table('uniform_pieces', function (Blueprint $table): void {
            $table->dropColumn(['return_requested_at', 'returned_at']);
        });
    }
};
