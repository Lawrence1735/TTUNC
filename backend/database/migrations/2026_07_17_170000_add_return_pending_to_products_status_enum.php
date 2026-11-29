<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::statement("ALTER TABLE `products` MODIFY `status` ENUM('available','assigned','borrowed','return_pending','returned','lost','damaged') NOT NULL DEFAULT 'available'");
    }

    public function down(): void
    {
        DB::statement("ALTER TABLE `products` MODIFY `status` ENUM('available','assigned','borrowed','returned','lost','damaged') NOT NULL DEFAULT 'available'");
    }
};
