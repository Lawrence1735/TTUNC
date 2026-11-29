<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Trainee;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\Schema;

/**
 * Schedules a failed scholar's or trainee's account to go inactive after a grace period.
 */
final class AccountDeactivationService
{
    public const GRACE_DAYS = 7;

    public function schedule(User $user): void
    {
        if (! $this->supported() || $user->deactivation_due_at !== null) {
            return;
        }

        $user->forceFill(['deactivation_due_at' => Carbon::now()->addDays(self::GRACE_DAYS)])->save();
    }

    public function cancel(User $user): void
    {
        if (! $this->supported() || $user->deactivation_due_at === null) {
            return;
        }

        $user->forceFill(['deactivation_due_at' => null])->save();
    }

    /** @return int Number of accounts deactivated. */
    public function deactivateDue(): int
    {
        if (! $this->supported()) {
            return 0;
        }

        $count = 0;
        User::query()
            ->whereNotNull('deactivation_due_at')
            ->where('deactivation_due_at', '<=', Carbon::now())
            ->chunkById(100, function ($users) use (&$count): void {
                foreach ($users as $user) {
                    if ((string) $user->role === 'scholar') {
                        if ((string) $user->member_status !== 'graduated') {
                            $user->forceFill(['member_status' => 'inactive']);
                        }
                    } else {
                        Trainee::query()
                            ->where('user_id', $user->id)
                            ->update(['current_status' => 'inactive']);
                    }

                    $user->forceFill(['deactivation_due_at' => null])->save();
                    $count++;
                }
            });

        return $count;
    }

    private function supported(): bool
    {
        return Schema::hasColumn('users', 'deactivation_due_at');
    }
}
