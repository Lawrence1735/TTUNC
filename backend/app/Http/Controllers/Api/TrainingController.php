<?php

declare(strict_types=1);
 
namespace App\Http\Controllers\Api;
 
use App\Http\Controllers\Concerns\ResolvesTalentGroup;
use App\Http\Controllers\Controller;
use App\Models\AcademicRecord;
use App\Models\AttendanceRecord;
use App\Models\Evaluation;
use App\Models\EvaluationRevision;
use App\Models\Scholarship;
use App\Models\TalentGroup;
use App\Models\Trainee;
use App\Models\TrainingAttendanceExcuse;
use App\Models\TrainingSession;
use App\Models\User;
use App\Services\AccountDeactivationService;
use App\Services\NotificationService;
use App\Services\ScheduleConflictService;
use App\Services\ScholarshipRenewalAttendance;
use App\Services\ScholarshipRenewalEligibility;
use App\Services\WorkflowTransitionService;
use App\Support\Roles;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;
 
final class TrainingController extends Controller
{
    use ResolvesTalentGroup;

    private const MAX_EVALUATION_ATTEMPTS = 3;
    private const MAX_SCHOLAR_RENEWAL_ATTEMPTS = 3;
    private const PASSING_SCORE_PERCENT = ScholarshipRenewalEligibility::PASSING_SCORE;
    private const WAITLIST_SCORE_PERCENT = 60;
    private const MAX_TRAINING_CHAPTERS = 30;
    private const SECTION_A_ITEMS = 5;
    private const SECTION_B_ITEMS = 7;
    private const SECTION_C_ITEMS = 5;
    private const SECTION_A_WEIGHT = 25;
    private const SECTION_B_WEIGHT = 60;
    private const SECTION_C_WEIGHT = 15;
    private const MAX_INDICATOR_POINTS = 4;

    public function __construct(
        private NotificationService $notifications,
        private WorkflowTransitionService $workflowTransitions,
        private AccountDeactivationService $deactivation,
    )
    {
    }

    // ── Trainees ──────────────────────────────────────────────────────────────
 
    public function indexTrainees(Request $request): JsonResponse
    {
        $this->authorizeTrainingRead($request);
        $statusColumn = Trainee::statusColumn();
        $query = Trainee::with('user', 'application');
        $includeScholars = $request->boolean('include_scholars', false);

        if ($includeScholars) {
            abort_unless(in_array($request->user()->role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true), Response::HTTP_FORBIDDEN);
        }
 
        if ($request->user()->isDirectorOrEvaluator()) {
            $query->whereHas('user', function ($q) use ($request, $includeScholars) {
                $q->forTalentGroup($this->directorTalentGroup($request->user()));

                if (! $includeScholars) {
                    $q->where('role', '!=', 'scholar'); // Default: training views are trainee-focused
                }
            });
        } elseif (in_array($request->user()->role, ['ssfgo', 'cultural_arts_head'], true)) {
            if (! $includeScholars) {
                $query->whereHas('user', function ($q): void {
                    $q->where('role', '!=', 'scholar');
                });
            }
        } elseif (in_array($request->user()->role, ['student', 'trainee', 'scholar'], true)) {
            $query->where('user_id', $request->user()->id);
        }
 
        if ($request->filled('status')) {
            $query->where($statusColumn, $request->status);
        }
 
        $trainees = $query->paginate(20);
        $trainees->getCollection()->transform(function (Trainee $trainee): Trainee {
            $trainee->append('resolved_completion_rate');
            $trainee->completion_rate = (int) round($trainee->resolved_completion_rate);
            return $trainee;
        });

        return response()->json($trainees);
    }

    public function syncScholarTrainees(Request $request): JsonResponse
    {
        $this->authorizeTrainingRead($request);
        abort_unless(in_array($request->user()->role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true), Response::HTTP_FORBIDDEN);

        $this->ensureScholarTraineeProfiles($request);

        return response()->json(['synced' => true]);
    }

