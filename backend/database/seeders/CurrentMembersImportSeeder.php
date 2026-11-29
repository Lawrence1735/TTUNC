<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class CurrentMembersImportSeeder extends Seeder
{
    public function run(): void
    {
        $path = database_path('data/current_members.json');

        if (!is_file($path)) {
            $this->command?->error('Missing file: ' . $path);
            return;
        }

        $payload = json_decode((string) file_get_contents($path), true);
        if (!is_array($payload)) {
            $this->command?->error('Invalid JSON payload in current_members.json');
            return;
        }

        $defaultPassword = (string) env('TTUNC_DEFAULT_MEMBER_PASSWORD', 'TempPass#2026');
        $hashedPassword = Hash::make($defaultPassword);

        $created = 0;
        $updated = 0;

        foreach ($payload as $row) {
            if (!is_array($row)) {
                continue;
            }

            $email = strtolower(trim((string) ($row['email'] ?? '')));
            $name = trim((string) ($row['name'] ?? ''));
            $role = trim((string) ($row['role'] ?? 'scholar'));

            if ($email === '' || $name === '') {
                continue;
            }

            $attributes = [
                'name' => $name,
                'role' => $role !== '' ? $role : 'scholar',
                'talent_group' => $row['talent_group'] ?? null,
                'student_id' => $row['student_id'] ?? null,
                'phone' => $row['phone'] ?? null,
                'year_level' => $row['year_level'] ?? null,
                'course' => $row['course'] ?? null,
                'department' => $row['department'] ?? null,
            ];

            $existing = User::query()->where('email', $email)->first();

            if ($existing) {
                $existing->fill($attributes);
                $existing->save();
                $updated++;
                continue;
            }

            User::query()->create([
                ...$attributes,
                'email' => $email,
                'password' => $hashedPassword,
            ]);

            $created++;
        }

        $this->command?->info("Current members import complete. Created: {$created}, Updated: {$updated}");
    }
}
