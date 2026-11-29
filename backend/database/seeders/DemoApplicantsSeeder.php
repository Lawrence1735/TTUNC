<?php

namespace Database\Seeders;

use App\Models\Application;
use Illuminate\Database\Seeder;

class DemoApplicantsSeeder extends Seeder
{
    public function run(): void
    {
        $groups = [
            'marching-band',
            'glee-club',
            'dance-club',
            'majorettes',
        ];

        $nameBank = [
            'Alex Rivera',
            'Jordan Cruz',
            'Taylor Santos',
            'Morgan Reyes',
            'Casey Flores',
            'Avery Mendoza',
            'Riley Bautista',
            'Dylan Garcia',
            'Skyler Villanueva',
            'Quinn Ramos',
            'Blake Torres',
            'Cameron Aquino',
        ];

        $guardianFirstNames = [
            'Maria',
            'Jose',
            'Lorna',
            'Rogelio',
            'Anita',
            'Ramon',
            'Cecilia',
            'Eduardo',
            'Rosalie',
            'Fernando',
            'Nerissa',
            'Antonio',
        ];

        $departments = [
            'College of Engineering and Architecture (CEA)',
            'School of Business and Accountancy (SBA)',
            'School of Computer and Information Sciences (SCIS)',
            'School of Teacher Education (STEd)',
            'School of Social and Natural Sciences (SSNS)',
            'College of Criminal Justice Education (CCJE)',
            'Senior High School (SHS)',
        ];

        $collegeCourses = [
            'Bachelor of Science in Architecture (BSA)',
            'Bachelor of Science in Civil Engineering (BSCE)',
            'Bachelor of Science in Computer Engineering (BSCpE)',
            'Bachelor of Science in Electrical Engineering (BSEE)',
            'Bachelor of Science in Electronics Engineering (BSECE)',
            'Bachelor of Science in Mechanical Engineering (BSME)',
            'Bachelor of Science in Accountancy (BSA)',
            'Bachelor of Science in Management Accounting (BSMA)',
            'Bachelor of Science in Business Administration - Human Resource Management (BSBA-HRM)',
            'Bachelor of Science in Business Administration - Marketing Management (BSBA-MM)',
            'Bachelor of Science in Business Administration - Financial Management (BSBA-FM)',
            'Bachelor of Science in Business Administration - Operations Management (BSBA-OM)',
            'Bachelor of Science in Hospitality Management (BSHM)',
            'Bachelor of Science in Tourism Management (BSTM)',
            'Bachelor of Science in Computer Science (BSCS)',
            'Bachelor of Science in Information Technology (BSIT)',
            'Bachelor of Library and Information Science (BLIS)',
            'Associate in Computer Technology (ACT)',
            'Bachelor of Elementary Education (BEEd)',
            'Bachelor of Early Childhood Education (BECEd)',
            'Bachelor of Special Needs Education - Visual Impairment (BSNEd-VI)',
            'Bachelor of Special Needs Education - Hearing Impairment (BSNEd-HI)',
            'Bachelor of Special Needs Education - Cognitive Impairment (BSNEd-CI)',
            'Bachelor of Secondary Education - English (BSEd-English)',
            'Bachelor of Secondary Education - Filipino (BSEd-Filipino)',
            'Bachelor of Secondary Education - Mathematics (BSEd-Mathematics)',
            'Bachelor of Secondary Education - Science (BSEd-Science)',
            'Bachelor of Secondary Education - Social Studies (BSEd-Social Studies)',
            'Bachelor of Physical Education (BPEd)',
            'Bachelor of Arts in Political Science (BAPS)',
            'Bachelor of Arts in Psychology (BAPsy)',
            'Bachelor of Science in Biology (BSBio)',
            'Bachelor of Science in Nursing (BSN)',
            'Caregiving NC II',
            'Bachelor of Science in Criminology (BSCrim)',
        ];

        $shsStrands = [
            'Academic Track - STEM Engineering',
            'Academic Track - STEM Sciences',
            'Academic Track - ABM (Accountancy, Business, and Management)',
            'Academic Track - HUMSS (Humanities and Social Sciences)',
            'Academic Track - GAS (General Academic Strand)',
            'TVL Track - ICT Strand (Information and Communications Technology)',
            'TVL Track - HE Strand (Home Economics)',
        ];

        $collegeDepartments = array_values(array_filter(
            $departments,
            static fn (string $dept): bool => $dept !== 'Senior High School (SHS)'
        ));

        $barangays = [
            'Concepcion Pequeña',
            'Concepcion Grande',
            'Triangulo',
            'Carolina',
            'Pacol',
            'Del Rosario',
            'San Felipe',
            'Mabolo',
            'Abella',
            'Bagumbayan Norte',
        ];

        $created = 0;
        $updated = 0;

        foreach ($groups as $groupIndex => $group) {
            for ($i = 1; $i <= 10; $i++) {
                $name = $nameBank[($groupIndex + $i) % count($nameBank)];
                $email = sprintf('applicant.%s.%02d@unc.edu.ph', str_replace('-', '', $group), $i);
                $status = $i <= 6
                    ? 'pending'
                    : ($i <= 8 ? 'interview_scheduled' : 'approved');
                $surnameParts = preg_split('/\s+/', trim($name)) ?: [];
                $surname = count($surnameParts) > 0 ? $surnameParts[count($surnameParts) - 1] : 'Applicant';
                $guardianFirst = $guardianFirstNames[($groupIndex * 10 + $i - 1) % count($guardianFirstNames)];
                $guardianName = $guardianFirst . ' ' . $surname;

                // Rule: SHS strands are used only for marching-band applicants.
                if ($group === 'marching-band') {
                    $yearLevel = $i <= 5 ? 'Grade 11' : 'Grade 12';
                    $course = $shsStrands[($i - 1) % count($shsStrands)];
                    $department = 'Senior High School (SHS)';
                    $age = $yearLevel === 'Grade 11' ? 16 : 17;
                } else {
                    $yearLevel = match (true) {
                        $i <= 3 => '1st Year',
                        $i <= 6 => '2nd Year',
                        $i <= 8 => '3rd Year',
                        default => '4th Year',
                    };
                    $course = $collegeCourses[($groupIndex * 10 + $i - 1) % count($collegeCourses)];
                    $department = $collegeDepartments[($groupIndex * 10 + $i - 1) % count($collegeDepartments)];
                    $age = match ($yearLevel) {
                        '1st Year' => 18,
                        '2nd Year' => 19,
                        '3rd Year' => 20,
                        default => 21,
                    };
                }

                $birthdate = now()->subYears($age)->subDays(($groupIndex * 12) + $i)->toDateString();

                $permStreetNo = 100 + (($groupIndex * 10) + $i);
                $resStreetNo = 500 + (($groupIndex * 10) + $i);
                $permBarangay = $barangays[($groupIndex + $i - 1) % count($barangays)];
                $resBarangay = $barangays[($groupIndex + $i + 2) % count($barangays)];
                $permanentAddress = "{$permStreetNo} Panganiban Drive, {$permBarangay}, Naga City, Camarines Sur, Region V";
                $residingAddress = "{$resStreetNo} Magsaysay Avenue, {$resBarangay}, Naga City, Camarines Sur, Region V";

                $payload = [
                    'user_id' => null,
                    'talent_group' => $group,
                    'status' => $status,
                    'applicant_name' => $name,
                    'applicant_email' => $email,
                    // Required format: XX- XXXXX
                    'applicant_student_id' => sprintf('%02d- %05d', 20 + $groupIndex, 10000 + (($groupIndex * 10) + $i)),
                    // PH mobile format: 09XXXXXXXXX
                    'applicant_phone' => sprintf('09%09d', 100000000 + (($groupIndex * 10) + $i)),
                    'applicant_year_level' => $yearLevel,
                    'applicant_course' => $course,
                    'applicant_department' => $department,
                    'applicant_gender' => $i % 2 === 0 ? 'Female' : 'Male',
                    'applicant_age' => (string) $age,
                    'applicant_birthdate' => $birthdate,
                    // Keep both structured and normalized forms aligned for backend consumers.
                    'applicant_address' => "Permanent: {$permanentAddress} | Residing: {$residingAddress}",
                    'residing_address' => $residingAddress,
                    'guardian_name' => $guardianName,
                    'guardian_phone' => sprintf('09%09d', 500000000 + (($groupIndex * 10) + $i)),
                    'guardian_relationship' => 'Parent',
                    'applied_at' => now()->subDays(($groupIndex * 3) + $i),
                ];

                $existing = Application::query()->where('applicant_email', $email)->first();

                if ($existing) {
                    $existing->fill($payload)->save();
                    $updated++;
                } else {
                    Application::query()->create($payload);
                    $created++;
                }
            }
        }

        $this->command?->info("Demo applicants prepared. Created: {$created}, Updated: {$updated}");
    }
}
