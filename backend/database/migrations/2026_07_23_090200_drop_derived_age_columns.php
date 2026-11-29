<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('users') && Schema::hasColumn('users', 'age')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->dropColumn('age');
            });
        }

        if (Schema::hasTable('applications') && Schema::hasColumn('applications', 'applicant_age')) {
            Schema::table('applications', function (Blueprint $table): void {
                $table->dropColumn('applicant_age');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('users') && ! Schema::hasColumn('users', 'age')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->unsignedTinyInteger('age')->nullable()->after('birthdate');
            });
        }

        if (Schema::hasTable('applications') && ! Schema::hasColumn('applications', 'applicant_age')) {
            Schema::table('applications', function (Blueprint $table): void {
                $table->string('applicant_age', 10)->nullable()->after('applicant_birthdate');
            });
        }
    }
};
