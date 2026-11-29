<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('scholarship_renewal_reports', function (Blueprint $table): void {
            $table->id();
            $table->string('talent_group', 80);
            $table->string('semester', 50);
            $table->unsignedSmallInteger('year');
            $table->json('results');
            $table->string('status', 20)->default('submitted');
            $table->foreignId('submitted_by')->constrained('users');
            $table->timestamp('submitted_at');
            $table->foreignId('confirmed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamps();
            $table->unique(['talent_group', 'semester', 'year']);
            $table->index(['status', 'submitted_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scholarship_renewal_reports');
    }
};