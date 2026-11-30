<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicRecord;
use App\Models\ScholarshipGradeRequest;
use App\Models\User;
use App\Services\NotificationService;
use App\Services\RenewalTermMapper;
use App\Services\ScholarshipRenewalEligibility;
use App\Support\Roles;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class ScholarshipGradeRequestController extends Controller
{
    public function __construct(private NotificationService $notifications)
    {
    }

    private function activeScholarsQuery(string $talentGroup): Builder
    {
        return User::query()
            ->where('role', 'scholar')
            ->forTalentGroup($talentGroup)
            ->where(fn (Builder $query) => $query
                ->whereNull('member_status')
                ->orWhere('member_status', 'active'))
            ->orderBy('name');
    }

    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! in_array((string) $actor->role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true)) {
            return response()->json(['message' => 'You are not authorized to view grade requests.'], Response::HTTP_FORBIDDEN);
        }

        $query = ScholarshipGradeRequest::query()
            ->with(['requester:id,name', 'fulfiller:id,name', 'scholars:id,name,student_id'])
            ->orderByDesc('requested_at');

        // Evaluators act as directors in every talent group, so they are not filtered by group.
        if ($actor->isDirectorOrEvaluator() && ! $actor->isEvaluator()) {
            $query->where('talent_group', (string) $actor->talent_group);
        }

        $requests = $query->get();

        $requests->each(function (ScholarshipGradeRequest $gradeRequest): void {
            $scholars = $gradeRequest->scholars->sortBy('name')->values();
            $records = AcademicRecord::query()
                ->whereIn('user_id', $scholars->pluck('id'))
                ->where('semester', $gradeRequest->semester)
                ->where('year', $gradeRequest->year)
                ->get()
                ->keyBy('user_id');

            $needsGrades = $scholars->filter(function (User $scholar) use ($records): bool {
                $record = $records->get($scholar->id);

                return ScholarshipRenewalEligibility::assess($record)['status'] === 'waiting'
                    || $record === null;
            })->map(function (User $scholar) use ($records): array {
                $record = $records->get($scholar->id);
                $eligibility = ScholarshipRenewalEligibility::assess($record);

                return [
                    'name' => (string) $scholar->name,
                    'student_id' => $scholar->student_id,
                    'reason' => $eligibility['reason'],
                ];
            })->values();

            $gradeRequest->setAttribute('needs_grades', $needsGrades);
        });

        return response()->json(['data' => $requests]);
    }

    /**
     * @param  Collection<int, int>  $scholarIds
     * @return list<int>
     */
    private function mergeSummerScholarIds(ScholarshipGradeRequest $gradeRequest, Collection $scholarIds): array
    {
        return collect($gradeRequest->summer_scholar_ids ?? [])
            ->merge($scholarIds)
            ->map(fn ($id): int => (int) $id)
            ->unique()
            ->values()
            ->all();
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isDirectorOrEvaluator()) {
            return response()->json(['message' => 'Only directors can request scholarship grades.'], Response::HTTP_FORBIDDEN);
        }

        $data = $request->validate([
            'semester' => ['required', 'string', 'in:1st,2nd'],
            'year' => ['required', 'integer', 'min:2000', 'max:2100'],
            'incoming_semester' => ['required', 'string', 'in:1st,2nd,summer'],
            'incoming_year' => ['required', 'integer', 'min:2000', 'max:2100'],
            'scholar_ids' => ['required', 'array', 'min:1'],
            'scholar_ids.*' => ['integer'],
            'talent_group' => ['nullable', 'string', 'max:120'],
        ]);

        $requiredTerm = RenewalTermMapper::evaluationFor($data['incoming_semester'], (int) $data['incoming_year']);
        if ($requiredTerm['semester'] !== $data['semester'] || $requiredTerm['year'] !== (int) $data['year']) {
            return response()->json([
                'message' => "To renew scholars for {$data['incoming_semester']} {$data['incoming_year']}, grades must be requested from {$requiredTerm['semester']} {$requiredTerm['year']}.",
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Evaluators have no talent group of their own; they must name the group in the payload.
        $talentGroup = $actor->isEvaluator()
            ? trim((string) ($data['talent_group'] ?? ''))
            : trim((string) $actor->talent_group);
        if ($talentGroup === '') {
            return response()->json(['message' => 'Your account is not assigned to a talent group.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $selectedIds = collect($data['scholar_ids'])->map(fn ($id): int => (int) $id)->unique()->values();
        $activeIds = $this->activeScholarsQuery($talentGroup)
            ->whereIn('id', $selectedIds)
            ->pluck('id')
            ->map(fn ($id): int => (int) $id);
        $invalidIds = $selectedIds->diff($activeIds)->values();
        if ($invalidIds->isNotEmpty()) {
            return response()->json([
                'message' => 'Only active scholars in your talent group can be requested for grades.',
                'invalid_scholar_ids' => $invalidIds,
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $gradeRequest = ScholarshipGradeRequest::query()->firstOrCreate(
            [
                'talent_group' => $talentGroup,
                'semester' => $data['semester'],
                'year' => (int) $data['year'],
            ],
            [
                'status' => 'pending',
                'requested_by' => (int) $actor->id,
                'requested_at' => Carbon::now(),
            ],
        );

        $isSummer = $data['incoming_semester'] === 'summer';

        if (! $gradeRequest->wasRecentlyCreated && $gradeRequest->status === 'fulfilled') {
            if (! $isSummer) {
                return response()->json(['message' => 'Grades for this term have already been supplied.'], Response::HTTP_CONFLICT);
            }

            // The 2nd semester grades already exist, so a Summer selection only records who takes Summer classes.
            $gradeRequest->forceFill(['summer_scholar_ids' => $this->mergeSummerScholarIds($gradeRequest, $activeIds)])->save();

            return response()->json([
                'data' => $gradeRequest->load(['requester:id,name', 'fulfiller:id,name', 'scholars:id,name,student_id']),
                'already_requested' => true,
            ], Response::HTTP_OK);
        }

        $gradeRequest->scholars()->syncWithoutDetaching($activeIds->all());

        if ($isSummer) {
            $gradeRequest->forceFill(['summer_scholar_ids' => $this->mergeSummerScholarIds($gradeRequest, $activeIds)])->save();
        }

        if ($gradeRequest->wasRecentlyCreated) {
            $this->notifications->notifyRoles(
                ['ssfgo'],
                'Scholarship grades requested',
                $talentGroup . ' requested grades for ' . $data['semester'] . ' ' . $data['year'] . '.',
                'request',
                (string) $gradeRequest->id,
                '/dashboard?view=scholarship',
            );
        }

        return response()->json([
            'data' => $gradeRequest->load(['requester:id,name', 'fulfiller:id,name', 'scholars:id,name,student_id']),
            'already_requested' => ! $gradeRequest->wasRecentlyCreated,
        ], $gradeRequest->wasRecentlyCreated ? Response::HTTP_CREATED : Response::HTTP_OK);
    }

    public function fulfill(Request $request, ScholarshipGradeRequest $gradeRequest): JsonResponse
    {
        $actor = $request->user();
        if ((string) $actor->role !== 'ssfgo') {
            return response()->json(['message' => 'Only SSFGO can fulfill grade requests.'], Response::HTTP_FORBIDDEN);
        }

        if ($gradeRequest->status === 'fulfilled') {
            return response()->json(['message' => 'This grade request has already been fulfilled.'], Response::HTTP_CONFLICT);
        }

        $scholars = $gradeRequest->scholars()
            ->orderBy('users.name')
            ->get(['users.id', 'users.name']);
        if ($scholars->isEmpty()) {
            return response()->json(['message' => 'No scholars were selected for this grade request.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $scholarIds = $scholars->pluck('id')->map(fn ($id): int => (int) $id)->all();
        $records = AcademicRecord::query()
            ->whereIn('user_id', $scholarIds)
            ->where('semester', $gradeRequest->semester)
            ->where('year', $gradeRequest->year)
            ->get()
            ->keyBy('user_id');
        $missingScholars = $scholars
            ->filter(function (User $scholar) use ($records): bool {
                $record = $records->get($scholar->id);

                return $record === null
                    || ScholarshipRenewalEligibility::assess($record)['status'] === 'waiting';
            })
            ->pluck('name')
            ->values()
            ->all();

        if ($missingScholars !== []) {
            return response()->json([
                'message' => 'Import complete final GPA and subject grades for every scholar in the requested term before marking this request fulfilled.',
                'missing_scholars' => $missingScholars,
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        DB::transaction(function () use ($gradeRequest, $actor): void {
            $gradeRequest->forceFill([
                'status' => 'fulfilled',
                'fulfilled_by' => (int) $actor->id,
                'fulfilled_at' => Carbon::now(),
            ])->save();
        });

        $this->notifications->notifyUser(
            (int) $gradeRequest->requested_by,
            'Scholarship grades are available',
            'Registrar grades for ' . $gradeRequest->semester . ' ' . $gradeRequest->year . ' are now available for your talent group.',
            'request',
            (string) $gradeRequest->id,
            '/dashboard?view=director&section=member-profile',
        );

        return response()->json([
            'data' => $gradeRequest->fresh(['requester:id,name', 'fulfiller:id,name']),
        ]);
    }
}
