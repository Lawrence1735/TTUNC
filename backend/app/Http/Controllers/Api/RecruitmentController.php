<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\Interview;
use App\Models\InterviewEvaluationHistory;
use App\Models\TalentGroup;
use App\Models\Trainee;
use App\Models\User;
use App\Services\NotificationService;
use App\Services\WorkflowTransitionService;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Support\Arr;
use Symfony\Component\HttpFoundation\Response;

final class RecruitmentController extends Controller
{
    public function __construct(
        private NotificationService $notifications,
        private WorkflowTransitionService $workflowTransitions,
    )
    {
    }

    /**
     * GET /api/v1/recruitment/applications
     */
    public function index(Request $request): JsonResponse
    {
        $applicationColumns = $this->existingApplicationColumns([
            'id',
            'user_id',
            'talent_group',
            'status',
            'applicant_name',
            'applicant_email',
            'applicant_student_id',
            'applicant_phone',
            'applicant_birthdate',
            'applicant_address',
            'residing_address',
            'applicant_gender',
            'applicant_year_level',
            'applicant_course',
            'applicant_department',
            'guardian_name',
            'guardian_phone',
            'guardian_relationship',
            'photo_path',
            'denial_reason',
            'denial_feedback',
            'approval_notes',
            'email_delivery_type',
            'email_delivery_status',
            'email_sent_at',
            'applied_at',
            'created_at',
            'updated_at',
        ]);

        $applicationDateColumn = $this->applicationDateColumn();

        $query = Application::query()
            ->select($applicationColumns)
            ->with(['interview', 'user']);

        if ($request->user()->isDirectorOrEvaluator()) {
            // Evaluators act as directors in every talent group, so they get no group filter.
            $talentGroup = $request->user()->isEvaluator() ? null : trim((string) $request->user()->talent_group);
            if ($talentGroup === '') {
                $query->whereRaw('1 = 0');
            } elseif ($talentGroup !== null) {
                $query->forTalentGroup($talentGroup);
                if ($talentGroup === 'majorettes') {
                    if (Schema::hasColumn('applications', 'applicant_gender')) {
                        $query->whereRaw('LOWER(TRIM(applicant_gender)) = ?', ['female']);
                    } else {
                        $query->whereRaw('1 = 0');
                    }
                }
            }
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->filled('search')) {
            $query->where('applicant_name', 'like', '%' . $request->search . '%');
        }

        $applications = $query->orderByDesc($applicationDateColumn)->paginate(20);

        $applicationIds = $applications->getCollection()->pluck('id')->filter()->values();
        $applicantEmails = $applications->getCollection()
            ->pluck('applicant_email')
            ->filter(static fn ($value) => is_string($value) && trim($value) !== '')
            ->map(static fn (string $value) => strtolower(trim($value)))
            ->values();

        $applicationIdsWithTrainees = Trainee::query()
            ->whereIn('application_id', $applicationIds)
            ->pluck('application_id')
            ->map(static fn ($id) => (int) $id)
            ->all();
        $applicationIdsWithTrainees = array_flip($applicationIdsWithTrainees);

        $applicantEmailsInTraining = User::query()
            ->whereIn('email', $applicantEmails)
            ->whereIn('role', ['trainee', 'scholar'])
            ->pluck('email')
            ->map(static fn (string $value) => strtolower(trim($value)))
            ->all();
        $applicantEmailsInTraining = array_flip($applicantEmailsInTraining);

        $applications->getCollection()->transform(function (Application $application) use ($applicationIdsWithTrainees, $applicantEmailsInTraining): Application {
            $application = $this->enrichApplicationAddressPayload($application);

            $rawStatus = strtolower((string) $application->status);
            $approvedStates = ['approved', 'accepted', 'qualified'];
            $rejectedStates = ['rejected', 'disapproved', 'not_qualified'];
            $userRole = strtolower((string) ($application->user?->role ?? ''));
            $applicantEmail = strtolower(trim((string) ($application->applicant_email ?? '')));

            if (
                in_array($rawStatus, $approvedStates, true)
                || in_array($userRole, ['trainee', 'scholar'], true)
                || isset($applicationIdsWithTrainees[(int) $application->id])
                || ($applicantEmail !== '' && isset($applicantEmailsInTraining[$applicantEmail]))
            ) {
                $application->status = 'approved';
            } elseif (in_array($rawStatus, $rejectedStates, true)) {
                $application->status = 'rejected';
            } elseif ($application->relationLoaded('interview') && $application->interview !== null) {
                $application->status = 'scheduled';
            }

            return $application;
        });

        return response()->json($applications);
    }

    /**
     * GET /api/v1/recruitment/interviews
     */
    public function indexInterviews(Request $request): JsonResponse
    {
        $perPage = min((int) $request->get('per_page', 20), 100);

        $query = Interview::query()
            ->with(['application'])
            ->whereHas('application', function ($applicationQuery) use ($request): void {
                if (! $request->user()->isDirectorOrEvaluator()) {
                    return;
                }

                // Evaluators act as directors in every talent group, so they get no group filter.
                $talentGroup = $request->user()->isEvaluator() ? null : trim((string) $request->user()->talent_group);
                if ($talentGroup === null) {
                    return;
                }
                if ($talentGroup === '') {
                    $applicationQuery->whereRaw('1 = 0');
                    return;
                }

                $applicationQuery->forTalentGroup($talentGroup);
                if ($talentGroup === 'majorettes') {
                    if (Schema::hasColumn('applications', 'applicant_gender')) {
                        $applicationQuery->whereRaw('LOWER(TRIM(applicant_gender)) = ?', ['female']);
                    } else {
                        $applicationQuery->whereRaw('1 = 0');
                    }
                }
            });

        $interviews = $query->orderBy('scheduled_at', 'desc')->paginate($perPage);

        return response()->json($interviews);
    }

