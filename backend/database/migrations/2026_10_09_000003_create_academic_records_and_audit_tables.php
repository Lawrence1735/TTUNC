<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('academic_records', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('student_id', 50)->index();
            $table->string('semester', 50);
            $table->unsignedSmallInteger('year');
            $table->string('course')->nullable();
            $table->decimal('gpa', 4, 2)->nullable();
            $table->json('grades');
            $table->string('source_file')->nullable();
            $table->uuid('import_batch_id')->index();
            $table->foreignId('imported_by')->constrained('users');
            $table->timestamps();
            $table->unique(['user_id', 'semester', 'year']);
        });

        Schema::create('academic_record_audits', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('academic_record_id')->constrained()->cascadeOnDelete();
            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('action', 16);
            $table->json('before_data')->nullable();
            $table->json('after_data');
            $table->string('source_file')->nullable();
            $table->unsignedInteger('row_number')->nullable();
            $table->timestamps();
            $table->index(['academic_record_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('academic_record_audits');
        Schema::dropIfExists('academic_records');
    }
};