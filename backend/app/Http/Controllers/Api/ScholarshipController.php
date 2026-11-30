<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\ResolvesTalentGroup;
use App\Http\Controllers\Controller;
use App\Models\Document;
use App\Models\Scholarship;
use App\Models\ScholarshipContract;
use App\Models\Trainee;
use App\Models\User;
use App\Services\NotificationService;
use App\Services\ScholarshipFormSnapshot;
use App\Services\WorkflowTransitionService;
use App\Support\Roles;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ScholarshipController extends Controller
{
    use ResolvesTalentGroup;

    public function __construct(
        private NotificationService $notifications,
        private WorkflowTransitionService $workflowTransitions,
        private ScholarshipFormSnapshot $formSnapshot,
    ) {
    }

    /**
     * GET /api/v1/scholarship/benefits
     * Static benefit list — same for all scholars.
     */
    public function benefits(): JsonResponse
    {
        $benefits = [
            [
                'id'          => 'ben-1',
                'name'        => 'Monthly Stipend',
                'type'        => 'stipend',
                'amount'      => 1500,
                'description' => 'Monthly financial support for scholars',
                'frequency'   => 'monthly',
                'status'      => 'active',
            ],
            [
                'id'          => 'ben-2',
                'name'        => 'Uniform Allowance',
                'type'        => 'allowance',
                'amount'      => 3000,
                'description' => 'Annual allowance for uniform and accessories',
                'frequency'   => 'annual',
                'status'      => 'active',
            ],
            [
                'id'          => 'ben-3',
                'name'        => 'Tuition Discount',
                'type'        => 'discount',
                'amount'      => null,
                'description' => 'Partial tuition discount based on scholarship percentage',
                'frequency'   => 'semester',
                'status'      => 'active',
            ],
            [
                'id'          => 'ben-4',
                'name'        => 'Equipment Privilege',
                'type'        => 'privilege',
                'amount'      => null,
                'description' => 'Access to university instruments and equipment',
                'frequency'   => 'semester',
                'status'      => 'active',
            ],
        ];

        return response()->json(['data' => $benefits]);
    }

    /**
     * GET /api/v1/scholarship/promotions
     * Admin queue of scholarships created by trainee promotion, kept separate from renewals.
     */
    public function indexPromotions(Request $request): JsonResponse
    {
        $rows = Scholarship::query()
            ->with(['user.trainee.application', 'user.talentGroup', 'evaluation.trainee.user'])
            ->whereHas('evaluation', fn ($query) => $query->where('evaluation_type', 'trainee_final'))
            ->when($request->user()->isDirectorOrEvaluator(), fn ($query) => $query->whereHas(
                'user',
                fn ($userQuery) => $userQuery->forTalentGroup($this->directorTalentGroup($request->user()))
            ))
            ->orderByRaw("CASE WHEN status = 'pending' THEN 0 ELSE 1 END")
            ->orderByDesc('created_at')
            ->get();

        $contracts = $this->promotionContractsFor($rows);
        $rows->each(function (Scholarship $row) use ($contracts): void {
            $row->setAttribute('contract', $contracts->get($this->promotionContractKey($row->user_id, (string) $row->semester, (int) $row->year)));
        });

        return response()->json(['data' => $rows]);
    }

    /**
     * PATCH /api/v1/scholarship/promotions/{scholarship}/approve
     * Admin accepts a promoted scholar's scholarship; the scholar is notified.
     */
    public function approvePromotion(Request $request, Scholarship $scholarship): JsonResponse
    {
        $evaluation = $scholarship->evaluation;
        if ($evaluation === null || $evaluation->evaluation_type !== 'trainee_final') {
            return response()->json(['message' => 'This scholarship is not a promotion request.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($scholarship->status === 'approved') {
            return response()->json(['message' => 'This promotion scholarship is already approved.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $trainee = $evaluation->trainee;
        $user = $scholarship->user;
        if ($trainee === null || $user === null) {
            return response()->json(['message' => 'Promotion trainee or user record not found.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $contract = $this->promotionContractsFor(collect([$scholarship]))->get($this->promotionContractKey($scholarship->user_id, (string) $scholarship->semester, (int) $scholarship->year));
        if ($contract === null || $contract->status !== ScholarshipContract::STATUS_COMPLETED) {
            return response()->json(['message' => 'The promotion scholarship contract must be completed before it can be accepted.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        try {
            $this->workflowTransitions->acceptPromotion($scholarship);
        } catch (DomainException $exception) {
            return response()->json(['message' => $exception->getMessage()], Response::HTTP_CONFLICT);
        }

        $this->notifications->notifyUser(
            (int) $scholarship->user_id,
            'Scholarship approved',
            'Your promotion to scholar has been approved by the admin. Welcome, scholar.',
            'acceptance',
            (string) $scholarship->id,
            '/dashboard?view=scholarship',
        );

        return response()->json(['data' => $scholarship->fresh()]);
    }

    /**
     * GET /api/v1/scholarship/renewals
     * Current user's renewal submissions.
     */
    public function indexRenewals(Request $request): JsonResponse
    {
        $query = Scholarship::query()->with([
            'user.trainee.application',
            'evaluation.trainee.user',
            'evaluation.trainee.application',
        ]);

        if (in_array($request->user()->role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true)) {
            // Promotion scholarships have their own SSFGO queue (indexPromotions).
            $query->whereDoesntHave('evaluation', fn ($evaluationQuery) => $evaluationQuery->where('evaluation_type', 'trainee_final'));

            if ($request->user()->isDirectorOrEvaluator()) {
                // directorTalentGroup() returns null for evaluators, so they are not group-scoped.
                $talentGroup = $this->directorTalentGroup($request->user());
                $query->whereHas('user', function ($userQuery) use ($talentGroup): void {
                    $userQuery->forTalentGroup($talentGroup);
                });
            }

            if ($request->filled('user_id')) {
                $query->where('user_id', (int) $request->user_id);
            }
        } else {
            $query->where('user_id', $request->user()->id);
        }

        $rows = $query->orderByDesc('created_at')->get();

        $scheduleAtColumn = 'renewal_evaluation_scheduled_at';
        $scheduleVenueColumn = 'renewal_evaluation_venue';
        $hasScheduleColumns = Schema::hasColumn('trainees', $scheduleAtColumn)
            && Schema::hasColumn('trainees', $scheduleVenueColumn);

        $scheduleByUserId = collect();
        if ($hasScheduleColumns) {
            $userIds = $rows->pluck('user_id')->filter()->map(fn ($id) => (int) $id)->unique()->values();
            if ($userIds->isNotEmpty()) {
                $scheduleByUserId = Trainee::query()
                    ->select(['user_id', $scheduleAtColumn, $scheduleVenueColumn])
                    ->whereIn('user_id', $userIds)
                    ->get()
                    ->keyBy(fn (Trainee $trainee): int => (int) $trainee->user_id);
            }
        }

        $renewals = $rows->map(function (Scholarship $renewal) use ($scheduleByUserId, $scheduleAtColumn, $scheduleVenueColumn): array {
            $payload = $renewal->toArray();
            $payload['documents_resolved'] = $this->resolveRenewalDocuments($renewal);

            $resolvedTalentGroup = $this->resolveRenewalTalentGroup($renewal);
            if ($resolvedTalentGroup !== null) {
                $payload['talent_group'] = $resolvedTalentGroup;
                if (is_array($payload['user'] ?? null)) {
                    $payload['user']['talent_group'] = $resolvedTalentGroup;
                }
            }

            /** @var Trainee|null $schedule */
            $schedule = $scheduleByUserId->get((int) $renewal->user_id);
            $scheduledAt = $schedule?->{$scheduleAtColumn};
            $scheduledAtIso = $scheduledAt ? Carbon::parse((string) $scheduledAt)->toIso8601String() : null;

            $payload['evaluation_scheduled_at'] = $scheduledAtIso;
            $payload['evaluation_venue'] = $schedule?->{$scheduleVenueColumn};
            // Backward-compatible aliases used by the frontend.
            $payload['renewal_scheduled_at'] = $scheduledAtIso;
            $payload['renewal_venue'] = $schedule?->{$scheduleVenueColumn};

            return $payload;
        });

        return response()->json(['data' => $renewals->values()]);
    }

    /**
     * GET /api/v1/scholarship/renewals/{scholarship}/documents/{index}
     */
    public function downloadRenewalDocument(Request $request, Scholarship $scholarship, int $index): StreamedResponse
    {
        if (! $this->canAccessRenewal($request->user(), $scholarship)) {
            abort(403, 'Unauthorized.');
        }

        $documents = is_array($scholarship->documents) ? array_values($scholarship->documents) : [];
        if (! array_key_exists($index, $documents)) {
            abort(404, 'Renewal document not found.');
        }

        $entry = $documents[$index];
        $rawPath = is_string($entry)
            ? trim($entry)
            : (is_array($entry) ? trim((string) ($entry['path'] ?? $entry['file_path'] ?? $entry['url'] ?? $entry['file_url'] ?? '')) : '');

        if ($rawPath === '') {
            abort(404, 'Renewal document not found.');
        }

        $parsedPath = parse_url($rawPath, PHP_URL_PATH);
        $path = ltrim(is_string($parsedPath) ? $parsedPath : $rawPath, '/');
        if (str_starts_with($path, 'storage/')) {
            $path = substr($path, strlen('storage/'));
        }
        if (! str_contains($path, '/')) {
            $path = 'renewals/' . $path;
        }

        if (! str_starts_with($path, 'renewals/')
            || str_contains($path, '\\')
            || in_array('..', explode('/', $path), true)) {
            abort(404, 'Renewal document not found.');
        }

        $disk = Storage::disk('private');
        if (! $disk->exists($path)) {
            abort(404, 'Renewal document not found.');
        }

        $fileName = is_array($entry) ? trim((string) ($entry['name'] ?? $entry['file_name'] ?? '')) : '';

        return $disk->download($path, $fileName !== '' ? $fileName : basename($path));
    }

    private function resolveRenewalTalentGroup(Scholarship $renewal): ?string
    {
        $user = $renewal->user;

        $candidate = $this->normalizeTalentGroupSlug((string) ($user?->talent_group ?? ''))
            ?? $this->normalizeTalentGroupSlug((string) ($renewal->evaluation?->trainee?->user?->talent_group ?? ''))
            ?? $this->normalizeTalentGroupSlug((string) ($renewal->evaluation?->trainee?->application?->talent_group ?? ''))
            ?? $this->normalizeTalentGroupSlug((string) ($user?->trainee?->application?->talent_group ?? ''));

        if ($candidate === null) {
            return null;
        }

        return $candidate;
    }

    private function normalizeTalentGroupSlug(string $value): ?string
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

    /**
     * Resolve renewal document entries to usable URLs for preview/download.
     * Keeps compatibility for legacy filename-only records.
     *
     * @return array<int, array{name:string,url:?string,path:?string}>
     */
    private function resolveRenewalDocuments(Scholarship $renewal): array
    {
        $documents = is_array($renewal->documents) ? array_values($renewal->documents) : [];

        return array_values(array_map(function ($entry, int $index) use ($renewal): array {
            $raw = is_string($entry) ? trim($entry) : '';
            $entryPath = '';
            $entryName = '';
            $entryMime = null;
            $entrySize = null;

            if (is_array($entry)) {
                $entryPath = trim((string) ($entry['path'] ?? $entry['file_path'] ?? $entry['url'] ?? ''));
                $entryName = trim((string) ($entry['name'] ?? $entry['file_name'] ?? ''));
                $entryMime = isset($entry['mime']) ? (string) $entry['mime'] : null;
                $entrySize = isset($entry['size']) ? (int) $entry['size'] : null;
            }

            if ($raw === '' && $entryPath !== '') {
                $raw = $entryPath;
            }

            $name = $entryName !== ''
                ? $entryName
                : ($raw !== '' ? basename($raw) : 'Document');

            if ($raw === '') {
                return ['name' => $name, 'url' => null, 'path' => null, 'mime' => $entryMime, 'size' => $entrySize];
            }

            $rawPath = parse_url($raw, PHP_URL_PATH);
            $normalizedPath = ltrim(is_string($rawPath) ? $rawPath : $raw, '/');
            if (str_starts_with($normalizedPath, 'storage/')) {
                $normalizedPath = substr($normalizedPath, strlen('storage/'));
            }
            if (! str_contains($normalizedPath, '/') && $normalizedPath !== '') {
                $normalizedPath = 'renewals/' . $normalizedPath;
            }

            if (str_starts_with($normalizedPath, 'renewals/')
                && ! str_contains($normalizedPath, '\\')
                && ! in_array('..', explode('/', $normalizedPath), true)
                && (Storage::disk('public')->exists($normalizedPath) || Storage::disk('private')->exists($normalizedPath))) {
                return [
                    'name' => $name,
                    'url' => route('scholarship.renewals.document.download', [
                        'scholarship' => $renewal->id,
                        'index' => $index,
                    ]),
                    'path' => $normalizedPath,
                    'renewal_id' => (int) $renewal->id,
                    'document_index' => $index,
                    'mime' => $entryMime,
                    'size' => $entrySize,
                ];
            }

            // A document record is downloaded through its authenticated endpoint.
            $documentPath = ltrim($raw, '/');
            if (str_starts_with($documentPath, 'storage/')) {
                $documentPath = preg_replace('/^storage\//', '', $documentPath) ?: '';
            }

            if ($documentPath !== '') {
                $matchedByPath = Document::query()
                    ->where('user_id', $renewal->user_id)
                    ->where('file_path', $documentPath)
                    ->orderByDesc('created_at')
                    ->first();

                if ($matchedByPath) {
                    return [
                        'name' => $entryName !== '' ? $entryName : $name,
                        'url' => route('documents.download', ['document' => $matchedByPath->id]),
                        'path' => $matchedByPath->file_path,
                        'document_id' => (int) $matchedByPath->id,
                        'mime' => $entryMime,
                        'size' => $entrySize,
                    ];
                }
            }

            // Already a URL.
            if (preg_match('/^https?:\/\//i', $raw) === 1) {
                return ['name' => $name, 'url' => $raw, 'path' => $raw, 'mime' => $entryMime, 'size' => $entrySize];
            }

            // Already a storage-relative path.
            $normalized = ltrim($raw, '/');
            if (str_starts_with($normalized, 'storage/')) {
                $path = preg_replace('/^storage\//', '', $normalized) ?: '';
                $url = $path !== '' ? Storage::disk('public')->url($path) : null;
                return ['name' => $name, 'url' => $url, 'path' => $normalized, 'mime' => $entryMime, 'size' => $entrySize];
            }

            if (str_contains($normalized, '/')) {
                $url = Storage::disk('public')->url($normalized);
                return ['name' => $name, 'url' => $url, 'path' => $normalized, 'mime' => $entryMime, 'size' => $entrySize];
            }

            // Legacy filename-only fallback 1: common renewal upload folder.
            $renewalPath = 'renewals/' . $normalized;
            if (Storage::disk('public')->exists($renewalPath)) {
                return [
                    'name' => $entryName !== '' ? $entryName : $normalized,
                    'url' => Storage::disk('public')->url($renewalPath),
                    'path' => $renewalPath,
                    'mime' => $entryMime,
                    'size' => $entrySize,
                ];
            }

            // Legacy filename-only fallback 2: linked entry from documents table.
            $matched = Document::query()
                ->where('user_id', $renewal->user_id)
                ->where(function ($query) use ($normalized): void {
                    $query->where('file_name', $normalized)
                        ->orWhere('title', $normalized);
                })
                ->orderByDesc('created_at')
                ->first();

            if ($matched && is_string($matched->file_path) && $matched->file_path !== '') {
                $docPath = ltrim($matched->file_path, '/');
                return [
                    'name' => $entryName !== '' ? $entryName : $normalized,
                    'url' => route('documents.download', ['document' => $matched->id]),
                    'path' => $docPath,
                    'document_id' => (int) $matched->id,
                    'mime' => $entryMime,
                    'size' => $entrySize,
                ];
            }

            return ['name' => $entryName !== '' ? $entryName : $normalized, 'url' => null, 'path' => null, 'mime' => $entryMime, 'size' => $entrySize];
        }, $documents, array_keys($documents)));
    }

    private function canAccessRenewal(User $actor, Scholarship $renewal): bool
    {
        if (in_array((string) $actor->role, ['ssfgo', 'cultural_arts_head'], true) || $actor->isEvaluator()) {
            return true;
        }

        if (! $actor->isDirectorOrEvaluator()) {
            return (int) $renewal->user_id === (int) $actor->id;
        }

        $directorGroup = $this->normalizeTalentGroupSlug((string) $actor->talent_group);
        if ($directorGroup === null) {
            return false;
        }

        $owner = $renewal->user()->first();
        if (! $owner) {
            return false;
        }

        $sameGroupById = (int) ($owner->talent_group_id ?? 0) > 0
            && (int) $owner->talent_group_id === (int) ($actor->talent_group_id ?? 0);
        $ownerGroup = $this->normalizeTalentGroupSlug((string) $owner->talent_group);
        $sameGroupBySlug = $ownerGroup !== null && $ownerGroup === $directorGroup;

        return $sameGroupById || $sameGroupBySlug;
    }

    /** Contracts for the promotion rows' users, keyed by user, semester, and year. */
    private function promotionContractsFor(Collection $rows): Collection
    {
        if ($rows->isEmpty()) {
            return collect();
        }

        return ScholarshipContract::query()
            ->whereIn('user_id', $rows->pluck('user_id')->unique()->all())
            ->get()
            ->each(fn (ScholarshipContract $contract) => $this->formSnapshot->present($contract))
            ->keyBy(fn (ScholarshipContract $contract): string => $this->promotionContractKey($contract->user_id, (string) $contract->semester, (int) $contract->year));
    }

    private function promotionContractKey(int|string $userId, string $semester, int $year): string
    {
        return $userId.'|'.$semester.'|'.$year;
    }
}
