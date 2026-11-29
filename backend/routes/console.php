<?php

use App\Http\Controllers\Api\EngagementController;
use App\Http\Controllers\Api\ScholarshipContractController;
use App\Models\Document;
use App\Models\Engagement;
use App\Models\EngagementExcuse;
use App\Models\Scholarship;
use App\Models\ScholarshipContract;
use App\Models\Trainee;
use App\Models\User;
use App\Services\AccountDeactivationService;
use App\Services\NotificationService;
use App\Services\UserTalentGroupResolver;
use Carbon\Carbon;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('private-files:secure', function (): int {
    $publicDisk = Storage::disk('public');
    $privateDisk = Storage::disk('private');
    $failures = 0;
    $migrated = 0;
    $console = $this;
    $secureFile = function (string $kind, int $id, string $path) use ($publicDisk, $privateDisk, &$failures, &$migrated, $console): void {
        if ($path === '' || str_contains($path, '\\') || str_starts_with($path, '/') || in_array('..', explode('/', $path), true)) {
            $console->error("{$kind} {$id} has an unsafe file path.");
            $failures++;

            return;
        }

        if (! $publicDisk->exists($path)) {
            if ($privateDisk->exists($path)) {
                return;
            }

            $console->error("{$kind} {$id} is missing from both storage disks.");
            $failures++;

            return;
        }

        $source = $publicDisk->readStream($path);
        if (! is_resource($source)) {
            $console->error("Unable to read {$kind} {$id} from public storage.");
            $failures++;

            return;
        }

        $sourceHash = hash_init('sha256');
        hash_update_stream($sourceHash, $source);
        $expectedHash = hash_final($sourceHash);
        rewind($source);

        if ($privateDisk->exists($path)) {
            $existingCopy = $privateDisk->readStream($path);
            if (! is_resource($existingCopy)) {
                fclose($source);
                $console->error("Unable to inspect existing private copy of {$kind} {$id}.");
                $failures++;

                return;
            }

            $existingHash = hash_init('sha256');
            hash_update_stream($existingHash, $existingCopy);
            fclose($existingCopy);

            if (! hash_equals($expectedHash, hash_final($existingHash))) {
                fclose($source);
                $console->error("Existing private copy conflicts with public {$kind} {$id}; public file was preserved.");
                $failures++;

                return;
            }

            fclose($source);
            if (! $publicDisk->delete($path)) {
                $console->error("Unable to remove verified public copy of {$kind} {$id}.");
                $failures++;

                return;
            }

            $migrated++;

            return;
        }

        try {
            $written = $privateDisk->writeStream($path, $source);
        } finally {
            fclose($source);
        }

        if (! $written) {
            $console->error("Unable to write {$kind} {$id} to private storage.");
            $failures++;

            return;
        }

        $privateCopy = $privateDisk->readStream($path);
        if (! is_resource($privateCopy)) {
            $console->error("Unable to verify private copy of {$kind} {$id}.");
            $failures++;

            return;
        }

        $privateHash = hash_init('sha256');
        hash_update_stream($privateHash, $privateCopy);
        fclose($privateCopy);

        if (! hash_equals($expectedHash, hash_final($privateHash))) {
            $console->error("Private copy verification failed for {$kind} {$id}.");
            $failures++;

            return;
        }

        if (! $publicDisk->delete($path)) {
            $console->error("Unable to remove public copy of {$kind} {$id}.");
            $failures++;

            return;
        }

        $migrated++;
    };

    if (Schema::hasTable('documents')) {
        Document::query()
            ->whereNotNull('file_path')
            ->select(['id', 'file_path'])
            ->chunkById(100, function ($documents) use ($secureFile): void {
                foreach ($documents as $document) {
                    $secureFile('Document', (int) $document->id, (string) $document->file_path);
                }
            });
    }

    if (Schema::hasTable('engagement_excuses')) {
        EngagementExcuse::query()
            ->whereNotNull('attachment_path')
            ->select(['id', 'attachment_path'])
            ->chunkById(100, function ($excuses) use ($secureFile): void {
                foreach ($excuses as $excuse) {
                    $secureFile('Excuse attachment', (int) $excuse->id, (string) $excuse->attachment_path);
                }
            });
    }

    if (Schema::hasTable('engagements') && Schema::hasColumn('engagements', 'attachments')) {
            Engagement::query()
                ->whereNotNull('attachments')
                ->select(['id', 'attachments'])
                ->chunkById(100, function ($engagements) use ($secureFile, $console, &$failures): void {
                    foreach ($engagements as $engagement) {
                        foreach (is_array($engagement->attachments) ? $engagement->attachments : [] as $attachment) {
                            $rawPath = is_string($attachment)
                                ? trim($attachment)
                                : (is_array($attachment) ? trim((string) ($attachment['path'] ?? $attachment['file_path'] ?? $attachment['url'] ?? '')) : '');
                            if ($rawPath === '') {
                                continue;
                            }

                            $parsedPath = parse_url($rawPath, PHP_URL_PATH);
                            $path = ltrim(is_string($parsedPath) ? $parsedPath : $rawPath, '/');
                            if (str_starts_with($path, 'storage/')) {
                                $path = substr($path, strlen('storage/'));
                            }
                            if (! str_contains($path, '/')) {
                                continue;
                            }
                            if (! str_starts_with($path, 'engagements/attachments/')) {
                                $console->error("Engagement {$engagement->id} has an unexpected attachment path.");
                                $failures++;

                                continue;
                            }

                            $secureFile('Engagement attachment', (int) $engagement->id, $path);
                        }
                    }
                });
    }

    foreach ($publicDisk->allFiles('documents') as $index => $path) {
        $secureFile('Unlinked document file', $index + 1, $path);
    }

    foreach ($publicDisk->allFiles('excuses') as $index => $path) {
        $secureFile('Unlinked excuse file', $index + 1, $path);
    }

    foreach ($publicDisk->allFiles('engagements/attachments') as $index => $path) {
        $secureFile('Unlinked engagement attachment', $index + 1, $path);
    }

    foreach ($publicDisk->allFiles('renewals') as $index => $path) {
        $secureFile('Legacy renewal file', $index + 1, $path);
    }

    if ($failures > 0) {
        $this->fail("Secured {$migrated} file(s) with {$failures} failure(s).");
    }

    $this->info("Secured {$migrated} file(s).");

    return self::SUCCESS;
})->purpose('Move sensitive document, engagement, excuse, and renewal files to private storage');