    private function ensureScholarTraineeProfiles(Request $request): void
    {
        $actor = $request->user();

        $scholarQuery = User::query()
            ->select('id')
            ->where('role', 'scholar');

        if ($actor->isDirectorOrEvaluator()) {
            $scholarQuery->forTalentGroup($this->directorTalentGroup($actor));
        } elseif (in_array($actor->role, ['student', 'trainee', 'scholar'], true)) {
            $scholarQuery->whereKey((int) $actor->id);
        }

        $scholarIds = $scholarQuery
            ->pluck('id')
            ->map(fn ($id): int => (int) $id)
            ->filter(fn (int $id): bool => $id > 0)
            ->all();

        foreach ($scholarIds as $scholarId) {
            $existing = Trainee::withTrashed()
                ->where('user_id', $scholarId)
                ->first();

            if ($existing) {
                if ($existing->trashed()) {
                    $existing->restore();
                }
                continue;
            }

            // insertOrIgnore: concurrent syncs hit the unique user_id index instead of failing.
            Trainee::query()->insertOrIgnore([
                'user_id' => $scholarId,
                'date_joined' => now()->toDateString(),
                'completion_rate' => 0,
                'current_status' => 'active',
                'total_expected_sessions' => 30,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }
 
    public function showTrainee(Request $request, Trainee $trainee): JsonResponse
    {
        $this->authorizeTrainee($request, $trainee);
        $trainee = $trainee->load('user', 'application', 'attendanceRecords', 'evaluations');
        $trainee->append('resolved_completion_rate');
        $trainee->completion_rate = (int) round($trainee->resolved_completion_rate);

        return response()->json(['data' => $trainee]);
    }
 
    private function assertFutureSlot(Trainee $trainee, ?string $scheduledAt, string $field): void
    {
        if ($scheduledAt === null || $scheduledAt === '') {
            return;
        }

        $when = Carbon::parse($scheduledAt);
        $current = $trainee->final_evaluation_scheduled_at;
        if ($current !== null && $when->equalTo(Carbon::parse($current))) {
            return;
        }

        if ($when->lessThanOrEqualTo(now())) {
            throw ValidationException::withMessages([$field => ['That time has already passed. Pick a later slot.']]);
        }

        if ($when->minute % 15 !== 0 || $when->second !== 0) {
            throw ValidationException::withMessages([$field => ['Evaluations must start on a 15-minute slot.']]);
        }
    }

    private function assertNoScheduleConflict(Trainee $trainee, ?string $scheduledAt, ?string $venue, string $field): void
    {
        if ($scheduledAt === null || $scheduledAt === '') {
            return;
        }

        $messages = app(ScheduleConflictService::class)->conflictsFor(
            Carbon::parse($scheduledAt),
            $venue,
            $trainee->user_id !== null ? (int) $trainee->user_id : null,
            $trainee->id,
        );

        if ($messages !== []) {
            throw ValidationException::withMessages([$field => $messages]);
        }
    }

    public function updateTrainee(Request $request, Trainee $trainee): JsonResponse
    {
        $this->authorizeTrainee($request, $trainee, true);
        $trainee->loadMissing('user');
        $hasFinalEvalScheduledAt = Schema::hasColumn('trainees', 'final_evaluation_scheduled_at');
        $hasFinalEvalVenue = Schema::hasColumn('trainees', 'final_evaluation_venue');
        $hasFinalEvalScheduleColumns = $hasFinalEvalScheduledAt && $hasFinalEvalVenue;
        $hasRenewalEvalScheduledAt = Schema::hasColumn('trainees', 'renewal_evaluation_scheduled_at');
        $hasRenewalEvalVenue = Schema::hasColumn('trainees', 'renewal_evaluation_venue');
        $hasRenewalEvalScheduleColumns = $hasRenewalEvalScheduledAt && $hasRenewalEvalVenue;
        $hasChapterColumn = Schema::hasColumn('trainees', 'chapter');
        $hasChapterNumberColumn = Schema::hasColumn('trainees', 'chapter_number');

        $beforeChapterLabel = null;
        if ($hasChapterColumn) {
            $beforeChapterLabel = $trainee->chapter;
        } elseif ($hasChapterNumberColumn) {
            $beforeChapterNumber = (int) ($trainee->chapter_number ?? 0);
            $beforeChapterLabel = $beforeChapterNumber > 0 ? 'Chapter ' . $beforeChapterNumber : null;
        }

        $before = [
            'status' => $trainee->status,
            'instrument' => $trainee->instrument,
            'voice' => $trainee->voice,
            'chapter' => $beforeChapterLabel,
            'completion_rate' => $trainee->completion_rate,
            'chapters_completed' => $trainee->chapters_completed,
            'final_evaluation_scheduled_at' => $hasFinalEvalScheduledAt ? $trainee->final_evaluation_scheduled_at : null,
            'final_evaluation_venue' => $hasFinalEvalVenue ? $trainee->final_evaluation_venue : null,
            'renewal_evaluation_scheduled_at' => $hasRenewalEvalScheduledAt ? $trainee->renewal_evaluation_scheduled_at : null,
            'renewal_evaluation_venue' => $hasRenewalEvalVenue ? $trainee->renewal_evaluation_venue : null,
        ];

        $data = $request->validate([
            'status'                  => ['nullable', 'in:active,inactive,completed,dropped'],
            'current_status'          => ['nullable', 'in:active,inactive,completed,dropped'],
            'member_status'           => ['nullable', 'in:active,inactive,graduated'],
            'instrument'              => ['nullable', 'string'],
            'voice'                   => ['nullable', 'string'],
            'deactivation_note'       => ['nullable', 'string', 'max:2000'],
            'chapter'                 => ['nullable', 'string'],
            'chapters_completed'      => ['nullable', 'array'],
            'chapters_completed.*'    => ['boolean'],
            'total_expected_sessions' => ['nullable', 'integer'],
        ]);
        $requestedMemberStatus = $data['member_status'] ?? null;
        unset($data['member_status']);

        if ($requestedMemberStatus !== null) {
            if ((string) $trainee->user?->role !== 'scholar') {
                throw ValidationException::withMessages([
                    'member_status' => ['Only scholar accounts can have a member status.'],
                ]);
            }

            if (array_key_exists('status', $data) || array_key_exists('current_status', $data)) {
                throw ValidationException::withMessages([
                    'member_status' => ['Update scholar standing separately from the trainee training status.'],
                ]);
            }

            if (! Schema::hasColumn('users', 'member_status')) {
                throw ValidationException::withMessages([
                    'member_status' => ['Scholar status is not available yet. Please run database migrations first.'],
                ]);
            }
        } elseif (
            (string) $trainee->user?->role === 'scholar'
            && (array_key_exists('status', $data) || array_key_exists('current_status', $data))
        ) {
            throw ValidationException::withMessages([
                'member_status' => ['Use member_status to change a scholar account standing.'],
            ]);
        }

        if ($request->has('final_evaluation_scheduled_at') || $request->has('final_evaluation_venue')) {
            if (! $hasFinalEvalScheduleColumns) {
                throw ValidationException::withMessages([
                    'final_evaluation_schedule' => ['Final evaluation scheduling is not available yet. Please run database migrations first.'],
                ]);
            }

            $scheduleData = $request->validate([
                'final_evaluation_scheduled_at' => ['nullable', 'date'],
                'final_evaluation_venue'  => ['nullable', 'string', 'max:200'],
            ]);

            $this->assertFutureSlot($trainee, $scheduleData['final_evaluation_scheduled_at'] ?? null, 'final_evaluation_scheduled_at');
            $this->assertNoScheduleConflict($trainee, $scheduleData['final_evaluation_scheduled_at'] ?? null, $scheduleData['final_evaluation_venue'] ?? null, 'final_evaluation_scheduled_at');

            $data = [...$data, ...$scheduleData];
        }

        if ($request->has('renewal_evaluation_scheduled_at') || $request->has('renewal_evaluation_venue')) {
            if (! $hasRenewalEvalScheduleColumns) {
                throw ValidationException::withMessages([
                    'renewal_evaluation_schedule' => ['Renewal evaluation scheduling is not available yet. Please run database migrations first.'],
                ]);
            }

            $scheduleData = $request->validate([
                'renewal_evaluation_scheduled_at' => ['nullable', 'date'],
                'renewal_evaluation_venue' => ['nullable', 'string', 'max:200'],
            ]);

            $this->assertNoScheduleConflict($trainee, $scheduleData['renewal_evaluation_scheduled_at'] ?? null, $scheduleData['renewal_evaluation_venue'] ?? null, 'renewal_evaluation_scheduled_at');

            $data = [...$data, ...$scheduleData];
        }

        if (array_key_exists('status', $data) && ! array_key_exists('current_status', $data)) {
            $data['current_status'] = $data['status'];
        }

        if (array_key_exists('current_status', $data) && ! array_key_exists('status', $data)) {
            $data['status'] = $data['current_status'];
        }

        if (array_key_exists('chapters_completed', $data) && is_array($data['chapters_completed'])) {
            $normalizedChapters = [];
            foreach ($data['chapters_completed'] as $chapter => $isCompleted) {
                $normalizedChapters[(string) $chapter] = (bool) $isCompleted;
            }
            $data['chapters_completed'] = $normalizedChapters;

            // Treat chapter map as source-of-truth and always derive completion.
            $total = (int) ($data['total_expected_sessions'] ?? $trainee->total_expected_sessions ?? 30);
            $total = max(1, $total);
            $completed = count(array_filter($normalizedChapters, fn ($v) => (bool) $v));
            $data['completion_rate'] = (int) round(($completed / $total) * 100);
        }

        if (array_key_exists('chapter', $data)) {
            $chapterValue = trim((string) ($data['chapter'] ?? ''));

            if ($hasChapterNumberColumn) {
                $chapterNumber = 0;
                if (preg_match('/(\d+)/', $chapterValue, $matches) === 1) {
                    $chapterNumber = (int) ($matches[1] ?? 0);
                }

                $data['chapter_number'] = $chapterNumber > 0 ? $chapterNumber : null;
            }

            if (! $hasChapterColumn) {
                unset($data['chapter']);
            }
        }

        $marksChapterComplete = is_array($data['chapters_completed'] ?? null)
            && in_array(true, $data['chapters_completed'], true);
        $setsCurrentChapter = trim((string) ($data['chapter'] ?? '')) !== '';
        $setsCompletionRate = (int) ($data['completion_rate'] ?? 0) > 0;
        if ($marksChapterComplete || $setsCurrentChapter || $setsCompletionRate) {
            $this->ensureTrainingAllocation(
                $trainee,
                (string) ($data['instrument'] ?? $trainee->instrument ?? ''),
                (string) ($data['voice'] ?? $trainee->voice ?? ''),
            );
        }

        if (is_array($data['chapters_completed'] ?? null)) {
            $this->assertNewChaptersHavePassingEvaluations($trainee, $data['chapters_completed']);
        }
 
        DB::transaction(function () use ($trainee, $data, $requestedMemberStatus): void {
            $trainee->update($data);

            if ($requestedMemberStatus !== null) {
                $trainee->user?->forceFill(['member_status' => $requestedMemberStatus])->save();
            }
        });

        $trainee = $trainee->fresh('user');
        $userId = (int) ($trainee->user_id ?? 0);

        $currentChapterLabel = null;
        if ($hasChapterColumn) {
            $currentChapterLabel = $trainee->chapter;
        } elseif ($hasChapterNumberColumn) {
            $currentChapterNumber = (int) ($trainee->chapter_number ?? 0);
            $currentChapterLabel = $currentChapterNumber > 0 ? 'Chapter ' . $currentChapterNumber : null;
        }

        $moduleChanged = $before['chapter'] !== $currentChapterLabel
            || (int) ($before['completion_rate'] ?? -1) !== (int) ($trainee->completion_rate ?? -1)
            || json_encode($before['chapters_completed']) !== json_encode($trainee->chapters_completed);

        if ($moduleChanged) {
            $moduleLabel = $currentChapterLabel ?: 'your assigned module';
            $progress = $trainee->completion_rate !== null ? (int) $trainee->completion_rate . '%' : 'updated';

            $this->notifications->notifyUser(
                $userId,
                'Training module progress updated',
                "Your module progress was updated. Current module: {$moduleLabel}. Completion: {$progress}.",
                'evaluation',
                (string) $trainee->id,
                '/dashboard?view=training',
            );
        }

        if ($before['instrument'] !== $trainee->instrument || $before['voice'] !== $trainee->voice) {
            $assignment = $trainee->instrument ?: ($trainee->voice ?: 'updated assignment');

            $this->notifications->notifyUser(
                $userId,
                'Training assignment updated',
                "Your instrument/voice assignment is now {$assignment}.",
                'instrument',
                (string) $trainee->id,
                '/dashboard?view=member-profile',
            );
        }

        if ($before['status'] !== $trainee->status) {
            $this->notifications->notifyUser(
                $userId,
                'Training status updated',
                'Your training status has been updated to ' . (string) $trainee->status . '.',
                'general',
                (string) $trainee->id,
                '/dashboard?view=training',
            );
        }

        if ($requestedMemberStatus !== null) {
            $this->notifications->notifyUser(
                $userId,
                'Scholar standing updated',
                'Your scholar standing has been updated to ' . $requestedMemberStatus . '.',
                'general',
                (string) $trainee->id,
                '/dashboard?view=scholarship',
            );
        }

        if (
            $hasFinalEvalScheduleColumns &&
            (
                (string) ($before['final_evaluation_scheduled_at'] ?? '') !== (string) ($trainee->final_evaluation_scheduled_at ?? '')
                || (string) ($before['final_evaluation_venue'] ?? '') !== (string) ($trainee->final_evaluation_venue ?? '')
            )
        ) {
            $schedule = $trainee->final_evaluation_scheduled_at
                ? $trainee->final_evaluation_scheduled_at->format('M d, Y h:i A')
                : null;
            $venue = $trainee->final_evaluation_venue;

            $message = $schedule
                ? 'Your final evaluation has been scheduled for '
                    . $schedule . ($venue ? ' at ' . $venue . '.' : '.')
                : 'Your final evaluation schedule has been cleared.';

            $this->notifications->notifyUser(
                $userId,
                'Final evaluation schedule updated',
                $message,
                'evaluation',
                (string) $trainee->id,
                '/dashboard?view=training',
            );
        }

        if (
            $hasRenewalEvalScheduleColumns &&
            (
                (string) ($before['renewal_evaluation_scheduled_at'] ?? '') !== (string) ($trainee->renewal_evaluation_scheduled_at ?? '')
                || (string) ($before['renewal_evaluation_venue'] ?? '') !== (string) ($trainee->renewal_evaluation_venue ?? '')
            )
        ) {
            $schedule = $trainee->renewal_evaluation_scheduled_at
                ? $trainee->renewal_evaluation_scheduled_at->format('M d, Y h:i A')
                : null;
            $venue = $trainee->renewal_evaluation_venue;
            $message = $schedule
                ? 'Your renewal evaluation has been scheduled for ' . $schedule . ($venue ? ' at ' . $venue . '.' : '.')
                : 'Your renewal evaluation schedule has been cleared.';

            $this->notifications->notifyUser(
                $userId,
                'Renewal evaluation schedule updated',
                $message,
                'evaluation',
                (string) $trainee->id,
                '/dashboard?view=scholarship&section=renewal',
            );
        }

        $updatedTrainee = $trainee->fresh('user');
    $updatedTrainee->append('resolved_completion_rate');
        $updatedTrainee->completion_rate = (int) round($updatedTrainee->resolved_completion_rate);

        return response()->json(['data' => $updatedTrainee]);
    }
 
    public function destroyTrainee(Request $request, Trainee $trainee): JsonResponse
    {
        $this->authorizeTrainee($request, $trainee, true);
        $trainee->delete();
        return response()->json(['message' => 'Trainee deleted.']);
    }
 
    public function traineeStats(Request $request, Trainee $trainee): JsonResponse
    {
        $this->authorizeTrainee($request, $trainee);
        $trainee->loadMissing('user');
        $eligibleFrom = $trainee->user?->role === 'scholar'
            ? ($trainee->became_scholar_at ?? $trainee->date_joined)
            : $trainee->date_joined;
        $from = $eligibleFrom !== null ? Carbon::parse($eligibleFrom)->toDateString() : '1970-01-01';

        [$attended, $absent, $excused] = ScholarshipRenewalAttendance::rehearsalCounts($trainee, $from, today()->toDateString());
        $total    = $attended + $absent + intdiv($excused, 3);
        $rate     = $total > 0 ? ($attended / $total) * 100 : 0;
 
        return response()->json([
            'data' => [
                'trainee'         => tap($trainee->load('user'), fn (Trainee $loaded) => $loaded->append('resolved_completion_rate')),
                'attendance_rate' => $rate,
                'attended'        => $attended,
                'total_sessions'  => $total,
                'completion_rate' => (int) round($trainee->resolved_completion_rate),
            ],
        ]);
    }
 
    // ── Attendance ────────────────────────────────────────────────────────────

    public function indexAttendanceSessions(Request $request): JsonResponse
    {
        $this->authorizeTrainingRead($request);
        $actor = $request->user();
        $isPersonalView = in_array($actor->role, ['student', 'trainee', 'scholar'], true);
        $traineeId = $isPersonalView
            ? (int) (Trainee::query()->where('user_id', $actor->id)->value('id') ?? 0)
            : null;
        $group = in_array($actor->role, [...Roles::DIRECTOR_LEVEL, 'student', 'trainee', 'scholar'], true)
            ? ($actor->isDirectorOrEvaluator() ? $this->directorTalentGroup($actor) : trim((string) $actor->talent_group))
            : null;
        // An evaluator has no home group, so an optional talent_group narrows the list to one group.
        if ($actor->isEvaluator() && trim((string) $request->input('talent_group')) !== '') {
            $group = $this->evaluatorAttendanceGroup($request);
        }

        if ($group !== null) {
            if ($actor->isDirectorOrEvaluator()) {
                abort_unless($group !== '', Response::HTTP_FORBIDDEN);
            }
            $sessions = TrainingSession::query()
                ->where('talent_group', $group)
                ->orderBy('session_date')
                ->get();
        } else {
            $sessions = $group === null && ! $isPersonalView
                ? TrainingSession::query()->orderBy('session_date')->get()
                : collect();
        }

        $dateKeys = $sessions
            ->map(fn (TrainingSession $session): string => $session->session_date->toDateString())
            ->unique()
            ->values();

        $attendanceQuery = AttendanceRecord::query()->whereIn(DB::raw('DATE(session_date)'), $dateKeys);
        if ($actor->isDirectorOrEvaluator()) {
            $attendanceQuery->whereHas(
                'trainee.user',
                fn ($query) => $query->forTalentGroup($group)
            );
        } elseif ($isPersonalView) {
            $attendanceQuery->where('trainee_id', $traineeId > 0 ? $traineeId : 0);
        }
        $attendanceByDate = [];
        $markedAtByDate = [];
        foreach ($attendanceQuery->get(['session_date', 'trainee_id', 'status', 'updated_at']) as $record) {
            $date = $record->session_date->toDateString();
            $attendanceByDate[$date][(string) $record->trainee_id] = $record->status;
            if ($record->status !== 'unmarked' && $record->updated_at) {
                $markedAtByDate[$date][(string) $record->trainee_id] = $record->updated_at->toIso8601String();
            }
        }

        $sessionsByDate = [];
        foreach ($sessions as $session) {
            $date = $session->session_date->toDateString();
            if (
                ! isset($sessionsByDate[$date])
                || ($group !== null && $session->talent_group === $group)
            ) {
                $sessionsByDate[$date] = [
                    'session_date' => $date,
                    'no_practice' => $session->no_practice,
                    'attendees' => (object) ($attendanceByDate[$date] ?? []),
                    'marked_at' => (object) ($markedAtByDate[$date] ?? []),
                ];
            }
        }

        return response()->json(['data' => array_values($sessionsByDate)]);
    }

    public function storeAttendanceSession(Request $request): JsonResponse
    {
        $this->authorizeTrainingRead($request);
        $data = $request->validate([
            'session_date' => ['required', 'date'],
            'no_practice' => ['sometimes', 'boolean'],
        ]);
        $group = $this->attendanceWriteGroup($request);

        abort_unless($group !== '', Response::HTTP_FORBIDDEN);

        $session = TrainingSession::query()->updateOrCreate(
            [
                'session_date' => Carbon::parse((string) $data['session_date'])->toDateString(),
                'talent_group' => $group,
            ],
            ['no_practice' => $data['no_practice'] ?? false],
        );

        return response()->json([
            'message' => 'Training session saved.',
            'data' => [
                'session_date' => $session->session_date->toDateString(),
                'no_practice' => $session->no_practice,
            ],
        ]);
    }

    public function indexAttendance(Request $request): JsonResponse
    {
        $this->authorizeTrainingRead($request);
        $query = AttendanceRecord::with('trainee.user');
 
        if ($request->user()->isDirectorOrEvaluator()) {
            $query->whereHas('trainee.user', fn($q2) => $q2->forTalentGroup($this->directorTalentGroup($request->user())));
        } elseif (in_array($request->user()->role, ['student', 'trainee', 'scholar'], true)) {
            $traineeId = Trainee::query()->where('user_id', $request->user()->id)->value('id');
            if ($traineeId) {
                $query->where('trainee_id', $traineeId);
            } else {
                $query->whereRaw('1 = 0');
            }
        }

        if ($request->filled('trainee_id')) {
            $query->where('trainee_id', $request->trainee_id);
        }
 
        if ($request->filled('date_from')) {
            $query->where('session_date', '>=', $request->date_from);
        }
        if ($request->filled('date_to')) {
            $query->where('session_date', '<=', $request->date_to);
        }
 
        return response()->json(['data' => $query->orderByDesc('session_date')->get()]);
    }
 
    public function batchUpsertAttendance(Request $request): JsonResponse
    {
        $this->authorizeTrainingRead($request);
        $data = $request->validate([
            'session_date' => ['required', 'date'],
            'no_practice'  => ['boolean'],
            'records'      => ['required', 'array'],
            'records.*.trainee_id' => ['required', 'integer', 'exists:trainees,id'],
            // "excused" is set only by reviewAttendanceExcuse when a director approves an excuse request.
            'records.*.status'     => ['required', 'in:present,absent,unmarked'],
        ]);

        if ($request->user()->isDirectorOrEvaluator() && Carbon::parse((string) $data['session_date'])->toDateString() !== today()->toDateString()) {
            return response()->json(['message' => 'Attendance can only be recorded on the day of the rehearsal.'], 422);
        }

        $recordTraineeIds = collect($data['records'])
            ->pluck('trainee_id')
            ->filter()
            ->map(fn ($id): int => (int) $id)
            ->all();
        $eligibleTrainees = Trainee::query()
            ->with('user')
            ->whereIn('id', $recordTraineeIds)
            ->get()
            ->keyBy('id');

        $group = $this->attendanceWriteGroup($request);
        abort_unless($group !== '', Response::HTTP_FORBIDDEN);
        $affectedUserIds = [];
        $skippedTraineeIds = [];

        DB::transaction(function () use ($data, $eligibleTrainees, $request, $group, &$affectedUserIds, &$skippedTraineeIds): void {
            TrainingSession::query()->updateOrCreate(
                [
                    'session_date' => Carbon::parse((string) $data['session_date'])->toDateString(),
                    'talent_group' => $group,
                ],
                ['no_practice' => $data['no_practice'] ?? false],
            );

            foreach ($data['records'] as $record) {
                $status = $record['status'];
                $traineeId = (int) $record['trainee_id'];

                $trainee = $eligibleTrainees->get($traineeId);
                abort_unless($trainee !== null, Response::HTTP_UNPROCESSABLE_ENTITY);
                $this->authorizeTrainee($request, $trainee, true);
                // An evaluator's session is stamped with the named group, so every trainee in it must belong to that group.
                if ($request->user()->isEvaluator()) {
                    abort_unless($trainee->user?->talent_group === $group, Response::HTTP_UNPROCESSABLE_ENTITY);
                }
                $eligibleFrom = $trainee?->user?->role === 'scholar'
                    ? ($trainee?->became_scholar_at ?? $trainee?->date_joined)
                    : $trainee?->date_joined;
                if ($eligibleFrom && Carbon::parse((string) $data['session_date'])->toDateString() < Carbon::parse((string) $eligibleFrom)->toDateString()) {
                    $skippedTraineeIds[] = $traineeId;
                    continue;
                }

                $lookup = [
                    'session_date' => $data['session_date'],
                    'trainee_id' => $traineeId,
                ];

                AttendanceRecord::updateOrCreate($lookup, [
                    'trainee_id'   => $traineeId,
                    'status'       => $status,
                    'no_practice'  => $data['no_practice'] ?? false,
                ]);

                $resolvedUserId = (int) Trainee::query()->whereKey($traineeId)->value('user_id');
                if ($status !== 'unmarked' && $resolvedUserId > 0) {
                    $affectedUserIds[] = $resolvedUserId;
                }
            }
        });

        $affectedUserIds = array_values(array_unique(array_filter(array_map('intval', $affectedUserIds))));
        if (count($affectedUserIds) > 0) {
            $this->notifications->notifyUserIdsDedupedRecent(
                $affectedUserIds,
                'Attendance updated',
                'Your attendance for session date ' . (string) $data['session_date'] . ' was recorded or updated.',
                'attendance',
                (string) $data['session_date'],
                '/dashboard?view=training',
                15,
            );
        }
 
        $skippedTraineeIds = array_values(array_unique($skippedTraineeIds));
        $message = $skippedTraineeIds === []
            ? 'Attendance saved.'
            : 'Attendance saved. ' . count($skippedTraineeIds) . ' trainee(s) were skipped because the session is before their start date.';

        return response()->json([
            'message' => $message,
            'session_date' => $data['session_date'],
            'skipped_trainee_ids' => $skippedTraineeIds,
        ]);
    }

    public function deleteAttendanceSession(Request $request, string $sessionDate): JsonResponse
    {
        $this->authorizeTrainingRead($request);
        $request->validate([
            'sessionDate' => ['sometimes'],
        ]);
        $group = $this->attendanceScopeGroup($request);

        $query = AttendanceRecord::query()->whereDate('session_date', $sessionDate);

        if ($request->user()->isDirectorOrEvaluator()) {
            $query->whereHas('trainee.user', fn($q2) => $q2->forTalentGroup($group));
        } elseif (in_array($request->user()->role, ['student', 'trainee', 'scholar'], true)) {
            $traineeId = Trainee::query()->where('user_id', $request->user()->id)->value('id');
            if ($traineeId) {
                $query->where('trainee_id', $traineeId);
            } else {
                $query->whereRaw('1 = 0');
            }
        }

        $rows = (clone $query)->get(['trainee_id'])->map(fn ($row): array => [
            'trainee_id' => $row->trainee_id,
        ])->all();
        $affectedUserIds = $this->resolveAttendanceUserIds($rows);
        [$deleted, $deletedSessions] = DB::transaction(function () use ($query, $sessionDate, $group): array {
            $deletedRecords = $query->delete();
            $sessionQuery = TrainingSession::query()->whereDate('session_date', $sessionDate);
            if ($group !== null) {
                $sessionQuery->where('talent_group', $group);
            }

            return [$deletedRecords, $sessionQuery->delete()];
        });

        if ($deleted > 0 && count($affectedUserIds) > 0) {
            $this->notifications->notifyUserIdsDedupedRecent(
                $affectedUserIds,
                'Attendance session removed',
                'Attendance records for session date ' . $sessionDate . ' were removed.',
                'attendance',
                $sessionDate,
                '/dashboard?view=training',
                30,
            );
        }

        return response()->json([
            'message' => 'Attendance session deleted.',
            'deleted' => $deleted,
            'session_deleted' => $deletedSessions > 0,
            'session_date' => $sessionDate,
        ]);
    }

    public function clearAttendance(Request $request): JsonResponse
    {
        $this->authorizeTrainingRead($request);
        $group = $this->attendanceScopeGroup($request);
        $query = AttendanceRecord::query();

        if ($request->user()->isDirectorOrEvaluator()) {
            $query->whereHas('trainee.user', fn($q2) => $q2->forTalentGroup($group));
        } elseif (in_array($request->user()->role, ['student', 'trainee', 'scholar'], true)) {
            $traineeId = Trainee::query()->where('user_id', $request->user()->id)->value('id');
            if ($traineeId) {
                $query->where('trainee_id', $traineeId);
            } else {
                $query->whereRaw('1 = 0');
            }
        }

        $rows = (clone $query)->get(['trainee_id'])->map(fn ($row): array => [
            'trainee_id' => $row->trainee_id,
        ])->all();
        $affectedUserIds = $this->resolveAttendanceUserIds($rows);

        [$deleted, $deletedSessions] = DB::transaction(function () use ($query, $group): array {
            $deletedRecords = $query->delete();
            $sessionQuery = TrainingSession::query();
            if ($group !== null) {
                $sessionQuery->where('talent_group', $group);
            }

            return [$deletedRecords, $sessionQuery->delete()];
        });

        if ($deleted > 0 && count($affectedUserIds) > 0) {
            $this->notifications->notifyUserIdsDedupedRecent(
                $affectedUserIds,
                'Attendance records cleared',
                'Attendance records were cleared by an administrator/director.',
                'attendance',
                null,
                '/dashboard?view=training',
                30,
            );
        }

        return response()->json([
            'message' => 'Attendance records cleared.',
            'deleted' => $deleted,
            'sessions_deleted' => $deletedSessions,
        ]);
    }
 
    public function toggleNoPractice(Request $request, AttendanceRecord $record): JsonResponse
    {
        abort_unless($record->trainee !== null, Response::HTTP_NOT_FOUND);
        $this->authorizeTrainee($request, $record->trainee, true);
        $record->update(['no_practice' => ! $record->no_practice]);
        return response()->json(['message' => 'Toggled.', 'no_practice' => $record->no_practice]);
    }

    /**
     * @param array<int,array{trainee_id:mixed}> $rows
     * @return array<int,int>
     */
    private function resolveAttendanceUserIds(array $rows): array
    {
        $traineeIds = [];

        foreach ($rows as $row) {
            $traineeId = isset($row['trainee_id']) ? (int) $row['trainee_id'] : 0;

            if ($traineeId > 0) {
                $traineeIds[] = $traineeId;
            }
        }

        $traineeUserIds = count($traineeIds) > 0
            ? Trainee::query()->whereIn('id', array_values(array_unique($traineeIds)))->pluck('user_id')->map(fn ($id) => (int) $id)->all()
            : [];

        return array_values(array_unique(array_filter($traineeUserIds)));
    }
 
    // ── Evaluations ───────────────────────────────────────────────────────────
 
    public function indexEvaluations(Request $request): JsonResponse
    {
        $this->authorizeTrainingRead($request);
        $query = Evaluation::with('trainee.user', 'trainee.application', 'evaluator');
 
        if ($request->user()->isDirectorOrEvaluator()) {
            $query->whereHas('trainee.user', fn($q) => $q->forTalentGroup($this->directorTalentGroup($request->user())));
        } elseif (in_array($request->user()->role, ['student', 'trainee', 'scholar'], true)) {
            $traineeId = Trainee::query()->where('user_id', $request->user()->id)->value('id');
            if (! $traineeId) {
                return response()->json(['data' => []]);
            }
            $query->where('trainee_id', $traineeId);
        }
 
        if ($request->filled('trainee_id')) {
            $query->where('trainee_id', $request->trainee_id);
        }
 
        $rows = $query->orderByDesc('evaluation_date')->orderByDesc('id')->get();

        $grouped = $rows->groupBy(fn (Evaluation $evaluation): string => $this->evaluationAttemptGroupKey($evaluation));
        $highestByGroup = [];
        $attemptsByGroup = [];

        foreach ($grouped as $key => $evaluationsInGroup) {
            $attemptsByGroup[$key] = $evaluationsInGroup->count();

            // Single comparator: rating first, then newer date, then higher id as tie-breaker.
            $highest = $evaluationsInGroup->sort(function (Evaluation $a, Evaluation $b): int {
                $byRating = (float) ($b->rating ?? 0) <=> (float) ($a->rating ?? 0);
                if ($byRating !== 0) {
                    return $byRating;
                }
                $byDate = $this->evaluationSortTimestamp($b) <=> $this->evaluationSortTimestamp($a);
                return $byDate !== 0 ? $byDate : ((int) $b->id <=> (int) $a->id);
            })->first();

            $highestByGroup[$key] = $highest?->id;
        }

        $rows->each(function (Evaluation $evaluation) use ($attemptsByGroup, $highestByGroup): void {
            $groupKey = $this->evaluationAttemptGroupKey($evaluation);
            $attemptsUsed = (int) ($attemptsByGroup[$groupKey] ?? 0);
            $evaluation->setAttribute('attempts_used', $attemptsUsed);
            $maxAttempts = $evaluation->evaluation_type === 'scholar_renewal'
                ? self::MAX_SCHOLAR_RENEWAL_ATTEMPTS
                : self::MAX_EVALUATION_ATTEMPTS;
            $evaluation->setAttribute('attempts_remaining', max(0, $maxAttempts - $attemptsUsed));
            $evaluation->setAttribute('is_highest_attempt', (int) ($highestByGroup[$groupKey] ?? 0) === (int) $evaluation->id);
        });

        return response()->json(['data' => $rows]);
    }
 
    public function storeEvaluation(Request $request): JsonResponse
    {
        $data = $request->validate([
            'trainee_id'             => ['required', 'integer', 'exists:trainees,id'],
            'rating'                 => ['required', 'integer', 'min:1', 'max:100'],
            'recommendation'         => ['required', 'in:continue,probation,waitlisted,discontinue'],
            'evaluation_date'        => ['required', 'date'],
            'evaluation_type'        => ['nullable', 'in:chapter,trainee_final,scholar_renewal'],
            'chapter_number'         => ['nullable', 'integer', 'min:1', 'max:' . self::MAX_TRAINING_CHAPTERS, 'required_if:evaluation_type,chapter'],
            'semester'               => ['required_if:evaluation_type,scholar_renewal', 'nullable', 'string', 'max:50'],
            'academic_year'          => ['required_if:evaluation_type,scholar_renewal', 'nullable', 'string', 'max:10'],
            'adjectival_rating'      => ['nullable', 'string'],
            'recommend_for_renewal'  => ['nullable', 'boolean'],
            'scholarship_percentage' => ['nullable', 'integer', 'min:0', 'max:100'],
            'notes'                  => ['nullable', 'string'],
            'strengths'              => ['nullable', 'string'],
            'improvements'           => ['nullable', 'string'],
            'section_a'              => ['nullable', 'array', 'size:' . self::SECTION_A_ITEMS],
            'section_a.*'            => ['nullable', 'integer', 'in:1,2,3,4'],
            'section_b'              => ['nullable', 'array', 'size:' . self::SECTION_B_ITEMS],
            'section_b.*'            => ['nullable', 'integer', 'in:1,2,3,4'],
            'section_c'              => ['nullable', 'array', 'size:' . self::SECTION_C_ITEMS],
            'section_c.*'            => ['nullable', 'integer', 'in:1,2,3,4'],
            'status'                 => ['nullable', 'in:draft,submitted'],
        ]);
        $trainee = Trainee::query()->findOrFail((int) $data['trainee_id']);
        $this->authorizeTrainee($request, $trainee, true);

        $evaluationType = (string) ($data['evaluation_type'] ?? 'trainee_final');
        $chapterNumber = $evaluationType === 'chapter'
            ? (int) ($data['chapter_number'] ?? 0)
            : null;

        if ($evaluationType === 'chapter') {
            $this->ensureTrainingAllocation(
                $trainee,
                (string) ($trainee->instrument ?? ''),
                (string) ($trainee->voice ?? ''),
            );
        }

        if ($evaluationType === 'scholar_renewal') {
            $guard = $this->guardScholarRenewalEvaluation(
                $request,
                (int) $data['trainee_id'],
                (string) $data['semester'],
                (string) $data['academic_year'],
                null,
            );
            if ($guard !== null) {
                return $guard;
            }
        }

        if ($evaluationType === 'trainee_final') {
            $this->ensureFinalEvaluationIsScheduledToday($trainee);
        }

        $computedRating = $this->computeWeightedTotalScore(
            $data['section_a'] ?? null,
            $data['section_b'] ?? null,
            $data['section_c'] ?? null,
        );
        if ($computedRating !== null) {
            $data['rating'] = $computedRating;
        }
        if (in_array($evaluationType, ['trainee_final', 'scholar_renewal'], true)) {
            $data['scholarship_percentage'] = $this->scholarshipPercentageForScore((int) $data['rating']);
            $data['evaluation_date'] = Carbon::now()->toDateString();
        }
        if ($evaluationType === 'scholar_renewal' && ($data['recommend_for_renewal'] ?? null) === false) {
            $data['recommendation'] = 'discontinue';
        }
        if ($evaluationType === 'trainee_final') {
            $this->assertTraineeFinalRecommendationMatchesScore(
                (int) $data['rating'],
                (string) ($data['recommendation'] ?? 'discontinue'),
            );
        }

        if (
            $evaluationType === 'scholar_renewal'
            && (
                (int) $data['rating'] < self::PASSING_SCORE_PERCENT
                || ($data['recommend_for_renewal'] ?? null) === false
            )
            && trim((string) ($data['notes'] ?? '')) === ''
        ) {
            throw ValidationException::withMessages([
                'notes' => ['A reason is required when a scholar does not pass the renewal evaluation.'],
            ]);
        }

        $maxAttempts = $evaluationType === 'scholar_renewal'
            ? self::MAX_SCHOLAR_RENEWAL_ATTEMPTS
            : self::MAX_EVALUATION_ATTEMPTS;

        $evaluation = DB::transaction(function () use ($request, $data, $evaluationType, $chapterNumber, $maxAttempts): Evaluation {
            // Lock the trainee row so concurrent submissions count attempts serially.
            Trainee::query()->whereKey((int) $data['trainee_id'])->lockForUpdate()->firstOrFail();

            $attemptQuery = Evaluation::query()
                ->where('trainee_id', (int) $data['trainee_id'])
                ->where('evaluation_type', $evaluationType);

            if ($evaluationType === 'chapter') {
                $attemptQuery->where('chapter_number', $chapterNumber);
            } elseif ($evaluationType === 'scholar_renewal') {
                $attemptQuery
                    ->where('semester', (string) $data['semester'])
                    ->where('academic_year', (string) $data['academic_year']);
            }

            $attemptCount = (int) $attemptQuery->count();
            if ($attemptCount >= $maxAttempts) {
                throw ValidationException::withMessages([
                    'attempt_limit' => ['Maximum of ' . $maxAttempts . ' attempts reached for this evaluation.'],
                ]);
            }

            $evaluationPayload = [
                ...$data,
                'evaluator_id' => $request->user()->id,
                'status'       => $data['status'] ?? 'submitted',
                'evaluation_type' => $evaluationType,
                'chapter_number' => $chapterNumber,
                'attempt_no'    => $attemptCount + 1,
            ];

            if (Schema::hasColumn('evaluations', 'legacy_scale')) {
                $evaluationPayload['legacy_scale'] = false;
            }

            $created = Evaluation::create($evaluationPayload);
            $this->recordEvaluationRevision($request, $created, 'created', [], $created->getAttributes());

            return $created;
        });

        if ($evaluationType === 'scholar_renewal') {
            Scholarship::query()
                ->where('user_id', (int) $evaluation->trainee->user_id)
                ->whereNull('evaluation_id')
                ->where('status', 'pending')
                ->latest('id')
                ->first()
                ?->update(['evaluation_id' => $evaluation->id]);
        }

        $evaluation->load('trainee.user', 'evaluator');

        $this->notifications->notifyUser(
            (int) ($evaluation->trainee?->user_id ?? 0),
            'New evaluation available',
            'A new performance evaluation has been submitted for you.',
            'evaluation',
            (string) $evaluation->id,
            '/dashboard?view=training',
        );

        $traineeUser = $evaluation->trainee?->user;
        if ($evaluationType === 'trainee_final' && $traineeUser !== null) {
            $this->applyTraineeFinalOutcome($evaluation->trainee, $traineeUser, $evaluation);
        }

        return response()->json(['data' => $evaluation], Response::HTTP_CREATED);

    }
 
    private function recordEvaluationRevision(Request $request, Evaluation $evaluation, string $action, array $before, array $after): void
    {
        EvaluationRevision::query()->create([
            'evaluation_id' => $evaluation->id,
            'changed_by' => $request->user()?->id,
            'action' => $action,
            'before' => $before === [] ? null : $before,
            'after' => $after,
        ]);
    }

    public function showEvaluation(Request $request, Evaluation $evaluation): JsonResponse
    {
        abort_unless($evaluation->trainee !== null, Response::HTTP_NOT_FOUND);
        $this->authorizeTrainee($request, $evaluation->trainee);
        return response()->json(['data' => $evaluation->load('trainee.user', 'evaluator')]);
    }
 
    public function updateEvaluation(Request $request, Evaluation $evaluation): JsonResponse
    {
        abort_unless($evaluation->trainee !== null, Response::HTTP_NOT_FOUND);
        $this->authorizeTrainee($request, $evaluation->trainee, true);
        $data = $request->validate([
            'rating'                 => ['nullable', 'integer', 'min:1', 'max:100'],
            'recommendation'         => ['nullable', 'in:continue,probation,waitlisted,discontinue'],
            'evaluation_date'        => ['nullable', 'date'],
            'adjectival_rating'      => ['nullable', 'string'],
            'recommend_for_renewal'  => ['nullable', 'boolean'],
            'scholarship_percentage' => ['nullable', 'integer', 'min:0', 'max:100'],
            'notes'                  => ['nullable', 'string'],
            'strengths'              => ['nullable', 'string'],
            'improvements'           => ['nullable', 'string'],
            'section_a'              => ['nullable', 'array', 'size:' . self::SECTION_A_ITEMS],
            'section_a.*'            => ['nullable', 'integer', 'in:1,2,3,4'],
            'section_b'              => ['nullable', 'array', 'size:' . self::SECTION_B_ITEMS],
            'section_b.*'            => ['nullable', 'integer', 'in:1,2,3,4'],
            'section_c'              => ['nullable', 'array', 'size:' . self::SECTION_C_ITEMS],
            'section_c.*'            => ['nullable', 'integer', 'in:1,2,3,4'],
            'status'                 => ['nullable', 'in:draft,submitted'],
        ]);

        $computedRating = $this->computeWeightedTotalScore(
            $data['section_a'] ?? $evaluation->section_a,
            $data['section_b'] ?? $evaluation->section_b,
            $data['section_c'] ?? $evaluation->section_c,
        );

        if (($evaluation->evaluation_type ?? 'trainee_final') === 'scholar_renewal') {
            $guard = $this->guardScholarRenewalEvaluation(
                $request,
                (int) $evaluation->trainee_id,
                $evaluation->semester,
                $evaluation->academic_year,
                (int) $evaluation->id,
            );
            if ($guard !== null) {
                return $guard;
            }
        } elseif (($evaluation->evaluation_type ?? 'trainee_final') === 'trainee_final') {
            $this->ensureFinalEvaluationIsScheduledToday($evaluation->trainee);
        }
        if ($computedRating !== null) {
            $data['rating'] = $computedRating;
        }
        $evaluationType = (string) ($evaluation->evaluation_type ?? 'trainee_final');
        if (in_array($evaluationType, ['trainee_final', 'scholar_renewal'], true)) {
            $data['scholarship_percentage'] = $this->scholarshipPercentageForScore(
                (int) ($data['rating'] ?? $evaluation->rating ?? 0)
            );
            unset($data['evaluation_date']);
        }
        if ($evaluationType === 'scholar_renewal') {
            $recommendedForRenewal = array_key_exists('recommend_for_renewal', $data)
                ? $data['recommend_for_renewal']
                : $evaluation->recommend_for_renewal;
            if ($recommendedForRenewal === false) {
                $data['recommendation'] = 'discontinue';
            }
            $effectiveRating = (int) ($data['rating'] ?? $evaluation->rating ?? 0);
            $effectiveNotes = trim((string) ($data['notes'] ?? $evaluation->notes ?? ''));
            if (($effectiveRating < self::PASSING_SCORE_PERCENT || $recommendedForRenewal === false) && $effectiveNotes === '') {
                throw ValidationException::withMessages([
                    'notes' => ['A reason is required when a scholar does not pass the renewal evaluation.'],
                ]);
            }
        } elseif ($evaluationType === 'trainee_final') {
            $effectiveRating = (int) ($data['rating'] ?? $evaluation->rating ?? 0);
            $effectiveRecommendation = (string) ($data['recommendation'] ?? $evaluation->recommendation ?? 'discontinue');
            $this->assertTraineeFinalRecommendationMatchesScore($effectiveRating, $effectiveRecommendation);
        }

        $original = $evaluation->getOriginal();
        $evaluation->update($data);
        $changes = $evaluation->getChanges();
        unset($changes['updated_at']);
        if ($changes !== []) {
            $this->recordEvaluationRevision(
                $request,
                $evaluation,
                'updated',
                array_intersect_key($original, $changes),
                $changes,
            );
        }

        $fresh = $evaluation->fresh('trainee.user', 'evaluator');
        $traineeUser = $fresh->trainee?->user;
        if (($fresh->evaluation_type ?? 'trainee_final') === 'trainee_final' && $traineeUser !== null) {
            $this->applyTraineeFinalOutcome($fresh->trainee, $traineeUser, $fresh);
        }

        $this->notifications->notifyUser(
            (int) ($fresh->trainee?->user_id ?? 0),
            'Evaluation updated',
            'Your performance evaluation was updated.',
            'evaluation',
            (string) $fresh->id,
            '/dashboard?view=training',
        );
        return response()->json(['data' => $fresh]);
    }

    private function assertTraineeFinalRecommendationMatchesScore(int $rating, string $recommendation): void
    {
        $normalizedRecommendation = strtolower(trim($recommendation));

        $valid = match ($normalizedRecommendation) {
            'continue', 'probation' => $rating >= self::PASSING_SCORE_PERCENT,
            'waitlisted' => $rating >= self::WAITLIST_SCORE_PERCENT && $rating < self::PASSING_SCORE_PERCENT,
            'discontinue' => $rating < self::WAITLIST_SCORE_PERCENT,
            default => false,
        };

        if (! $valid) {
            throw ValidationException::withMessages([
                'recommendation' => ['Final recommendation does not match the required score range.'],
            ]);
        }
    }

    private function applyTraineeFinalOutcome(?Trainee $trainee, ?User $traineeUser, Evaluation $evaluation): void
    {
        if ($trainee === null || $traineeUser === null) {
            return;
        }

        $isSubmitted = strtolower((string) ($evaluation->status ?? 'submitted')) === 'submitted';
        $recommendation = strtolower((string) ($evaluation->recommendation ?? ''));

        if (Schema::hasColumn('trainees', 'is_probationary')) {
            $trainee->is_probationary = $isSubmitted && $recommendation === 'probation';
            $trainee->save();
        }

        if (! $isSubmitted) {
            $this->deactivation->cancel($traineeUser);
            return;
        }

        if ($recommendation === 'discontinue') {
            if ($traineeUser->deactivation_due_at === null) {
                $this->notifications->notifyUser(
                    (int) $traineeUser->id,
                    'Final evaluation not passed',
                    'You did not pass your final evaluation. Your account will be deactivated in ' . AccountDeactivationService::GRACE_DAYS . ' days.',
                    'evaluation',
                    (string) $evaluation->id,
                    '/dashboard?view=training',
                );
            }
            $this->deactivation->schedule($traineeUser);
            return;
        }

        $this->deactivation->cancel($traineeUser);
    }

    private function ensureFinalEvaluationIsScheduledToday(Trainee $trainee): void
    {
        $scheduledAt = $trainee->final_evaluation_scheduled_at;
        if ($scheduledAt === null || ! Carbon::parse($scheduledAt)->isSameDay(now())) {
            throw ValidationException::withMessages([
                'scheduled_at' => ['The final evaluation can only be submitted on its scheduled date.'],
            ]);
        }

        try {
            $this->workflowTransitions->assertTraineeReadyForFinalEvaluation($trainee);
        } catch (DomainException $exception) {
            throw ValidationException::withMessages([
                'trainee_id' => [$exception->getMessage()],
            ]);
        }
    }

    private function guardScholarRenewalEvaluation(
        Request $request,
        int $traineeId,
        ?string $semester,
        ?string $academicYear,
        ?int $exceptEvaluationId,
    ): ?JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isDirectorOrEvaluator()) {
            return response()->json(['message' => 'Only the talent group director can submit a renewal evaluation.'], Response::HTTP_FORBIDDEN);
        }

        $trainee = Trainee::query()->with('user')->find($traineeId);
        if (! $trainee) {
            return response()->json(['message' => 'Trainee record not found.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! User::query()
            ->whereKey((int) $trainee->user_id)
            ->forTalentGroup($this->directorTalentGroup($actor))
            ->exists()) {
            return response()->json(['message' => 'You can only evaluate scholars in your talent group.'], Response::HTTP_FORBIDDEN);
        }

        if (! Schema::hasColumn('trainees', 'renewal_evaluation_scheduled_at') || ! $trainee->renewal_evaluation_scheduled_at) {
            return response()->json(['message' => 'An evaluation schedule must be set before evaluating this scholar.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $scheduledAt = Carbon::parse((string) $trainee->renewal_evaluation_scheduled_at);
        if (! Carbon::now()->isSameDay($scheduledAt)) {
            return response()->json(['message' => 'The renewal evaluation can only be submitted on the scheduled day.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $record = AcademicRecord::query()
            ->where('user_id', (int) $trainee->user_id)
            ->where('semester', (string) $semester)
            ->where('year', (int) $academicYear)
            ->first();
        if ($blockReason = ScholarshipRenewalEligibility::evaluationBlockReason($record)) {
            return response()->json(['message' => $blockReason], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $alreadyPassed = Evaluation::query()
            ->where('trainee_id', (int) $traineeId)
            ->where('evaluation_type', 'scholar_renewal')
            ->where('semester', (string) $semester)
            ->where('academic_year', (string) $academicYear)
            ->where('rating', '>=', self::PASSING_SCORE_PERCENT)
            ->when($exceptEvaluationId !== null, fn ($query) => $query->whereKeyNot($exceptEvaluationId))
            ->exists();
        if ($alreadyPassed) {
            return response()->json(['message' => 'This scholar already passed the renewal evaluation for this term.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return null;
    }

    private function evaluationSortTimestamp(Evaluation $evaluation): int
    {
        return strtotime((string) ($evaluation->evaluation_date ?? $evaluation->created_at ?? '1970-01-01')) ?: 0;
    }

    private function evaluationAttemptGroupKey(Evaluation $evaluation): string
    {
        $type = (string) ($evaluation->evaluation_type ?? 'trainee_final');
        $chapterNumber = $type === 'chapter' ? (string) ($evaluation->chapter_number ?? 0) : '0';
        return implode('|', [
            (string) ($evaluation->trainee_id ?? ''),
            $type,
            $chapterNumber,
            $type === 'scholar_renewal' ? (string) ($evaluation->semester ?? '') : '',
            $type === 'scholar_renewal' ? (string) ($evaluation->academic_year ?? '') : '',
        ]);
    }

    private function computeWeightedTotalScore(?array $sectionA, ?array $sectionB, ?array $sectionC): ?int
    {
        if (! is_array($sectionA) || ! is_array($sectionB) || ! is_array($sectionC)) {
            return null;
        }

        $sectionAAverage = $this->computeSectionAverage($sectionA);
        $sectionBAverage = $this->computeSectionAverage($sectionB);
        $sectionCAverage = $this->computeSectionAverage($sectionC);

        $sectionAScore = ($sectionAAverage / self::MAX_INDICATOR_POINTS) * self::SECTION_A_WEIGHT;
        $sectionBScore = ($sectionBAverage / self::MAX_INDICATOR_POINTS) * self::SECTION_B_WEIGHT;
        $sectionCScore = ($sectionCAverage / self::MAX_INDICATOR_POINTS) * self::SECTION_C_WEIGHT;

        return (int) round($sectionAScore + $sectionBScore + $sectionCScore);
    }

    private function computeSectionAverage(array $section): float
    {
        $scores = array_values(array_filter(array_map(static fn ($value): float => (float) $value, $section), static fn (float $value): bool => is_finite($value)));
        if (count($scores) === 0) {
            return 0.0;
        }

        return array_sum($scores) / count($scores);
    }

    private function scholarshipPercentageForScore(int $score): int
    {
        return ScholarshipRenewalEligibility::scholarshipPercentageForScore($score);
    }

    /**
     * POST /api/v1/training/trainees/{trainee}/promote
     * Promote a trainee to scholar after passing their final evaluation.
     */
    public function promoteToScholar(Request $request, Trainee $trainee): JsonResponse
    {
        $this->authorizeTrainee($request, $trainee, true);
        try {
            $result = $this->workflowTransitions->promoteTraineeToScholar($trainee);
        } catch (DomainException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        /** @var Trainee $updatedTrainee */
        $updatedTrainee = $result['trainee'];
        $user = $result['user'];
        $evaluation = $result['evaluation'];
        $scholarship = $result['scholarship'];

        $this->notifications->notifyUser(
            (int) $user->id,
            'Final evaluation passed',
            'You passed your final evaluation. Your promotion to scholar is awaiting admin approval.',
            'acceptance',
            (string) $updatedTrainee->id,
            '/dashboard',
        );

        return response()->json([
            'message' => 'Final evaluation passed. The scholarship is sent to admin for approval.',
            'evaluation_id' => (int) $evaluation->id,
            'scholarship_id' => (int) $scholarship->id,
            'user' => [
                'id'           => $user->id,
                'name'         => $user->name,
                'email'        => $user->email,
                'role'         => $user->role,
                'talent_group' => $user->talent_group,
            ],
        ], Response::HTTP_OK);
    }

    /**
     * GET /training/excuses — trainees see their own; directors see their talent group; SSFGO and CAH see all.
     */
    public function indexAttendanceExcuses(Request $request): JsonResponse
    {
        $this->authorizeTrainingRead($request);

        $actor = $request->user();
        $query = TrainingAttendanceExcuse::query()->with(['trainee.user:id,name,email']);

        if ($actor->isDirectorOrEvaluator()) {
            $query->whereHas('trainee.user', fn ($q) => $q->forTalentGroup($this->directorTalentGroup($actor)));
        } elseif (in_array($actor->role, ['student', 'trainee', 'scholar'], true)) {
            $traineeId = Trainee::query()->where('user_id', $actor->id)->value('id');
            $query->where('trainee_id', (int) ($traineeId ?? 0));
        }

        if ($request->filled('status')) {
            $request->validate(['status' => ['in:pending,approved,rejected']]);
            $query->where('status', $request->string('status'));
        }

        return response()->json([
            'data' => $query->orderByDesc('session_date')->get(),
        ]);
    }

    /**
     * POST /training/excuses — a trainee requests an excused absence for one of their attendance sessions.
     */
    public function submitAttendanceExcuse(Request $request): JsonResponse
    {
        $trainee = Trainee::query()->where('user_id', $request->user()->id)->first();
        abort_unless($trainee !== null, Response::HTTP_FORBIDDEN);

        $data = $request->validate([
            'session_date' => ['required', 'date'],
            'reason' => ['required', 'string', 'min:10', 'max:2000'],
            'attachment' => ['nullable', 'file', 'mimes:pdf,doc,docx,jpg,jpeg,png', 'max:5120'],
        ]);

        $sessionDate = Carbon::parse($data['session_date'])->startOfDay();
        if ($sessionDate->copy()->addDays(2)->lte(now()->startOfDay())) {
            return response()->json(['message' => 'The two-day excuse window for this session has passed.'], 422);
        }

        $record = AttendanceRecord::query()
            ->where('trainee_id', $trainee->id)
            ->whereDate('session_date', $sessionDate->toDateString())
            ->first();

        if ($record?->status === 'present' || $record?->no_practice) {
            return response()->json(['message' => 'An excuse cannot be requested for this session.'], 422);
        }

        $alreadySubmitted = TrainingAttendanceExcuse::query()
            ->where('trainee_id', $trainee->id)
            ->whereDate('session_date', $sessionDate->toDateString())
            ->exists();

        if ($alreadySubmitted) {
            return response()->json(['message' => 'An excuse has already been submitted for this session.'], 422);
        }

        $attachment = $request->file('attachment');
        $excuse = TrainingAttendanceExcuse::query()->create([
            'trainee_id' => $trainee->id,
            'session_date' => $sessionDate->toDateString(),
            'reason' => $data['reason'],
            'attachment_path' => $attachment?->store('excuses/training', 'private'),
            'attachment_name' => $attachment?->getClientOriginalName(),
            'attachment_mime' => $attachment?->getMimeType(),
            'attachment_size' => $attachment?->getSize(),
            'status' => 'pending',
            'submitted_at' => now(),
        ]);

        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            array_filter([$trainee->user?->talent_group]),
            'Attendance excuse request',
            ($trainee->user?->name ?? 'A trainee') . ' requested an excuse for the session on ' . $sessionDate->toDateString() . '.',
            'attendance',
            (string) $excuse->id,
            '/dashboard?view=training',
        );

        return response()->json(['data' => $excuse->load('trainee.user:id,name,email')], Response::HTTP_CREATED);
    }

    /**
     * GET /training/excuses/{excuse}/attachment
     */
    public function downloadAttendanceExcuseAttachment(Request $request, TrainingAttendanceExcuse $excuse)
    {
        $excuse->loadMissing('trainee');
        $this->authorizeTrainee($request, $excuse->trainee);

        abort_unless($excuse->attachment_path && Storage::disk('private')->exists($excuse->attachment_path), Response::HTTP_NOT_FOUND);

        return Storage::disk('private')->download($excuse->attachment_path, $excuse->attachment_name);
    }

    /**
     * PATCH /training/excuses/{excuse}/review — director approves or rejects a pending excuse.
     * Approved excuses mark the session excused; rejected ones keep it absent. Present sessions are never changed.
     */
    public function reviewAttendanceExcuse(Request $request, TrainingAttendanceExcuse $excuse): JsonResponse
    {
        $excuse->loadMissing('trainee');
        $this->authorizeTrainee($request, $excuse->trainee, true);

        if ($excuse->status !== 'pending') {
            return response()->json(['message' => 'This excuse has already been reviewed.'], 422);
        }

        if ($excuse->session_date->copy()->addDays(2)->toDateString() < now()->toDateString()) {
            return response()->json(['message' => 'The two-day excuse review window for this session has passed.'], 422);
        }

        $data = $request->validate([
            'status' => ['required', 'in:approved,rejected'],
            'review_notes' => ['nullable', 'string', 'max:1000'],
        ]);

        if ($data['status'] === 'rejected' && trim((string) ($data['review_notes'] ?? '')) === '') {
            return response()->json(['message' => 'Review notes are required when rejecting an excuse.'], 422);
        }

        DB::transaction(function () use ($request, $excuse, $data): void {
            $excuse->update([
                'status' => $data['status'],
                'review_notes' => $data['review_notes'] ?? null,
                'reviewed_at' => now(),
                'reviewed_by' => (int) $request->user()->id,
            ]);

            $sessionRecords = AttendanceRecord::query()
                ->where('trainee_id', $excuse->trainee_id)
                ->whereDate('session_date', $excuse->session_date->toDateString())
                ->where('status', '!=', 'present');

            if ($data['status'] === 'approved') {
                $existing = (clone $sessionRecords)->first();
                if ($existing === null) {
                    AttendanceRecord::query()->create([
                        'trainee_id' => $excuse->trainee_id,
                        'session_date' => $excuse->session_date->toDateString(),
                        'no_practice' => false,
                        'status' => 'excused',
                    ]);
                } else {
                    $existing->update(['status' => 'excused']);
                }
            } else {
                $sessionRecords->update(['status' => 'absent']);
            }
        });

        $this->notifications->notifyUser(
            (int) ($excuse->trainee?->user_id ?? 0),
            'Excuse review update',
            'Your excuse for the session on ' . $excuse->session_date->toDateString() . ' was ' . $data['status'] . '.',
            'attendance',
            (string) $excuse->id,
            '/dashboard?view=training',
        );

        return response()->json(['data' => $excuse->fresh()->load('trainee.user:id,name,email')]);
    }

    private function authorizeTrainingRead(Request $request): void
    {
        $user = $request->user();

        abort_unless(
            in_array($user->role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD, 'scholar', 'student', 'trainee'], true)
                && (! $user->isDirectorOrEvaluator() || $user->canManageTalentGroup($user->talent_group)),
            Response::HTTP_FORBIDDEN,
        );
    }

    /**
     * Group stamped on attendance sessions written by this request.
     * Directors use their own group, SSFGO and Cultural Arts heads keep the '*' group.
     */
    private function attendanceWriteGroup(Request $request): string
    {
        $user = $request->user();

        if ($user->isEvaluator()) {
            return $this->evaluatorAttendanceGroup($request);
        }

        return $user->role === 'director' ? trim((string) $user->talent_group) : '*';
    }

    /**
     * Group that scopes an attendance delete or clear. Null means no group filter.
     */
    private function attendanceScopeGroup(Request $request): ?string
    {
        $user = $request->user();

        if ($user->isEvaluator()) {
            return $this->evaluatorAttendanceGroup($request);
        }

        return $user->isDirectorOrEvaluator() ? $this->directorTalentGroup($user) : null;
    }

    /**
     * An evaluator has no talent group of their own, so each attendance action must name one.
     */
    private function evaluatorAttendanceGroup(Request $request): string
    {
        $group = trim((string) $request->input('talent_group'));

        if ($group === '' || ! TalentGroup::query()->where('slug', $group)->exists()) {
            throw ValidationException::withMessages([
                'talent_group' => ['Choose a valid talent group for this attendance action.'],
            ]);
        }

        return $group;
    }

    private function authorizeTrainee(Request $request, Trainee $trainee, bool $write = false): void
    {
        $actor = $request->user();
        $role = (string) $actor->role;

        if ($write) {
            abort_unless(in_array($role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true), Response::HTTP_FORBIDDEN);
        }

        if (in_array($role, [Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true)) {
            return;
        }

        if ($actor->isDirectorOrEvaluator()) {
            $talentGroup = $this->directorTalentGroup($actor);
            abort_unless(
                User::query()
                    ->whereKey((int) $trainee->user_id)
                    ->forTalentGroup($talentGroup)
                    ->exists(),
                Response::HTTP_FORBIDDEN,
            );
            return;
        }

        abort_unless(
            ! $write
                && in_array($role, ['scholar', 'student', 'trainee'], true)
                && (int) $trainee->user_id === (int) $actor->id,
            Response::HTTP_FORBIDDEN,
        );
    }

    /**
     * @param  array<string, bool>  $chapters
     */
    private function assertNewChaptersHavePassingEvaluations(Trainee $trainee, array $chapters): void
    {
        $previousChapters = is_array($trainee->chapters_completed) ? $trainee->chapters_completed : [];
        $newlyCompleted = array_keys(array_filter(
            $chapters,
            fn ($isCompleted, $chapter) => $isCompleted && empty($previousChapters[$chapter]),
            ARRAY_FILTER_USE_BOTH,
        ));

        if ($newlyCompleted === []) {
            return;
        }

        $passed = Evaluation::query()
            ->where('trainee_id', (int) $trainee->id)
            ->where('evaluation_type', 'chapter')
            ->whereIn('chapter_number', $newlyCompleted)
            ->where('rating', '>=', self::PASSING_SCORE_PERCENT)
            ->where('status', '!=', 'draft')
            ->pluck('chapter_number')
            ->map(fn ($chapter): string => (string) $chapter)
            ->all();

        $unverified = array_values(array_diff(array_map('strval', $newlyCompleted), $passed));
        if ($unverified !== []) {
            throw ValidationException::withMessages([
                'chapters_completed' => ['Chapters can only be marked complete after a passing chapter evaluation: ' . implode(', ', $unverified) . '.'],
            ]);
        }
    }

    private function ensureTrainingAllocation(Trainee $trainee, string $instrument, string $voice): void
    {
        $talentGroup = strtolower(trim((string) User::query()
            ->whereKey((int) $trainee->user_id)
            ->first()?->talent_group));

        if ($talentGroup === 'marching-band' && trim($instrument) === '') {
            throw ValidationException::withMessages([
                'instrument' => ['Assign an instrument before recording Marching Band chapter progress.'],
            ]);
        }

        if ($talentGroup === 'glee-club' && trim($voice) === '') {
            throw ValidationException::withMessages([
                'voice' => ['Assign a voice part before recording Glee Club chapter progress.'],
            ]);
        }
    }
}
