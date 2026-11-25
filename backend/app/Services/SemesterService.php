<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\AcademicTerm;
use Carbon\Carbon;

/**
 * SemesterService - Flexible semester management
 * 
 * Handles all semester-related logic without hardcoding dates.
 * Automatically detects current semester or allows manual specification.
 */
final class SemesterService
{
    /**
     * Get the current semester.
     * The term marked is_current in academic_terms wins; the month-based detection is used only when none is set.
     *
     * @return array{name: string, key: string, year: int, academic_year: string, months: int[], renewal_deadline_days: int}
     */
    public static function getCurrentSemester(): array
    {
        $currentTerm = AcademicTerm::query()->where('is_current', true)->first();
        if ($currentTerm !== null) {
            $described = self::describeTerm((string) $currentTerm->semester, (int) $currentTerm->year);
            if ($described !== null) {
                return $described;
            }
        }

        $config = config('semesters.semesters', []);
        $currentMonth = (int) now()->format('m');
        $currentYear = (int) now()->format('Y');
        
        foreach ($config as $key => $semester) {
            if (\in_array($currentMonth, $semester['months'] ?? [], true)) {
                $academicYear = self::getAcademicYear($currentMonth, $currentYear);
                
                return [
                    'name' => $semester['name'] ?? "Semester {$key}",
                    'key' => $key,
                    'year' => $currentYear,
                    'academic_year' => $academicYear,
                    'months' => $semester['months'] ?? [],
                    'renewal_deadline_days' => $semester['renewal_deadline_days'] ?? 90,
                ];
            }
        }

        // Fallback if current month not in any semester
        return [
            'name' => 'Unknown Semester',
            'key' => 'unknown',
            'year' => $currentYear,
            'academic_year' => self::getAcademicYear($currentMonth, $currentYear),
            'months' => [$currentMonth],
            'renewal_deadline_days' => 90,
        ];
    }

    /**
     * Describe a semester key and year using the configured rules (name, months, deadline).
     */
    public static function describeTerm(string $key, int $year): ?array
    {
        $config = config('semesters.semesters', []);
        if (!isset($config[$key])) {
            return null;
        }

        $semester = $config[$key];
        $firstMonth = $semester['months'][0] ?? 1;

        return [
            'name' => $semester['name'] ?? "Semester {$key}",
            'key' => $key,
            'year' => $year,
            'academic_year' => self::getAcademicYear($firstMonth, $year),
            'months' => $semester['months'] ?? [],
            'renewal_deadline_days' => $semester['renewal_deadline_days'] ?? 90,
        ];
    }

    /**
     * Get semester by name/key
     */
    public static function getSemesterByKey(string $key): ?array
    {
        $currentYear = (int) now()->format('Y');

        return self::describeTerm($key, $currentYear);
    }

    /**
     * Get all configured semesters
     */
    public static function getAllSemesters(): array
    {
        $config = config('semesters.semesters', []);
        $semesters = [];

        foreach ($config as $key => $semester) {
            $semesters[] = self::getSemesterByKey($key);
        }

        return array_filter($semesters);
    }

    /**
     * Calculate renewal deadline for a given date or current date
     * Returns the cutoff date by which renewal evaluation must be submitted
     */
    public static function getRenewalDeadline(?Carbon $date = null): Carbon
    {
        $date = $date ?? now();
        $semester = self::getCurrentSemester();
        $deadlineDays = (int) ($semester['renewal_deadline_days'] ?? 90);
        
        // Start of semester (first month, day 1)
        $firstMonth = $semester['months'][0] ?? $date->month;
        $startOfSemester = now()->setMonth((int) $firstMonth)->setDay(1)->setTime(0, 0, 0);
        
        // Add deadline days
        return $startOfSemester->addDays($deadlineDays - 1)->endOfDay();
    }

    /**
     * Check if a renewal can still be submitted (before deadline)
     */
    public static function isWithinRenewalWindow(?Carbon $date = null): bool
    {
        $date = $date ?? now();
        $deadline = self::getRenewalDeadline($date);
        
        return $date->lessThanOrEqualTo($deadline);
    }

    /**
     * Get days remaining until renewal deadline
     */
    public static function getDaysUntilRenewalDeadline(?Carbon $date = null): int
    {
        $date = $date ?? now();
        $deadline = self::getRenewalDeadline($date);
        
        if ($date->greaterThan($deadline)) {
            return 0; // Deadline passed
        }

        return (int) $date->diffInDays($deadline, false);
    }

    /**
     * Get academic year based on month and year
     * Example: August 2025 → "2025-2026"
     */
    private static function getAcademicYear(int $month, int $year): string
    {
        // If month is in first half of academic year (typically Aug-Dec)
        $config = config('semesters.semesters', []);
        $firstSemesterMonths = $config['1st']['months'] ?? [8, 9, 10, 11, 12];

        if (\in_array($month, $firstSemesterMonths, true)) {
            // August-December of current year, so it's start of academic year
            return "{$year}-" . ($year + 1);
        }

        // January-May of current year, so it's part of previous academic year
        return ($year - 1) . "-{$year}";
    }

    /**
     * Get semester for a specific date (not necessarily today)
     */
    public static function getSemesterForDate(Carbon $date): array
    {
        $config = config('semesters.semesters', []);
        $month = (int) $date->format('m');
        $year = (int) $date->format('Y');

        foreach ($config as $key => $semester) {
            if (\in_array($month, $semester['months'] ?? [], true)) {
                return [
                    'name' => $semester['name'] ?? "Semester {$key}",
                    'key' => $key,
                    'academic_year' => self::getAcademicYear($month, $year),
                    'months' => $semester['months'] ?? [],
                    'renewal_deadline_days' => $semester['renewal_deadline_days'] ?? 90,
                ];
            }
        }

        return [];
    }
}