Artisan::command('scholarship:remind-unsigned-contracts', function (): int {
    $notifications = app(NotificationService::class);
    $reminded = 0;
    $cutoff = Carbon::now()->subHours(12);

    ScholarshipContract::query()
        ->where('status', ScholarshipContract::STATUS_EVALUATED)
        ->whereNull('signature_path')
        ->where('evaluated_at', '<=', $cutoff)
        ->where(function ($query) use ($cutoff): void {
            $query->whereNull('last_reminded_at')->orWhere('last_reminded_at', '<=', $cutoff);
        })
        ->chunkById(100, function ($contracts) use ($notifications, &$reminded): void {
            foreach ($contracts as $contract) {
                $notifications->notifyUser(
                    (int) $contract->user_id,
                    'Scholarship form awaiting your signature',
                    'Please sign your evaluated scholarship form. It cannot move forward until you sign.',
                    'request',
                    (string) $contract->id,
                    '/dashboard?view=scholarship',
                );
                $contract->forceFill(['last_reminded_at' => Carbon::now()])->save();
                $reminded++;
            }
        });

    $this->info("Sent {$reminded} signature reminder(s).");

    return self::SUCCESS;
})->purpose('Remind scholars to sign evaluated scholarship forms every 12 hours');

Schedule::command('scholarship:remind-unsigned-contracts')->hourly();

