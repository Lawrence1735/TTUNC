<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->string('property_tag', 100)->nullable()->unique()->after('name');
            $table->unsignedInteger('item_no')->nullable()->unique()->after('property_tag');
            $table->boolean('is_personal_owned')->default(false)->after('serial_number');
        });

        $number = 0;
        DB::table('products')->orderBy('id')->pluck('id')->each(function ($id) use (&$number) {
            DB::table('products')->where('id', $id)->update(['item_no' => ++$number]);
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropUnique(['property_tag']);
            $table->dropUnique(['item_no']);
            $table->dropColumn(['property_tag', 'item_no', 'is_personal_owned']);
        });
    }
};
