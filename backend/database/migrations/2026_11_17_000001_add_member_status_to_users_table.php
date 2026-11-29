<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('users') || Schema::hasColumn('users', 'member_status')) {
            return;
        }

        Schema::table('users', function (Blueprint $table): void {
            $table->string('member_status', 20)->nullable()->after('role');
        });

        DB::table('users')
            ->where('role', 'scholar')
            ->update(['member_status' => 'active']);

        if (! Schema::hasTable('trainees')) {
            return;
        }

        $statusColumn = Schema::hasColumn('trainees', 'current_status')
            ? 'current_status'
            : (Schema::hasColumn('trainees', 'status') ? 'status' : null);
        if ($statusColumn === null) {
            return;
        }

        $legacyStatuses = DB::table('trainees')
            ->join('users', 'users.id', '=', 'trainees.user_id')
            ->where('users.role', 'scholar')
            ->orderByDesc('trainees.id')
            ->get(['users.id as user_id', "trainees.{$statusColumn} as legacy_status"])
            ->unique('user_id');

        foreach ($legacyStatuses as $legacyStatus) {
            $status = strtolower(trim((string) $legacyStatus->legacy_status));
            $memberStatus = in_array($status, ['inactive', 'dropped'], true)
                ? 'inactive'
                : 'active';

            DB::table('users')
                ->where('id', $legacyStatus->user_id)
                ->update(['member_status' => $memberStatus]);
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('users') && Schema::hasColumn('users', 'member_status')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->dropColumn('member_status');
            });
        }
    }
};
