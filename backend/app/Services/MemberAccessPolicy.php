<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Trainee;
use App\Models\User;
use Illuminate\Support\Facades\Schema;

final class MemberAccessPolicy
{
    public function statusFor(User $user): string
    {
        if ((string) $user->role === 'scholar') {
            $status = Schema::hasColumn('users', 'member_status')
                ? (string) ($user->getAttribute('member_status') ?? '')
                : '';

            return $this->normalize($status) ?: 'active';
        }

        if (in_array((string) $user->role, ['student', 'trainee'], true)) {
            if (! Schema::hasTable('trainees')) {
                return 'active';
            }

            $statusColumn = Schema::hasColumn('trainees', 'current_status')
                ? 'current_status'
                : (Schema::hasColumn('trainees', 'status') ? 'status' : null);
            if ($statusColumn !== null) {
                $status = Trainee::withTrashed()
                    ->where('user_id', $user->id)
                    ->orderByDesc('id')
                    ->value($statusColumn);

                return $this->normalize((string) ($status ?? '')) ?: 'active';
            }
        }

        return 'active';
    }

    public function blockedMessage(User $user): ?string
    {
        if (Schema::hasColumn('users', 'is_active') && $user->getAttribute('is_active') === false) {
            return 'This account has been turned over and sign-in is disabled. Contact Admin if you think this is an error.';
        }

        $status = $this->statusFor($user);

        if ((string) $user->role === 'scholar') {
            if (in_array($status, ['inactive', 'dropped'], true)) {
                return 'Your scholar account is inactive and sign-in is disabled. Contact your Director or Admin.';
            }

            if ($status === 'graduated') {
                return 'Your scholar account is marked graduated and sign-in is disabled. Contact Admin if you think this is an error.';
            }

            return null;
        }

        if (
            in_array((string) $user->role, ['student', 'trainee'], true)
            && in_array($status, ['inactive', 'dropped'], true)
        ) {
            return 'Your trainee account is ' . $status . ' and sign-in is disabled. Contact your Director or Admin.';
        }

        return null;
    }

    private function normalize(string $status): string
    {
        return strtolower(trim($status));
    }
}
