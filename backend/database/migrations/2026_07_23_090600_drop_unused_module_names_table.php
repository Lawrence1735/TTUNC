<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('module_names')) {
            Schema::drop('module_names');
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('module_names')) {
            Schema::create('module_names', function (Blueprint $table): void {
                $table->id();
                $table->timestamps();
            });
        }
    }
};
