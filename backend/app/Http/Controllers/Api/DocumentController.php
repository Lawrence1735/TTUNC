<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Document;
use App\Models\TalentGroup;
use App\Models\User;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DocumentController extends Controller
{
    private static ?array $documentColumns = null;

    public function __construct(private NotificationService $notifications)
    {
    }

    /**
     * GET /api/v1/documents
     */
    public function index(Request $request): JsonResponse
    {
        $userColumns = ['id', 'role'];
        if (Schema::hasColumn('users', 'talent_group')) {
            $userColumns[] = 'talent_group';
        }
        if (Schema::hasColumn('users', 'talent_group_id')) {
            $userColumns[] = 'talent_group_id';
        }

        $query = Document::query()->with('user:' . implode(',', $userColumns));
        if (Schema::hasTable('talent_groups') && in_array('talent_group_id', $userColumns, true)) {
            $query->with('user.talentGroup:id,slug');
        }

        $actor = $request->user();
        $role = (string) $actor->role;

        if (in_array($role, ['ssfgo', 'cultural_arts_head'], true) || $actor->isEvaluator()) {
            // SSFGO, Cultural Arts heads and evaluators (who act as directors in every group) can see all documents.
        } elseif ($actor->isDirectorOrEvaluator()) {
            $talentGroup = (string) $actor->talent_group;
            // An empty slug would make forTalentGroup() a no-op and expose every document.
            if ($talentGroup === '') {
                return response()->json(['data' => []]);
            }
            $query->where(function ($scopeQuery) use ($talentGroup): void {
                $scopeQuery->where(function ($ownedQuery) use ($talentGroup): void {
                    $ownedQuery
                        ->whereHas('user', fn ($userQuery) => $userQuery->forTalentGroup($talentGroup))
                        ->where(function ($documentQuery) use ($talentGroup): void {
                            $documentQuery->where(fn ($groupQuery) => $groupQuery->forTalentGroup($talentGroup))
                                ->orWhere(function ($unscopedQuery): void {
                                    if ($this->hasDocumentColumn('talent_group_id')) {
                                        $unscopedQuery->whereNull('talent_group_id');
                                    }
                                    if ($this->hasDocumentColumn('talent_group')) {
                                        $unscopedQuery->whereNull('talent_group');
                                    }
                                });
                        });
                })->orWhere(fn ($targetedQuery) => $targetedQuery->forTalentGroup($talentGroup));
            });
        } else {
            // Scholars/trainees/students can only see their own uploaded documents.
            $query->where('user_id', (int) $actor->id);
        }

        if ($request->filled('category') && $this->hasDocumentColumn('category')) {
            $query->where('category', $request->category);
        }

        if ($request->filled('talent_group')) {
            $query->forTalentGroup((string) $request->talent_group);
        }

        if ($request->filled('search')) {
            $query->where(function ($q) use ($request) {
                $q->where('title', 'like', '%' . $request->search . '%');

                if ($this->hasDocumentColumn('related_to')) {
                    $q->orWhere('related_to', 'like', '%' . $request->search . '%');
                    return;
                }

                if ($this->hasDocumentColumn('related_id')) {
                    $q->orWhereRaw('CAST(related_id AS CHAR) LIKE ?', ['%' . $request->search . '%']);
                }
            });
        }

        $documents = $query->orderByDesc('created_at')->get()->map(fn (Document $document) => $this->toDocumentPayload($document));

        return response()->json(['data' => $documents]);
    }

    /**
     * GET /api/v1/documents/{document}
     */
    public function show(Document $document): JsonResponse
    {
        if (! $this->canAccessDocument(request()->user(), $document)) {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }

        return response()->json(['data' => $this->toDocumentPayload($document)]);
    }

    /**
     * GET /api/v1/documents/{document}/download
     */
    public function download(Request $request, Document $document): StreamedResponse
    {
        if (! $this->canAccessDocument($request->user(), $document)) {
            abort(403, 'Unauthorized.');
        }

        $path = (string) $document->file_path;
        if ($path === '' || str_contains($path, '\\') || str_starts_with($path, '/') || in_array('..', explode('/', $path), true)) {
            abort(404, 'Document file not found.');
        }

        $disk = Storage::disk('private');
        if (! $disk->exists($path)) {
            abort(404, 'Document file not found.');
        }

        return $disk->download($path, $document->file_name ?: basename($path));
    }

    /**
     * POST /api/v1/documents (director/ssfgo/cultural arts head only)
     * Accepts either JSON (file_path string) or multipart/form-data (actual file upload).
     */
    public function store(Request $request): JsonResponse
    {
        if ($request->hasFile('file')) {
            $validated = $request->validate([
                'file'         => ['required', 'file', 'max:10240', 'mimes:pdf,doc,docx,jpg,jpeg,png'],
                'title'        => ['required', 'string', 'max:255'],
                'category'     => ['required', 'in:scholarship-contract,event-request,event-approval,performance-report,scholar-records'],
                'talent_group' => ['nullable', 'string'],
                'related_to'   => ['nullable', 'string'],
                'description'  => ['nullable', 'string'],
                'tags'         => ['nullable', 'array'],
                'status'       => ['nullable', 'in:pending,approved,completed'],
            ]);

            if ($request->user()->role === 'director') {
                $directorGroup = trim((string) $request->user()->talent_group);
                if ($directorGroup === '') {
                    return response()->json(['message' => 'Your account is not assigned to a talent group.'], 422);
                }
                if (! empty($validated['talent_group']) && $validated['talent_group'] !== $directorGroup) {
                    return response()->json(['message' => 'Directors can only upload documents for their own talent group.'], 403);
                }
                $validated['talent_group'] = $directorGroup;
            }

            $file = $request->file('file');
            $path = $file->store('documents', 'private');
            $relatedTo = $validated['related_to'] ?? null;
            $fileBytes = (int) $file->getSize();
            $fileSizeHuman = number_format($fileBytes / 1024, 1) . ' KB';

            $document = Document::create($this->onlyExistingDocumentColumns([
                'title'        => $validated['title'],
                'file_path'    => $path,
                'file_name'    => $file->getClientOriginalName(),
                'file_size'    => $fileSizeHuman,
                'file_size_bytes' => $fileBytes,
                'file_type'    => $file->getMimeType(),
                'category'     => $validated['category'],
                'talent_group_id' => $this->resolveTalentGroupId($validated['talent_group'] ?? null),
                'talent_group' => $validated['talent_group'] ?? null,
                'related_to'   => $relatedTo,
                'related_id'   => is_numeric((string) $relatedTo) ? (int) $relatedTo : null,
                'description'  => $validated['description'] ?? null,
                'tags'         => isset($validated['tags']) ? $validated['tags'] : null,
                'status'       => $validated['status'] ?? 'pending',
                'user_id'      => $request->user()->id,
                'uploaded_by'  => $request->user()->name,
            ]));

            $talentGroups = !empty($validated['talent_group']) ? [(string) $validated['talent_group']] : null;
            $this->notifications->notifyRoles(
                ['ssfgo', 'cultural_arts_head'],
                'New document uploaded',
                $validated['title'] . ' was uploaded as ' . $validated['category'] . '.',
                'document',
                (string) $document->id,
                '/dashboard?view=admin&section=documents',
                null,
                (int) $request->user()->id,
            );

            $this->notifications->notifyRolesInTalentGroups(
                ['director'],
                $talentGroups,
                'New document uploaded',
                $validated['title'] . ' was uploaded as ' . $validated['category'] . '.',
                'document',
                (string) $document->id,
                '/dashboard?view=director&section=documents',
                (int) $request->user()->id,
            );

            return response()->json(['data' => $this->toDocumentPayload($document)], 201);
        }

        $data = $request->validate([
            'title'        => ['required', 'string', 'max:255'],
            'file_path'    => ['required', 'string'],
            'file_name'    => ['nullable', 'string'],
            'file_size'    => ['nullable', 'string'],
            'file_type'    => ['nullable', 'string'],
            'category'     => ['required', 'in:scholarship-contract,event-request,event-approval,performance-report,scholar-records'],
            'talent_group' => ['nullable', 'string'],
            'related_to'   => ['nullable', 'string'],
            'description'  => ['nullable', 'string'],
            'tags'         => ['nullable', 'array'],
            'status'       => ['in:pending,approved,completed'],
        ]);

        if ($request->user()->role === 'director') {
            $directorGroup = trim((string) $request->user()->talent_group);
            if ($directorGroup === '') {
                return response()->json(['message' => 'Your account is not assigned to a talent group.'], 422);
            }
            if (! empty($data['talent_group']) && $data['talent_group'] !== $directorGroup) {
                return response()->json(['message' => 'Directors can only upload documents for their own talent group.'], 403);
            }
            $data['talent_group'] = $directorGroup;
        }

        $relatedTo = $data['related_to'] ?? null;
        $fileSize = $data['file_size'] ?? null;
        $fileSizeBytes = null;
        if (is_numeric((string) $fileSize)) {
            $fileSizeBytes = (int) $fileSize;
        }

        $document = Document::create($this->onlyExistingDocumentColumns([
            ...$data,
            'talent_group_id' => $this->resolveTalentGroupId($data['talent_group'] ?? null),
            'related_id' => is_numeric((string) $relatedTo) ? (int) $relatedTo : null,
            'file_size_bytes' => $fileSizeBytes,
            'user_id'     => $request->user()->id,
            'uploaded_by' => $request->user()->name,
        ]));

        $talentGroups = !empty($data['talent_group']) ? [(string) $data['talent_group']] : null;
        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'New document uploaded',
            ((string) $data['title']) . ' was uploaded as ' . ((string) $data['category']) . '.',
            'document',
            (string) $document->id,
            '/dashboard?view=admin&section=documents',
            null,
            (int) $request->user()->id,
        );

        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            $talentGroups,
            'New document uploaded',
            ((string) $data['title']) . ' was uploaded as ' . ((string) $data['category']) . '.',
            'document',
            (string) $document->id,
            '/dashboard?view=director&section=documents',
            (int) $request->user()->id,
        );

        return response()->json(['data' => $this->toDocumentPayload($document)], 201);
    }

    /**
     * PATCH /api/v1/documents/{document} (director/ssfgo/cultural arts head only)
     */
    public function update(Request $request, Document $document): JsonResponse
    {
        if ($request->user()->isDirectorOrEvaluator() && ! $this->canAccessDocument($request->user(), $document)) {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }

        $data = $request->validate([
            'title'        => ['sometimes', 'string', 'max:255'],
            'description'  => ['nullable', 'string'],
            'related_to'   => ['nullable', 'string'],
            'talent_group' => ['nullable', 'string'],
            'tags'         => ['nullable', 'array'],
            'status'       => ['sometimes', 'in:pending,approved,completed'],
        ]);

        if ($request->user()->role === 'director' && array_key_exists('talent_group', $data)) {
            $directorGroup = trim((string) $request->user()->talent_group);
            if ($directorGroup === '' || (! empty($data['talent_group']) && $data['talent_group'] !== $directorGroup)) {
                return response()->json(['message' => 'Directors can only assign documents to their own talent group.'], 403);
            }
            $data['talent_group'] = $directorGroup;
        }

        $relatedTo = $data['related_to'] ?? null;
        if (array_key_exists('related_to', $data) && $this->hasDocumentColumn('related_id')) {
            $data['related_id'] = is_numeric((string) $relatedTo) ? (int) $relatedTo : null;
        }
        if (array_key_exists('talent_group', $data)) {
            $data['talent_group_id'] = $this->resolveTalentGroupId($data['talent_group']);
        }

        $before = [
            'title' => (string) $document->title,
            'status' => (string) ($document->status ?? ''),
            'talent_group' => (string) ($document->talent_group ?? ''),
            'user_id' => (int) ($document->user_id ?? 0),
        ];

        $document->update($this->onlyExistingDocumentColumns($data));

        $fresh = $document->fresh();
        $talentGroups = !empty($fresh->talent_group) ? [(string) $fresh->talent_group] : null;

        if ($before['title'] !== (string) $fresh->title || $before['status'] !== (string) ($fresh->status ?? '')) {
            $this->notifications->notifyRoles(
                ['ssfgo', 'cultural_arts_head'],
                'Document updated',
                (string) $fresh->title . ' details were updated.',
                'document',
                (string) $fresh->id,
                '/dashboard?view=admin&section=documents',
                null,
                (int) $request->user()->id,
            );

            $this->notifications->notifyRolesInTalentGroups(
                ['director'],
                $talentGroups,
                'Document updated',
                (string) $fresh->title . ' details were updated.',
                'document',
                (string) $fresh->id,
                '/dashboard?view=director&section=documents',
                (int) $request->user()->id,
            );

            if ($before['user_id'] > 0 && $before['user_id'] !== (int) $request->user()->id) {
                $this->notifications->notifyUser(
                    $before['user_id'],
                    'Document updated',
                    (string) $fresh->title . ' was updated' . ((string) ($fresh->status ?? '') !== '' ? ' to status ' . (string) $fresh->status : '') . '.',
                    'document',
                    (string) $fresh->id,
                    '/dashboard?view=member-profile',
                );
            }
        }

        return response()->json(['data' => $this->toDocumentPayload($fresh)]);
    }

    /**
     * DELETE /api/v1/documents/{document} (director/ssfgo/cultural arts head only)
     */
    public function destroy(Request $request, Document $document): JsonResponse
    {
        if ($request->user()->isDirectorOrEvaluator() && ! $this->canAccessDocument($request->user(), $document)) {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }

        $title = (string) $document->title;
        $relatedId = (string) $document->id;
        $ownerId = (int) ($document->user_id ?? 0);
        $talentGroups = !empty($document->talent_group) ? [(string) $document->talent_group] : null;

        if ($document->file_path) {
            Storage::disk('private')->delete($document->file_path);
            Storage::disk('public')->delete($document->file_path);
        }

        $document->delete();

        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Document deleted',
            $title . ' was removed from the documents library.',
            'document',
            $relatedId,
            '/dashboard?view=admin&section=documents',
            null,
            (int) $request->user()->id,
        );

        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            $talentGroups,
            'Document deleted',
            $title . ' was removed from the documents library.',
            'document',
            $relatedId,
            '/dashboard?view=director&section=documents',
            (int) $request->user()->id,
        );

        if ($ownerId > 0 && $ownerId !== (int) $request->user()->id) {
            $this->notifications->notifyUser(
                $ownerId,
                'Document deleted',
                $title . ' was removed from your documents.',
                'document',
                $relatedId,
                '/dashboard?view=member-profile',
            );
        }

        return response()->json(null, 204);
    }

    private function documentColumns(): array
    {
        if (self::$documentColumns !== null) {
            return self::$documentColumns;
        }

        self::$documentColumns = array_fill_keys(Schema::getColumnListing((new Document())->getTable()), true);

        return self::$documentColumns;
    }

    private function hasDocumentColumn(string $column): bool
    {
        return isset($this->documentColumns()[$column]);
    }

    private function onlyExistingDocumentColumns(array $data): array
    {
        return array_filter(
            $data,
            fn (mixed $value, string $key): bool => $this->hasDocumentColumn($key),
            ARRAY_FILTER_USE_BOTH
        );
    }

    private function toDocumentPayload(Document $document): array
    {
        $payload = $document->toArray();

        if (!array_key_exists('related_to', $payload)) {
            $payload['related_to'] = isset($payload['related_id']) ? (string) $payload['related_id'] : null;
        }

        if (!array_key_exists('file_size', $payload)) {
            $payload['file_size'] = isset($payload['file_size_bytes'])
                ? $this->formatBytes((int) $payload['file_size_bytes'])
                : null;
        }

        if (!array_key_exists('uploaded_by', $payload)) {
            $payload['uploaded_by'] = null;
        }

        $payload['download_url'] = route('documents.download', ['document' => $document->id]);

        return $payload;
    }

    private function formatBytes(int $bytes): string
    {
        if ($bytes < 1024) {
            return $bytes . ' B';
        }

        if ($bytes < 1024 * 1024) {
            return number_format($bytes / 1024, 1) . ' KB';
        }

        return number_format($bytes / (1024 * 1024), 1) . ' MB';
    }

    private function canAccessDocument(User $actor, Document $document): bool
    {
        $role = (string) $actor->role;

        if (in_array($role, ['ssfgo', 'cultural_arts_head'], true)) {
            return true;
        }

        if ($actor->isEvaluator()) {
            return true;
        }

        if ($actor->isDirectorOrEvaluator()) {
            $actorGroup = strtolower(str_replace('_', '-', trim((string) $actor->talent_group)));
            if ($actorGroup === '') {
                return false;
            }

            $documentGroup = strtolower(str_replace('_', '-', trim((string) $document->talent_group)));
            if ($documentGroup !== '') {
                return $documentGroup === $actorGroup;
            }

            $ownerColumns = ['id', 'role'];
            if (Schema::hasColumn('users', 'talent_group')) {
                $ownerColumns[] = 'talent_group';
            }
            if (Schema::hasColumn('users', 'talent_group_id')) {
                $ownerColumns[] = 'talent_group_id';
            }
            $ownerQuery = $document->user()->select($ownerColumns);
            if (Schema::hasTable('talent_groups') && in_array('talent_group_id', $ownerColumns, true)) {
                $ownerQuery->with('talentGroup:id,slug');
            }
            $owner = $ownerQuery->first();
            if (! $owner) {
                return false;
            }

            $sameGroupById = (int) ($owner->talent_group_id ?? 0) > 0
                && (int) ($owner->talent_group_id ?? 0) === (int) ($actor->talent_group_id ?? 0);
            $ownerGroup = strtolower(str_replace('_', '-', trim((string) $owner->talent_group)));

            return $sameGroupById || ($ownerGroup !== '' && $ownerGroup === $actorGroup);
        }

        return (int) $document->user_id === (int) $actor->id;
    }

    private function resolveTalentGroupId(mixed $slug): ?int
    {
        $slug = strtolower(trim((string) ($slug ?? '')));
        if ($slug === '' || ! $this->hasDocumentColumn('talent_group_id') || !Schema::hasTable('talent_groups')) {
            return null;
        }

        $id = TalentGroup::query()->where('slug', $slug)->value('id');
        return $id ? (int) $id : null;
    }
}
