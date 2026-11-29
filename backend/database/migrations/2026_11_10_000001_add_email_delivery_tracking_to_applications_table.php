<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applications', function (Blueprint $table): void {
            if (! Schema::hasColumn('applications', 'email_delivery_type')) {
                $table->string('email_delivery_type', 40)->nullable();
            }
            if (! Schema::hasColumn('applications', 'email_delivery_status')) {
                $table->string('email_delivery_status', 20)->nullable();
            }
            if (! Schema::hasColumn('applications', 'email_delivery_error')) {
                $table->text('email_delivery_error')->nullable();
            }
            if (! Schema::hasColumn('applications', 'email_sent_at')) {
                $table->timestamp('email_sent_at')->nullable();
            }
        });
    }

    public function down(): void
    {
        $columns = array_filter([
            Schema::hasColumn('applications', 'email_delivery_type') ? 'email_delivery_type' : null,
            Schema::hasColumn('applications', 'email_delivery_status') ? 'email_delivery_status' : null,
            Schema::hasColumn('applications', 'email_delivery_error') ? 'email_delivery_error' : null,
            Schema::hasColumn('applications', 'email_sent_at') ? 'email_sent_at' : null,
        ]);

        if ($columns !== []) {
            Schema::table('applications', function (Blueprint $table) use ($columns): void {
                $table->dropColumn($columns);
            });
        }
    }
};
