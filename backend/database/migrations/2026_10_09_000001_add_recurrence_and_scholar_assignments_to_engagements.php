<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('engagements', function (Blueprint $table): void {
            $table->time('end_time')->nullable()->after('time');
            $table->string('recurrence_frequency', 16)->default('none')->after('end_time');
            $table->json('recurrence_days')->nullable()->after('recurrence_frequency');
            $table->date('recurrence_until')->nullable()->after('recurrence_days');
            $table->json('recurrence_exceptions')->nullable()->after('recurrence_until');
        });

        Schema::create('engagement_user', function (Blueprint $table): void {
            $table->foreignId('engagement_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('assigned_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->primary(['engagement_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('engagement_user');
        Schema::table('engagements', function (Blueprint $table): void {
            $table->dropColumn([
                'end_time',
                'recurrence_frequency',
                'recurrence_days',
                'recurrence_until',
                'recurrence_exceptions',
            ]);
        });
    }
};