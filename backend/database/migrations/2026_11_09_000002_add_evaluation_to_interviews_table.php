<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('interviews', 'evaluation')) {
            Schema::table('interviews', function (Blueprint $table): void {
                $table->json('evaluation')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('interviews', 'evaluation')) {
            Schema::table('interviews', function (Blueprint $table): void {
                $table->dropColumn('evaluation');
            });
        }
    }
};
