<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            if (!Schema::hasColumn('users', 'first_name')) {
                $table->string('first_name', 120)->nullable()->after('name');
            }
            if (!Schema::hasColumn('users', 'middle_name')) {
                $table->string('middle_name', 120)->nullable()->after('first_name');
            }
            if (!Schema::hasColumn('users', 'last_name')) {
                $table->string('last_name', 120)->nullable()->after('middle_name');
            }
            if (!Schema::hasColumn('users', 'birthdate')) {
                $table->date('birthdate')->nullable()->after('student_id');
            }
            if (!Schema::hasColumn('users', 'age')) {
                $table->unsignedTinyInteger('age')->nullable()->after('birthdate');
            }
            if (!Schema::hasColumn('users', 'gender')) {
                $table->string('gender', 30)->nullable()->after('age');
            }

            if (!Schema::hasColumn('users', 'permanent_street')) {
                $table->string('permanent_street', 255)->nullable()->after('address');
            }
            if (!Schema::hasColumn('users', 'permanent_barangay')) {
                $table->string('permanent_barangay', 255)->nullable()->after('permanent_street');
            }
            if (!Schema::hasColumn('users', 'permanent_city')) {
                $table->string('permanent_city', 255)->nullable()->after('permanent_barangay');
            }
            if (!Schema::hasColumn('users', 'permanent_province')) {
                $table->string('permanent_province', 255)->nullable()->after('permanent_city');
            }
            if (!Schema::hasColumn('users', 'permanent_region')) {
                $table->string('permanent_region', 255)->nullable()->after('permanent_province');
            }
            if (!Schema::hasColumn('users', 'residing_address')) {
                $table->text('residing_address')->nullable()->after('permanent_region');
            }

            if (!Schema::hasColumn('users', 'emergency_contact_name')) {
                $table->string('emergency_contact_name', 255)->nullable()->after('residing_address');
            }
            if (!Schema::hasColumn('users', 'emergency_contact_relationship')) {
                $table->string('emergency_contact_relationship', 120)->nullable()->after('emergency_contact_name');
            }
            if (!Schema::hasColumn('users', 'emergency_contact_mobile')) {
                $table->string('emergency_contact_mobile', 30)->nullable()->after('emergency_contact_relationship');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $columns = [
                'first_name',
                'middle_name',
                'last_name',
                'birthdate',
                'age',
                'gender',
                'permanent_street',
                'permanent_barangay',
                'permanent_city',
                'permanent_province',
                'permanent_region',
                'residing_address',
                'emergency_contact_name',
                'emergency_contact_relationship',
                'emergency_contact_mobile',
            ];

            foreach ($columns as $column) {
                if (Schema::hasColumn('users', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
