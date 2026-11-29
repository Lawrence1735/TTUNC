<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Engagement;
use App\Models\EngagementAttendance;
use App\Models\EngagementExcuse;
use App\Models\Trainee;
use App\Models\User;
use App\Services\MemberAccessPolicy;
use App\Services\NotificationService;
use App\Services\ScheduleConflictService;
use App\Support\Roles;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class EngagementController extends Controller
{
    public function __construct(private NotificationService $notifications)
    {
    }

    /**
     * GET /api/v1/engagements
     * Returns performances/workshops/competitions visible to the current user's talent group.
     */
    public function index(Request $request): JsonResponse
    {
        $talentGroup = $request->user()->talent_group;
        $userId = (int) $request->user()->id;
        $hasExcusesTable = Schema::hasTable('engagement_excuses');
        $officialScholarDate = $request->user()->role === 'scholar'
            ? $this->getScholarOfficialDate($userId)
            : null;

        $query = Engagement::query()
            ->whereIn('type', ['performance', 'workshop', 'competition'])
            ->where('status', '!=', 'cancelled')
            ->with('assignedScholars:id,name');

        if ($hasExcusesTable) {
            $query->with([
                'excuses' => fn ($q) => $q->where('user_id', $userId)->latest('id'),
            ]);
        }

        // SSFGO and Cultural Arts heads see every request; everyone else sees only events assigned to their talent group.
        // Evaluators act as directors across every talent group, so they are never filtered by group.
        if (! in_array($request->user()->role, ['ssfgo', 'cultural_arts_head'], true) && ! $request->user()->isEvaluator()) {
            $query->forTalentGroup((string) $talentGroup, false);
        }

        if (in_array($request->user()->role, ['scholar', 'trainee', 'student'], true)) {
            $query->whereIn('status', ['scheduled', 'completed']);
        }

        if ($request->filled('type')) {
            $query->where('type', $request->type);
        }

        if ($request->user()->role === 'scholar') {
            $this->constrainToOfficialScholarEvents($query, $officialScholarDate);
        }

        $role = (string) $request->user()->role;
        $engagements = $query->orderBy('date')->get()->map(function (Engagement $engagement) use ($hasExcusesTable, $role, $officialScholarDate) {
            $this->presentPastDueAsRejected($engagement);
            $engagement->setAttribute('current_user_excuses', $hasExcusesTable ? $engagement->excuses->values() : collect());
            if (in_array($role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true)) {
                $engagement->setAttribute('availability_conflict', $this->pendingAvailabilityConflict($engagement));
            }
            if ($role === 'scholar') {
                $engagement->setAttribute('scholar_eligible_from', $officialScholarDate);
            }
            if ($hasExcusesTable) {
                $engagement->unsetRelation('excuses');
            }
            if (! in_array($role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true)) {
                $engagement->unsetRelation('assignedScholars');
            }
            $this->withAttachmentDownloadUrls($engagement);
            return $engagement;
        });

        return response()->json(['data' => $engagements]);
    }

    /**
     * GET /api/v1/engagements/rehearsals
     * Returns rehearsals for the current user's talent group.
     */
    public function rehearsals(Request $request): JsonResponse
    {
        $talentGroup = $request->user()->talent_group;
        $userId = (int) $request->user()->id;
        $role = (string) $request->user()->role;
        $hasExcusesTable = Schema::hasTable('engagement_excuses');
        $officialScholarDate = $request->user()->role === 'scholar'
            ? $this->getScholarOfficialDate($userId)
            : null;

        $query = Engagement::query()
            ->where('type', 'rehearsal')
            ->where('status', '!=', 'cancelled')
            ->with('assignedScholars:id,name');

        if ($hasExcusesTable) {
            $query->with([
                'excuses' => fn ($q) => $q->where('user_id', $userId)->latest('id'),
            ]);
        }

        // Evaluators act as directors across every talent group, so they are never filtered by group.
        if (! in_array($role, ['ssfgo', 'cultural_arts_head'], true) && ! $request->user()->isEvaluator()) {
            $query->forTalentGroup((string) $talentGroup, false);
        }

        if (in_array($role, ['scholar', 'trainee', 'student'], true)) {
            $query->whereIn('status', ['scheduled', 'completed']);
        }

        if ($role === 'scholar') {
            $this->constrainToOfficialScholarEvents($query, $officialScholarDate);
        }

        $rehearsals = $query->orderBy('date')->get()->map(function (Engagement $engagement) use ($hasExcusesTable, $role, $officialScholarDate) {
            $this->presentPastDueAsRejected($engagement);
            $engagement->setAttribute('current_user_excuses', $hasExcusesTable ? $engagement->excuses->values() : collect());
            if ($role === 'scholar') {
                $engagement->setAttribute('scholar_eligible_from', $officialScholarDate);
            }
            if ($hasExcusesTable) {
                $engagement->unsetRelation('excuses');
            }
            $this->withAttachmentDownloadUrls($engagement);
            return $engagement;
        });

        return response()->json(['data' => $rehearsals]);
    }

    public function indexAttendance(Request $request): JsonResponse
    {
        $role = (string) $request->user()->role;
        $officialScholarDate = $role === 'scholar'
            ? $this->getScholarOfficialDate((int) $request->user()->id)
            : null;
        $query = EngagementAttendance::query()
            ->with(['user:id,name,email', 'engagement:id,event_name,type'])
            ->whereHas('engagement', function ($engagementQuery) use ($request): void {
                if ($request->user()->role === 'director') {
                    $engagementQuery->forTalentGroup((string) $request->user()->talent_group, false);
                }
            });

        if (! in_array($role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true)) {
            $query->where('user_id', (int) $request->user()->id);
        }
        if ($role === 'scholar') {
            $officialScholarDate === null
                ? $query->whereRaw('1 = 0')
                : $query->whereDate('session_date', '>=', $officialScholarDate);
        }

        if ($request->filled('engagement_id')) {
            $query->where('engagement_id', $request->integer('engagement_id'));
        }
        if ($request->filled('session_date')) {
            $query->whereDate('session_date', $request->input('session_date'));
        }

        return response()->json([
            'data' => $query->orderByDesc('session_date')->get(),
        ]);
    }

    /**
     * GET /api/v1/engagements/attendance/roster?engagement_id=&session_date=
     * Lists the scholars expected at one occurrence, using the same group and start-date rules saveAttendance enforces.
     */
    public function attendanceRoster(Request $request): JsonResponse
    {
        $data = $request->validate([
            'engagement_id' => ['required', 'integer', 'exists:engagements,id'],
            'session_date' => ['required', 'date_format:Y-m-d'],
        ]);
        $engagement = Engagement::query()->findOrFail($data['engagement_id']);
        if (! $this->canDirectorAccess($request, $engagement)) {
            return response()->json(['message' => 'You are not authorized to manage this event attendance.'], 403);
        }

        $eventGroups = array_map(
            static fn ($group): string => strtolower(str_replace('_', '-', trim((string) $group))),
            $engagement->resolvedTalentGroupSlugs() ?? [],
        );
        $accessPolicy = app(MemberAccessPolicy::class);

        $roster = User::query()
            ->where('role', 'scholar')
            ->orderBy('name')
            ->get()
            ->filter(function (User $scholar) use ($eventGroups): bool {
                $group = strtolower(str_replace('_', '-', trim((string) $scholar->talent_group)));
                return $eventGroups === [] || in_array($group, $eventGroups, true);
            })
            ->map(function (User $scholar) use ($data, $accessPolicy): ?array {
                $officialScholarDate = $this->getScholarOfficialDate((int) $scholar->id);
                if ($officialScholarDate === null || $data['session_date'] < $officialScholarDate) {
                    return null;
                }

                return [
                    'id' => $scholar->id,
                    'user_id' => $scholar->id,
                    'name' => $scholar->name,
                    'talent_group' => $scholar->talent_group,
                    'member_status' => $accessPolicy->statusFor($scholar),
                    'is_active' => $accessPolicy->blockedMessage($scholar) === null,
                    'became_scholar_at' => $officialScholarDate,
                ];
            })
            ->filter()
            ->values();

        return response()->json(['data' => $roster]);
    }

    public function saveAttendance(Request $request, Engagement $engagement): JsonResponse
    {
        if (! $this->canDirectorAccess($request, $engagement)) {
            return response()->json(['message' => 'You are not authorized to manage this event attendance.'], 403);
        }
        if (! in_array((string) $engagement->status, ['scheduled', 'completed'], true)) {
            return response()->json(['message' => 'Attendance can only be recorded for scheduled or completed events.'], 422);
        }

        $data = $request->validate([
            'session_date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'records' => ['required', 'array'],
            'records.*.user_id' => ['required', 'integer', 'distinct', 'exists:users,id'],
            // "excused" is set only by syncExcuseAttendance when a director approves an excuse request.
            'records.*.status' => ['required', 'in:present,absent'],
        ]);

        if ($request->user()->isDirectorOrEvaluator() && $data['session_date'] !== today()->toDateString()) {
            return response()->json(['message' => 'Attendance can only be recorded on the day of the event.'], 422);
        }

        $sessionDate = $data['session_date'];
        $validDates = $this->recurrenceDates([
            'date' => (string) $engagement->date,
            'recurrence_frequency' => (string) ($engagement->recurrence_frequency ?? 'none'),
            'recurrence_days' => $engagement->recurrence_days ?? [],
            'recurrence_until' => $engagement->recurrence_until,
            'recurrence_exceptions' => $engagement->recurrence_exceptions ?? [],
        ]);
        if (! in_array($sessionDate, $validDates, true)) {
            return response()->json(['message' => 'The selected date is not a scheduled occurrence of this event.'], 422);
        }

        $records = $data['records'];
        $users = $this->usersWithTalentGroup(array_column($records, 'user_id'));
        $eventGroups = array_map(
            static fn ($group): string => strtolower(str_replace('_', '-', trim((string) $group))),
            $engagement->resolvedTalentGroupSlugs() ?? [],
        );

        foreach ($records as $record) {
            $attendee = $users->get((int) $record['user_id']);
            if (! $attendee || (string) $attendee->role !== 'scholar') {
                return response()->json(['message' => 'Event attendance can only be recorded for scholar accounts.'], 422);
            }

            $officialScholarDate = $this->getScholarOfficialDate((int) $attendee->id);
            if ($officialScholarDate === null || $sessionDate < $officialScholarDate) {
                return response()->json([
                    'message' => 'Attendance can only be recorded for dates on or after the scholar passed their final evaluation.',
                ], 422);
            }

            $attendeeGroup = strtolower(str_replace('_', '-', trim((string) $attendee->talent_group)));
            if ($eventGroups !== [] && ! in_array($attendeeGroup, $eventGroups, true)) {
                return response()->json(['message' => "Each attendee must belong to one of this event's talent groups."], 422);
            }
        }

        $now = now();
        EngagementAttendance::query()->upsert(
            array_map(static fn (array $record): array => [
                'engagement_id' => (int) $engagement->id,
                'user_id' => (int) $record['user_id'],
                'session_date' => $sessionDate,
                'status' => $record['status'],
                'created_at' => $now,
                'updated_at' => $now,
            ], $records),
            ['engagement_id', 'session_date', 'user_id'],
            ['status', 'updated_at'],
        );

        return response()->json([
            'message' => 'Event attendance saved.',
            'engagement_id' => (int) $engagement->id,
            'session_date' => $sessionDate,
        ]);
    }

    private function validateAssignedScholars(array $userIds, array $talentGroups): ?JsonResponse
    {
        if ($userIds === []) {
            return null;
        }

        $users = $this->usersWithTalentGroup($userIds);
        if ($users->count() !== count(array_unique($userIds)) || $users->contains(fn (User $user): bool => $user->role !== 'scholar')) {
            return response()->json(['message' => 'Assignments can only be made to existing scholar accounts.'], 422);
        }

        $normalizedGroups = array_map(static fn ($group): string => strtolower(trim((string) $group)), $talentGroups);
        if ($normalizedGroups !== [] && $users->contains(
            fn (User $user): bool => ! in_array(strtolower(trim((string) $user->talent_group)), $normalizedGroups, true)
        )) {
            return response()->json(['message' => "Each assigned scholar must belong to one of this event's talent groups."], 422);
        }

        return null;
    }

    /**
     * @param array<int, int|string> $userIds
     * @return Collection<int|string, User>
     */
    private function usersWithTalentGroup(array $userIds): Collection
    {
        $columns = ['id', 'role'];
        if (Schema::hasColumn('users', 'talent_group')) {
            $columns[] = 'talent_group';
        }
        if (Schema::hasColumn('users', 'talent_group_id')) {
            $columns[] = 'talent_group_id';
        }

        $query = User::query()->whereIn('id', $userIds);
        if (Schema::hasTable('talent_groups') && Schema::hasColumn('users', 'talent_group_id')) {
            $query->with('talentGroup:id,slug');
        }

        return $query->get($columns)->keyBy('id');
    }

    private function assignmentPivot(array $userIds, int $assignedBy): array
    {
        $pivot = [];
        foreach (array_unique($userIds) as $userId) {
            $pivot[(int) $userId] = ['assigned_by' => $assignedBy];
        }

        return $pivot;
    }

    /**
     * @param array<int,string> $slugs
     * @return array<int,int>
     */
    private function scholarIdsForTalentGroups(array $slugs): array
    {
        return User::query()
            ->where('role', 'scholar')
            ->forTalentGroups($slugs)
            ->pluck('id')
            ->map(static fn ($id): int => (int) $id)
            ->all();
    }

    private function findScheduleConflict(array $schedule, array $assignedScholarIds, ?int $ignoreId = null): ?string
    {
        return app(ScheduleConflictService::class)->engagementConflict($schedule, $assignedScholarIds, $ignoreId);
    }

    /**
     * Approved excuses mark that occurrence as "excused"; rejected excuses mark it "absent".
     * A session the director already marked "present" is left unchanged.
     */
    private function syncExcuseAttendance(EngagementExcuse $excuse, string $decision): void
    {
        $engagement = $excuse->engagement;
        if (! $engagement || ! $excuse->session_date || ! Schema::hasTable('engagement_attendances')) {
            return;
        }

        $sessionDate = $excuse->session_date->toDateString();

        $existing = EngagementAttendance::query()
            ->where('engagement_id', (int) $engagement->id)
            ->where('user_id', (int) $excuse->user_id)
            ->whereDate('session_date', $sessionDate)
            ->first();
        if ($existing && $existing->status === 'present') {
            return;
        }

        EngagementAttendance::query()->updateOrCreate(
            [
                'engagement_id' => (int) $engagement->id,
                'user_id' => (int) $excuse->user_id,
                'session_date' => $sessionDate,
            ],
            ['status' => $decision === 'approved' ? 'excused' : 'absent'],
        );
    }

    private function recurrenceWindowError(array $schedule): ?string
    {
        if (($schedule['recurrence_frequency'] ?? 'none') === 'none' || empty($schedule['recurrence_until'])) {
            return null;
        }

        if (Carbon::parse($schedule['date'])->diffInDays(Carbon::parse($schedule['recurrence_until'])) > 730) {
            return 'Recurring schedules cannot span more than two years.';
        }

        return null;
    }

    private function recurrenceDates(array $schedule): array
    {
        return app(ScheduleConflictService::class)->recurrenceDates($schedule);
    }

    private function getScholarOfficialDate(int $userId): ?string
    {
        if (! Schema::hasTable('trainees') || ! Schema::hasColumn('trainees', 'became_scholar_at')) {
            return null;
        }

        $promotedAt = Trainee::query()->where('user_id', $userId)->value('became_scholar_at');
        return $promotedAt ? Carbon::parse($promotedAt)->toDateString() : null;
    }

    private function constrainToOfficialScholarEvents($query, ?string $officialScholarDate): void
    {
        if ($officialScholarDate === null) {
            $query->whereRaw('1 = 0');
            return;
        }

        $query->where(function ($eventQuery) use ($officialScholarDate): void {
            $eventQuery->whereDate('date', '>=', $officialScholarDate)
                ->orWhere(function ($recurringQuery) use ($officialScholarDate): void {
                    $recurringQuery
                        ->whereNotNull('recurrence_until')
                        ->whereDate('recurrence_until', '>=', $officialScholarDate);
                });
        });
    }

    /**
     * POST /api/v1/engagements/{engagement}/excuses
     * Scholars/trainees/students can submit excuse before the session date.
     */
    public function submitExcuse(Request $request, Engagement $engagement): JsonResponse
    {
        if (!Schema::hasTable('engagement_excuses')) {
            return response()->json(['message' => 'Excuse submissions are not available yet. Please run backend migrations first.'], 503);
        }

        $role = (string) $request->user()->role;
        if (!in_array($role, ['scholar', 'trainee', 'student'], true)) {
            return response()->json(['message' => 'Only scholars/trainees/students can submit excuses.'], 403);
        }

        if (! in_array((string) $engagement->status, ['scheduled', 'completed'], true)) {
            return response()->json(['message' => 'Excuses can only be submitted for scheduled or completed sessions.'], 422);
        }

        $data = $request->validate([
            'reason' => ['required', 'string', 'min:10', 'max:2000'],
            'session_date' => ['required', 'date_format:Y-m-d'],
            'attachment' => ['nullable', 'file', 'max:5120', 'mimes:pdf,doc,docx,jpg,jpeg,png'],
        ]);

        $sessionDate = $data['session_date'];
        $memberGroup = strtolower(str_replace('_', '-', trim((string) $request->user()->talent_group)));
        $eventGroups = array_map(
            static fn ($group): string => strtolower(str_replace('_', '-', trim((string) $group))),
            $engagement->resolvedTalentGroupSlugs() ?? [],
        );
        if ($eventGroups !== [] && ! in_array($memberGroup, $eventGroups, true)) {
            return response()->json(['message' => 'You are not authorized to submit an excuse for this event.'], 403);
        }

        if ($this->isExcuseWindowClosed($sessionDate)) {
            return response()->json(['message' => 'Excuses can be submitted until the second day after the session.'], 422);
        }

        if ($role === 'scholar') {
            $officialScholarDate = $this->getScholarOfficialDate((int) $request->user()->id);
            if ($officialScholarDate === null || $sessionDate < $officialScholarDate) {
                return response()->json([
                    'message' => 'Excuses can only be submitted for dates on or after the scholar passed their final evaluation.',
                ], 422);
            }
        }

        $occurrences = $this->recurrenceDates([
            'date' => (string) $engagement->date,
            'recurrence_frequency' => (string) ($engagement->recurrence_frequency ?? 'none'),
            'recurrence_days' => $engagement->recurrence_days ?? [],
            'recurrence_until' => $engagement->recurrence_until,
            'recurrence_exceptions' => $engagement->recurrence_exceptions ?? [],
        ]);
        if (! in_array($sessionDate, $occurrences, true)) {
            return response()->json(['message' => 'The selected date is not a scheduled occurrence of this event.'], 422);
        }

        $existing = EngagementExcuse::query()
            ->where('engagement_id', (int) $engagement->id)
            ->where('user_id', (int) $request->user()->id)
            ->whereDate('session_date', $sessionDate)
            ->first();

        $attachmentPath = $existing?->attachment_path;
        $attachmentName = $existing?->attachment_name;
        $attachmentMime = $existing?->attachment_mime;
        $attachmentSize = $existing?->attachment_size;

        if ($request->hasFile('attachment')) {
            if ($attachmentPath) {
                Storage::disk('private')->delete($attachmentPath);
                Storage::disk('public')->delete($attachmentPath);
            }

            $file = $request->file('attachment');
            $attachmentPath = $file->store('excuses', 'private');
            $attachmentName = $file->getClientOriginalName();
            $attachmentMime = $file->getClientMimeType();
            $attachmentSize = (int) $file->getSize();
        }

        $excuse = EngagementExcuse::updateOrCreate(
            [
                'engagement_id' => (int) $engagement->id,
                'user_id' => (int) $request->user()->id,
                'session_date' => $sessionDate,
            ],
            [
                'reason' => $data['reason'],
                'attachment_path' => $attachmentPath,
                'attachment_name' => $attachmentName,
                'attachment_mime' => $attachmentMime,
                'attachment_size' => $attachmentSize,
                'status' => 'pending',
                'submitted_at' => now(),
                'reviewed_at' => null,
                'reviewed_by' => null,
                'review_notes' => null,
            ]
        );

        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            is_array($engagement->talent_groups) ? $engagement->talent_groups : null,
            'New excuse submitted',
            "{$request->user()->name} submitted an excuse for {$engagement->event_name} on {$sessionDate}.",
            'engagement',
            (string) $engagement->id,
            $this->directorDashboardUrl((string) $engagement->type, (string) $engagement->date),
            (int) $request->user()->id,
        );

        return response()->json(['data' => $excuse], 201);
    }

    /**
     * GET /api/v1/engagements/excuses/{excuse}/attachment
     */
    public function downloadExcuseAttachment(Request $request, EngagementExcuse $excuse): StreamedResponse
    {
        $actor = $request->user();
        $role = (string) $actor->role;
        $isMember = in_array($role, ['scholar', 'trainee', 'student'], true);

        if ($isMember && (int) $excuse->user_id !== (int) $actor->id) {
            abort(403, 'Unauthorized.');
        }

        if (! $isMember && ! $actor->isDirectorOrEvaluator()) {
            abort(403, 'Unauthorized.');
        }

        $excuse->loadMissing('engagement');
        if ($actor->isDirectorOrEvaluator() && (! $excuse->engagement || ! $this->canDirectorAccess($request, $excuse->engagement))) {
            abort(403, 'Unauthorized.');
        }

        $path = (string) $excuse->attachment_path;
        if ($path === '' || str_contains($path, '\\') || str_starts_with($path, '/') || in_array('..', explode('/', $path), true)) {
            abort(404, 'Document file not found.');
        }

        $disk = Storage::disk('private');
        if (! $disk->exists($path)) {
            abort(404, 'Document file not found.');
        }

        return $disk->download($path, $excuse->attachment_name ?: basename($path));
    }

    /**
     * GET /api/v1/engagements/{engagement}/attachments/{index}
     */
    public function downloadAttachment(Request $request, Engagement $engagement, int $index): StreamedResponse
    {
        if (! $this->canViewEngagement($request, $engagement)) {
            abort(403, 'Unauthorized.');
        }

        $attachments = is_array($engagement->attachments) ? array_values($engagement->attachments) : [];
        if (! array_key_exists($index, $attachments)) {
            abort(404, 'Engagement attachment not found.');
        }

        $path = $this->engagementAttachmentPath($attachments[$index]);
        if ($path === null) {
            abort(404, 'Engagement attachment not found.');
        }

        $disk = Storage::disk('private');
        if (! $disk->exists($path)) {
            abort(404, 'Engagement attachment not found.');
        }

        $attachment = $attachments[$index];
        $name = is_array($attachment) ? trim((string) ($attachment['name'] ?? '')) : '';

        return $disk->download($path, $name !== '' ? $name : basename($path));
    }

    /**
     * GET /api/v1/engagements/excuses/pending
     * Director/SSFGO/Cultural Arts head queue for excuse validation.
     */
    public function pendingExcuses(Request $request): JsonResponse
    {
        if (!Schema::hasTable('engagement_excuses')) {
            return response()->json(['data' => []]);
        }

        $user = $request->user();

        $query = EngagementExcuse::query()
            ->with(['engagement', 'user'])
            ->where('status', 'pending')
            ->latest('submitted_at');

        if ($user->isDirectorOrEvaluator()) {
            // A null group leaves the engagement query unscoped, so evaluators see every talent group.
            $talentGroup = $user->isEvaluator() ? null : (string) ($user->talent_group ?? '');
            $query->whereHas('engagement', function ($q) use ($talentGroup) {
                $q->forTalentGroup($talentGroup);
            });
        }

        return response()->json(['data' => $query->get()]);
    }

    /**
     * GET /api/v1/engagements/excuses/attachments
     * Director view of submitted excuse attachments, regardless of review status.
     */
    public function excuseAttachments(Request $request): JsonResponse
    {
        if (! Schema::hasTable('engagement_excuses')) {
            return response()->json(['data' => []]);
        }

        $excuses = EngagementExcuse::query()
            ->with(['engagement', 'user'])
            ->whereNotNull('attachment_path')
            ->where('attachment_path', '!=', '')
            ->latest('submitted_at')
            ->get()
            ->filter(fn (EngagementExcuse $excuse): bool => ! $request->user()->isDirectorOrEvaluator()
                || ($excuse->engagement !== null && $this->canDirectorAccess($request, $excuse->engagement)))
            ->values();

        $excuses->each(static function (EngagementExcuse $excuse): void {
            $excuse->setAttribute(
                'attachment_available',
                Storage::disk('private')->exists((string) $excuse->attachment_path),
            );
        });

        return response()->json(['data' => $excuses]);
    }

    /**
     * PATCH /api/v1/engagements/excuses/{excuse}/review
     * Director accepts or rejects excuse submissions.
     */
    public function reviewExcuse(Request $request, EngagementExcuse $excuse): JsonResponse
    {
        if (!Schema::hasTable('engagement_excuses')) {
            return response()->json(['message' => 'Excuse submissions are not available yet.'], 503);
        }

        $excuse->loadMissing('engagement');
        if ($excuse->engagement && !$this->canDirectorAccess($request, $excuse->engagement)) {
            return response()->json(['message' => 'You are not authorized to review this excuse.'], 403);
        }

        $excuse->refresh();

        if ($this->isExcuseWindowClosed($excuse->session_date)) {
            return response()->json(['message' => 'The two-day excuse review window for this session has passed.'], 422);
        }

        $data = $request->validate([
            'status' => ['required', 'in:approved,rejected'],
            'review_notes' => ['nullable', 'string', 'max:1000'],
        ]);

        if ($data['status'] === 'rejected' && empty(trim((string) ($data['review_notes'] ?? '')))) {
            return response()->json(['message' => 'Review notes are required when rejecting an excuse.'], 422);
        }

        $excuse->update([
            'status' => $data['status'],
            'review_notes' => $data['review_notes'] ?? null,
            'reviewed_at' => now(),
            'reviewed_by' => (int) $request->user()->id,
        ]);

        $this->syncExcuseAttendance($excuse, $data['status']);

        $excuse->loadMissing(['engagement', 'user']);

        $this->notifications->notifyUser(
            (int) $excuse->user_id,
            'Excuse review update',
            "Your excuse for {$excuse->engagement?->event_name} was {$data['status']}.",
            'engagement',
            (string) $excuse->engagement_id,
            $this->engagementDashboardUrl((string) ($excuse->engagement?->type ?? ''), (string) ($excuse->engagement?->date ?? '')),
        );

        return response()->json(['data' => $excuse]);
    }

    /**
     * POST /api/v1/engagements (cultural arts head only)
     */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'event_name'    => ['required', 'string', 'max:255'],
            'description'   => ['nullable', 'string'],
            'date'          => ['required', 'date'],
            'time'          => ['required', 'string', 'max:10'],
            'end_time'      => ['nullable', 'date_format:H:i'],
            'recurrence_frequency' => ['nullable', 'in:none,daily,weekly,custom'],
            'recurrence_days' => ['required_if:recurrence_frequency,custom', 'nullable', 'array'],
            'recurrence_days.*' => ['in:mon,tue,wed,thu,fri,sat,sun'],
            'recurrence_until' => ['required_if:recurrence_frequency,daily,weekly,custom', 'nullable', 'date', 'after_or_equal:date'],
            'recurrence_exceptions' => ['nullable', 'array'],
            'recurrence_exceptions.*' => ['date_format:Y-m-d'],
            'assigned_scholars' => ['nullable', 'array'],
            'assigned_scholars.*' => ['integer', 'distinct', 'exists:users,id'],
            'venue'         => ['required', 'string', 'max:255'],
            'venue_region'  => ['nullable', 'string', 'max:120'],
            'venue_province'=> ['nullable', 'string', 'max:120'],
            'venue_city'    => ['nullable', 'string', 'max:120'],
            'venue_barangay'=> ['nullable', 'string', 'max:120'],
            'venue_street'  => ['nullable', 'string', 'max:255'],
            'organization_name' => ['nullable', 'string', 'max:255'],
            'contact_person'    => ['nullable', 'string', 'max:255'],
            'contact_email'     => ['nullable', 'email', 'max:255'],
            'contact_phone'     => ['nullable', 'string', 'max:30'],
            'attachment_files'   => ['nullable', 'array', 'max:10'],
            'attachment_files.*' => ['file', 'mimes:pdf,doc,docx,jpg,jpeg,png', 'max:5120'],
            'talent_groups' => ['nullable', 'array'],
            'type'          => ['required', 'in:performance,rehearsal,workshop,competition'],
            'status'        => ['nullable', 'in:scheduled,completed,cancelled,pending_admin_approval,pending_director_approval,rejected'],
        ]);

        $attachmentFiles = $request->file('attachment_files', []);
        unset($data['attachment_files']);

        $isRehearsal = $data['type'] === 'rehearsal';
        if ($isRehearsal) {
            if (! $request->user()->isDirectorOrEvaluator()) {
                return response()->json(['message' => 'Only directors can create rehearsals.'], 403);
            }
            // An evaluator files rehearsals under the payload's talent groups, never under their own (possibly empty) group.
            $isEvaluator = $request->user()->isEvaluator();
            $directorGroup = $isEvaluator ? '' : trim((string) $request->user()->talent_group);
            if (! $isEvaluator && $directorGroup === '') {
                return response()->json(['message' => 'Your account is not assigned to a talent group.'], 422);
            }
            if (! in_array($data['status'] ?? 'scheduled', ['scheduled', 'completed', 'cancelled'], true)) {
                return response()->json(['message' => 'Rehearsals must be scheduled, completed, or cancelled.'], 422);
            }
            if ($isEvaluator) {
                if (empty($data['talent_groups'])) {
                    return response()->json(['message' => 'Select at least one talent group for this rehearsal.'], 422);
                }
            } else {
                $data['talent_groups'] = [$directorGroup];
            }
        } else {
            if ($request->user()->role !== 'cultural_arts_head') {
                return response()->json(['message' => 'Only the cultural arts head can create engagements.'], 403);
            }
            if (empty($data['talent_groups'])) {
                return response()->json(['message' => 'Select at least one talent group for director approval.'], 422);
            }
        }

        $assignedScholarIds = array_map('intval', $data['assigned_scholars'] ?? []);
        unset($data['assigned_scholars']);
        $talentGroups = $data['talent_groups'] ?? [];
        $assignmentError = $this->validateAssignedScholars($assignedScholarIds, is_array($talentGroups) ? $talentGroups : []);
        if ($assignmentError) {
            return $assignmentError;
        }

        $windowError = $this->recurrenceWindowError($data);
        if ($windowError) {
            return response()->json(['message' => $windowError], 422);
        }

        $scheduleError = $this->findScheduleConflict($data, $assignedScholarIds);
        if ($scheduleError) {
            return response()->json(['message' => $scheduleError], 409);
        }

        if (! Schema::hasColumn('engagements', 'talent_groups')) {
            unset($data['talent_groups']);
        }
        if ($attachmentFiles !== []) {
            $data['attachments'] = array_map(static function ($file): array {
                $path = $file->store('engagements/attachments', 'private');

                return [
                    'name' => $file->getClientOriginalName(),
                    'path' => $path,
                    'size' => $file->getSize(),
                    'type' => $file->getMimeType(),
                ];
            }, $attachmentFiles);
        }
        $data['status'] = $isRehearsal ? ($data['status'] ?? 'scheduled') : 'pending_director_approval';
        $data['created_by'] = $request->user()->id;
        $engagement = Engagement::create($data);
        $engagement->syncTalentGroupsFromSlugs(is_array($talentGroups) ? $talentGroups : []);
        $engagement->assignedScholars()->sync($this->assignmentPivot($assignedScholarIds, (int) $request->user()->id));
        $engagement->refresh();

        $talentGroups = is_array($engagement->talent_groups) ? $engagement->talent_groups : null;
        $eventLabel = (string) $engagement->event_name;
        $dateLabel = (string) $engagement->date;
        $timeLabel = (string) $engagement->time;

        if ($request->user()->role === 'cultural_arts_head') {
            $this->notifications->notifyRolesInTalentGroups(
                ['director'],
                $talentGroups,
                'New engagement from admin',
                "Admin created {$eventLabel} on {$dateLabel} {$timeLabel}.",
                'engagement',
                (string) $engagement->id,
                $this->directorDashboardUrl((string) $engagement->type, (string) $engagement->date),
                (int) $request->user()->id,
            );
        }

        $this->withAttachmentDownloadUrls($engagement);

        return response()->json(['data' => $engagement], 201);
    }

    /**
     * PATCH /api/v1/engagements/{engagement} (director/cultural arts head only)
     */
    public function update(Request $request, Engagement $engagement): JsonResponse
    {
        if (!$this->canDirectorAccess($request, $engagement)) {
            return response()->json(['message' => 'You are not authorized to update this engagement.'], 403);
        }

        $engagement->refresh();

        if ($request->input('status') === 'scheduled' && $this->isPastDate($engagement->date)) {
            return response()->json(['message' => 'Cannot accept an engagement whose date has already passed.'], 422);
        }

        $before = [
            'status' => (string) $engagement->status,
            'event_name' => (string) $engagement->event_name,
            'date' => (string) $engagement->date,
            'time' => (string) $engagement->time,
            'venue' => (string) $engagement->venue,
        ];

        $data = $request->validate([
            'event_name'    => ['sometimes', 'string', 'max:255'],
            'description'   => ['sometimes', 'nullable', 'string'],
            'date'          => ['sometimes', 'date'],
            'time'          => ['sometimes', 'string', 'max:10'],
            'end_time'      => ['sometimes', 'nullable', 'date_format:H:i'],
            'recurrence_frequency' => ['sometimes', 'in:none,daily,weekly,custom'],
            'recurrence_days' => ['sometimes', 'nullable', 'array', 'min:1'],
            'recurrence_days.*' => ['in:mon,tue,wed,thu,fri,sat,sun'],
            'recurrence_until' => ['sometimes', 'nullable', 'date', 'after_or_equal:date'],
            'recurrence_exceptions' => ['sometimes', 'nullable', 'array'],
            'recurrence_exceptions.*' => ['date_format:Y-m-d'],
            'assigned_scholars' => ['sometimes', 'array'],
            'assigned_scholars.*' => ['integer', 'distinct', 'exists:users,id'],
            'venue'         => ['sometimes', 'string', 'max:255'],
            'venue_region'  => ['sometimes', 'nullable', 'string', 'max:120'],
            'venue_province'=> ['sometimes', 'nullable', 'string', 'max:120'],
            'venue_city'    => ['sometimes', 'nullable', 'string', 'max:120'],
            'venue_barangay'=> ['sometimes', 'nullable', 'string', 'max:120'],
            'venue_street'  => ['sometimes', 'nullable', 'string', 'max:255'],
            'organization_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'contact_person'    => ['sometimes', 'nullable', 'string', 'max:255'],
            'contact_email'     => ['sometimes', 'nullable', 'email', 'max:255'],
            'contact_phone'     => ['sometimes', 'nullable', 'string', 'max:30'],
            'talent_groups' => ['sometimes', 'nullable', 'array'],
            'rejection_reason' => ['required_if:status,rejected', 'nullable', 'string', 'min:5', 'max:2000'],
            'type'          => ['sometimes', 'in:performance,rehearsal,workshop,competition'],
            'status'        => ['sometimes', 'in:scheduled,completed,cancelled,pending_admin_approval,pending_director_approval,rejected'],
        ]);

        $requestedStatus = (string) ($data['status'] ?? '');
        if (($data['type'] ?? null) === 'rehearsal' && ! $request->user()->isDirectorOrEvaluator()) {
            return response()->json(['message' => 'Only directors can create rehearsals.'], 403);
        }
        if ($requestedStatus === 'scheduled' && $before['status'] !== 'scheduled') {
            $expectedRoles = match ($before['status']) {
                'pending_director_approval' => Roles::DIRECTOR_LEVEL,
                'pending_admin_approval' => ['cultural_arts_head'],
                default => null,
            };
            if ($expectedRoles === null) {
                return response()->json(['message' => 'This engagement is not awaiting approval.'], 422);
            }
            if (! in_array($request->user()->role, $expectedRoles, true)) {
                return response()->json(['message' => 'You are not authorized to approve this engagement.'], 403);
            }
        }

        if ($requestedStatus === 'rejected') {
            $expectedRoles = match ($before['status']) {
                'pending_director_approval' => Roles::DIRECTOR_LEVEL,
                'pending_admin_approval' => ['cultural_arts_head'],
                default => null,
            };
            if ($expectedRoles === null) {
                return response()->json(['message' => 'This engagement is not awaiting approval.'], 422);
            }
            if (! in_array($request->user()->role, $expectedRoles, true)) {
                return response()->json(['message' => 'You are not authorized to reject this engagement.'], 403);
            }
        }

        if ($requestedStatus === 'scheduled' && $before['status'] !== 'scheduled') {
            $effectiveDate = (string) ($data['date'] ?? $engagement->date ?? '');
            if ($effectiveDate !== '') {
                $engagementDate = Carbon::parse($effectiveDate)->startOfDay();
                if ($engagementDate->lt(now()->startOfDay())) {
                    return response()->json([
                        'message' => 'Cannot accept engagement because the event date has already passed.',
                    ], 422);
                }
            }
        }

        $talentGroups = array_key_exists('talent_groups', $data) ? $data['talent_groups'] : null;
        if ($request->user()->role === 'director') {
            $directorGroup = trim((string) $request->user()->talent_group);
            if ($directorGroup === '') {
                return response()->json(['message' => 'Your account is not assigned to a talent group.'], 422);
            }
            // Directors act on the engagement's existing groups (canDirectorAccess already checked their group is one of them).
            $talentGroups = null;
            unset($data['talent_groups']);
        }
        $assignedScholarIds = array_key_exists('assigned_scholars', $data)
            ? array_map('intval', $data['assigned_scholars'])
            : $engagement->assignedScholars()->pluck('users.id')->map(fn ($id) => (int) $id)->all();
        unset($data['assigned_scholars']);
        if ($requestedStatus === 'scheduled') {
            $data['rejection_reason'] = null;
        }
        $effectiveTalentGroups = is_array($talentGroups) ? $talentGroups : (array) ($engagement->talent_groups ?? []);

        $assignmentError = $this->validateAssignedScholars($assignedScholarIds, $effectiveTalentGroups);
        if ($assignmentError) {
            return $assignmentError;
        }

        $effectiveSchedule = array_merge($engagement->only([
                'date', 'time', 'end_time', 'venue', 'recurrence_frequency',
                'recurrence_days', 'recurrence_until', 'recurrence_exceptions', 'status',
            ]), $data);
        $windowError = $this->recurrenceWindowError($effectiveSchedule);
        if ($windowError) {
            return response()->json(['message' => $windowError], 422);
        }

        $scheduleError = $this->findScheduleConflict(
            $effectiveSchedule,
            $assignedScholarIds,
            (int) $engagement->id,
        );
        if ($scheduleError) {
            return response()->json(['message' => $scheduleError], 409);
        }

        if (! Schema::hasColumn('engagements', 'talent_groups')) {
            unset($data['talent_groups']);
        }
        $engagement->update($data);
        if ($talentGroups !== null) {
            $engagement->syncTalentGroupsFromSlugs(is_array($talentGroups) ? $talentGroups : []);
        }
        if (array_key_exists('assigned_scholars', $request->all())) {
            $engagement->assignedScholars()->sync($this->assignmentPivot($assignedScholarIds, (int) $request->user()->id));
        }
        $engagement = $engagement->fresh();
        $this->withAttachmentDownloadUrls($engagement);

        $talentGroups = is_array($engagement->talent_groups) ? $engagement->talent_groups : null;
        $statusNow = (string) $engagement->status;
        $eventLabel = (string) $engagement->event_name;
        $dateLabel = (string) $engagement->date;
        $timeLabel = (string) $engagement->time;
        $venueLabel = (string) $engagement->venue;

        if ($before['status'] !== $statusNow) {
            if ($statusNow === 'scheduled') {
                if ($engagement->created_by && (int) $engagement->created_by !== (int) $request->user()->id) {
                    $this->notifications->notifyUser(
                        (int) $engagement->created_by,
                        'Engagement approved',
                        "{$eventLabel} was approved and scheduled on {$dateLabel} {$timeLabel}.",
                        'acceptance',
                        (string) $engagement->id,
                        $this->engagementDashboardUrl((string) $engagement->type, (string) $engagement->date),
                    );
                }

                $this->notifications->notifyRolesInTalentGroups(
                    ['scholar'],
                    $talentGroups,
                    'Engagement scheduled',
                    "{$eventLabel} is now scheduled on {$dateLabel} {$timeLabel} at {$venueLabel}.",
                    'engagement',
                    (string) $engagement->id,
                    $this->engagementDashboardUrl((string) $engagement->type, (string) $engagement->date),
                    (int) $request->user()->id,
                );
            }

            if ($statusNow === 'rejected' && $engagement->created_by && (int) $engagement->created_by !== (int) $request->user()->id) {
                $rejectionReason = trim((string) ($engagement->rejection_reason ?? ''));
                $this->notifications->notifyUser(
                    (int) $engagement->created_by,
                    'Engagement request rejected',
                    "{$eventLabel} was rejected. Reason: {$rejectionReason}",
                    'request',
                    (string) $engagement->id,
                    $this->engagementDashboardUrl((string) $engagement->type, (string) $engagement->date),
                );
            }

            if ($statusNow === 'pending_admin_approval') {
                $this->notifications->notifyRoles(
                    ['cultural_arts_head'],
                    'Engagement awaiting admin approval',
                    "{$eventLabel} requires admin approval.",
                    'request',
                    (string) $engagement->id,
                    '/dashboard?view=admin&section=engagement',
                    null,
                    (int) $request->user()->id,
                );
            }

            if ($statusNow === 'pending_director_approval') {
                $this->notifications->notifyRolesInTalentGroups(
                    ['director'],
                    $talentGroups,
                    'Engagement awaiting director approval',
                    "{$eventLabel} requires director approval.",
                    'request',
                    (string) $engagement->id,
                    $this->directorDashboardUrl((string) $engagement->type, (string) $engagement->date),
                    (int) $request->user()->id,
                );
            }
        }

        $scheduleChanged = $before['event_name'] !== (string) $engagement->event_name
            || $before['date'] !== (string) $engagement->date
            || $before['time'] !== (string) $engagement->time
            || $before['venue'] !== (string) $engagement->venue;

        if ($scheduleChanged && $statusNow === 'scheduled') {
            $this->notifications->notifyRolesInTalentGroups(
                ['scholar'],
                $talentGroups,
                'Engagement details updated',
                "Updated: {$eventLabel} on {$dateLabel} {$timeLabel} at {$venueLabel}.",
                'engagement',
                (string) $engagement->id,
                $this->engagementDashboardUrl((string) $engagement->type, (string) $engagement->date),
                (int) $request->user()->id,
            );
        }

        return response()->json(['data' => $engagement]);
    }

    /**
     * DELETE /api/v1/engagements/{engagement} (director/cultural arts head only)
     */
    public function destroy(Engagement $engagement): JsonResponse
    {
        if (!$this->canDirectorAccess(request(), $engagement)) {
            return response()->json(['message' => 'You are not authorized to delete this engagement.'], 403);
        }

        $eventLabel = (string) $engagement->event_name;
        $talentGroups = is_array($engagement->talent_groups) ? $engagement->talent_groups : null;

        $this->notifications->notifyRolesInTalentGroups(
            ['scholar', 'director', 'ssfgo', 'cultural_arts_head'],
            $talentGroups,
            'Engagement cancelled',
            "{$eventLabel} has been cancelled.",
            'engagement',
            (string) $engagement->id,
            $this->engagementDashboardUrl((string) $engagement->type, (string) $engagement->date),
            (int) $engagement->created_by,
        );

        foreach (is_array($engagement->attachments) ? $engagement->attachments : [] as $attachment) {
            $path = $this->engagementAttachmentPath($attachment);
            if ($path !== null) {
                Storage::disk('private')->delete($path);
                Storage::disk('public')->delete($path);
            }
        }

        $engagement->delete();
        return response()->json(['message' => 'Engagement deleted.']);
    }

    /**
     * Expired approval requests and excuses past their two-day grace period are rejected.
     */
    public function expirePastPendingItems(): void
    {
        $today = now()->toDateString();

        Engagement::query()
            ->whereIn('status', ['pending_admin_approval', 'pending_director_approval'])
            ->whereDate('date', '<', $today)
            ->get()
            ->each(function (Engagement $engagement): void {
                $rejectionReason = 'Event date passed before it was decided.';
                $engagement->update([
                    'status' => 'rejected',
                    'rejection_reason' => $rejectionReason,
                ]);

                if ($engagement->created_by) {
                    $this->notifications->notifyUser(
                        (int) $engagement->created_by,
                        'Engagement request rejected',
                        "{$engagement->event_name} was rejected. Reason: {$rejectionReason}",
                        'request',
                        (string) $engagement->id,
                        $this->engagementDashboardUrl((string) $engagement->type, (string) $engagement->date),
                    );
                }
            });

        if (! Schema::hasTable('engagement_excuses')) {
            return;
        }

        EngagementExcuse::query()
            ->where('status', 'pending')
            ->whereDate('session_date', '<', Carbon::today()->subDays(2)->toDateString())
            ->get()
            ->each(function (EngagementExcuse $excuse): void {
                $reviewNotes = 'The two-day excuse review window passed before the excuse was reviewed.';
                $excuse->update([
                    'status' => 'rejected',
                    'review_notes' => $reviewNotes,
                    'reviewed_at' => now(),
                ]);
                $this->syncExcuseAttendance($excuse, 'rejected');

                $excuse->loadMissing('engagement');
                $this->notifications->notifyUser(
                    (int) $excuse->user_id,
                    'Excuse request rejected',
                    "Your excuse for {$excuse->engagement?->event_name} was rejected. Reason: {$reviewNotes}",
                    'engagement',
                    (string) $excuse->engagement_id,
                    $this->engagementDashboardUrl(
                        (string) ($excuse->engagement?->type ?? ''),
                        (string) ($excuse->engagement?->date ?? ''),
                    ),
                );
            });
    }

    private function presentPastDueAsRejected(Engagement $engagement): void
    {
        if (! in_array($engagement->status, ['pending_admin_approval', 'pending_director_approval'], true)
            || ! $this->isPastDate($engagement->date)) {
            return;
        }

        $engagement->setAttribute('status', 'rejected');
        $engagement->setAttribute('rejection_reason', 'Event date passed before it was decided.');
    }

    private function isPastDate(mixed $date): bool
    {
        if (empty($date)) {
            return false;
        }

        return Carbon::parse($date)->toDateString() < now()->toDateString();
    }

    private function isExcuseWindowClosed(mixed $sessionDate): bool
    {
        return empty($sessionDate)
            || Carbon::parse($sessionDate)->addDays(2)->toDateString() <= now()->toDateString();
    }

    private function canDirectorAccess(Request $request, Engagement $engagement): bool
    {
        // Evaluators act as directors for every talent group, so they are never restricted to one.
        if (! $request->user()->isDirectorOrEvaluator() || $request->user()->isEvaluator()) {
            return true;
        }

        $directorGroup = strtolower(str_replace('_', '-', trim((string) $request->user()->talent_group)));
        if ($directorGroup === '') {
            return false;
        }

        $engagementGroups = $engagement->resolvedTalentGroupSlugs() ?? [];
        if ($engagementGroups === []) {
            return true;
        }

        return in_array($directorGroup, array_map(
            fn ($group): string => strtolower(str_replace('_', '-', trim((string) $group))),
            $engagementGroups,
        ), true);
    }

    /**
     * Schedule conflict (scholar or venue overlap) for a request still awaiting approval, so the approver sees it before deciding.
     */
    private function pendingAvailabilityConflict(Engagement $engagement): ?string
    {
        if (! in_array((string) $engagement->status, ['pending_director_approval', 'pending_admin_approval'], true)) {
            return null;
        }

        return $this->findScheduleConflict(
            $engagement->only([
                'date', 'time', 'end_time', 'venue', 'recurrence_frequency',
                'recurrence_days', 'recurrence_until', 'recurrence_exceptions', 'status',
            ]),
            $engagement->assignedScholars->modelKeys(),
            (int) $engagement->id,
        );
    }

    private function canViewEngagement(Request $request, Engagement $engagement): bool
    {
        $actor = $request->user();
        $role = (string) $actor->role;

        if ((string) $engagement->status === 'cancelled') {
            return false;
        }

        if (in_array($role, ['ssfgo', 'cultural_arts_head'], true)) {
            return true;
        }

        if ($actor->isDirectorOrEvaluator()) {
            return $this->canDirectorAccess($request, $engagement);
        }

        if (! in_array($role, ['scholar', 'trainee', 'student'], true)
            || ! in_array((string) $engagement->status, ['scheduled', 'completed'], true)) {
            return false;
        }

        $query = Engagement::query()
            ->whereKey($engagement->id)
            ->where('status', '!=', 'cancelled')
            ->forTalentGroup((string) $actor->talent_group, true);

        if ($role === 'scholar') {
            $this->constrainToOfficialScholarEvents(
                $query,
                $this->getScholarOfficialDate((int) $actor->id),
            );
        }

        return $query->exists();
    }

    private function withAttachmentDownloadUrls(Engagement $engagement): void
    {
        $attachments = is_array($engagement->attachments) ? array_values($engagement->attachments) : [];
        $payload = [];

        foreach ($attachments as $index => $attachment) {
            $path = $this->engagementAttachmentPath($attachment);
            $name = is_array($attachment) ? trim((string) ($attachment['name'] ?? '')) : '';
            if ($path === null && $name === '') {
                continue;
            }

            $rawPath = is_string($attachment)
                ? $attachment
                : (string) ($attachment['path'] ?? $attachment['file_path'] ?? $attachment['url'] ?? '');
            if ($name === '') {
                $name = basename((string) (parse_url($rawPath, PHP_URL_PATH) ?: $rawPath));
            }
            $available = $path !== null && Storage::disk('private')->exists($path);
            if (! $available) {
                continue;
            }

            $payload[] = [
                'name' => $name !== '' ? $name : 'Engagement attachment',
                'size' => is_array($attachment) ? (int) ($attachment['size'] ?? 0) : 0,
                'type' => is_array($attachment) ? ($attachment['type'] ?? null) : null,
                'attachment_index' => $index,
                'available' => true,
                'url' => route('engagements.attachments.download', [
                    'engagement' => $engagement->id,
                    'index' => $index,
                ]),
            ];
        }

        $engagement->setAttribute('attachments', $payload);
    }

    private function engagementAttachmentPath(mixed $attachment): ?string
    {
        $rawPath = is_string($attachment)
            ? trim($attachment)
            : (is_array($attachment) ? trim((string) ($attachment['path'] ?? $attachment['file_path'] ?? $attachment['url'] ?? '')) : '');
        if ($rawPath === '') {
            return null;
        }

        $parsedPath = parse_url($rawPath, PHP_URL_PATH);
        $path = ltrim(is_string($parsedPath) ? $parsedPath : $rawPath, '/');
        if (str_starts_with($path, 'storage/')) {
            $path = substr($path, strlen('storage/'));
        }

        if (! str_starts_with($path, 'engagements/attachments/')
            || str_contains($path, '\\')
            || in_array('..', explode('/', $path), true)) {
            return null;
        }

        return $path;
    }

    private function engagementDashboardUrl(string $type, string $date = ''): string
    {
        $normalized = strtolower(trim($type));
        $hasDate = preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) === 1;
        $dateQuery = $hasDate ? '&date=' . $date : '';
        if ($normalized === 'rehearsal') {
            $mode = $hasDate ? 'calendar' : 'list';
            return '/dashboard?view=engagement&section=rehearsals&mode=' . $mode . $dateQuery;
        }

        return '/dashboard?view=engagement&section=engagements' . $dateQuery;
    }

    private function directorDashboardUrl(string $type, string $date = ''): string
    {
        $normalized = strtolower(trim($type));
        $hasDate = preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) === 1;
        $dateQuery = $hasDate ? '&date=' . $date : '';

        if ($normalized === 'rehearsal') {
            $mode = $hasDate ? 'calendar' : 'list';
            return '/dashboard?view=director&section=engagement&module=rehearsals&mode=' . $mode . $dateQuery;
        }

        return '/dashboard?view=director&section=engagement&module=engagements&mode=list' . $dateQuery;
    }
}
