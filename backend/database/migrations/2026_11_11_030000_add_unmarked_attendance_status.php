<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::statement("ALTER TABLE attendance_records MODIFY COLUMN status ENUM('present','absent','excused','unmarked') NOT NULL DEFAULT 'unmarked'");
        DB::table('attendance_records')
            ->where('status', 'absent')
            ->whereDate('session_date', '>=', now()->toDateString())
            ->whereColumn('created_at', 'updated_at')
            ->update(['status' => 'unmarked']);
    }

    public function down(): void
    {
        DB::table('attendance_records')
            ->where('status', 'unmarked')
            ->update(['status' => 'absent']);
        DB::statement("ALTER TABLE attendance_records MODIFY COLUMN status ENUM('present','absent','excused') NOT NULL DEFAULT 'absent'");
    }
};
