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

    /** Legacy member role still accepted when creating accounts. */
    public const STUDENT = 'student';

    /** The five active roles. */
    public const OFFICIAL = [
        self::SSFGO,
        self::CULTURAL_ARTS_HEAD,
        self::DIRECTOR,
        self::SCHOLAR,
        self::TRAINEE,
    ];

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
            self::SSFGO,
            self::CULTURAL_ARTS_HEAD,
        ]);
    }
}
