<?php

/**
 * Semester Configuration
 * 
 * Define the academic semesters for the institution.
 * Allows flexible semester scheduling without code changes.
 * 
 * Format: 'semester_key' => [
 *   'name' => 'Semester Name',
 *   'months' => [month numbers 1-12],
 *   'renewal_deadline_days' => days from semester start to submit renewal
 * ]
 */

return [
    'semesters' => [
        '1st' => [
            'name' => '1st Semester',
            'months' => [8, 9, 10, 11, 12], // August - December
            'renewal_deadline_days' => 90,   // 90 days from Aug 1 to submit renewal
        ],
        '2nd' => [
            'name' => '2nd Semester',
            'months' => [1, 2, 3, 4, 5],    // January - May
            'renewal_deadline_days' => 90,   // 90 days from Jan 1 to submit renewal
        ],
        'summer' => [
            'name' => 'Summer Semester',
            'months' => [6, 7],              // June - July
            'renewal_deadline_days' => 60,   // 60 days from Jun 1 to submit renewal (optional)
        ],
    ],

    /**
     * Academic Year Configuration
     * Set the current academic year (used when month is ambiguous)
     * Example: '2025-2026' means SY 2025 to 2026
     */
    'current_academic_year' => env('ACADEMIC_YEAR', '2025-2026'),

    /**
     * Auto-detect semester by current month
     * If enabled, getCurrentSemester() will automatically detect based on today's date
     */
    'auto_detect_semester' => true,
];