Artisan::command('scholarship:remind-renewal-requirements', function (): int {
    if (! Schema::hasColumn('trainees', 'renewal_evaluation_scheduled_at')) {
        $this->info('Renewal schedule column not present. Nothing to remind.');

        return self::SUCCESS;
    }

    $notifications = app(NotificationService::class);
    $now = Carbon::now();
    $reminded = 0;

    // Reminder window: evaluation scheduled within the next 24 hours.
    $trainees = Trainee::query()
        ->join('users', 'users.id', '=', 'trainees.user_id')
        ->where('users.role', 'scholar')
        ->where('trainees.renewal_evaluation_scheduled_at', '>', $now)
        ->where('trainees.renewal_evaluation_scheduled_at', '<=', $now->copy()->addDay())
        ->select([
            'trainees.id',
            'trainees.user_id',
            'trainees.renewal_evaluation_scheduled_at',
            'users.name',
            'users.talent_group',
        ])
        ->get();

    foreach ($trainees as $trainee) {
        $userId = (int) $trainee->user_id;
        $scheduledAt = Carbon::parse((string) $trainee->renewal_evaluation_scheduled_at);

        $hasSubmittedRequirements = Scholarship::query()
            ->where('user_id', $userId)
            ->where('created_at', '<', $scheduledAt)
            ->exists();

        if ($hasSubmittedRequirements) {
            continue;
        }

        $scheduleLabel = $scheduledAt->format('M d, Y h:i A');

        $notifications->notifyUserIdsDedupedRecent(
            [$userId],
            'Renewal requirements reminder',
            'Please submit your renewal requirements before your evaluation schedule on ' . $scheduleLabel . '.',
            'request',
            (string) $trainee->id,
            '/dashboard?view=scholarship&section=renewal',
            720,
        );

        $directorIds = User::query()
            ->where('role', 'director')
            ->forTalentGroup((string) ($trainee->talent_group ?? ''))
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();

        if ($directorIds !== []) {
            $notifications->notifyUserIdsDedupedRecent(
                $directorIds,
                'Scholar missing renewal requirements',
                (string) $trainee->name . ' has not submitted renewal requirements. Evaluation schedule: ' . $scheduleLabel . '.',
                'request',
                (string) $trainee->id,
                '/dashboard?view=director&section=member-profile',
                720,
            );
        }

        $reminded++;
    }

    $this->info("Sent {$reminded} renewal requirement reminder(s).");

    return self::SUCCESS;
})->purpose('Remind scholars with an evaluation scheduled within 24 hours to submit renewal requirements');

Schedule::command('scholarship:remind-renewal-requirements')->hourly();

Artisan::command('accounts:deactivate-failed', function (): int {
    $count = app(AccountDeactivationService::class)->deactivateDue();

    $this->info("Deactivated {$count} account(s) after the evaluation grace period.");

    return self::SUCCESS;
})->purpose('Deactivate failed scholar and trainee accounts whose 7-day grace period has passed');

Schedule::command('accounts:deactivate-failed')->hourly();

Artisan::command('engagements:expire-pending', function (): int {
    app(EngagementController::class)->expirePastPendingItems();

    $this->info('Expired past-due engagement requests and excuses.');

    return self::SUCCESS;
})->purpose('Reject engagement requests and excuses whose date has passed without a decision');

Schedule::command('engagements:expire-pending')->hourly();

Artisan::command('scholarship:mark-ready-contracts', function (): int {
    $marked = app(ScholarshipContractController::class)->markReadyContracts();

    $this->info("Marked {$marked} scholarship contract(s) ready for evaluation.");

    return self::SUCCESS;
})->purpose('Persist ready-for-evaluation status for scholarship contracts whose grades and attendance are final');

Schedule::command('scholarship:mark-ready-contracts')->hourly();

Artisan::command('users:backfill-talent-groups', function (): int {
    $updated = app(UserTalentGroupResolver::class)->backfill();

    $this->info("Backfilled talent group for {$updated} user(s).");

    return self::SUCCESS;
})->purpose('One-time backfill that persists resolved talent groups for legacy users (not scheduled)');
