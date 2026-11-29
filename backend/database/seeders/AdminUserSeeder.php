<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class AdminUserSeeder extends Seeder
{
    public function run(): void
    {
        $defaultPassword = (string) env('TTUNC_DEFAULT_STAFF_PASSWORD', 'TempPass#2026');
        $hashedPassword = Hash::make($defaultPassword);

        $staffAccounts = [
            [
                'name' => 'CARL ARIEL S FAUSTO',
                'email' => 'carlariel.fausto@unc.edu.ph',
                'role' => 'director',
                'talent_group' => 'marching-band',
            ],
            [
                'name' => 'JANET AQUINO',
                'email' => 'janetaquino.majorette@unc.edu.ph',
                'role' => 'director',
                'talent_group' => 'majorettes',
            ],
            [
                'name' => 'JANET AQUINO',
                'email' => 'janetaquino.dance@unc.edu.ph',
                'role' => 'director',
                'talent_group' => 'dance-club',
            ],
            [
                'name' => 'DANILO BELMONTE',
                'email' => 'danillo.belmonte@unc.edu.ph',
                'role' => 'director',
                'talent_group' => 'glee-club',
            ],
            [
                'name' => 'KENJIE HEMENEJIA',
                'email' => 'kenjie.jimenea@unc.edu.ph',
                'role' => 'cultural_arts_head',
                'talent_group' => null,
            ],
            [
                'name' => 'MIA SAN LORENZO',
                'email' => 'mia.sanlorenzo@unc.edu.ph',
                'role' => 'ssfgo',
                'talent_group' => null,
            ],
        ];

        $allowedEmails = array_column($staffAccounts, 'email');

        DB::table('users')
            ->whereIn('role', ['ssfgo', 'cultural_arts_head', 'director'])
            ->whereNotIn('email', $allowedEmails)
            ->delete();

        foreach ($staffAccounts as $staff) {
            DB::table('users')->updateOrInsert(
                ['email' => $staff['email']],
                [
                    'name' => $staff['name'],
                    'role' => $staff['role'],
                    'talent_group' => $staff['talent_group'],
                    'password' => $hashedPassword,
                    'updated_at' => now(),
                    'created_at' => now(),
                ]
            );
        }
    }
}
