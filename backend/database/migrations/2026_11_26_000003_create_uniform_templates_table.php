<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('uniform_templates', function (Blueprint $table): void {
            $table->id();
            $table->string('talent_group', 100)->nullable();
            $table->string('set_name', 100);
            $table->string('property_type', 32)->default('unc-property');
            $table->json('parts');
            $table->timestamps();
            $table->unique(['talent_group', 'set_name']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('uniform_templates');
    }
};
