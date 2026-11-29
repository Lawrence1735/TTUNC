<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('engagement_excuses', function (Blueprint $table): void {
            $table->date('session_date')->nullable()->after('engagement_id');
        });

        // Existing excuses were filed for the event date, so they keep that date.
        $excuses = DB::table('engagement_excuses as x')
            ->join('engagements as e', 'e.id', '=', 'x.engagement_id')
            ->select('x.id', 'e.date')
            ->get();

        foreach ($excuses as $excuse) {
            DB::table('engagement_excuses')
                ->where('id', $excuse->id)
                ->update(['session_date' => substr((string) $excuse->date, 0, 10)]);
        }

        // Add the new unique key before dropping the old one, so the foreign key on engagement_id keeps an index.
        Schema::table('engagement_excuses', function (Blueprint $table): void {
            $table->unique(['engagement_id', 'user_id', 'session_date']);
        });

        Schema::table('engagement_excuses', function (Blueprint $table): void {
            $table->dropUnique(['engagement_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::table('engagement_excuses', function (Blueprint $table): void {
            $table->unique(['engagement_id', 'user_id']);
        });

        Schema::table('engagement_excuses', function (Blueprint $table): void {
            $table->dropUnique(['engagement_id', 'user_id', 'session_date']);
            $table->dropColumn('session_date');
        });
    }
};
