<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('uniform_pieces', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->string('piece_key', 40);
            $table->string('label', 80)->nullable();
            $table->string('size', 20)->nullable();
            $table->string('serial_number', 255);
            $table->string('condition', 24)->default('good');
            $table->string('lifecycle_status', 24)->default('active');
            $table->timestamps();
            $table->unique(['product_id', 'piece_key']);
        });

        Schema::table('product_lifecycle_events', function (Blueprint $table): void {
            $table->foreignId('uniform_piece_id')->nullable()->after('product_id')->constrained('uniform_pieces')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('product_lifecycle_events', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('uniform_piece_id');
        });
        Schema::dropIfExists('uniform_pieces');
    }
};
