<?php

declare(strict_types=1);

use Carbon\Carbon;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('academic_terms', function (Blueprint $table): void {
            $table->id();
            $table->string('semester', 20);
            $table->unsignedSmallInteger('year');
            $table->boolean('is_current')->default(false);
            $table->timestamps();

            $table->unique(['semester', 'year']);
        });

        $now = Carbon::now();
        DB::table('academic_terms')->insert([
            'semester' => '1st',
            'year' => 2026,
            'is_current' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('academic_terms');
    }
};
