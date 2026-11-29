<?php

declare(strict_types=1);

namespace App\Support;

/**
 * Single source of truth for user role slugs. Keep in sync with src/app/constants/roles.ts.
 */
final class Roles
{
    public const SSFGO = 'ssfgo';
    public const CULTURAL_ARTS_HEAD = 'cultural_arts_head';
    public const DIRECTOR = 'director';
    public const SCHOLAR = 'scholar';
    public const TRAINEE = 'trainee';

    /** Director of every talent group; not bound to a single talent_group. */
    public const EVALUATOR = 'evaluator';

    /** Legacy member role still accepted when creating accounts. */
    public const STUDENT = 'student';

    /** The active roles. */
    public const OFFICIAL = [
        self::SSFGO,
        self::CULTURAL_ARTS_HEAD,
        self::DIRECTOR,
        self::EVALUATOR,
        self::SCHOLAR,
        self::TRAINEE,
    ];

    /** Roles that act as a director. Route middleware and notifications expand `director` to these. */
    public const DIRECTOR_LEVEL = [self::DIRECTOR, self::EVALUATOR];

    /** Roles that share admin-level permissions. */
    public const ADMIN_LIKE = [self::SSFGO, self::CULTURAL_ARTS_HEAD];

    /** Comma-separated values for Laravel `in:` validation rules. */
    public static function assignableRule(): string
    {
        return 'in:' . implode(',', [
            self::SCHOLAR,
            self::STUDENT,
            self::TRAINEE,
            self::DIRECTOR,
            self::EVALUATOR,
            self::SSFGO,
            self::CULTURAL_ARTS_HEAD,
        ]);
    }
}
