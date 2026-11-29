<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->string('lifecycle_status', 24)->default('active')->after('status');
            $table->string('sanitation_status', 24)->default('clean')->after('lifecycle_status');
            $table->text('disposal_reason')->nullable()->after('sanitation_status');
            $table->dateTime('disposal_requested_at')->nullable()->after('disposal_reason');
            $table->dateTime('disposed_at')->nullable()->after('disposal_requested_at');
            $table->foreignId('disposal_approved_by')->nullable()->after('disposed_at')->constrained('users')->nullOnDelete();
            $table->text('disposal_remarks')->nullable()->after('disposal_approved_by');
        });

        Schema::create('product_lifecycle_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('event_type', 32);
            $table->string('from_status', 24)->nullable();
            $table->string('to_status', 24)->nullable();
            $table->string('condition', 24)->nullable();
            $table->text('remarks')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['product_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_lifecycle_events');
        Schema::table('products', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('disposal_approved_by');
            $table->dropColumn([
                'lifecycle_status',
                'sanitation_status',
                'disposal_reason',
                'disposal_requested_at',
                'disposed_at',
                'disposal_remarks',
            ]);
        });
    }
};