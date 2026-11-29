<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('uniform_pieces', function (Blueprint $table): void {
            $table->text('disposal_reason')->nullable()->after('lifecycle_status');
            $table->timestamp('disposal_requested_at')->nullable()->after('disposal_reason');
            $table->unsignedBigInteger('disposal_approved_by')->nullable()->after('disposal_requested_at');
        });
    }

    public function down(): void
    {
        Schema::table('uniform_pieces', function (Blueprint $table): void {
            $table->dropColumn(['disposal_reason', 'disposal_requested_at', 'disposal_approved_by']);
        });
    }
};
