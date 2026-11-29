<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // This migration previously dropped profile_photo_path, but we now keep it for profile photos
        // No action needed - photo storage is handled in later migrations
    }

    public function down(): void
    {
        // No action needed
    }
};