    /**
     * POST /api/v1/applications  (public � no auth required)
     */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'talent_group'          => ['required', 'in:marching-band,glee-club,dance-club,majorettes'],
            'applicant_name'        => ['required', 'string', 'max:255'],
            'applicant_email'       => ['required', 'email'],
            'social_media'          => ['nullable', 'url'],
            'applicant_student_id'  => ['nullable', 'string'],
            'applicant_phone'       => ['nullable', 'string'],
            'applicant_year_level'  => ['nullable', 'string'],
            'applicant_course'      => ['nullable', 'string'],
            'applicant_department'  => ['nullable', 'string'],
            'applicant_address'     => ['nullable', 'string'],
            'applicantAddress'      => ['nullable', 'string'],
            'address'               => ['nullable', 'string'],
            'permanent_address'     => ['nullable', 'string'],
            'permanentAddress'      => ['nullable', 'string'],
            'residing_address'      => ['nullable', 'string'],
            'residingAddress'       => ['nullable', 'string'],
            'perm_street'           => ['nullable', 'string'],
            'perm_barangay'         => ['nullable', 'string'],
            'perm_city'             => ['nullable', 'string'],
            'perm_province'         => ['nullable', 'string'],
            'perm_region'           => ['nullable', 'string'],
            'permStreet'            => ['nullable', 'string'],
            'permBarangay'          => ['nullable', 'string'],
            'permCity'              => ['nullable', 'string'],
            'permProvince'          => ['nullable', 'string'],
            'permRegion'            => ['nullable', 'string'],
            'resid_street'          => ['nullable', 'string'],
            'resid_barangay'        => ['nullable', 'string'],
            'resid_city'            => ['nullable', 'string'],
            'resid_province'        => ['nullable', 'string'],
            'resid_region'          => ['nullable', 'string'],
            'residStreet'           => ['nullable', 'string'],
            'residBarangay'         => ['nullable', 'string'],
            'residCity'             => ['nullable', 'string'],
            'residProvince'         => ['nullable', 'string'],
            'residRegion'           => ['nullable', 'string'],
            'applicant_gender'      => $request->input('talent_group') === 'majorettes'
                ? ['required', 'in:Female']
                : ['nullable', 'string'],
            'applicant_birthdate'   => ['nullable', 'date'],
            'guardian_name'         => ['nullable', 'string'],
            'guardian_phone'        => ['nullable', 'string'],
            'guardian_relationship' => ['nullable', 'string'],
            'photo'                 => ['nullable', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
        ]);

        $hasOpenApplication = Application::query()
            ->where('applicant_email', (string) $data['applicant_email'])
            ->whereNotIn('status', ['rejected'])
            ->exists();
        if ($hasOpenApplication) {
            return response()->json([
                'message' => 'This email address already has an open application. Applicants may apply to one group at a time.',
            ], Response::HTTP_CONFLICT);
        }

        $photoPath = null;
        if ($request->hasFile('photo')) {
            $photoPath = $request->file('photo')->store('application-photos', 'private');
        }

        $data = $this->normalizeApplicationAddressInput($data);
        $talentGroupAttributes = $this->resolveTalentGroupWriteAttributes((string) ($data['talent_group'] ?? ''));

        try {
            $application = Application::create($this->onlyExistingApplicationColumns([
                ...Arr::except($data, ['photo']),
                ...$talentGroupAttributes,
                'photo_path' => $photoPath,
                'status'     => 'pending',
                'applied_at' => now(),
            ]));
        } catch (\Throwable $exception) {
            if ($photoPath !== null) {
                Storage::disk('private')->delete($photoPath);
            }

            throw $exception;
        }
        $application = $this->enrichApplicationAddressPayload($application);
        $talentGroupSlug = (string) ($application->talent_group ?? $data['talent_group'] ?? '');
        $talentGroupLabel = $talentGroupSlug !== ''
            ? strtoupper(str_replace('-', ' ', $talentGroupSlug))
            : 'UNSPECIFIED GROUP';

        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'New application submitted',
            $application->applicant_name . ' submitted an application for ' . $talentGroupLabel . '.',
            'application',
            (string) $application->id,
            '/dashboard?view=admin&section=member-profile',
        );

        $this->notifications->notifyRoles(
            ['director'],
            'New application submitted',
            $application->applicant_name . ' submitted an application for ' . $talentGroupLabel . '.',
            'application',
            (string) $application->id,
            '/dashboard?view=director&section=recruitment',
            $talentGroupSlug !== '' ? $talentGroupSlug : null,
        );

        $submittedAt = $application->applied_at ?? $application->created_at;

        // Send confirmation email
        $subject = 'Application Submitted Successfully - ' . config('app.name', 'TalentTrackUNC');
        $body = implode("\n", [
            'Hello ' . $application->applicant_name . ',',
            '',
            'Thank you for submitting your application to UNC TalentTrack!',
            '',
            'Application Details:',
            'Talent Group: ' . ucwords(str_replace('-', ' ', strtolower($talentGroupLabel))),
            'Reference ID: ' . $application->id,
            'Submitted Date: ' . optional($submittedAt)->format('F d, Y H:i A'),
            '',
            'What happens next?',
            '- We will review your application within 5-7 business days',
            '- Shortlisted candidates will be invited for auditions',
            '- You will receive all updates via email and the TalentTrack portal',
            '',
            'For any questions or concerns, please contact us at: talenttrack@unc.edu.ph',
            '',
            'Best regards,',
            config('app.name', 'TalentTrackUNC') . ' Team',
        ]);

        $emailSent = $this->sendApplicationEmail($application, 'application_confirmation', $subject, $body);

        return response()->json([
            'data' => $application,
            'confirmation_email_sent' => $emailSent,
            'email_delivery_status' => $emailSent ? 'sent' : 'failed',
            'email_delivery_message' => $emailSent
                ? 'Application confirmation email sent.'
                : 'Application saved, but its confirmation email could not be sent.',
        ], Response::HTTP_CREATED);
    }

    /**
     * GET /api/v1/recruitment/applications/{application}
     */
    public function show(Request $request, Application $application): JsonResponse
    {
        if (! $this->canManageApplication($request, $application)) {
            return response()->json(['message' => 'You are not authorized to view this application.'], Response::HTTP_FORBIDDEN);
        }

        $applicationColumns = $this->existingApplicationColumns([
            'id',
            'user_id',
            'talent_group',
            'status',
            'applicant_name',
            'applicant_email',
            'applicant_student_id',
            'applicant_phone',
            'applicant_birthdate',
            'applicant_address',
            'residing_address',
            'applicant_gender',
            'applicant_year_level',
            'applicant_course',
            'applicant_department',
            'guardian_name',
            'guardian_phone',
            'guardian_relationship',
            'photo_path',
            'denial_reason',
            'denial_feedback',
            'approval_notes',
            'email_delivery_type',
            'email_delivery_status',
            'email_sent_at',
            'applied_at',
            'created_at',
            'updated_at',
        ]);

        $record = Application::query()
            ->select($applicationColumns)
            ->with(['interview', 'user'])
            ->findOrFail($application->id);

        $record = $this->enrichApplicationAddressPayload($record);

        return response()->json(['data' => $record]);
    }

    /**
     * POST /api/v1/recruitment/applications/{application}/schedule-interview
     */
    public function scheduleInterview(Request $request, Application $application): JsonResponse
    {
        if (! $this->isApplicationDirector($request, $application)) {
            return response()->json(['message' => "Only the applicant's talent-group director can manage interviews."], Response::HTTP_FORBIDDEN);
        }
        if ((string) $application->status !== 'pending') {
            return response()->json(['message' => 'Only pending applications can be scheduled for an interview.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $data = $request->validate([
            'scheduled_at' => ['required', 'date', 'after:now'],
            'venue'        => ['nullable', 'string'],
            'notes'        => ['nullable', 'string'],
            'email_subject'=> ['nullable', 'string', 'max:255'],
            'email_body'   => ['nullable', 'string', 'max:8000'],
        ]);
        $data['scheduled_at'] = Carbon::parse((string) $data['scheduled_at'])->setTimezone(config('app.timezone'));

        $interview = DB::transaction(function () use ($request, $application, $data): ?Interview {
            $lockedApplication = Application::query()->whereKey($application->id)->lockForUpdate()->firstOrFail();
            if ((string) $lockedApplication->status !== 'pending') {
                return null;
            }

            $lockedApplication->update(['status' => 'interview_scheduled']);

            return $lockedApplication->interview()->updateOrCreate(
                ['application_id' => $lockedApplication->id],
                [
                    'reviewer_id'  => $request->user()->id,
                    'scheduled_at' => $data['scheduled_at'],
                    'venue'        => $data['venue'] ?? null,
                    'notes'        => $data['notes'] ?? null,
                    'outcome'      => 'pending',
                    'outcome_notes'=> null,
                    'evaluation'   => null,
                    'completed_at' => null,
                ]
            );
        });
        if ($interview === null) {
            return response()->json(['message' => 'Only pending applications can be scheduled for an interview.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $application->refresh();

        $subject = $data['email_subject'] ?? 'Interview Schedule - ' . config('app.name', 'TalentTrackUNC');
        $body = isset($data['email_body'])
            ? $this->withScheduleDetails($data['email_body'], (string) $data['scheduled_at'], $interview->venue, $interview->notes)
            : $this->buildScheduleLetter(
                $application,
                (string) $data['scheduled_at'],
                $data['venue'] ?? null,
                $data['notes'] ?? null
            );

        $emailSent = $this->sendApplicationEmail($application, 'interview_schedule', $subject, $body);

        $scheduleLabel = date('M d, Y h:i A', strtotime((string) $data['scheduled_at']));
        $groupLabel = strtoupper((string) $application->talent_group);

        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Interview scheduled',
            "Interview scheduled for {$application->applicant_name} ({$groupLabel}) on {$scheduleLabel}.",
            'interview',
            (string) $application->id,
            '/dashboard?view=admin&section=member-profile',
            null,
            (int) $request->user()->id,
        );

        $this->notifications->notifyRoles(
            ['director'],
            'Interview scheduled',
            "Interview scheduled for {$application->applicant_name} ({$groupLabel}) on {$scheduleLabel}.",
            'interview',
            (string) $application->id,
            '/dashboard?view=director&section=recruitment',
            (string) $application->talent_group,
            (int) $request->user()->id,
        );

        if ($application->user_id) {
            $this->notifications->notifyUser(
                (int) $application->user_id,
                'Interview scheduled',
                'Your interview is scheduled for ' . $scheduleLabel . ($interview->venue ? ' at ' . $interview->venue . '.' : '.'),
                'interview',
                (string) $application->id,
                '/dashboard?view=student',
            );
        }

        return response()->json([
            'message' => 'Interview scheduled.',
            'interview' => $interview,
            'confirmation_email_sent' => $emailSent,
            'email_delivery_status' => $emailSent ? 'sent' : 'failed',
        ]);
    }

    /**
     * POST /api/v1/recruitment/applications/{application}/reschedule-interview
     */
    public function rescheduleInterview(Request $request, Application $application): JsonResponse
    {
        if (! $this->isApplicationDirector($request, $application)) {
            return response()->json(['message' => "Only the applicant's talent-group director can manage interviews."], Response::HTTP_FORBIDDEN);
        }
        if (! in_array((string) $application->status, ['interview_scheduled', 'scheduled'], true)) {
            return response()->json(['message' => 'Only applications with a scheduled interview can be rescheduled.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $data = $request->validate([
            'scheduled_at' => ['required', 'date', 'after:now'],
            'venue'        => ['nullable', 'string'],
            'notes'        => ['nullable', 'string'],
            'email_subject'=> ['nullable', 'string', 'max:255'],
            'email_body'   => ['nullable', 'string', 'max:8000'],
        ]);
        $data['scheduled_at'] = Carbon::parse((string) $data['scheduled_at'])->setTimezone(config('app.timezone'));

        $interview = DB::transaction(function () use ($application, $data): ?Interview {
            $lockedApplication = Application::query()->whereKey($application->id)->lockForUpdate()->firstOrFail();
            if (! in_array((string) $lockedApplication->status, ['interview_scheduled', 'scheduled'], true)) {
                return null;
            }

            $lockedInterview = $lockedApplication->interview()->lockForUpdate()->first();
            if (! $lockedInterview) {
                return null;
            }

            $lockedInterview->update([
                'scheduled_at' => $data['scheduled_at'],
                'venue'        => $data['venue'] ?? $lockedInterview->venue,
                'notes'        => $data['notes'] ?? $lockedInterview->notes,
                'outcome'      => 'pending',
                'outcome_notes'=> null,
                'evaluation'   => null,
                'completed_at' => null,
            ]);

            return $lockedInterview;
        });
        if ($interview === null) {
            return response()->json(
                ['message' => 'No interview found to reschedule, or the application is no longer in a schedulable state.'],
                Response::HTTP_UNPROCESSABLE_ENTITY
            );
        }
        $application->refresh();

        $subject = $data['email_subject'] ?? 'Interview Rescheduled - ' . config('app.name', 'TalentTrackUNC');
        $body = isset($data['email_body'])
            ? $this->withScheduleDetails($data['email_body'], (string) $data['scheduled_at'], $interview->venue, $interview->notes)
            : $this->buildScheduleLetter(
                $application,
                (string) $data['scheduled_at'],
                $data['venue'] ?? $interview->venue,
                $data['notes'] ?? $interview->notes,
                true,
            );
        $emailSent = $this->sendApplicationEmail($application, 'interview_reschedule', $subject, $body);

        $scheduleLabel = date('M d, Y h:i A', strtotime((string) $data['scheduled_at']));
        $groupLabel = strtoupper((string) $application->talent_group);

        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Interview rescheduled',
            "Interview rescheduled for {$application->applicant_name} ({$groupLabel}) to {$scheduleLabel}.",
            'interview',
            (string) $application->id,
            '/dashboard?view=admin&section=member-profile',
            null,
            (int) $request->user()->id,
        );

        $this->notifications->notifyRoles(
            ['director'],
            'Interview rescheduled',
            "Interview rescheduled for {$application->applicant_name} ({$groupLabel}) to {$scheduleLabel}.",
            'interview',
            (string) $application->id,
            '/dashboard?view=director&section=recruitment',
            (string) $application->talent_group,
            (int) $request->user()->id,
        );

        if ($application->user_id) {
            $this->notifications->notifyUser(
                (int) $application->user_id,
                'Interview rescheduled',
                'Your interview has been moved to ' . $scheduleLabel . ($interview->venue ? ' at ' . $interview->venue . '.' : '.'),
                'interview',
                (string) $application->id,
                '/dashboard?view=student',
            );
        }

        return response()->json([
            'message' => 'Interview rescheduled.',
            'interview' => $interview,
            'confirmation_email_sent' => $emailSent,
        ]);
    }

    /**
     * PATCH /api/v1/recruitment/interviews/{interview}
     * Update interview outcome notes (director/ssfgo/cultural arts head only)
     */
    public function updateInterview(Request $request, Interview $interview): JsonResponse
    {
        $interview->loadMissing('application');
        $application = $interview->application;
        if (! $application || ! $this->isApplicationDirector($request, $application)) {
            return response()->json(['message' => "Only the applicant's talent-group director can manage interviews."], Response::HTTP_FORBIDDEN);
        }
        if (! $interview->scheduled_at || Carbon::parse((string) $interview->scheduled_at)->isFuture()) {
            return response()->json([
                'message' => 'The interview evaluation cannot be completed before the scheduled interview.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! in_array((string) $application->status, ['interview_scheduled', 'scheduled'], true)) {
            return response()->json([
                'message' => 'Interview evaluation can only be saved while the application is awaiting a decision.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($interview->attendance !== 'attended') {
            return response()->json([
                'message' => 'Record the applicant\'s attendance as attended before saving the evaluation.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $data = $request->validate([
            'outcome_notes' => ['required', 'string', 'max:8000'],
            'evaluation' => ['required', 'array'],
            'evaluation.section_a' => ['required', 'array', 'size:6'],
            'evaluation.section_a.*' => ['required', 'integer', 'between:1,4'],
            'evaluation.section_b' => ['required', 'array', 'size:5'],
            'evaluation.section_b.*' => ['required', 'integer', 'between:1,4'],
            'evaluation.section_c' => ['required', 'array', 'size:4'],
            'evaluation.section_c.*' => ['required', 'integer', 'between:1,4'],
            'evaluation.recommendation' => ['required', 'in:accepted,accepted_probation,waitlisted,not_qualified'],
            'evaluation.summary_notes' => ['required', 'string', 'max:8000'],
        ]);

        $outcome = match ($data['evaluation']['recommendation']) {
            'accepted', 'accepted_probation' => 'passed',
            'not_qualified' => 'failed',
            default => 'pending',
        };

        DB::transaction(function () use ($interview, $data, $outcome, $request): void {
            if ($interview->completed_at !== null) {
                InterviewEvaluationHistory::query()->create([
                    'interview_id' => $interview->id,
                    'reviewer_id' => $interview->reviewer_id,
                    'outcome' => $interview->outcome,
                    'outcome_notes' => $interview->outcome_notes,
                    'evaluation' => $interview->evaluation,
                    'completed_at' => $interview->completed_at,
                    'superseded_at' => now(),
                ]);
            }

            $interview->update([
                'outcome' => $outcome,
                'outcome_notes' => $data['outcome_notes'],
                'evaluation' => $data['evaluation'],
                'completed_at' => now(),
                'reviewer_id' => $request->user()->id,
            ]);
        });

        $groupLabel = strtoupper((string) $application->talent_group);
        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Interview notes updated',
            "Interview notes were updated for {$application->applicant_name} ({$groupLabel}).",
            'interview',
            (string) $application->id,
            '/dashboard?view=admin&section=member-profile',
            null,
            (int) $request->user()->id,
        );

        $this->notifications->notifyRoles(
            ['director'],
            'Interview notes updated',
            "Interview notes were updated for {$application->applicant_name} ({$groupLabel}).",
            'interview',
            (string) $application->id,
            '/dashboard?view=director&section=recruitment',
            (string) $application->talent_group,
            (int) $request->user()->id,
        );

        return response()->json(['message' => 'Interview notes saved.', 'interview' => $interview]);
    }

    /**
     * PATCH /api/v1/recruitment/interviews/{interview}/attendance
     */
    public function recordInterviewAttendance(Request $request, Interview $interview): JsonResponse
    {
        $interview->loadMissing('application');
        $application = $interview->application;
        if (! $application || ! $this->isApplicationDirector($request, $application)) {
            return response()->json(['message' => "Only the applicant's talent-group director can record attendance."], Response::HTTP_FORBIDDEN);
        }
        if (! $interview->scheduled_at || Carbon::parse((string) $interview->scheduled_at)->isFuture()) {
            return response()->json([
                'message' => 'Attendance cannot be recorded before the scheduled interview.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        if (! in_array((string) $application->status, ['interview_scheduled', 'scheduled'], true)) {
            return response()->json([
                'message' => 'Attendance can only be recorded while the application is awaiting a decision.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $data = $request->validate([
            'attendance' => ['required', 'in:attended,no_show'],
        ]);

        $interview->update([
            'attendance' => $data['attendance'],
            'attendance_recorded_at' => now(),
            'attendance_recorded_by' => $request->user()->id,
        ]);

        return response()->json(['message' => 'Interview attendance saved.', 'interview' => $interview->fresh()]);
    }

    /**
     * POST /api/v1/recruitment/applications/{application}/approve
     */
    public function handleApproveInterview(Request $request, Application $application): JsonResponse
    {
        if (! $this->isApplicationDirector($request, $application)) {
            return response()->json(['message' => "Only the applicant's talent-group director can make the final decision."], Response::HTTP_FORBIDDEN);
        }

        if ($guardResponse = $this->guardInterviewDecisionTiming($application)) {
            return $guardResponse;
        }
        if (! $this->hasAcceptingRecommendation($application)) {
            return response()->json([
                'message' => 'Cannot approve an applicant whose interview evaluation does not recommend acceptance.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        if (! $this->hasRecordedAttendance($application)) {
            return response()->json([
                'message' => 'Cannot approve an applicant whose interview attendance is not recorded as attended.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $data = $request->validate([
            'approval_notes' => ['nullable', 'string', 'max:3000'],
            'email_subject'  => ['nullable', 'string', 'max:255'],
            'email_body'     => ['nullable', 'string', 'max:8000'],
        ]);

        $isNewAccount = ! User::query()->where('email', (string) $application->applicant_email)->exists();
        $plainPassword = Str::password(12);

        try {
            $result = $this->workflowTransitions->approveApplicationToTrainee(
                $application,
                $plainPassword,
                $data['approval_notes'] ?? null,
                ($application->interview?->evaluation['recommendation'] ?? null) === 'accepted_probation',
            );
            $application = $result['application'];
        } catch (DomainException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user = User::query()->findOrFail((int) $application->user_id);
        $subject = $data['email_subject'] ?? 'Application Approved - ' . config('app.name', 'TalentTrackUNC');
        $body = $data['email_body'] ?? $this->buildApprovalLetter($application);
        $emailSent = $this->sendTraineeSetupInvitation(
            $application,
            $user,
            $subject,
            $body,
            $isNewAccount ? $plainPassword : null,
            $isNewAccount,
        );

        if ($application->user_id) {
            $this->notifications->notifyUser(
                (int) $application->user_id,
                'Application approved',
                'Congratulations. Your application was approved and your trainee account is now active.',
                'acceptance',
                (string) $application->id,
                '/dashboard?view=training',
            );
        }

        $groupLabel = strtoupper((string) $application->talent_group);
        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Application approved',
            "{$application->applicant_name} ({$groupLabel}) was approved.",
            'application',
            (string) $application->id,
            '/dashboard?view=admin&section=member-profile',
            null,
            (int) $request->user()->id,
        );

        $this->notifications->notifyRoles(
            ['director'],
            'Application approved',
            "{$application->applicant_name} ({$groupLabel}) was approved.",
            'application',
            (string) $application->id,
            '/dashboard?view=director&section=recruitment',
            (string) $application->talent_group,
            (int) $request->user()->id,
        );

        return response()->json([
            'message' => $emailSent
                ? 'Application approved. Trainee account created and setup email sent.'
                : 'Application approved and trainee account created, but the setup email failed. Use Resend Invitation to try again.',
            'account_created' => true,
            'email_delivery_status' => $emailSent ? 'sent' : 'failed',
            'email_delivery_message' => $emailSent
                ? 'A password setup link was sent to the applicant.'
                : 'The account is active, but the applicant did not receive the setup link.',
        ]);
    }

    public function resendTraineeInvitation(Request $request, Application $application): JsonResponse
    {
        if (! $this->canManageApplication($request, $application)) {
            return response()->json(['message' => 'You are not authorized to resend this invitation.'], Response::HTTP_FORBIDDEN);
        }

        if (! in_array((string) $application->status, ['approved', 'accepted', 'qualified'], true)) {
            return response()->json(['message' => 'Only approved applications can receive a trainee setup invitation.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user = $application->user
            ?? User::query()->where('email', (string) $application->applicant_email)->first();
        if (! $user || ! in_array((string) $user->role, ['trainee', 'scholar'], true)) {
            return response()->json(['message' => 'No trainee or scholar account is linked to this approved application.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $emailSent = $this->sendTraineeSetupInvitation(
            $application,
            $user,
            'Set up your TalentTrackUNC account',
            null,
        );

        return response()->json([
            'message' => $emailSent
                ? 'A password setup link was sent to the applicant.'
                : 'The invitation could not be sent. The failure was recorded; please try again later.',
            'email_delivery_status' => $emailSent ? 'sent' : 'failed',
            'email_delivery_message' => $emailSent
                ? 'Password setup link sent.'
                : 'Password setup email failed to send.',
        ], $emailSent ? Response::HTTP_OK : Response::HTTP_SERVICE_UNAVAILABLE);
    }

    /**
     * POST /api/v1/recruitment/applications/{application}/reject
     */
    public function handleRejectInterview(Request $request, Application $application): JsonResponse
    {
        if (! $this->isApplicationDirector($request, $application)) {
            return response()->json(['message' => "Only the applicant's talent-group director can make the final decision."], Response::HTTP_FORBIDDEN);
        }

        if ($guardResponse = $this->guardInterviewDecisionTiming($application)) {
            return $guardResponse;
        }
        if (! in_array((string) $application->status, ['pending', 'interview_scheduled', 'scheduled'], true)) {
            return response()->json(['message' => 'Only pending applications with a completed interview can be rejected.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $data = $request->validate([
            'denial_reason'   => ['required', 'string'],
            'denial_feedback' => ['nullable', 'string', 'min:10'],
            'email_subject'   => ['nullable', 'string', 'max:255'],
            'email_body'      => ['nullable', 'string', 'max:8000'],
        ]);

        $rejected = DB::transaction(function () use ($application, $data): bool {
            $lockedApplication = Application::query()->whereKey($application->id)->lockForUpdate()->firstOrFail();
            if (! in_array((string) $lockedApplication->status, ['pending', 'interview_scheduled', 'scheduled'], true)) {
                return false;
            }

            $lockedApplication->update([
                'status'          => 'rejected',
                'denial_reason'   => $data['denial_reason'],
                'denial_feedback' => $data['denial_feedback'] ?? null,
            ]);
            $application->refresh();

            return true;
        });
        if (! $rejected) {
            return response()->json(['message' => 'This application was already decided and can no longer be rejected.'], Response::HTTP_CONFLICT);
        }

        $subject = $data['email_subject'] ?? 'Application Result - ' . config('app.name', 'TalentTrackUNC');
        $body = $data['email_body'] ?? $this->buildRejectionLetter(
            $application,
            $data['denial_reason'],
            $data['denial_feedback'] ?? null
        );

        $emailSent = $this->sendApplicationEmail($application, 'application_rejection', $subject, $body);

        if ($application->user_id) {
            $this->notifications->notifyUser(
                (int) $application->user_id,
                'Application update',
                'Your application was not approved. Please review the feedback in your application record.',
                'application',
                (string) $application->id,
                '/dashboard?view=student',
            );
        }

        $groupLabel = strtoupper((string) $application->talent_group);
        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Application rejected',
            "{$application->applicant_name} ({$groupLabel}) was rejected.",
            'application',
            (string) $application->id,
            '/dashboard?view=admin&section=member-profile',
            null,
            (int) $request->user()->id,
        );

        $this->notifications->notifyRoles(
            ['director'],
            'Application rejected',
            "{$application->applicant_name} ({$groupLabel}) was rejected.",
            'application',
            (string) $application->id,
            '/dashboard?view=director&section=recruitment',
            (string) $application->talent_group,
            (int) $request->user()->id,
        );

        return response()->json([
            'message' => 'Application rejected.',
            'data' => $application,
            'email_delivery_status' => $emailSent ? 'sent' : 'failed',
            'email_delivery_message' => $emailSent
                ? 'Rejection email sent.'
                : 'Application rejected, but the applicant notification email could not be sent.',
        ]);
    }

    private function guardInterviewDecisionTiming(Application $application): ?JsonResponse
    {
        $interview = $application->interview;

        if (! $interview || ! $interview->scheduled_at) {
            return response()->json([
                'message' => 'Cannot decide application because no interview is scheduled yet.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! $interview->completed_at || ! is_array($interview->evaluation)) {
            return response()->json([
                'message' => 'Cannot decide application until its interview evaluation is completed.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $scheduledAt = Carbon::parse((string) $interview->scheduled_at);
        if ($scheduledAt->isFuture()) {
            return response()->json([
                'message' => 'Cannot decide application because the scheduled interview has not happened yet.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return null;
    }

    private function hasAcceptingRecommendation(Application $application): bool
    {
        $evaluation = $application->interview?->evaluation;

        return is_array($evaluation)
            && in_array((string) ($evaluation['recommendation'] ?? ''), ['accepted', 'accepted_probation'], true);
    }

    private function hasRecordedAttendance(Application $application): bool
    {
        return $application->interview?->attendance === 'attended';
    }

    private function isApplicationDirector(Request $request, Application $application): bool
    {
        $user = $request->user();
        if (! $user->isDirectorOrEvaluator()) {
            return false;
        }

        if ($user->isEvaluator()) {
            return Application::query()->whereKey((int) $application->id)->exists();
        }

        $talentGroup = trim((string) $user->talent_group);

        return $talentGroup !== ''
            && Application::query()
                ->whereKey((int) $application->id)
                ->forTalentGroup($talentGroup)
                ->exists();
    }

    private function canManageApplication(Request $request, Application $application): bool
    {
        return in_array($request->user()->role, ['ssfgo', 'cultural_arts_head'], true)
            || $this->isApplicationDirector($request, $application);
    }

    private function withScheduleDetails(string $body, string $scheduledAt, ?string $venue, ?string $notes): string
    {
        if (Str::contains($body, date('M j, Y', strtotime($scheduledAt)))) {
            return $body;
        }

        $details = ['Interview schedule: ' . date('M d, Y h:i A', strtotime($scheduledAt))];
        if ($venue) {
            $details[] = 'Venue: ' . $venue;
        }
        if ($notes) {
            $details[] = 'Notes: ' . $notes;
        }

        return rtrim($body) . PHP_EOL . PHP_EOL . implode(PHP_EOL, $details);
    }

    private function talentGroupLabel(string $slug): string
    {
        return Str::title(str_replace('-', ' ', $slug));
    }

    private function buildScheduleLetter(
        Application $application,
        string $scheduledAt,
        ?string $venue,
        ?string $notes,
        bool $isReschedule = false,
    ): string
    {
        $dateTime = date('M d, Y h:i A', strtotime($scheduledAt));

        $lines = [
            'Dear ' . $application->applicant_name . ',',
            '',
            'Thank you for your application to ' . $this->talentGroupLabel((string) $application->talent_group) . '.',
            'Your interview has been ' . ($isReschedule ? 'rescheduled' : 'scheduled') . ' for: ' . $dateTime,
        ];

        if ($venue) {
            $lines[] = 'Venue: ' . $venue;
        }
        if ($notes) {
            $lines[] = 'Notes: ' . $notes;
        }

        $lines[] = '';
        $lines[] = 'Please be present at least 15 minutes before your schedule.';
        $lines[] = '';
        $lines[] = 'Regards,';
        $lines[] = config('app.name', 'TalentTrackUNC');

        return implode(PHP_EOL, $lines);
    }

    private function sendTraineeSetupInvitation(
        Application $application,
        User $user,
        string $subject,
        ?string $templateBody,
        ?string $temporaryPassword = null,
        bool $isNewAccount = false,
    ): bool
    {
        try {
            $token = Password::broker()->createToken($user);
            $frontendUrl = rtrim((string) config('app.frontend_url', env('FRONTEND_URL', config('app.url'))), '/');
            $setupLink = $frontendUrl . '/?page=reset-password&token=' . urlencode($token)
                . '&email=' . urlencode($user->email);
            $passwordLine = $temporaryPassword !== null
                ? 'Temporary password: ' . $temporaryPassword
                : ($isNewAccount
                    ? 'Your account has been created. Set your password using the secure link below.'
                    : 'Password: unchanged. Use your existing password, or set a new one with the link below.');
            $credentialsBlock = 'Email: ' . $user->email . PHP_EOL . $passwordLine;
            $body = $templateBody ?? $this->buildApprovalLetter($application);
            $placeholders = ['{{email}}', '{{temporary_password}}', '{{credentials_block}}', '{{setup_link}}'];
            $hasPlaceholder = Str::contains($body, $placeholders);
            $body = str_replace(
                $placeholders,
                [$user->email, $passwordLine, $credentialsBlock, $setupLink],
                $body,
            );
            if (! $hasPlaceholder) {
                $body = rtrim($body) . PHP_EOL . PHP_EOL
                    . $credentialsBlock . PHP_EOL
                    . 'Set up your password using this secure link: ' . $setupLink . PHP_EOL
                    . 'This link expires in 60 minutes.';
            }

            return $this->sendApplicationEmail($application, 'account_setup', $subject, $body, $user->email);
        } catch (\Throwable $exception) {
            $this->recordEmailDelivery($application, 'account_setup', false, $exception);
            Log::warning('Trainee account setup email could not be prepared or sent.', [
                'application_id' => $application->id,
                'user_id' => $user->id,
                'error' => $exception->getMessage(),
            ]);

            return false;
        }
    }

    private function sendApplicationEmail(
        Application $application,
        string $type,
        string $subject,
        string $body,
        ?string $recipientEmail = null,
    ): bool {
        try {
            $body = rtrim($body) . PHP_EOL . PHP_EOL . 'This is an automated message from ' . config('app.name', 'TalentTrackUNC') . '. Please do not reply to this email.';
            Mail::raw($body, function ($message) use ($application, $recipientEmail, $subject): void {
                $message->to($recipientEmail ?? $application->applicant_email)->subject($subject);
            });
            $this->recordEmailDelivery($application, $type, true);

            return true;
        } catch (\Throwable $exception) {
            $this->recordEmailDelivery($application, $type, false, $exception);
            Log::warning('Application workflow email failed to send.', [
                'application_id' => $application->id,
                'email_type' => $type,
                'applicant_email' => $application->applicant_email,
                'error' => $exception->getMessage(),
            ]);

            return false;
        }
    }

    private function recordEmailDelivery(
        Application $application,
        string $type,
        bool $sent,
        ?\Throwable $exception = null,
    ): void {
        $attributes = [
            'email_delivery_type' => $type,
            'email_delivery_status' => $sent ? 'sent' : 'failed',
            'email_sent_at' => $sent ? now() : null,
        ];
        $application->forceFill(array_filter(
            $attributes,
            fn (mixed $value, string $key): bool => $this->hasApplicationColumn($key),
            ARRAY_FILTER_USE_BOTH,
        ))->save();
    }

    private function buildApprovalLetter(Application $application): string
    {
        $lines = [
            'Dear ' . $application->applicant_name . ',',
            '',
            'Congratulations. Your application has been approved.',
            'You have been accepted as a trainee under ' . $this->talentGroupLabel((string) $application->talent_group) . '.',
            '',
            '{{credentials_block}}',
            'Set up your password using this secure link: {{setup_link}}',
            'This link expires in 60 minutes.',
        ];

        $lines[] = '';
        $lines[] = 'Welcome to TalentTrackUNC.';
        $lines[] = '';
        $lines[] = 'Regards,';
        $lines[] = config('app.name', 'TalentTrackUNC');

        return implode(PHP_EOL, $lines);
    }

    private function buildRejectionLetter(Application $application, string $reason, ?string $feedback): string
    {
        $lines = [
            'Dear ' . $application->applicant_name . ',',
            '',
            'Thank you for your application to ' . $this->talentGroupLabel((string) $application->talent_group) . '.',
            'After review, we regret to inform you that your application was not accepted at this time.',
            'Reason: ' . $reason,
        ];

        if ($feedback) {
            $lines[] = 'Feedback: ' . $feedback;
        }

        $lines[] = '';
        $lines[] = 'We appreciate your interest and encourage you to apply again in the future.';
        $lines[] = '';
        $lines[] = 'Regards,';
        $lines[] = config('app.name', 'TalentTrackUNC');

        return implode(PHP_EOL, $lines);
    }

    private function applicationColumnsMap(): array
    {
        return array_fill_keys(Schema::getColumnListing((new Application())->getTable()), true);
    }

    private function hasApplicationColumn(string $column): bool
    {
        return isset($this->applicationColumnsMap()[$column]);
    }

    private function existingApplicationColumns(array $columns): array
    {
        return array_values(array_filter($columns, fn (string $column): bool => $this->hasApplicationColumn($column)));
    }

    private function onlyExistingApplicationColumns(array $data): array
    {
        return array_filter(
            $data,
            fn (mixed $value, string $key): bool => $this->hasApplicationColumn($key),
            ARRAY_FILTER_USE_BOTH
        );
    }

    private function applicationDateColumn(): string
    {
        return $this->hasApplicationColumn('applied_at') ? 'applied_at' : 'created_at';
    }

    private function resolveTalentGroupWriteAttributes(string $requestedSlug): array
    {
        $slug = strtolower(trim($requestedSlug));
        if ($slug === '') {
            return [];
        }

        $attributes = [];

        if ($this->hasApplicationColumn('talent_group')) {
            $attributes['talent_group'] = $slug;
        }

        if ($this->hasApplicationColumn('talent_group_id') && Schema::hasTable('talent_groups')) {
            $id = TalentGroup::query()->where('slug', $slug)->value('id');
            if ($id) {
                $attributes['talent_group_id'] = (int) $id;
            }
        }

        return $attributes;
    }

    private function normalizeApplicationAddressInput(array $data): array
    {
        [$parsedPermanent, $parsedResiding] = $this->extractAddressSegments((string) ($data['applicant_address'] ?? ''));

        $permanentAddress = $this->firstNonEmpty([
            $data['permanent_address'] ?? null,
            $data['permanentAddress'] ?? null,
            $parsedPermanent,
            $this->composeAddressFromFields($data, ['perm_street', 'perm_barangay', 'perm_city', 'perm_province', 'perm_region']),
            $this->composeAddressFromFields($data, ['permStreet', 'permBarangay', 'permCity', 'permProvince', 'permRegion']),
        ]);

        $residingAddress = $this->firstNonEmpty([
            $data['residing_address'] ?? null,
            $data['residingAddress'] ?? null,
            $parsedResiding,
            $this->composeAddressFromFields($data, ['resid_street', 'resid_barangay', 'resid_city', 'resid_province', 'resid_region']),
            $this->composeAddressFromFields($data, ['residStreet', 'residBarangay', 'residCity', 'residProvince', 'residRegion']),
        ]);

        $applicantAddress = $this->firstNonEmpty([
            $data['applicant_address'] ?? null,
            $data['applicantAddress'] ?? null,
            $data['address'] ?? null,
            $permanentAddress,
        ]);

        if ($applicantAddress !== null) {
            $data['applicant_address'] = $applicantAddress;
        }

        if ($residingAddress !== null) {
            $data['residing_address'] = $residingAddress;
        }

        return $data;
    }

    private function enrichApplicationAddressPayload(Application $application): Application
    {
        [$parsedPermanent, $parsedResiding] = $this->extractAddressSegments((string) ($application->applicant_address ?? ''));

        $permanentAddress = $this->firstNonEmpty([
            $application->getAttribute('permanent_address'),
            $parsedPermanent,
            $application->applicant_address,
        ]);

        $residingAddress = $this->firstNonEmpty([
            $application->residing_address,
            $parsedResiding,
            $application->applicant_address,
        ]);

        $application->setAttribute('permanent_address', $permanentAddress);
        $application->setAttribute('residing_address', $residingAddress);
        $application->setAttribute('address', $permanentAddress ?? $residingAddress);
        $application->setAttribute('applicantAddress', $application->applicant_address);
        $application->setAttribute('permanentAddress', $permanentAddress);
        $application->setAttribute('residingAddress', $residingAddress);

        // These response-only keys are not table columns; keep them out of the dirty set so a later save() does not write them.
        foreach (['permanent_address', 'address', 'applicantAddress', 'permanentAddress', 'residingAddress'] as $virtualKey) {
            $application->syncOriginalAttribute($virtualKey);
        }

        return $application;
    }

    private function composeAddressFromFields(array $data, array $keys): ?string
    {
        $parts = [];

        foreach ($keys as $key) {
            $value = $data[$key] ?? null;
            if (! is_string($value)) {
                continue;
            }

            $trimmed = trim($value);
            if ($trimmed !== '') {
                $parts[] = $trimmed;
            }
        }

        if (count($parts) === 0) {
            return null;
        }

        return implode(', ', $parts);
    }

    private function extractAddressSegments(string $raw): array
    {
        $raw = trim($raw);
        if ($raw === '') {
            return [null, null];
        }

        $permanent = null;
        $residing = null;

        if (preg_match('/Permanent:\s*([^|]+)/i', $raw, $permanentMatch) === 1) {
            $candidate = trim((string) ($permanentMatch[1] ?? ''));
            if ($candidate !== '') {
                $permanent = $candidate;
            }
        }

        if (preg_match('/Residing:\s*(.+)$/i', $raw, $residingMatch) === 1) {
            $candidate = trim((string) ($residingMatch[1] ?? ''));
            if ($candidate !== '') {
                $residing = $candidate;
            }
        }

        return [$permanent, $residing];
    }

    private function firstNonEmpty(array $values): ?string
    {
        foreach ($values as $value) {
            if (! is_string($value)) {
                continue;
            }

            $trimmed = trim($value);
            if ($trimmed !== '') {
                return $trimmed;
            }
        }

        return null;
    }
}
