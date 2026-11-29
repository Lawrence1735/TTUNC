<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('interviews', function (Blueprint $table): void {
            $table->enum('attendance', ['attended', 'no_show'])->nullable()->after('completed_at');
            $table->timestamp('attendance_recorded_at')->nullable()->after('attendance');
            $table->foreignId('attendance_recorded_by')->nullable()->after('attendance_recorded_at')
                ->constrained('users')->nullOnDelete();
        });

        // Interviews evaluated before attendance tracking existed were already held, so they count as attended.
        DB::table('interviews')
            ->whereNotNull('completed_at')
            ->whereNull('attendance')
            ->update(['attendance' => 'attended']);

        Schema::create('interview_evaluation_histories', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('interview_id')->constrained('interviews')->cascadeOnDelete();
            $table->foreignId('reviewer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('outcome', 20)->nullable();
            $table->text('outcome_notes')->nullable();
            $table->json('evaluation')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('superseded_at')->useCurrent();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('interview_evaluation_histories');

        Schema::table('interviews', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('attendance_recorded_by');
            $table->dropColumn(['attendance', 'attendance_recorded_at']);
        });
    }
};
