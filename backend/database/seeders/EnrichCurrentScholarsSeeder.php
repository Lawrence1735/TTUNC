<?php

namespace Database\Seeders;

use App\Models\Evaluation;
use App\Models\Scholarship;
use App\Models\Trainee;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

class EnrichCurrentScholarsSeeder extends Seeder
{
    public function run(): void
    {
        $scholars = User::query()->where('role', 'scholar')->orderBy('id')->get();

        if ($scholars->isEmpty()) {
            $this->command?->warn('No scholar accounts found.');
            return;
        }

        $evaluator = User::query()
            ->whereIn('role', ['ssfgo', 'cultural_arts_head', 'director'])
            ->orderByRaw("FIELD(role, 'ssfgo', 'cultural_arts_head', 'director')")
            ->orderBy('id')
            ->first();

        if (! $evaluator) {
            $this->command?->warn('No SSFGO/Cultural Arts head/director account found to attach evaluations.');
            return;
        }

        $instrumentsByGroup = [
            'marching-band' => ['Clarinet', 'Flute', 'Trumpet', 'Alto Sax', 'Tenor Sax', 'French Horn', 'Sousaphone', 'Percussion', 'Trombone', 'Baritone'],
            'glee-club' => ['Voice Training'],
            'dance-club' => ['Dance Prop'],
            'majorettes' => ['Baton'],
        ];

        $voicePool = ['Soprano', 'Alto', 'Tenor', 'Bass'];
        $relationships = ['Mother', 'Father', 'Guardian', 'Aunt', 'Uncle'];

        $updatedUsers = 0;
        $upsertedTrainees = 0;
        $upsertedEvaluations = 0;
        $upsertedScholarships = 0;

        foreach ($scholars as $scholar) {
            $hash = abs((int) crc32((string) $scholar->email));
            $age = $this->resolveAge((string) ($scholar->year_level ?? ''), $hash);
            $birthdate = Carbon::now()->subYears($age)->subDays($hash % 365)->toDateString();

            $surnameParts = preg_split('/\s+/', trim((string) $scholar->name)) ?: [];
            $surname = count($surnameParts) > 0 ? $surnameParts[count($surnameParts) - 1] : 'Scholar';

            $permanentAddress = sprintf(
                '%d Panganiban Drive, Triangulo, Naga City, Camarines Sur, Region V',
                700 + ($hash % 200)
            );
            $residingAddress = sprintf(
                '%d Magsaysay Avenue, Concepcion Pequeña, Naga City, Camarines Sur, Region V',
                900 + ($hash % 200)
            );
            $group = (string) ($scholar->talent_group ?? 'marching-band');

            $scholar->forceFill([
                'gender' => $group === 'majorettes' ? 'Female' : ($hash % 2 === 0 ? 'Female' : 'Male'),
                'birthdate' => $birthdate,
                'age' => $age,
                'address' => $permanentAddress,
                'permanent_street' => preg_replace('/,.*$/', '', $permanentAddress),
                'permanent_barangay' => 'Triangulo',
                'permanent_city' => 'Naga City',
                'permanent_province' => 'Camarines Sur',
                'permanent_region' => 'Region V',
                'residing_address' => $residingAddress,
                'emergency_contact_name' => 'Contact ' . $surname,
                'emergency_contact_relationship' => $relationships[$hash % count($relationships)],
                'emergency_contact_mobile' => sprintf('09%09d', 600000000 + ($hash % 99999999)),
            ])->save();
            $updatedUsers++;

            $instrumentPool = $instrumentsByGroup[$group] ?? ['General Instrument'];
            $existingTrainee = Trainee::query()->where('user_id', $scholar->id)->first();
            $existingInstrument = $existingTrainee && filled($existingTrainee->instrument)
                ? (string) $existingTrainee->instrument
                : null;
            $instrument = ($existingInstrument && in_array($existingInstrument, $instrumentPool, true))
                ? $existingInstrument
                : $instrumentPool[$hash % count($instrumentPool)];
            $voice = $group === 'glee-club'
                ? (($existingTrainee && filled($existingTrainee->voice))
                    ? (string) $existingTrainee->voice
                    : $voicePool[$hash % count($voicePool)])
                : null;

            $trainee = Trainee::query()->updateOrCreate(
                ['user_id' => $scholar->id],
                [
                    'application_id' => null,
                    'status' => 'completed',
                    'current_status' => 'completed',
                    'completion_rate' => 100,
                    'instrument' => $instrument,
                    'voice' => $voice,
                    'total_expected_sessions' => 30,
                    'date_joined' => Carbon::now()->subYears(1)->toDateString(),
                ]
            );
            $upsertedTrainees++;

            $scholarshipPercent = ($hash % 2 === 0) ? 50 : 100;
            $rating = $scholarshipPercent === 100 ? 95 : 86;
            $adjectival = $scholarshipPercent === 100 ? 'Outstanding Talent Scholar' : 'Highly Commendable Talent Scholar';

            $evaluation = Evaluation::query()->updateOrCreate(
                [
                    'trainee_id' => $trainee->id,
                    'evaluation_type' => 'scholar_renewal',
                    'attempt_no' => 1,
                ],
                [
                    'evaluator_id' => $evaluator->id,
                    'rating' => $rating,
                    'recommendation' => 'continue',
                    'status' => 'submitted',
                    'semester' => '1st',
                    'academic_year' => '2026',
                    'adjectival_rating' => $adjectival,
                    'recommend_for_renewal' => true,
                    'scholarship_percentage' => $scholarshipPercent,
                    'evaluation_date' => Carbon::now()->toDateString(),
                    'chapter_number' => null,
                    'section_a' => [
                        'attendance' => 4,
                        'discipline' => $scholarshipPercent === 100 ? 4 : 3,
                    ],
                    'section_b' => [
                        'performance' => 4,
                        'teamwork' => $scholarshipPercent === 100 ? 4 : 3,
                    ],
                    'section_c' => [
                        'leadership' => 4,
                        'growth' => $scholarshipPercent === 100 ? 4 : 3,
                    ],
                    'notes' => 'Auto-generated scholar renewal evaluation.',
                    'strengths' => 'Consistent participation and strong commitment.',
                    'improvements' => 'Continue focused technical refinement.',
                ]
            );
            $upsertedEvaluations++;

            Scholarship::query()->updateOrCreate(
                [
                    'user_id' => $scholar->id,
                    'semester' => '1st Semester',
                    'year' => 2026,
                ],
                [
                    'evaluation_id' => $evaluation->id,
                    'gpa' => $scholarshipPercent === 100 ? 1.50 : 2.00,
                    'documents' => [],
                    'status' => 'approved',
                    'reviewed_at' => Carbon::now(),
                    'review_notes' => "Auto-approved at {$scholarshipPercent}% scholarship coverage.",
                ]
            );
            $upsertedScholarships++;
        }

        $this->command?->info(
            "Scholar enrichment complete. Users updated: {$updatedUsers}, trainees upserted: {$upsertedTrainees}, evaluations upserted: {$upsertedEvaluations}, scholarships upserted: {$upsertedScholarships}"
        );
    }

    private function resolveAge(string $yearLevel, int $hash): int
    {
        $level = strtolower(trim($yearLevel));

        if ($level === 'grade 11') {
            return 16;
        }

        if ($level === 'grade 12') {
            return 17;
        }

        if (str_contains($level, '1st')) {
            return 18;
        }

        if (str_contains($level, '2nd')) {
            return 19;
        }

        if (str_contains($level, '3rd')) {
            return 20;
        }

        if (str_contains($level, '4th')) {
            return 21;
        }

        return 18 + ($hash % 4);
    }
}
