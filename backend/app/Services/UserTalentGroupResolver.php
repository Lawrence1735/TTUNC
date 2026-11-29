<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Application;
use App\Models\Evaluation;
use App\Models\User;
use Illuminate\Support\Facades\Schema;

/**
 * Derives a member's talent group from their stored records. Read paths call resolve() and never persist;
 * backfill() is the only place that writes the result back to users.talent_group.
 */
final class UserTalentGroupResolver
{
    public function resolve(User $user, ?Application $latestApplication = null): ?string
    {
        $existing = $this->normalize((string) ($user->talent_group ?? ''));
        if ($existing !== null) {
            return $existing;
        }

        $candidate = $this->normalize((string) ($latestApplication?->talent_group ?? ''))
            ?? $this->normalize((string) ($user->trainee?->application?->talent_group ?? ''));

        if ($candidate === null) {
            $latestEvaluation = Evaluation::query()
                ->whereHas('trainee', fn ($query) => $query->where('user_id', (int) $user->id))
                ->with(['trainee.application:id,talent_group,talent_group_id'])
                ->orderByDesc('evaluation_date')
                ->orderByDesc('id')
                ->first(['id', 'trainee_id', 'evaluation_date']);

            $candidate = $this->normalize((string) ($latestEvaluation?->trainee?->application?->talent_group ?? ''));
        }

        return $candidate;
    }

    /**
     * Persists the resolved group for legacy users that have none stored. Returns the number of users updated.
     */
    public function backfill(): int
    {
        $applicationSortColumn = Schema::hasColumn('applications', 'applied_at') ? 'applied_at' : 'created_at';
        $updated = 0;

        User::query()
            ->whereNull('talent_group')
            ->with('applications')
            ->chunkById(200, function ($users) use (&$updated, $applicationSortColumn): void {
                foreach ($users as $user) {
                    $latestApplication = $user->applications
                        ->sortByDesc(fn ($app) => (string) ($app->{$applicationSortColumn} ?? ''))
                        ->first();

                    $candidate = $this->resolve($user, $latestApplication);
                    if ($candidate === null) {
                        continue;
                    }

                    $user->talent_group = $candidate;
                    $user->save();
                    $updated++;
                }
            });

        return $updated;
    }

    private function normalize(string $value): ?string
    {
        $raw = strtolower(trim($value));
        if ($raw === '') {
            return null;
        }

        $normalized = str_replace(['_', ' '], '-', $raw);

        return match ($normalized) {
            'marchingband', 'marching-band', 'band' => 'marching-band',
            'gleeclub', 'glee-club', 'glee' => 'glee-club',
            'danceclub', 'dance-club', 'dance' => 'dance-club',
            'majorette', 'majorettes' => 'majorettes',
            default => $normalized,
        };
    }
}
