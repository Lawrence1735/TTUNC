<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('scholarship_contracts', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id');
            $table->string('semester', 50);
            $table->unsignedSmallInteger('year');
            $table->string('status', 40)->default('grades_requested');
            $table->string('eligibility_reason')->nullable();

            $table->unsignedBigInteger('requested_by')->nullable();
            $table->timestamp('requested_at')->nullable();
            $table->unsignedBigInteger('supplied_by')->nullable();
            $table->timestamp('supplied_at')->nullable();

            $table->timestamp('evaluation_scheduled_at')->nullable();
            $table->unsignedBigInteger('scheduled_by')->nullable();
            $table->json('form_snapshot')->nullable();

            $table->string('signature_path')->nullable();
            $table->timestamp('signed_at')->nullable();

            $table->unsignedTinyInteger('scholarship_percentage')->nullable();
            $table->text('evaluation_notes')->nullable();
            $table->unsignedBigInteger('evaluated_by')->nullable();
            $table->timestamp('evaluated_at')->nullable();

            $table->unsignedBigInteger('endorsed_by')->nullable();
            $table->timestamp('endorsed_at')->nullable();
            $table->unsignedBigInteger('approved_by')->nullable();
            $table->timestamp('approved_at')->nullable();

            $table->timestamps();

            $table->unique(['user_id', 'semester', 'year']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scholarship_contracts');
    }
};
