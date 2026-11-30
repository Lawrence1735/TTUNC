<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicRecord;
use App\Models\Evaluation;
use App\Models\Scholarship;
use App\Models\ScholarshipContract;
use App\Models\Trainee;
use App\Models\User;
use App\Services\AccountDeactivationService;
use App\Services\NotificationService;
use App\Services\ScheduleConflictService;
use App\Services\ScholarshipFormSnapshot;
use App\Services\ScholarshipRenewalEligibility;
use App\Services\WorkflowTransitionService;
use App\Support\Roles;
use DomainException;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

final class ScholarshipContractController extends Controller
{
    public function __construct(
        private NotificationService $notifications,
        private WorkflowTransitionService $workflowTransitions,
        private AccountDeactivationService $deactivation,
        private ScholarshipFormSnapshot $formSnapshot,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! in_array((string) $actor->role, [...Roles::DIRECTOR_LEVEL, 'ssfgo', 'cultural_arts_head', 'scholar', 'trainee'], true)) {
            return response()->json(['message' => 'You are not authorized to view scholarship contracts.'], Response::HTTP_FORBIDDEN);
        }

        $query = ScholarshipContract::query()
            ->with(['user:id,name,student_id,talent_group_id,department,year_level,phone,email', 'requester:id,name,suffix', 'endorser:id,name,suffix', 'approver:id,name,suffix', 'directorSigner:id,name,suffix', 'evaluator:id,name,suffix'])
            ->orderByDesc('requested_at');

        if (in_array((string) $actor->role, ['scholar', 'trainee'], true)) {
            $query->where('user_id', $actor->id);
        } elseif ($actor->isDirectorOrEvaluator()) {
            $query->whereIn('user_id', $this->scholarIdsInGroup($this->actorTalentGroup($actor)));
        }

        $contracts = $this->withGradeFlags($query->get());

