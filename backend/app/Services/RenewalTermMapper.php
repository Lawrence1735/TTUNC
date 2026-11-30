<?php

declare(strict_types=1);

namespace App\Services;

use InvalidArgumentException;

/**
 * Maps a scholar renewal's evaluation term (the semester whose grades and attendance are checked)
 * to the incoming term its approved scholarship covers. Only 1st and 2nd semesters renew.
 */
final class RenewalTermMapper
{
    /**
     * @return array{semester: string, year: int}
     */
    public static function incomingFor(string $evaluationSemester, int $evaluationYear): array
    {
        return match ($evaluationSemester) {
            '1st' => ['semester' => '2nd', 'year' => $evaluationYear + 1],
            '2nd' => ['semester' => '1st', 'year' => $evaluationYear],
            default => throw new InvalidArgumentException("Renewal evaluation terms must be 1st or 2nd semester, not {$evaluationSemester}."),
        };
    }

    /**
     * Summer is optional: only scholars who take Summer classes need it, and it is evaluated from 2nd semester.
     *
     * @return array{semester: string, year: int}
     */
    public static function evaluationFor(string $incomingSemester, int $incomingYear): array
    {
        return match (strtolower($incomingSemester)) {
            '2nd' => ['semester' => '1st', 'year' => $incomingYear - 1],
            '1st' => ['semester' => '2nd', 'year' => $incomingYear],
            'summer' => ['semester' => '2nd', 'year' => $incomingYear],
            default => throw new InvalidArgumentException("Renewal terms must be 1st, 2nd or Summer, not {$incomingSemester}."),
        };
    }
}
