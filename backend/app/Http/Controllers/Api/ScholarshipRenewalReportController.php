<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicRecord;
use App\Models\Evaluation;
use App\Models\Scholarship;
use App\Models\ScholarshipContract;
use App\Models\ScholarshipGradeRequest;
use App\Models\ScholarshipRenewalReport;
use App\Models\Trainee;
use App\Models\User;
use App\Services\AccountDeactivationService;
use App\Services\NotificationService;
use App\Services\RenewalTermMapper;
use App\Services\ScholarshipRenewalEligibility;
use App\Support\Roles;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class ScholarshipRenewalReportController extends Controller
{
    private const PASSING_SCORE_PERCENT = ScholarshipRenewalEligibility::PASSING_SCORE;

    public function __construct(
        private NotificationService $notifications,
        private AccountDeactivationService $deactivation,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! in_array((string) $actor->role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true)) {
            return response()->json(['message' => 'You are not authorized to view renewal reports.'], Response::HTTP_FORBIDDEN);
        }

        $query = ScholarshipRenewalReport::query()
            ->with(['submitter:id,name', 'confirmer:id,name', 'approver:id,name'])
            ->orderByDesc('created_at');
        // Evaluators act as directors in every talent group, so they are not filtered by group.
        if ($actor->isDirectorOrEvaluator() && ! $actor->isEvaluator()) {
            $query->where('talent_group', (string) $actor->talent_group);
        }

        return response()->json(['data' => $query->get()]);
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! in_array((string) $actor->role, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO], true)) {
            return response()->json(['message' => 'Only directors and SSFGO can submit talent-group renewal reports.'], Response::HTTP_FORBIDDEN);
        }

        $rules = [
            'semester' => ['required', 'string', 'in:1st,2nd'],
            'year' => ['required', 'integer', 'min:2000', 'max:2100'],
        ];
        // Evaluators have no talent group of their own, so like SSFGO they must name the group in the payload.
        if ($actor->role === 'ssfgo' || $actor->isEvaluator()) {
            $rules['talent_group'] = ['required', 'string', 'max:120'];
        }
        $data = $request->validate($rules);
        $talentGroup = $actor->role === 'ssfgo' || $actor->isEvaluator()
            ? trim((string) $data['talent_group'])
            : trim((string) $actor->talent_group);
        if ($talentGroup === '') {
            return response()->json(['message' => 'Your account is not assigned to a talent group.'], Response::HTTP_UNPROCESSABLE_ENTITY);

        }

        $existingReport = ScholarshipRenewalReport::query()
            ->where('talent_group', $talentGroup)
            ->where('semester', $data['semester'])
            ->where('year', (int) $data['year'])
            ->first();
        if ($existingReport) {
            return response()->json(['message' => 'A renewal report has already been submitted for this talent group and term.'], Response::HTTP_CONFLICT);
        }

        $scholars = User::query()
            ->where('role', 'scholar')
            ->forTalentGroup($talentGroup)
            ->orderBy('name')
            ->get(['id', 'name', 'student_id']);
        if ($scholars->isEmpty()) {
            return response()->json(['message' => 'There are no scholars in this talent group to report.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $userIds = $scholars->pluck('id')->map(fn ($id): int => (int) $id)->all();
        $records = AcademicRecord::query()
            ->whereIn('user_id', $userIds)
            ->where('semester', $data['semester'])
            ->where('year', (int) $data['year'])
            ->get()
            ->keyBy(fn (AcademicRecord $record): int => (int) $record->user_id);
        $trainees = Trainee::query()->whereIn('user_id', $userIds)->get()->keyBy(fn (Trainee $trainee): int => (int) $trainee->user_id);
        $traineeIds = $trainees->pluck('id')->map(fn ($id): int => (int) $id)->all();
        $evaluations = Evaluation::query()
            ->with('evaluator:id,name,suffix')
            ->whereIn('trainee_id', $traineeIds)
            ->where('evaluation_type', 'scholar_renewal')
            ->where('semester', $data['semester'])
            ->where('academic_year', (string) $data['year'])
            // Ascending so keyBy keeps the latest attempt per trainee.
            ->orderBy('attempt_no')
            ->orderBy('id')
            ->get()
            ->keyBy(fn (Evaluation $evaluation): int => (int) $evaluation->trainee_id);

        $results = [];

        foreach ($scholars as $scholar) {
            $record = $records->get((int) $scholar->id);
            $eligibility = ScholarshipRenewalEligibility::assessForRecord($record);
            $result = [
                'scholar_id' => (int) $scholar->id,
                'name' => (string) $scholar->name,
                'student_id' => $scholar->student_id,
                'eligibility' => $eligibility['status'],
                'eligibility_reason' => $eligibility['reason'],
                'gpa' => $record?->gpa,
                'grades' => $record?->grades ?? [],
                'evaluation_result' => null,
                'evaluation_reason' => null,
                'rating' => null,
                'evaluator' => null,
                'evaluation_date' => null,
            ];

            if (in_array($eligibility['status'], ['missing', 'waiting', 'not_eligible'], true)) {
                $result['evaluation_result'] = 'not_evaluated';
                $results[] = $result;
                continue;
            }

            $trainee = $trainees->get((int) $scholar->id);
            $evaluation = $trainee ? $evaluations->get((int) $trainee->id) : null;
            if (! $evaluation) {
                $result['evaluation_result'] = 'not_evaluated';
                $result['evaluation_reason'] = 'Evaluation not submitted yet.';
                $results[] = $result;
                continue;
            }

            $recommendedForRenewal = $evaluation->recommend_for_renewal;
            $passed = $recommendedForRenewal === false
                ? false
                : (int) $evaluation->rating >= self::PASSING_SCORE_PERCENT;
            $result['evaluation_result'] = $passed ? 'passed' : 'failed';
            $result['evaluation_reason'] = $passed
                ? null
                : (
                    $recommendedForRenewal === false
                        ? 'Director marked this scholar as not recommended for renewal.'
                        : (string) $evaluation->notes
                );
            $result['rating'] = (int) $evaluation->rating;
            $result['evaluator'] = $evaluation->evaluator?->display_name;
            $result['evaluation_date'] = $evaluation->evaluation_date?->toDateString();
            $results[] = $result;
        }

        try {
            $report = DB::transaction(function () use ($talentGroup, $data, $results, $actor): ScholarshipRenewalReport {
                return ScholarshipRenewalReport::query()->create([
                    'talent_group' => $talentGroup,
                    'semester' => $data['semester'],
                    'year' => (int) $data['year'],
                    'results' => $results,
                    'status' => 'submitted',
                    'submitted_by' => (int) $actor->id,
                    'submitted_at' => Carbon::now(),
                ]);
            });
        } catch (QueryException $e) {
            if (preg_match('/unique|duplicate/i', $e->getMessage()) !== 1) {
                throw $e;
            }

            return response()->json(['message' => 'A renewal report has already been submitted for this talent group and term.'], Response::HTTP_CONFLICT);
        }

        $passedCount = count(array_filter($results, static fn (array $row): bool => $row['evaluation_result'] === 'passed'));
        $failedCount = count(array_filter($results, static fn (array $row): bool => $row['evaluation_result'] === 'failed'));
        $notEvaluatedCount = count(array_filter($results, static fn (array $row): bool => $row['evaluation_result'] === 'not_evaluated'));
        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Scholarship renewal report submitted',
            $talentGroup . ' submitted the ' . $data['semester'] . ' ' . $data['year'] . ' renewal report: '
                . $passedCount . ' passed, ' . $failedCount . ' failed, ' . $notEvaluatedCount . ' not eligible for evaluation.',
            'evaluation',
            (string) $report->id,
            '/dashboard?view=admin&section=scholarship',
        );

        return response()->json(['data' => $report->load(['submitter:id,name'])], Response::HTTP_CREATED);
    }

    public function confirm(Request $request, ScholarshipRenewalReport $report): JsonResponse
    {
        if ($request->user()->role !== 'cultural_arts_head') {
            return response()->json(['message' => 'Only the Cultural Arts Head can acknowledge renewal reports.'], Response::HTTP_FORBIDDEN);
        }

        if ($report->status !== 'submitted') {
            return response()->json(['message' => 'This report has already been confirmed.'], Response::HTTP_CONFLICT);
        }

        $report->forceFill([
            'status' => 'confirmed',
            'confirmed_by' => (int) $request->user()->id,
            'confirmed_at' => Carbon::now(),
        ])->save();

        $this->notifications->notifyUser(
            (int) $report->submitted_by,
            'Renewal report receipt confirmed',
            'Admin confirmed receipt of the ' . $report->semester . ' ' . $report->year . ' renewal report. The reported results were not changed.',
            'evaluation',
            (string) $report->id,
            '/dashboard?view=director&section=member-profile',
        );

        return response()->json(['data' => $report->fresh(['submitter:id,name', 'confirmer:id,name'])]);
    }

    public function approve(Request $request, ScholarshipRenewalReport $report): JsonResponse
    {
        $actor = $request->user();
        if ((string) $actor->role !== 'ssfgo') {
            return response()->json(['message' => 'Only SSFGO can give final approval to renewal reports.'], Response::HTTP_FORBIDDEN);
        }

        if ($report->status === 'approved') {
            return response()->json(['message' => 'This report has already been approved.'], Response::HTTP_CONFLICT);
        }

        if ($report->status !== 'confirmed') {
            return response()->json(['message' => 'The Cultural Arts Head must acknowledge this report before SSFGO can approve it.'], Response::HTTP_CONFLICT);
        }

        $passedRows = collect($report->results ?? [])
            ->where('evaluation_result', 'passed')
            ->unique('scholar_id')
            ->values();
        $failedRows = collect($report->results ?? [])
            ->where('evaluation_result', 'failed')
            ->unique('scholar_id')
            ->values();

        $plan = [];
        $unresolved = [];
        $uncontracted = [];
        foreach ($passedRows as $row) {
            $userId = (int) $row['scholar_id'];
            $trainee = Trainee::query()->where('user_id', $userId)->first(['id']);
            $evaluation = $trainee
                ? Evaluation::query()
                    ->where('trainee_id', $trainee->id)
                    ->where('evaluation_type', 'scholar_renewal')
                    ->where('semester', $report->semester)
                    ->where('academic_year', (string) $report->year)
                    ->latest('id')
                    ->first()
                : null;

            if (! $evaluation) {
                $unresolved[] = (string) ($row['name'] ?? $userId);
                continue;
            }

            $contractCompleted = ScholarshipContract::query()
                ->where('user_id', $userId)
                ->where('semester', $report->semester)
                ->where('year', (int) $report->year)
                ->where('status', ScholarshipContract::STATUS_COMPLETED)
                ->exists();
            if (! $contractCompleted) {
                $uncontracted[] = (string) ($row['name'] ?? $userId);
                continue;
            }

            $plan[] = ['user_id' => $userId, 'evaluation_id' => (int) $evaluation->id];
        }

        // Summer is optional: only the selected passed scholars get a Summer scholarship on this 2nd semester evaluation.
        // When the body omits the list, fall back to the selection the Director saved on the matching grade request.
        $summerInput = $request->has('summer_scholar_ids')
            ? $request->input('summer_scholar_ids', [])
            : (ScholarshipGradeRequest::query()
                ->where('talent_group', (string) $report->talent_group)
                ->where('semester', (string) $report->semester)
                ->where('year', (int) $report->year)
                ->first()?->summer_scholar_ids ?? []);
        $summerScholarIds = collect($summerInput)
            ->map(fn ($id): int => (int) $id)
            ->unique()
            ->values()
            ->all();
        if ($summerScholarIds !== []) {
            if ((string) $report->semester !== '2nd') {
                return response()->json(['message' => 'Summer renewals are evaluated from 2nd semester grades only.'], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $passedUserIds = array_map(fn (array $item): int => (int) $item['user_id'], $plan);
            $notPassed = array_values(array_diff($summerScholarIds, $passedUserIds));
            if ($notPassed !== []) {
                return response()->json([
                    'message' => 'Cannot approve Summer: these selected scholars did not pass this evaluation.',
                    'unresolved_scholars' => array_map('strval', $notPassed),
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            foreach ($plan as $item) {
                if (in_array((int) $item['user_id'], $summerScholarIds, true)) {
                    $plan[] = ['user_id' => $item['user_id'], 'evaluation_id' => $item['evaluation_id'], 'summer' => true];
                }
            }
        }

        $failedUserIds = [];
        $unresolvedFailedScholars = [];
        foreach ($failedRows as $row) {
            $userId = (int) $row['scholar_id'];
            $scholar = User::query()
                ->whereKey($userId)
                ->where('role', 'scholar')
                ->forTalentGroup((string) $report->talent_group)
                ->first();

            if ($scholar === null) {
                $unresolvedFailedScholars[] = (string) ($row['name'] ?? $userId);
                continue;
            }

            $failedUserIds[] = (int) $scholar->id;
        }

        if ($unresolved !== []) {
            return response()->json([
                'message' => 'Cannot approve: these passed scholars have no matching renewal evaluation for this term.',
                'unresolved_scholars' => $unresolved,
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($uncontracted !== []) {
            return response()->json([
                'message' => 'Cannot approve: these passed scholars do not have a completed, SSFGO-signed contract yet.',
                'uncontracted_scholars' => $uncontracted,
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($unresolvedFailedScholars !== []) {
            return response()->json([
                'message' => 'Cannot approve: these failed scholars no longer match a scholar account in this talent group.',
                'unresolved_scholars' => $unresolvedFailedScholars,
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        DB::transaction(function () use ($report, $actor, $plan, $failedUserIds): void {
            // Re-read under a row lock so two concurrent approvals cannot both pass the status check.
            $locked = ScholarshipRenewalReport::query()->whereKey($report->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== 'confirmed') {
                abort(Response::HTTP_CONFLICT, 'This report is no longer awaiting SSFGO approval.');
            }

            foreach ($plan as $item) {
                $isSummer = ! empty($item['summer']);
                // The approved scholarship covers the incoming term; grades and attendance stay on the evaluation term.
                $incoming = $isSummer
                    ? ['semester' => 'Summer', 'year' => (int) $report->year]
                    : RenewalTermMapper::incomingFor($report->semester, (int) $report->year);

                $scholarship = Scholarship::query()
                    ->where('evaluation_id', $item['evaluation_id'])
                    ->when(
                        $isSummer,
                        fn ($query) => $query->where('semester', 'Summer'),
                        fn ($query) => $query->where('semester', '!=', 'Summer'),
                    )
                    ->first();
                if ($scholarship === null && ! $isSummer) {
                    $scholarship = Scholarship::query()
                        ->where('user_id', $item['user_id'])
                        ->where('status', 'pending')
                        ->where('semester', '!=', 'Summer')
                        ->latest('created_at')
                        ->first();
                }
                $scholarship ??= new Scholarship(['user_id' => $item['user_id']]);

                $scholarship->fill([
                    'evaluation_id' => $item['evaluation_id'],
                    'semester' => $incoming['semester'],
                    'year' => $incoming['year'],
                    'status' => 'approved',
                    'review_notes' => null,
                    'reviewed_at' => Carbon::now(),
                ])->save();

                $scholar = User::query()
                    ->whereKey($item['user_id'])
                    ->where('role', 'scholar')
                    ->forTalentGroup((string) $report->talent_group)
                    ->firstOrFail();
                $scholar->forceFill(['member_status' => 'active'])->save();
            }

            foreach ($failedUserIds as $userId) {
                $scholar = User::query()
                    ->whereKey($userId)
                    ->where('role', 'scholar')
                    ->forTalentGroup((string) $report->talent_group)
                    ->firstOrFail();
                $this->deactivation->schedule($scholar);
            }

            $report->forceFill([
                'status' => 'approved',
                'approved_by' => (int) $actor->id,
                'approved_at' => Carbon::now(),
            ])->save();
        });

        foreach ($plan as $item) {
            $this->notifications->notifyUser(
                $item['user_id'],
                'Scholarship renewal approved',
                'Your scholarship renewal was approved in the ' . $report->semester . ' ' . $report->year . ' batch renewal.',
                'request',
                (string) $report->id,
                '/dashboard?view=scholarship&section=renewal',
            );
        }

        foreach ($failedUserIds as $userId) {
            $this->notifications->notifyUser(
                $userId,
                'Scholarship renewal not passed',
                'You did not pass the scholarship evaluation for the ' . $report->semester . ' ' . $report->year . ' batch. Your account will be deactivated in ' . AccountDeactivationService::GRACE_DAYS . ' days.',
                'request',
                (string) $report->id,
                '/dashboard?view=scholarship',
            );
        }

        return response()->json([
            'data' => $report->fresh(['submitter:id,name', 'confirmer:id,name', 'approver:id,name']),
            'approved_count' => count($plan),
            'deactivation_scheduled_count' => count($failedUserIds),
        ]);
    }
}