        return response()->json(['data' => $contracts]);
    }

    /** Director requests grades for one or more scholars in their talent group. */
    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isDirectorOrEvaluator()) {
            return response()->json(['message' => 'Only directors can request scholarship grades.'], Response::HTTP_FORBIDDEN);
        }

        $data = $request->validate([
            'scholar_ids' => ['required', 'array', 'min:1'],
            'scholar_ids.*' => ['integer'],
            'semester' => ['required', 'string', 'max:50'],
            'year' => ['required', 'integer', 'min:2000', 'max:2100'],
        ]);

        $talentGroup = $this->actorTalentGroup($actor);
        if ($talentGroup === '') {
            return response()->json(['message' => 'Your account is not assigned to a talent group.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $scholarIds = $this->scholarIdsInGroup($talentGroup, array_map('intval', $data['scholar_ids']));
        if ($scholarIds === []) {
            return response()->json(['message' => 'None of the selected scholars belong to your talent group.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $scholarIds = User::query()->whereIn('id', $scholarIds)->get()
            ->filter(fn (User $scholar): bool => ScholarshipRenewalEligibility::accountBlockReason($scholar) === null)
            ->pluck('id')
            ->map(fn ($id): int => (int) $id)
            ->all();
        if ($scholarIds === []) {
            return response()->json(['message' => 'Inactive and graduated scholars cannot be requested for evaluation.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $created = [];
        $skipped = [];
        foreach ($scholarIds as $scholarId) {
            $exists = ScholarshipContract::query()
                ->where('user_id', $scholarId)
                ->where('semester', $data['semester'])
                ->where('year', (int) $data['year'])
                ->exists();
            if ($exists) {
                $skipped[] = $scholarId;

                continue;
            }

            try {
                $created[] = DB::transaction(fn () => ScholarshipContract::query()->create([
                    'user_id' => $scholarId,
                    'semester' => $data['semester'],
                    'year' => (int) $data['year'],
                    'status' => ScholarshipContract::STATUS_GRADES_REQUESTED,
                    'requested_by' => (int) $actor->id,
                    'requested_at' => Carbon::now(),
                ]));
            } catch (QueryException $e) {
                if (preg_match('/unique|duplicate/i', $e->getMessage()) !== 1) {
                    throw $e;
                }

                // A concurrent request created this contract first.
                $skipped[] = $scholarId;
            }
        }

        if ($created !== []) {
            $this->notifications->notifyRoles(
                ['ssfgo'],
                'Scholarship grades requested',
                ($talentGroup ?? 'An evaluator') . ' requested grades for ' . count($created) . ' scholar(s) for ' . $data['semester'] . ' ' . $data['year'] . '.',
                'request',
                (string) $created[0]->id,
                '/dashboard?view=scholarship',
            );
        }

        return response()->json([
            'created' => count($created),
            'skipped' => $skipped,
            'data' => $this->loadContracts(array_map(fn (ScholarshipContract $c): int => (int) $c->id, $created)),
        ], $created === [] ? Response::HTTP_OK : Response::HTTP_CREATED);
    }

    /** SSFGO marks grades as supplied and the system checks the contract eligibility rules. */
    public function markSupplied(Request $request, ScholarshipContract $contract): JsonResponse
    {
        if ($request->user()->role !== 'ssfgo') {
            return response()->json(['message' => 'Only SSFGO can mark grades as supplied.'], Response::HTTP_FORBIDDEN);
        }

        if ($contract->status !== ScholarshipContract::STATUS_GRADES_REQUESTED) {
            return response()->json(['message' => 'Grades can only be marked as supplied before evaluation is scheduled.'], Response::HTTP_CONFLICT);
        }

        $contract->loadMissing('user');
        if ($contract->user === null) {
            return response()->json(['message' => 'The scholar account was not found.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($blockReason = ScholarshipRenewalEligibility::accountBlockReason($contract->user)) {
            return response()->json(['message' => $blockReason], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $record = AcademicRecord::query()
            ->where('user_id', $contract->user_id)
            ->where('semester', $contract->semester)
            ->where('year', $contract->year)
            ->first();
        if ($record === null) {
            return response()->json(['message' => 'Upload the scholar\'s grades for this term before marking them as supplied.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($blockReason = ScholarshipRenewalEligibility::evaluationBlockReason($record)) {
            return response()->json(['message' => $blockReason], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $eligibility = ScholarshipRenewalEligibility::assess($record);

        $contract->forceFill([
            'status' => ScholarshipContract::STATUS_READY,
            'eligibility_reason' => $eligibility['reason'],
            'supplied_by' => (int) $request->user()->id,
            'supplied_at' => Carbon::now(),
        ])->save();

        if ($contract->requested_by) {
            $contract->loadMissing('user');
            $this->notifications->notifyUser(
                (int) $contract->requested_by,
                'Scholar ready for evaluation',
                $contract->user->name . ': ' . $eligibility['reason'],
                'request',
                (string) $contract->id,
                '/dashboard?view=director&section=member-profile',
            );
        }

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    /** Director schedules the evaluation and the contract form is pre-filled from the scholar profile. */
    public function schedule(Request $request, ScholarshipContract $contract): JsonResponse
    {
        $actor = $request->user();
        if (! $this->canDirectorManage($actor, $contract)) {
            return response()->json(['message' => 'You can only schedule evaluations for scholars in your talent group.'], Response::HTTP_FORBIDDEN);
        }

        $this->markReadyIfRecorded($contract);

        if (! in_array($contract->status, [ScholarshipContract::STATUS_READY, ScholarshipContract::STATUS_SCHEDULED, ScholarshipContract::STATUS_LAPSED], true)) {
            return response()->json(['message' => 'Only scholars ready for evaluation can be scheduled.'], Response::HTTP_CONFLICT);
        }

        $record = AcademicRecord::query()
            ->where('user_id', (int) $contract->user_id)
            ->where('semester', $contract->semester)
            ->where('year', $contract->year)
            ->first();
        if ($blockReason = ScholarshipRenewalEligibility::schedulingBlockReason($record)) {
            return response()->json(['message' => $blockReason], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $isReschedule = $contract->status === ScholarshipContract::STATUS_SCHEDULED;
        // An overdue slot has already passed without a result, so moving it needs no reason.
        $slotPassed = $contract->evaluation_scheduled_at !== null
            && Carbon::now()->greaterThanOrEqualTo($contract->evaluation_scheduled_at);
        $data = $request->validate([
            'evaluation_at' => ['required', 'date', 'after:now'],
            'evaluation_venue' => ['nullable', 'string', 'max:255'],
            'reschedule_reason' => [$isReschedule && ! $slotPassed ? 'required' : 'nullable', 'string', 'max:1000'],
        ]);

        $contract->loadMissing('user');
        if ($blockReason = ScholarshipRenewalEligibility::accountBlockReason($contract->user)) {
            return response()->json(['message' => $blockReason], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $start = \Illuminate\Support\Carbon::parse($data['evaluation_at']);
        if ($start->minute % ScheduleConflictService::SLOT_MINUTES !== 0) {
            return response()->json(['message' => 'Evaluations start on a 15-minute slot, for example 9:00, 9:15 or 9:30.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $traineeId = Trainee::query()->where('user_id', (int) $contract->user_id)->value('id');
        $conflicts = app(ScheduleConflictService::class)->conflictsFor(
            $start,
            $data['evaluation_venue'] ?? null,
            (int) $contract->user_id,
            $traineeId !== null ? (int) $traineeId : null,
        );
        if ($conflicts !== []) {
            return response()->json(['message' => implode(' ', $conflicts)], Response::HTTP_CONFLICT);
        }

        $contract->loadMissing('user');
        $contract->forceFill([
            'status' => ScholarshipContract::STATUS_SCHEDULED,
            'evaluation_scheduled_at' => $start,
            'evaluation_venue' => $data['evaluation_venue'] ?? null,
            'reschedule_reason' => $isReschedule ? ($data['reschedule_reason'] ?? null) : null,
            'scheduled_by' => (int) $actor->id,
            'form_snapshot' => $this->formSnapshot->build($contract),
            // Reopening a lapsed contract discards the previous result and signatures so the scholar signs again.
            'signature_path' => null,
            'signed_at' => null,
            'director_signature_path' => null,
            'director_signed_at' => null,
            'director_signed_by' => null,
            'scholarship_percentage' => null,
            'evaluation_notes' => null,
            'evaluated_by' => null,
            'evaluated_at' => null,
            'signing_deadline_at' => null,
            'last_reminded_at' => null,
        ])->save();

        $this->syncTraineeRenewalSchedule($contract, $start, $data['evaluation_venue'] ?? null);

        $this->notifications->notifyUser(
            (int) $contract->user_id,
            $isReschedule ? 'Scholarship evaluation rescheduled' : 'Scholarship evaluation scheduled',
            ($isReschedule && ($data['reschedule_reason'] ?? null) ? 'Reason: ' . $data['reschedule_reason'] . '. ' : '')
                . 'Review the scholarship form and contract, upload your e-signature, and submit it before your evaluation.',
            'request',
            (string) $contract->id,
            '/dashboard?view=scholarship',
        );

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    /**
     * Director schedules an evaluation for an eligible scholar who has no contract yet for the term.
     * The contract is created here so the evaluation can be recorded and the contract generated from it.
     */
    public function scheduleScholar(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isDirectorOrEvaluator()) {
            return response()->json(['message' => 'Only directors can schedule evaluations.'], Response::HTTP_FORBIDDEN);
        }

        $data = $request->validate([
            'user_id' => ['required', 'integer'],
            'semester' => ['required', 'string', 'max:50'],
            'year' => ['required', 'integer', 'min:2000', 'max:2100'],
        ]);

        $scholarId = $this->scholarIdsInGroup($this->actorTalentGroup($actor), [(int) $data['user_id']]);
        if ($scholarId === []) {
            return response()->json(['message' => 'You can only schedule evaluations for scholars in your talent group.'], Response::HTTP_FORBIDDEN);
        }

        $scholar = User::query()->find((int) $data['user_id']);
        if ($blockReason = ScholarshipRenewalEligibility::accountBlockReason($scholar)) {
            return response()->json(['message' => $blockReason], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $contract = ScholarshipContract::query()
            ->where('user_id', (int) $data['user_id'])
            ->where('semester', $data['semester'])
            ->where('year', (int) $data['year'])
            ->first();

        $awaitingSupply = 'Grades have been requested from SSFGO. Schedule the evaluation once SSFGO confirms them.';

        if ($contract !== null) {
            $this->markReadyIfRecorded($contract);
        }

        if ($contract === null) {
            $contract = ScholarshipContract::query()->create([
                'user_id' => (int) $data['user_id'],
                'semester' => $data['semester'],
                'year' => (int) $data['year'],
                'status' => ScholarshipContract::STATUS_GRADES_REQUESTED,
                'requested_by' => (int) $actor->id,
                'requested_at' => Carbon::now(),
            ]);
            $this->markReadyIfRecorded($contract);
            if ($contract->status === ScholarshipContract::STATUS_GRADES_REQUESTED) {
                $this->notifyGradesRequested($contract);

                return response()->json(['message' => $awaitingSupply], Response::HTTP_CONFLICT);
            }
        }

        if ($contract->status === ScholarshipContract::STATUS_GRADES_REQUESTED) {
            return response()->json(['message' => $awaitingSupply], Response::HTTP_CONFLICT);
        }

        return $this->schedule($request, $contract);
    }

    /**
     * Grades and attendance already recorded and final make the contract ready for evaluation,
     * so the director does not have to wait for a separate SSFGO supply step.
     */
    private function markReadyIfRecorded(ScholarshipContract $contract): void
    {
        $attributes = $this->readyAttributesIfRecorded($contract);
        if ($attributes !== null) {
            $contract->forceFill($attributes)->save();
        }
    }

    /** Scheduled entry point: persists READY for contracts whose grades and attendance are already final. */
    public function markReadyContracts(): int
    {
        $marked = 0;

        ScholarshipContract::query()
            ->where('status', ScholarshipContract::STATUS_GRADES_REQUESTED)
            ->chunkById(100, function ($contracts) use (&$marked): void {
                foreach ($contracts as $contract) {
                    $previousStatus = $contract->status;
                    $this->markReadyIfRecorded($contract);
                    if ($contract->status !== $previousStatus) {
                        $marked++;
                    }
                }
            });

        return $marked;
    }

    /** @return array{status: string, eligibility_reason: string}|null */
    private function readyAttributesIfRecorded(ScholarshipContract $contract): ?array
    {
        if ($contract->status !== ScholarshipContract::STATUS_GRADES_REQUESTED) {
            return null;
        }

        $record = AcademicRecord::query()
            ->where('user_id', $contract->user_id)
            ->where('semester', $contract->semester)
            ->where('year', $contract->year)
            ->first();
        if ($record === null || ScholarshipRenewalEligibility::schedulingBlockReason($record) !== null) {
            return null;
        }

        return [
            'status' => ScholarshipContract::STATUS_READY,
            'eligibility_reason' => ScholarshipRenewalEligibility::assess($record)['reason'],
        ];
    }

    /** Director cancels a scheduled evaluation. The scholar is back to waiting for the schedule. */
    public function cancelSchedule(Request $request, ScholarshipContract $contract): JsonResponse
    {
        $actor = $request->user();
        if (! $this->canDirectorManage($actor, $contract)) {
            return response()->json(['message' => 'You can only cancel evaluations for scholars in your talent group.'], Response::HTTP_FORBIDDEN);
        }

        if ($contract->status !== ScholarshipContract::STATUS_SCHEDULED) {
            return response()->json(['message' => 'Only a scheduled evaluation can be cancelled.'], Response::HTTP_CONFLICT);
        }

        $contract->forceFill([
            'status' => ScholarshipContract::STATUS_READY,
            'evaluation_scheduled_at' => null,
            'evaluation_venue' => null,
            'scheduled_by' => null,
        ])->save();

        $this->syncTraineeRenewalSchedule($contract, null, null);

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    /** Evaluation bookings on one day, so the director's picker can show which 15-minute slots are taken. */
    public function bookedSlots(Request $request): JsonResponse
    {
        if (! $request->user()->isDirectorOrEvaluator()) {
        }

        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'user_id' => ['nullable', 'integer'],
            'venue' => ['nullable', 'string', 'max:255'],
        ]);

        $day = Carbon::parse($data['date'])->startOfDay();
        $bookings = app(ScheduleConflictService::class)->evaluationBookings(
            $day->copy()->subSecond(),
            $day->copy()->addDay(),
            isset($data['user_id']) ? (int) $data['user_id'] : null,
            null,
            $data['venue'] ?? null,
        );

        return response()->json([
            'data' => array_map(static fn (array $booking): array => [
                'start' => $booking['start']->format('H:i'),
                'type' => $booking['type'],
                'name' => $booking['name'],
            ], $bookings),
        ]);
    }

    /** The evaluation form and the scholar's dashboard read the trainee's renewal schedule, so it follows the contract. */
    private function syncTraineeRenewalSchedule(ScholarshipContract $contract, ?Carbon $at, ?string $venue): void
    {
        if (! Schema::hasColumn('trainees', 'renewal_evaluation_scheduled_at')) {
            return;
        }

        $payload = [
            'renewal_evaluation_scheduled_at' => $at,
            'renewal_evaluation_venue' => $venue,
        ];
        if (Schema::hasColumn('trainees', 'renewal_evaluation_semester')) {
            $payload['renewal_evaluation_semester'] = $at ? $contract->semester : null;
            $payload['renewal_evaluation_year'] = $at ? $contract->year : null;
        }

        Trainee::query()
            ->where('user_id', (int) $contract->user_id)
            ->update($payload);
    }


    /** Scholar uploads their e-signature and submits the signed contract to the director. */
    public function sign(Request $request, ScholarshipContract $contract): JsonResponse
    {
        $actor = $request->user();
        if ((int) $contract->user_id !== (int) $actor->id) {
            return response()->json(['message' => 'You can only sign your own scholarship contract.'], Response::HTTP_FORBIDDEN);
        }

        if ($contract->status !== ScholarshipContract::STATUS_EVALUATED) {
            return response()->json(['message' => 'The scholar can only sign the evaluated form.'], Response::HTTP_CONFLICT);
        }

        $data = $request->validate([
            'signature' => ['required', 'file', 'mimes:png,jpg,jpeg', 'max:2048'],
        ]);

        $this->saveSignature($contract, $data['signature'], 'signature_path', ['signed_at' => Carbon::now()], $contract->signature_path);

        if ($this->advanceToEndorsementIfBothSigned($contract)) {
            return response()->json(['data' => $this->loadContract($contract)]);
        }

        if ($contract->requested_by) {
            $this->notifications->notifyUser(
                (int) $contract->requested_by,
                'Scholar signed the evaluated form',
                $actor->name . ' signed the evaluated scholarship form. Please sign it as the director.',
                'request',
                (string) $contract->id,
                '/dashboard?view=director&section=member-profile',
            );
        }

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    /** Scholar can decline the evaluated form; SSFGO can decline a pending final approval. */
    public function decline(Request $request, ScholarshipContract $contract): JsonResponse
    {
        $actor = $request->user();
        $isScholar = (int) $contract->user_id === (int) $actor->id;
        $isSsfgo = $actor->role === 'ssfgo';

        if (! $isScholar && ! $isSsfgo) {
            return response()->json(['message' => 'You are not authorized to decline this scholarship contract.'], Response::HTTP_FORBIDDEN);
        }

        if ($isScholar && $contract->status !== ScholarshipContract::STATUS_EVALUATED) {
            return response()->json(['message' => 'The scholar can only decline the evaluated form.'], Response::HTTP_CONFLICT);
        }

        if ($isSsfgo && $contract->status !== ScholarshipContract::STATUS_PENDING_APPROVAL) {
            return response()->json(['message' => 'SSFGO can only decline forms waiting for final approval.'], Response::HTTP_CONFLICT);
        }

        $contract->forceFill(['status' => ScholarshipContract::STATUS_LAPSED])->save();

        if ($isScholar && $contract->requested_by) {
            $this->notifications->notifyUser(
                (int) $contract->requested_by,
                'Scholarship declined',
                $actor->name . ' declined the scholarship. It has lapsed.',
                'request',
                (string) $contract->id,
                '/dashboard?view=director&section=member-profile',
            );
        }

        if ($isSsfgo) {
            $this->notifications->notifyUser(
                (int) $contract->user_id,
                'Scholarship declined',
                'SSFGO declined your scholarship contract for this term.',
                'request',
                (string) $contract->id,
                '/dashboard?view=scholarship',
            );
        }

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    private function notifyGradesRequested(ScholarshipContract $contract): void
    {
        $this->notifications->notifyRoles(
            ['ssfgo'],
            'Scholarship grades requested',
            'A director requested grades for a scholar\'s evaluation. Confirm them once they are recorded.',
            'request',
            (string) $contract->id,
            '/dashboard?view=scholarship',
        );
    }

    private function notifyScholarLapsed(ScholarshipContract $contract, string $message): void
    {
        $this->notifications->notifyUser(
            (int) $contract->user_id,
            'Scholarship lapsed',
            $message,
            'request',
            (string) $contract->id,
            '/dashboard?view=scholarship',
        );
    }

    /** Moves a contract to Cultural Arts Head endorsement once the scholar and the director have both signed. */
    private function advanceToEndorsementIfBothSigned(ScholarshipContract $contract): bool
    {
        if (empty($contract->signature_path) || empty($contract->director_signature_path)) {
            return false;
        }

        $contract->forceFill(['status' => ScholarshipContract::STATUS_PENDING_ENDORSEMENT])->save();

        $this->notifications->notifyRoles(
            ['cultural_arts_head'],
            'Scholarship form awaiting endorsement',
            'The scholar and the director signed the evaluated scholarship form and it needs your endorsement.',
            'request',
            (string) $contract->id,
            '/dashboard?view=cultural',
        );

        return true;
    }


    /** Director records the evaluation result. The scholar then signs the evaluated form, followed by the director. */
    public function evaluate(Request $request, ScholarshipContract $contract): JsonResponse
    {
        $actor = $request->user();
        if (! $this->canDirectorManage($actor, $contract)) {
            return response()->json(['message' => 'You can only evaluate scholars in your talent group.'], Response::HTTP_FORBIDDEN);
        }

        if ($contract->status !== ScholarshipContract::STATUS_SCHEDULED) {
            return response()->json(['message' => 'The evaluation can only be recorded for a scheduled evaluation.'], Response::HTTP_CONFLICT);
        }

        if ($contract->evaluation_scheduled_at !== null && Carbon::now()->lessThan($contract->evaluation_scheduled_at)) {
            return response()->json(['message' => 'The result can only be recorded once the scheduled evaluation time has started.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $trainee = Trainee::query()->where('user_id', (int) $contract->user_id)->first();
        $evaluation = $trainee === null ? null : Evaluation::query()
            ->where('trainee_id', (int) $trainee->id)
            ->where('evaluation_type', 'scholar_renewal')
            ->where('semester', (string) $contract->semester)
            ->where('academic_year', (string) $contract->year)
            ->orderByDesc('id')
            ->first();
        if ($evaluation === null) {
            return response()->json(['message' => 'Submit the renewal evaluation before recording the result.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $data = $request->validate([
            'evaluation_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $score = (int) $evaluation->rating;
        $failed = $score < ScholarshipRenewalEligibility::PASSING_SCORE;

        $contract->forceFill([
            'status' => $failed ? ScholarshipContract::STATUS_LAPSED : ScholarshipContract::STATUS_EVALUATED,
            'scholarship_percentage' => ScholarshipRenewalEligibility::scholarshipPercentageForScore($score),
            'evaluation_notes' => $data['evaluation_notes'] ?? null,
            'evaluated_by' => (int) $actor->id,
            'evaluated_at' => Carbon::now(),
            'last_reminded_at' => null,
        ])->save();

        $scholar = User::query()->find((int) $contract->user_id);
        if ($failed) {
            $this->notifyScholarLapsed($contract, 'Your evaluation did not reach the passing score, so the scholarship has lapsed. Your account will be deactivated in '.AccountDeactivationService::GRACE_DAYS.' days.');
            if ($scholar !== null) {
                $this->deactivation->schedule($scholar);
            }
        } else {
            $this->notifications->notifyUser(
                (int) $contract->user_id,
                'Scholarship evaluation passed',
                'You passed your scholarship evaluation. Your renewal contract is ready for you to sign.',
                'request',
                (string) $contract->id,
                '/dashboard?view=scholarship',
            );
            if ($scholar !== null) {
                $this->deactivation->cancel($scholar);
            }
        }

        return response()->json(['data' => $this->loadContract($contract)]);
    }


    /** Cultural Arts Head endorses the evaluated form with their e-signature. */
    public function endorse(Request $request, ScholarshipContract $contract): JsonResponse
    {
        if ($request->user()->role !== 'cultural_arts_head') {
            return response()->json(['message' => 'Only the Cultural Arts Head can endorse scholarship forms.'], Response::HTTP_FORBIDDEN);
        }

        if ($contract->status !== ScholarshipContract::STATUS_PENDING_ENDORSEMENT) {
            return response()->json(['message' => 'This form is not waiting for endorsement.'], Response::HTTP_CONFLICT);
        }

        $data = $request->validate([
            'signature' => ['required', 'file', 'mimes:png,jpg,jpeg', 'max:2048'],
        ]);

        $this->saveSignature($contract, $data['signature'], 'endorser_signature_path', [
            'status' => ScholarshipContract::STATUS_PENDING_APPROVAL,
            'endorsed_by' => (int) $request->user()->id,
            'endorsed_at' => Carbon::now(),
        ]);

        $this->notifications->notifyRoles(
            ['ssfgo'],
            'Scholarship form awaiting SSFGO approval',
            'A scholarship form has been endorsed by the Cultural Arts Head and needs final approval.',
            'request',
            (string) $contract->id,
            '/dashboard?view=scholarship',
        );

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    /** SSFGO gives final approval and releases the form to the scholar. */
    public function approve(Request $request, ScholarshipContract $contract): JsonResponse
    {
        if ($request->user()->role !== 'ssfgo') {
            return response()->json(['message' => 'Only SSFGO can give final approval.'], Response::HTTP_FORBIDDEN);
        }

        if ($contract->status !== ScholarshipContract::STATUS_PENDING_APPROVAL) {
            return response()->json(['message' => 'This form is not waiting for SSFGO approval.'], Response::HTTP_CONFLICT);
        }

        $data = $request->validate([
            'signature' => ['required', 'file', 'mimes:png,jpg,jpeg', 'max:2048'],
        ]);

        try {
            DB::transaction(function () use ($contract, $request, $data): void {
                $current = ScholarshipContract::query()->whereKey($contract->getKey())->lockForUpdate()->firstOrFail();
                if ($current->status !== ScholarshipContract::STATUS_PENDING_APPROVAL) {
                    throw new DomainException('This form is not waiting for SSFGO approval.');
                }

                $this->saveSignature($contract, $data['signature'], 'approver_signature_path', [
                    'status' => ScholarshipContract::STATUS_COMPLETED,
                    'approved_by' => (int) $request->user()->id,
                    'approved_at' => Carbon::now(),
                ]);
            });
        } catch (DomainException $exception) {
            return response()->json(['message' => $exception->getMessage()], Response::HTTP_CONFLICT);
        }

        $this->notifications->notifyUser(
            (int) $contract->user_id,
            'Scholarship form approved',
            'Your signed scholarship form and contract are approved. You can view and download it from your scholarship page.',
            'request',
            (string) $contract->id,
            '/dashboard?view=scholarship',
        );

        $promotion = Scholarship::query()
            ->where('user_id', $contract->user_id)
            ->where('semester', $contract->semester)
            ->where('year', $contract->year)
            ->where('status', '!=', 'approved')
            ->whereHas('evaluation', fn ($query) => $query->where('evaluation_type', 'trainee_final'))
            ->first();

        if ($promotion !== null) {
            try {
                $this->workflowTransitions->acceptPromotion($promotion);
            } catch (DomainException) {
                // Another request already accepted this promotion and sent its notification.
                return response()->json(['data' => $this->loadContract($contract)]);
            }

            $this->notifications->notifyUser(
                (int) $promotion->user_id,
                'Scholarship approved',
                'Your promotion to scholar has been approved by SSFGO. Welcome, scholar.',
                'acceptance',
                (string) $promotion->id,
                '/dashboard?view=scholarship',
            );
        }

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    /** Scholar acknowledges the approved form, which completes the flow. */
    public function acknowledge(Request $request, ScholarshipContract $contract): JsonResponse
    {
        $actor = $request->user();
        if ((int) $contract->user_id !== (int) $actor->id) {
            return response()->json(['message' => 'You can only acknowledge your own scholarship form.'], Response::HTTP_FORBIDDEN);
        }

        if ($contract->status !== ScholarshipContract::STATUS_COMPLETED) {
            return response()->json(['message' => 'The form can only be acknowledged after SSFGO approves it.'], Response::HTTP_CONFLICT);
        }

        if ($contract->acknowledged_at !== null) {
            return response()->json(['message' => 'This form has already been acknowledged.'], Response::HTTP_CONFLICT);
        }

        $contract->forceFill(['acknowledged_at' => Carbon::now()])->save();

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    /** Director or scholar edits the editable contract fields. Locked once the scholar signs the evaluated form. */
    public function updateForm(Request $request, ScholarshipContract $contract): JsonResponse
    {
        $actor = $request->user();
        $isOwnScholar = in_array($actor->role, ['scholar', 'trainee'], true) && (int) $contract->user_id === (int) $actor->id;
        if (! $isOwnScholar && ! $this->canDirectorManage($actor, $contract)) {
            return response()->json(['message' => 'You cannot edit this scholarship form.'], Response::HTTP_FORBIDDEN);
        }

        $isEditable = $contract->status === ScholarshipContract::STATUS_SCHEDULED
            || ($contract->status === ScholarshipContract::STATUS_EVALUATED && empty($contract->signature_path));
        if (! $isEditable) {
            return response()->json(['message' => 'The form is locked. It can only be edited before the scholar signs the evaluated form.'], Response::HTTP_CONFLICT);
        }

        $data = $request->validate([
            'student_number' => ['nullable', 'string', 'max:50'],
            'department' => ['nullable', 'string', 'max:150'],
            'year_level' => ['nullable', 'string', 'max:50'],
            'mobile_phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:255'],
        ]);

        $contract->loadMissing('user');
        $snapshot = $contract->form_snapshot ?? $this->formSnapshot->build($contract);
        $contract->forceFill(['form_snapshot' => array_merge($snapshot, $data)])->save();

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    /** Director signs the evaluated form after the scholar. Both signatures move it to Cultural Arts Head endorsement. */
    public function directorSign(Request $request, ScholarshipContract $contract): JsonResponse
    {
        $actor = $request->user();
        if (! $this->canDirectorManage($actor, $contract)) {
            return response()->json(['message' => 'You can only sign forms for scholars in your talent group.'], Response::HTTP_FORBIDDEN);
        }

        if ($contract->status !== ScholarshipContract::STATUS_EVALUATED) {
            return response()->json(['message' => 'The director signs after the contract has been evaluated.'], Response::HTTP_CONFLICT);
        }

        if (empty($contract->signature_path)) {
            return response()->json(['message' => 'The scholar must sign the evaluated form before the director signs it.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $data = $request->validate([
            'signature' => ['required', 'file', 'mimes:png,jpg,jpeg', 'max:2048'],
        ]);

        $this->saveSignature($contract, $data['signature'], 'director_signature_path', [
            'director_signed_at' => Carbon::now(),
            'director_signed_by' => (int) $actor->id,
        ], $contract->director_signature_path);

        $this->advanceToEndorsementIfBothSigned($contract);

        return response()->json(['data' => $this->loadContract($contract)]);
    }

    /** Serves the uploaded e-signature to users allowed to view the contract. Type is "scholar", "director", "endorser" or "approver". */
    public function signature(Request $request, ScholarshipContract $contract): Response
    {
        $actor = $request->user();
        $allowed = match ((string) $actor->role) {
            'scholar', 'trainee' => (int) $contract->user_id === (int) $actor->id,
            Roles::DIRECTOR, Roles::EVALUATOR => $this->canDirectorManage($actor, $contract),
            'ssfgo', 'cultural_arts_head' => true,
            default => false,
        };

        $type = (string) $request->query('type');
        $path = match ($type) {
            'director' => $contract->director_signature_path,
            'approver' => $contract->approver_signature_path,
            'endorser' => $contract->endorser_signature_path,
            default => $contract->signature_path,
        };

        if (! $allowed || empty($path)) {
            return response()->json(['message' => 'Signature not found.'], Response::HTTP_NOT_FOUND);
        }

        return Storage::disk('private')->response($path);
    }

    /**
     * Stores the uploaded signature and saves it on the contract. The new file is removed if the save fails,
     * and a replaced file is removed only after the save succeeds.
     *
     * @param  array<string, mixed>  $attributes
     */
    private function saveSignature(ScholarshipContract $contract, UploadedFile $signature, string $pathColumn, array $attributes, ?string $previousPath = null): void
    {
        $disk = Storage::disk('private');
        $path = $signature->store('scholarship-signatures', 'private');

        try {
            $contract->forceFill([...$attributes, $pathColumn => $path])->save();
        } catch (Throwable $e) {
            $disk->delete($path);

            throw $e;
        }

        if ($previousPath) {
            $disk->delete($previousPath);
        }
    }

    private function canDirectorManage(User $actor, ScholarshipContract $contract): bool
    {
        if (! $actor->isDirectorOrEvaluator()) {
            return false;
        }

        $talentGroup = $this->actorTalentGroup($actor);
        if ($talentGroup !== null && trim($talentGroup) === '') {
            return false;
        }

        // Trainees promoted to scholar keep the trainee role until accepted, so match any role in the group.
        return User::query()
            ->whereKey($contract->user_id)
            ->when($talentGroup !== null, fn ($query) => $query->forTalentGroup($talentGroup))
            ->exists();
    }

    /** Null for an evaluator, which lifts the talent-group filter; otherwise the actor's own group. */
    private function actorTalentGroup(User $actor): ?string
    {
        return $actor->isEvaluator() ? null : trim((string) $actor->talent_group);
    }

    /**
     * @param  array<int>|null  $onlyIds
     * @return array<int>
     */
    private function scholarIdsInGroup(?string $talentGroup, ?array $onlyIds = null): array
    {
        if ($talentGroup !== null && trim($talentGroup) === '') {
            return [];
        }

        $query = User::query()->where('role', 'scholar')->forTalentGroup($talentGroup);
        if ($onlyIds !== null) {
            $query->whereIn('id', $onlyIds);
        }

        return $query->pluck('id')->map(fn ($id): int => (int) $id)->all();
    }

    /** @param iterable<ScholarshipContract> $contracts */
    private function withGradeFlags(iterable $contracts): Collection
    {
        $contracts = collect($contracts);
        $userIds = $contracts->pluck('user_id')->unique()->all();
        $recordKeys = AcademicRecord::query()
            ->whereIn('user_id', $userIds)
            ->get(['user_id', 'semester', 'year'])
            ->mapWithKeys(fn (AcademicRecord $record): array => [$record->user_id . '|' . $record->semester . '|' . $record->year => true]);
        // A promoted trainee's first scholarship comes from the trainee_final evaluation for the same term.
        $promotionKeys = Scholarship::query()
            ->whereIn('user_id', $userIds)
            ->whereHas('evaluation', fn ($query) => $query->where('evaluation_type', 'trainee_final'))
            ->get(['user_id', 'semester', 'year'])
            ->mapWithKeys(fn (Scholarship $scholarship): array => [$scholarship->user_id . '|' . $scholarship->semester . '|' . $scholarship->year => true]);

        return $contracts->each(function (ScholarshipContract $contract) use ($recordKeys, $promotionKeys): void {
            // Presentation only: GET must not persist READY. The scheduled command and write endpoints save it.
            $attributes = $this->readyAttributesIfRecorded($contract);
            if ($attributes !== null) {
                $contract->forceFill($attributes);
            }
            $contract->setAttribute(
                'has_grades',
                $recordKeys->has($contract->user_id . '|' . $contract->semester . '|' . $contract->year),
            );
            $contract->setAttribute(
                'from_promotion',
                $promotionKeys->has($contract->user_id . '|' . $contract->semester . '|' . $contract->year),
            );
            $this->formSnapshot->present($contract);
            $this->markOverdue($contract);
        });
    }

    /** A scheduled evaluation whose slot has passed without a recorded result. */
    private function markOverdue(ScholarshipContract $contract): void
    {
        $contract->setAttribute(
            'is_overdue',
            $contract->status === ScholarshipContract::STATUS_SCHEDULED
                && $contract->evaluation_scheduled_at !== null
                && Carbon::now()->greaterThanOrEqualTo($contract->evaluation_scheduled_at),
        );
    }

    private function loadContract(ScholarshipContract $contract): ScholarshipContract
    {
        $loaded = $contract->fresh(['user:id,name,student_id,talent_group_id', 'requester:id,name,suffix', 'endorser:id,name,suffix', 'approver:id,name,suffix', 'directorSigner:id,name,suffix', 'evaluator:id,name,suffix']);
        $this->markReadyIfRecorded($loaded);
        $this->formSnapshot->present($loaded);
        $this->markOverdue($loaded);

        return $loaded;
    }

    /** @param array<int> $ids */
    private function loadContracts(array $ids): array
    {
        return ScholarshipContract::query()
            ->with(['user:id,name,student_id,talent_group_id', 'requester:id,name,suffix', 'endorser:id,name,suffix', 'approver:id,name,suffix', 'directorSigner:id,name,suffix', 'evaluator:id,name,suffix'])
            ->get()
            ->all();
    }
}
