<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('scholarship_grade_request_scholars', function (Blueprint $table): void {
            $table->foreignId('grade_request_id')->constrained('scholarship_grade_requests')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->primary(['grade_request_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scholarship_grade_request_scholars');
    }
};
