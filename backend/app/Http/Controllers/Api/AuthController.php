<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mail\PasswordResetLinkMail;
use App\Mail\PositionTurnoverMail;
use App\Models\Document;
use App\Models\Engagement;
use App\Models\PositionAssignment;
use App\Models\UserTalentGroup;
use App\Models\Evaluation;
use App\Models\Application;
use App\Models\Scholarship;
use App\Models\ScholarshipContract;
use App\Models\Trainee;
use App\Models\User;
use App\Services\MemberAccessPolicy;
use App\Support\Roles;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

final class AuthController extends Controller
{
    /**
     * POST /api/v1/users
     * Allows ssfgo/cultural arts head/director to add an existing member directly,
     * without application/training pipeline requirements.
     */
    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (!in_array($actor->role, ['ssfgo', 'cultural_arts_head', 'director'], true)) {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }

        $data = $request->validate([
            'name'                           => ['required', 'string', 'max:255'],
            'email'                          => ['required', 'email', 'max:255', 'unique:users,email'],
            'role'                           => ['required', Roles::assignableRule()],
            'talent_group'                   => ['nullable', 'string', 'max:100'],
            'student_id'                     => ['nullable', 'string', 'max:50'],
            'phone'                          => ['nullable', 'string', 'max:50'],
            'year_level'                     => ['nullable', 'string', 'max:50'],
            'course'                         => ['nullable', 'string', 'max:255'],
            'department'                     => ['nullable', 'string', 'max:255'],
            'address'                        => ['nullable', 'string'],
            'first_name'                     => ['nullable', 'string', 'max:120'],
            'middle_name'                    => ['nullable', 'string', 'max:120'],
            'last_name'                      => ['nullable', 'string', 'max:120'],
            'birthdate'                      => ['nullable', 'date'],
            'gender'                         => ['nullable', 'string', 'max:30'],
            'permanent_street'               => ['nullable', 'string', 'max:255'],
            'permanent_barangay'             => ['nullable', 'string', 'max:255'],
            'permanent_city'                 => ['nullable', 'string', 'max:255'],
            'permanent_province'             => ['nullable', 'string', 'max:255'],
            'permanent_region'               => ['nullable', 'string', 'max:255'],
            'residing_address'               => ['nullable', 'string'],
            'emergency_contact_name'         => ['nullable', 'string', 'max:255'],
            'emergency_contact_relationship' => ['nullable', 'string', 'max:120'],
            'emergency_contact_mobile'       => ['nullable', 'string', 'max:30'],
            'password'                       => ['nullable', 'string', 'min:8', 'max:255'],
            'suffix'                         => ['nullable', 'string', 'max:100'],
        ]);

        if ($actor->role === 'director') {
            if (!in_array($data['role'], ['scholar', 'trainee', 'student'], true)) {
                return response()->json([
                    'message' => 'Directors can only add scholar/trainee/student accounts.',
                ], 403);
            }

            if (empty($actor->talent_group)) {
                return response()->json([
                    'message' => 'Director account has no talent group configured.',
                ], 422);
            }

            $data['talent_group'] = $actor->talent_group;
        }

        if (empty($data['talent_group'])) {
            return response()->json([
                'message' => 'talent_group is required when adding a member directly.',
            ], 422);
        }

        $generatedPassword = $request->filled('password') ? null : Str::password(12);
        $data['password'] = Hash::make($data['password'] ?? $generatedPassword);

        $userData = array_intersect_key($data, array_flip((new User())->getFillable()));
        $userData['email'] = $data['email'];
        $userData['role'] = $data['role'];
        $userData['password'] = $data['password'];
        $userData['suffix'] = $this->suffixForRole($data['role'], $data['suffix'] ?? null);
        if (Schema::hasColumn('users', 'member_status')) {
            $userData['member_status'] = $data['role'] === 'scholar' ? 'active' : null;
        }

        $user = DB::transaction(static fn () => User::query()->create($userData));

        // Without an explicit password, the new member receives a temporary one by email and in this response.
        $setupEmailSent = $request->filled('password') ? false : $this->sendAccountSetupEmail($user, $generatedPassword);

        return response()->json([
            'data' => [
                'id'           => $user->id,
                'name'         => $user->name,
                'suffix'       => $user->suffix,
                'display_name' => $user->display_name,
                'email'        => $user->email,
                'role'         => $user->role,
                'member_status' => app(MemberAccessPolicy::class)->statusFor($user),
                'is_active'    => app(MemberAccessPolicy::class)->blockedMessage($user) === null,
                'talent_group' => $user->talent_group,
                'student_id'   => $user->student_id,
                'phone'        => $user->phone,
                'year_level'   => $user->year_level,
                'course'       => $user->course,
                'department'   => $user->department,
                'address'      => $user->address,
                'created_at'   => $user->created_at,
            ],
            'temporary_password' => $generatedPassword,
            'password_setup_email_sent' => $setupEmailSent,
        ], Response::HTTP_CREATED);
    }

    /** Base SPA URL for links in emails; the production guard lives in forgotPassword. */
    private function frontendUrl(): string
    {
        return rtrim((string) (config('app.frontend_url') ?: config('app.url')), '/');
    }

    private function sendAccountSetupEmail(User $user, ?string $temporaryPassword = null): bool
    {
        $token = Password::broker()->createToken($user);
        $frontendUrl = $this->frontendUrl();
        $link = "{$frontendUrl}/?page=reset-password&token={$token}&email=" . urlencode($user->email);

        $body = implode(PHP_EOL, [
            'Dear ' . $user->name . ',',
            '',
            'An account has been created for you on TalentTrackUNC.',
            ...($temporaryPassword !== null ? ['Temporary password: ' . $temporaryPassword, ''] : []),
            'Open this link to set your password and sign in:',
            $link,
            '',
            'This link will expire in 60 minutes. If it expires, use "Forgot password" on the sign-in page.',
            '',
            'Regards,',
            config('app.name', 'TalentTrackUNC'),
        ]);

        try {
            Mail::raw($body, function ($message) use ($user): void {
                $message->to($user->email)->subject('Set up your account - ' . config('app.name', 'TalentTrackUNC'));
            });

            return true;
        } catch (\Throwable $e) {
            Log::warning('Account setup email could not be sent.', ['user_id' => $user->id, 'error' => $e->getMessage()]);

            return false;
        }
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        if (app()->isProduction() && empty(config('app.frontend_url'))) {
            throw new \RuntimeException('FRONTEND_URL must be configured in production so password reset links never fall back to APP_URL.');
        }

        $data = $request->validate([
            'email' => ['required', 'email'],
            'role'  => ['nullable', Roles::assignableRule()],
        ]);

        $user = User::query()->where('email', $data['email'])->first();

        // Always return a generic success response to avoid account enumeration.
        if (! $user || ! $this->roleMatchesRecoverySelection($user->role, $data['role'] ?? null)) {
            return response()->json([
                'message' => 'If an account exists for that email, a password reset link has been sent.',
            ], Response::HTTP_OK);
        }

        $token = Password::broker()->createToken($user);
        $frontendUrl = $this->frontendUrl();
        $email = urlencode($user->email);
        $link = "{$frontendUrl}/?page=reset-password&token={$token}&email={$email}";

        $body = implode(PHP_EOL, [
            'Dear ' . $user->name . ',',
            '',
            'We received a request to reset your TalentTrackUNC password.',
            'Open this link to set a new password:',
            $link,
            '',
            'This reset link will expire in 60 minutes.',
            'If you did not request this, you can ignore this email.',
            '',
            'Regards,',
            config('app.name', 'TalentTrackUNC'),
        ]);

        // Queued so response time does not reveal whether the account exists.
        Mail::to($user->email)->queue(new PasswordResetLinkMail(
            'Password Reset - ' . config('app.name', 'TalentTrackUNC'),
            $body,
        ));

        return response()->json([
            'message' => 'If an account exists for that email, a password reset link has been sent.',
        ], Response::HTTP_OK);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'token' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $status = Password::broker()->reset(
            [
                'email' => $data['email'],
                'token' => $data['token'],
                'password' => $data['password'],
                'password_confirmation' => $request->input('password_confirmation'),
            ],
            function (User $user, string $password): void {
                $user->forceFill([
                    'password' => Hash::make($password),
                    'remember_token' => Str::random(60),
                ])->save();

                // Revoke active sessions/tokens so login requires the new password.
                $user->tokens()->delete();

                event(new PasswordReset($user));
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            return response()->json([
                'message' => __($status),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return response()->json([
            'message' => 'Password has been reset successfully. You can now log in.',
        ], Response::HTTP_OK);
    }

    /**
     * POST /api/v1/auth/confirm-password
     * Checks the signed-in user's password before a sensitive action such as a position turnover.
     */
    public function confirmPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'password' => ['required', 'string'],
        ]);

        if (! Hash::check($data['password'], (string) $request->user()->password)) {
            return response()->json([
                'message' => 'Your password is incorrect.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return response()->json(['message' => 'Password confirmed.']);
    }

    /**
     * POST /api/v1/auth/change-password
     * Changes the authenticated user's password after verifying the current password.
     */
    public function changePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $user = $request->user();

        if (! Hash::check($data['current_password'], (string) $user->password)) {
            return response()->json([
                'message' => 'Current password is incorrect.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (Hash::check($data['new_password'], (string) $user->password)) {
            return response()->json([
                'message' => 'New password must be different from your current password.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user->forceFill([
            'password' => Hash::make($data['new_password']),
            'remember_token' => Str::random(60),
            'must_change_password' => false,
        ])->save();

        $otherTokens = $user->tokens();
        $currentToken = $user->currentAccessToken();
        if ($currentToken instanceof PersonalAccessToken) {
            $otherTokens->whereKeyNot($currentToken->getKey());
        }
        $otherTokens->delete();

        return response()->json([
            'message' => 'Password updated successfully.',
        ], Response::HTTP_OK);
    }

    private function roleMatchesRecoverySelection(string $actualRole, ?string $selectedRole): bool
    {
        if (! $selectedRole) {
            return true;
        }

        // Frontend labels "trainee" while this codebase may still persist role as "student".
        if ($selectedRole === 'trainee') {
            return in_array($actualRole, ['trainee', 'student'], true);
        }

        return $actualRole === $selectedRole;
    }

    /**
     * Post-nominal suffixes are only kept for officer roles; other roles get null.
     */
    private function suffixForRole(string $role, ?string $suffix): ?string
    {
        $suffix = trim((string) $suffix);

        return $suffix !== '' && in_array($role, User::SUFFIX_ROLES, true) ? $suffix : null;
    }

    private function userPayload(User $user): array
    {
        $user->loadMissing('trainee');
        $hasUserProfilePhotoPathColumn = Schema::hasColumn('users', 'profile_photo_path');
        $latestScholarshipPercentage = $this->currentScholarshipPercentage($user);

        $applicationColumns = [
            'id',
            'status',
            'photo_path',
            'applicant_student_id',
            'applicant_birthdate',
            'applicant_gender',
            'applicant_address',
            'guardian_name',
            'guardian_relationship',
            'guardian_phone',
            'created_at',
        ];

        $applicationOrderColumn = 'created_at';
        if (Schema::hasColumn('applications', 'applied_at')) {
            $applicationColumns[] = 'applied_at';
            $applicationOrderColumn = 'applied_at';
        }

        $latestApplication = $user->applications()
            ->select($applicationColumns)
            ->orderByDesc($applicationOrderColumn)
            ->orderByDesc('id')
            ->first();

        // Prefer application photo_path; fallback to users.profile_photo_path for legacy/manual accounts.
        $photoPath = $latestApplication?->photo_path;
        if (empty($photoPath) && $hasUserProfilePhotoPathColumn) {
            $photoPath = $user->profile_photo_path;
        }
        $photoUrl = PhotoController::signedUrlFor($photoPath, $user);
        
        $resolvedStudentId = $user->student_id ?: $latestApplication?->applicant_student_id;
        $resolvedBirthdate = $this->normalizeBirthdate($user->birthdate ?: $latestApplication?->applicant_birthdate);
        $resolvedGender = $user->gender ?: $latestApplication?->applicant_gender;
        $resolvedAddress = $user->address ?: $latestApplication?->applicant_address;
        $resolvedEmergencyName = $user->emergency_contact_name ?: $latestApplication?->guardian_name;
        $resolvedEmergencyRelationship = $user->emergency_contact_relationship ?: $latestApplication?->guardian_relationship;
        $resolvedEmergencyPhone = $user->emergency_contact_mobile ?: $latestApplication?->guardian_phone;
        $trainee = $user->trainee;
        $renewalEvaluationScheduledAt = Schema::hasColumn('trainees', 'renewal_evaluation_scheduled_at')
            ? $trainee?->renewal_evaluation_scheduled_at
            : null;
        $renewalEvaluationVenue = Schema::hasColumn('trainees', 'renewal_evaluation_venue')
            ? $trainee?->renewal_evaluation_venue
            : null;

        return [
            'id'                 => $user->id,
            'name'               => $user->name,
            'suffix'             => $user->suffix,
            'display_name'       => $user->display_name,
            'first_name'         => $user->first_name,
            'middle_name'        => $user->middle_name,
            'last_name'          => $user->last_name,
            'email'              => $user->email,
            'role'               => $user->role,
            'member_status'      => app(MemberAccessPolicy::class)->statusFor($user),
            'talent_group'       => $user->talent_group,
            'talent_groups'      => $this->assignedTalentGroups($user),
            'student_id'         => $resolvedStudentId,
            'birthdate'          => $resolvedBirthdate,
            'age'                => $this->computeAgeFromBirthdate($resolvedBirthdate),
            'gender'             => $resolvedGender,
            'phone'              => $user->phone,
            'year_level'         => $user->year_level,
            'course'             => $user->course,
            'department'         => $user->department,
            'address'            => $resolvedAddress,
            'permanent_street'   => $user->permanent_street,
            'permanent_barangay' => $user->permanent_barangay,
            'permanent_city'     => $user->permanent_city,
            'permanent_province' => $user->permanent_province,
            'permanent_region'   => $user->permanent_region,
            'residing_address'   => $user->residing_address,
            'emergency_contact_name' => $resolvedEmergencyName,
            'emergency_contact_relationship' => $resolvedEmergencyRelationship,
            'emergency_contact_mobile' => $resolvedEmergencyPhone,
            'photo_path'         => $photoPath,
            'photo_url'          => $photoUrl,
            // Backward-compatible aliases for existing frontend fields.
            'profile_photo_path' => $photoPath,
            'profile_photo_url'  => $photoUrl,
            'application_status' => $latestApplication?->status,
            'training_status'    => $user->trainee?->status,
            'date_joined'        => Schema::hasColumn('trainees', 'date_joined')
                ? $user->trainee?->date_joined?->toDateString()
                : null,
            'became_scholar_at'  => Schema::hasColumn('trainees', 'became_scholar_at')
                ? $user->trainee?->became_scholar_at
                : null,
            'renewal_evaluation_scheduled_at' => $renewalEvaluationScheduledAt,
            'renewal_evaluation_venue' => $renewalEvaluationVenue,
            'scholarship_percentage' => $latestScholarshipPercentage,
            'is_active'          => app(MemberAccessPolicy::class)->blockedMessage($user) === null,
            'must_change_password' => $user->must_change_password === true,
            'created_at'         => $user->created_at,
        ];
    }

    /**
     * The scholar's current grant: the latest completed scholarship contract (set by the renewal flow),
     * falling back to the latest evaluation when no renewal has completed yet.
     */
    private function currentScholarshipPercentage(User $user): ?int
    {
        if (Schema::hasTable('scholarship_contracts')) {
            $contractPercentage = ScholarshipContract::query()
                ->where('user_id', $user->id)
                ->where('status', ScholarshipContract::STATUS_COMPLETED)
                ->whereNotNull('scholarship_percentage')
                ->orderByDesc('approved_at')
                ->orderByDesc('id')
                ->value('scholarship_percentage');
            if ($contractPercentage !== null) {
                return (int) $contractPercentage;
            }
        }

        if (! Schema::hasTable('evaluations') || ! Schema::hasColumn('evaluations', 'scholarship_percentage')) {
            return null;
        }

        $evaluationPercentage = Evaluation::query()
            ->whereHas('trainee', fn ($query) => $query->where('user_id', $user->id))
            ->orderByDesc('evaluation_date')
            ->orderByDesc('created_at')
            ->value('scholarship_percentage');

        return $evaluationPercentage === null ? null : (int) $evaluationPercentage;
    }

    private function computeAgeFromBirthdate(mixed $birthdate): ?int
    {
        if (empty($birthdate)) {
            return null;
        }

        try {
            return now()->diffInYears($birthdate);
        } catch (\Throwable) {
            return null;
        }
    }

    private function normalizeBirthdate(mixed $birthdate): ?string
    {
        if (empty($birthdate)) {
            return null;
        }

        return Carbon::parse($birthdate)->toDateString();
    }

    public function login(Request $request): JsonResponse
    {
        $request->validate([
            'email'    => ['required', 'email'],
            'password' => ['required', 'string'],
            'role'     => ['nullable', Roles::assignableRule()],
        ]);

        $user = User::where('email', $request->email)->first();

        if (! $user || ! Hash::check($request->password, $user->password)) {
            return response()->json(['message' => 'Invalid credentials.'], Response::HTTP_UNAUTHORIZED);
        }

        if (! $this->roleMatchesRecoverySelection($user->role, $request->input('role'))) {
            return response()->json([
                'message' => 'The selected Login As role does not match this account.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $blockedMessage = app(MemberAccessPolicy::class)->blockedMessage($user);
        if ($blockedMessage !== null) {
            return response()->json([
                'code' => 'account_access_disabled',
                'message' => $blockedMessage,
            ], Response::HTTP_FORBIDDEN);
        }

        // Avoid deleting every historical token on each login; that can become slow
        // for accounts with many prior sessions. Issue a new token, then prune older
        // tokens and keep only the most recent few.
        $token = $user->createToken(
            name: "api-token-{$user->id}",
        )->plainTextToken;

        $staleTokenIds = $user->tokens()
            ->orderByDesc('id')
            ->pluck('id')
            ->slice(5)
            ->values();

        if ($staleTokenIds->isNotEmpty()) {
            $user->tokens()->whereIn('id', $staleTokenIds)->delete();
        }

        return response()->json([
            'token' => $token,
            'user'  => $this->userPayload($user),
        ], Response::HTTP_OK);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();
        return response()->json(['message' => 'Logged out successfully.'], Response::HTTP_OK);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();
        return response()->json($this->userPayload($user));
    }

    /**
     * PATCH /api/v1/me
     * Allows authenticated users to update their own editable profile fields.
     */
    public function updateMe(Request $request): JsonResponse
    {
        $user = $request->user();
        if (in_array((string) $user->role, ['student', 'trainee', 'applicant'], true)) {
            return response()->json([
                'message' => 'Trainee profile details can be edited after promotion to scholar.',
            ], Response::HTTP_FORBIDDEN);
        }

        $userTableColumns = array_flip(Schema::getColumnListing($user->getTable()));
        $hasUserProfilePhotoPathColumn = Schema::hasColumn($user->getTable(), 'profile_photo_path');

        $data = $request->validate([
            'name'                           => ['sometimes', 'string', 'max:255'],
            'suffix'                         => ['sometimes', 'nullable', 'string', 'max:100'],
            'first_name'                     => ['nullable', 'string', 'max:120'],
            'middle_name'                    => ['nullable', 'string', 'max:120'],
            'last_name'                      => ['nullable', 'string', 'max:120'],
            'phone'                          => ['nullable', 'string', 'max:50'],
            'birthdate'                      => ['nullable', 'date'],
            'gender'                         => ['nullable', 'string', 'max:30'],
            'year_level'                     => ['nullable', 'string', 'max:50'],
            'course'                         => ['nullable', 'string', 'max:255'],
            'department'                     => ['nullable', 'string', 'max:255'],
            'address'                        => ['nullable', 'string'],
            'permanent_street'               => ['nullable', 'string', 'max:255'],
            'permanent_barangay'             => ['nullable', 'string', 'max:255'],
            'permanent_city'                 => ['nullable', 'string', 'max:255'],
            'permanent_province'             => ['nullable', 'string', 'max:255'],
            'permanent_region'               => ['nullable', 'string', 'max:255'],
            'residing_address'               => ['nullable', 'string'],
            'emergency_contact_name'         => ['nullable', 'string', 'max:255'],
            'emergency_contact_relationship' => ['nullable', 'string', 'max:120'],
            'emergency_contact_mobile'       => ['nullable', 'string', 'max:30'],
            'photo'                          => ['nullable', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
        ]);

        if ($request->hasFile('photo')) {
            // Store photo in user's latest application
            $latestApplication = $user->applications()->orderByDesc('created_at')->first();
            
            if ($latestApplication) {
                // Delete old photo if exists
                if (!empty($latestApplication->photo_path)) {
                    Storage::disk('private')->delete($latestApplication->photo_path);
                    Storage::disk('public')->delete($latestApplication->photo_path);
                }
                
                // Store new photo in applications table
                $latestApplication->update([
                    'photo_path' => $request->file('photo')->store('profile-photos', 'private')
                ]);
            } elseif ($hasUserProfilePhotoPathColumn) {
                // Fallback for legacy/manual accounts without linked application.
                if (!empty($user->profile_photo_path)) {
                    Storage::disk('private')->delete($user->profile_photo_path);
                    Storage::disk('public')->delete($user->profile_photo_path);
                }

                $user->update([
                    'profile_photo_path' => $request->file('photo')->store('profile-photos', 'private'),
                ]);
            } else {
                // Never fabricate an application record; the photo has nowhere durable to go.
                return response()->json([
                    'message' => 'A profile photo can only be saved after an application record exists for this account.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        unset($data['photo']);

        // Keep updates compatible with partially migrated databases.
        $data = array_intersect_key($data, $userTableColumns);

        if (array_key_exists('suffix', $data)) {
            $data['suffix'] = $this->suffixForRole((string) $user->role, $data['suffix']);
        }

        $user->update($data);

        return response()->json($this->userPayload($user), Response::HTTP_OK);
    }

    /**
     * Refresh the authentication token.
     * Issues a new token with the same abilities as the current token.
     */
    public function refresh(Request $request): JsonResponse
    {
        $user = $request->user();
        $currentToken = $user->currentAccessToken();

        if (!$currentToken) {
            return response()->json([
                'message' => 'No active token found.',
            ], Response::HTTP_UNAUTHORIZED);
        }

        // Create new token with same abilities as current token
        $abilities = $currentToken->abilities;

        // Revoke old token
        $currentToken->delete();

        // Issue new token
        $newToken = $user->createToken(
            name: "api-token-{$user->id}-refreshed",
            abilities: $abilities,
        )->plainTextToken;

        return response()->json([
            'token' => $newToken,
            'user'  => $this->userPayload($user),
        ], Response::HTTP_OK);
    }

    public function index(Request $request): JsonResponse
    {
        $currentUser = $request->user();
        $traineeStatusColumn = Trainee::statusColumn();
        $hasUserProfilePhotoPathColumn = Schema::hasColumn('users', 'profile_photo_path');
        $hasLegacyTalentGroupColumn = Schema::hasColumn('users', 'talent_group');
        $hasTalentGroupIdColumn = Schema::hasColumn('users', 'talent_group_id');

        $filterExistingColumns = static function (string $table, array $columns): array {
            return array_values(array_filter(
                $columns,
                static fn (string $column): bool => Schema::hasColumn($table, $column)
            ));
        };

        $userSelectColumns = [
            'id', 'name', 'suffix', 'email', 'role',

            'student_id', 'phone', 'year_level', 'course', 'department', 'address',
            'birthdate', 'gender',
            'permanent_street', 'permanent_barangay', 'permanent_city', 'permanent_province', 'permanent_region',
            'residing_address',
            'emergency_contact_name', 'emergency_contact_relationship', 'emergency_contact_mobile',
            'created_at',
        ];

        if ($hasLegacyTalentGroupColumn) {
            $userSelectColumns[] = 'talent_group';
        }

        if ($hasTalentGroupIdColumn) {
            $userSelectColumns[] = 'talent_group_id';
        }

        if ($hasUserProfilePhotoPathColumn) {
            $userSelectColumns[] = 'profile_photo_path';
        }

        $traineeSelectColumns = $filterExistingColumns('trainees', [
            'id', 'user_id', 'application_id', 'instrument', 'voice', 'date_joined', 'became_scholar_at', 'created_at',
        ]);

        $applicationSelectColumns = $filterExistingColumns('applications', [
            'id',
            'user_id',
            'talent_group_id',
            'status',
            'photo_path',
            'applied_at',
            'created_at',
            'applicant_birthdate',
            'applicant_gender',
            'applicant_address',
            'guardian_name',
            'guardian_relationship',
            'guardian_phone',
        ]);

        $traineeApplicationSelectColumns = $filterExistingColumns('applications', [
            'id',
            'talent_group_id',
        ]);

        $query = User::with([
            'trainee' => static function ($q) use ($traineeSelectColumns): void {
                $q->select($traineeSelectColumns);
            },
            'trainee.application' => static function ($q) use ($traineeApplicationSelectColumns): void {
                $q->select($traineeApplicationSelectColumns);
            },
            'applications' => static function ($q) use ($applicationSelectColumns): void {
                $q->select($applicationSelectColumns);
            },
        ])->select($filterExistingColumns('users', $userSelectColumns));

        if ($currentUser->role === 'director') {
            // An empty slug would make forTalentGroup() a no-op and expose every scholar.
            if (empty($currentUser->talent_group)) {
                return response()->json(['data' => []]);
            }
            // Directors only see scholars in their group; trainees are managed via the training endpoint
            $query->forTalentGroup((string) $currentUser->talent_group)
                ->where('role', 'scholar');
        }

        $users = $query->get()->map(function ($u) use ($traineeStatusColumn, $hasUserProfilePhotoPathColumn, $currentUser) {
            $applicationSortColumn = Schema::hasColumn('applications', 'applied_at') ? 'applied_at' : 'created_at';
            $latestApplication = $u->applications
                ->sortByDesc(fn ($app) => (string) ($app->{$applicationSortColumn} ?? ''))
                ->first();
            $resolvedTalentGroup = $this->resolveAndPersistUserTalentGroup($u, $latestApplication);

            // Prefer application photo_path; fallback to users.profile_photo_path for legacy/manual accounts.
            $photoPath = $latestApplication?->photo_path;
            if (empty($photoPath) && $hasUserProfilePhotoPathColumn) {
                $photoPath = $u->profile_photo_path;
            }
            $photoUrl = PhotoController::signedUrlFor($photoPath, $currentUser);
            $resolvedBirthdate = $this->normalizeBirthdate($u->birthdate ?: $latestApplication?->applicant_birthdate);
            $resolvedGender = $u->gender ?: $latestApplication?->applicant_gender;
            $resolvedAddress = $u->address ?: $latestApplication?->applicant_address;
            $resolvedResidingAddress = $u->residing_address ?: $latestApplication?->residing_address;
            $resolvedEmergencyName = $u->emergency_contact_name ?: $latestApplication?->guardian_name;
            $resolvedEmergencyRelationship = $u->emergency_contact_relationship ?: $latestApplication?->guardian_relationship;
            $resolvedEmergencyMobile = $u->emergency_contact_mobile ?: $latestApplication?->guardian_phone;
            $payload = $u->toArray();
            unset($payload['applications']);

            $latestTraineeStatus = Trainee::query()
                ->where('user_id', $u->id)
                ->orderByDesc('updated_at')
                ->orderByDesc('id')
                ->value($traineeStatusColumn);

            $memberAccess = app(MemberAccessPolicy::class);

            return array_merge($payload, [
                'talent_group' => $resolvedTalentGroup,
                'birthdate' => $resolvedBirthdate,
                'age' => $this->computeAgeFromBirthdate($resolvedBirthdate),
                'gender' => $resolvedGender,
                'address' => $resolvedAddress,
                'residing_address' => $resolvedResidingAddress,
                'emergency_contact_name' => $resolvedEmergencyName,
                'emergency_contact_relationship' => $resolvedEmergencyRelationship,
                'emergency_contact_mobile' => $resolvedEmergencyMobile,
                // Legacy alias kept for older frontend code paths.
                'emergency_contact_phone' => $resolvedEmergencyMobile,
                'photo_path' => $photoPath,
                'photo_url' => $photoUrl,
                // Backward-compatible aliases for current UI mapping.
                'profile_photo_path' => $photoPath,
                'profile_photo_url' => $photoUrl,
                'application_status' => $latestApplication?->status,
                'training_status' => $latestTraineeStatus,
                'date_joined' => $u->trainee?->date_joined?->toDateString()
                    ?? $u->trainee?->created_at?->toDateString(),
                'became_scholar_at' => $u->trainee?->became_scholar_at,
                'scholarship_percentage' => $this->currentScholarshipPercentage($u),
                'member_status' => $memberAccess->statusFor($u),
                'is_active' => $memberAccess->blockedMessage($u) === null,
            ]);
        });

        return response()->json($users, Response::HTTP_OK);
    }

    private function resolveAndPersistUserTalentGroup(User $user, ?Application $latestApplication = null): ?string
    {
        $existing = $this->normalizeTalentGroupSlug((string) ($user->talent_group ?? ''));
        if ($existing !== null) {
            return $existing;
        }

        $candidate = $this->normalizeTalentGroupSlug((string) ($latestApplication?->talent_group ?? ''))
            ?? $this->normalizeTalentGroupSlug((string) ($user->trainee?->application?->talent_group ?? ''));

        if ($candidate === null) {
            $latestEvaluation = Evaluation::query()
                ->whereHas('trainee', fn ($query) => $query->where('user_id', (int) $user->id))
                ->with(['trainee.application:id,talent_group,talent_group_id'])
                ->orderByDesc('evaluation_date')
                ->orderByDesc('id')
                ->first(['id', 'trainee_id', 'evaluation_date']);

            $candidate = $this->normalizeTalentGroupSlug((string) ($latestEvaluation?->trainee?->application?->talent_group ?? ''));
        }

        if ($candidate === null) {
            return null;
        }

        // Data-heal legacy members: persist resolved group on users for consistent member/scholarship views.
        $user->talent_group = $candidate;
        $user->save();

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

    public function show(Request $request, User $user): JsonResponse
    {
        $currentUser = $request->user();
        $traineeStatusColumn = Trainee::statusColumn();

        if (
            $currentUser->role === 'director'
            && (
                empty($currentUser->talent_group)
                || (string) $user->talent_group !== (string) $currentUser->talent_group
            )
        ) {
            throw new AuthorizationException('You are not authorized to view this user.');
        }

        $traineeColumns = [
            'id',
            'user_id',
            'completion_rate',
            'instrument',
            'voice',
            'date_joined',
            'created_at',
        ];
        if (Schema::hasColumn('trainees', 'became_scholar_at')) {
            $traineeColumns[] = 'became_scholar_at';
        }
        if (Schema::hasColumn('trainees', 'chapter')) {
            $traineeColumns[] = 'chapter';
        } elseif (Schema::hasColumn('trainees', 'chapter_number')) {
            $traineeColumns[] = 'chapter_number as chapter';
        }

        $trainee = Trainee::query()
            ->where('user_id', $user->id)
            ->select($traineeColumns)
            ->selectRaw("{$traineeStatusColumn} AS current_status")
            ->first();
        $traineeProfile = $trainee?->toArray();
        if ($traineeProfile !== null) {
            $traineeProfile['date_joined'] = $trainee->date_joined?->toDateString()
                ?? $trainee->created_at?->toDateString();
        }

        $evaluations = Evaluation::query()
            ->whereHas('trainee', fn ($q) => $q->where('user_id', $user->id))
            ->where(fn ($q) => $q->where('evaluation_type', 'trainee_final')->orWhereNull('evaluation_type'))
            ->with(['evaluator:id,name,suffix'])
            ->orderByDesc('evaluation_date')
            ->orderByDesc('created_at')
            ->limit(10)
            ->get([
                'id',
                'trainee_id',
                'evaluation_type',
                'rating',
                'adjectival_rating',
                'recommend_for_renewal',
                'scholarship_percentage',
                'evaluation_date',
                'status',
                'evaluator_id',
                'created_at',
            ]);

        $renewals = Scholarship::query()
            ->where('user_id', $user->id)
            ->with([
                'evaluation:id,rating,adjectival_rating,recommend_for_renewal,scholarship_percentage,evaluation_date,evaluator_id',
                'evaluation.evaluator:id,name,suffix',
            ])
            ->orderByDesc('created_at')
            ->limit(10)
            ->get([
                'id',
                'user_id',
                'semester',
                'year',
                'gpa',
                'status',
                'reviewed_at',
                'review_notes',
                'created_at',
            ]);

        $documents = Document::query()
            ->where('user_id', $user->id)
            ->orderByDesc('created_at')
            ->limit(10)
            ->get([
                'id',
                'title',
                'file_name',
                'file_type',
                'category',
                'status',
                'created_at',
            ]);

        $engagementQuery = Engagement::query()
            ->where('status', 'completed')
            ->orderByDesc('date')
            ->orderByDesc('created_at')
            ->limit(10)
            ->select([
                'id',
                'event_name',
                'date',
                'time',
                'venue',
                'status',
                'created_by',
            ]);

        $engagementQuery->where(function ($q) use ($user): void {
            $q->where('created_by', $user->id);
            if (! empty($user->talent_group)) {
                $q->orWhere(function ($inner) use ($user): void {
                    $inner->forTalentGroup((string) $user->talent_group);
                });
            }
        });

        $engagements = $engagementQuery->get();

        return response()->json([
            'data' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'member_status' => app(MemberAccessPolicy::class)->statusFor($user),
                'talent_group' => $user->talent_group,
                'student_id' => $user->student_id,
                'phone' => $user->phone,
                'year_level' => $user->year_level,
                'course' => $user->course,
                'department' => $user->department,
                'address' => $user->address,
                'created_at' => $user->created_at,
                'is_active' => app(MemberAccessPolicy::class)->blockedMessage($user) === null,
                'connections' => [
                    'trainee_profile' => $traineeProfile,
                    'evaluations' => $evaluations,
                    'scholarship_renewals' => $renewals,
                    'documents' => $documents,
                    'engagements' => $engagements,
                ],
            ],
        ], Response::HTTP_OK);
    }

    /**
     * PATCH /api/v1/users/{user}  (ssfgo/cultural arts head only)
     * Allows ssfgo/cultural arts head to update a user's profile fields.
     */
    public function update(Request $request, User $user): JsonResponse
    {
        if (! in_array($request->user()->role, ['ssfgo', 'cultural_arts_head'], true)) {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }

        $data = $request->validate([
            'name'         => ['sometimes', 'string', 'max:255'],
            'email'        => ['sometimes', 'email', 'max:255', 'unique:users,email,' . $user->id],
            'phone'        => ['nullable', 'string', 'max:50'],
            'year_level'   => ['nullable', 'string', 'max:50'],
            'course'       => ['nullable', 'string', 'max:255'],
            'department'   => ['nullable', 'string', 'max:255'],
            'address'      => ['nullable', 'string'],
            'talent_group' => ['nullable', 'string', 'max:100'],
            'suffix'       => ['nullable', 'string', 'max:100'],
        ]);

        // Only officer roles keep a suffix; for other roles it is dropped silently.
        $data['suffix'] = in_array((string) $user->role, User::SUFFIX_ROLES, true)
            ? (trim((string) ($data['suffix'] ?? '')) ?: null)
            : null;
        if (! array_key_exists('suffix', $request->all())) {
            unset($data['suffix']);
        }

        $before = ['role' => (string) $user->role, 'talent_group' => $user->talent_group];

        DB::transaction(function () use ($user, $data, $before, $request): void {
            $user->update($data);
            $this->recordPositionChange($user, $before, $request->user());
        });

        return response()->json([
            'data' => [
                'id'           => $user->id,
                'name'         => $user->name,
                'suffix'       => $user->suffix,
                'display_name' => $user->display_name,
                'email'        => $user->email,
                'role'         => $user->role,
                'talent_group' => $user->talent_group,
                'student_id'   => $user->student_id,
                'phone'        => $user->phone,
                'year_level'   => $user->year_level,
                'course'       => $user->course,
                'department'   => $user->department,
                'address'      => $user->address,
                'created_at'   => $user->created_at,
            ],
        ]);
    }

    /**
     * PATCH /api/v1/me/talent-group
     * Lets a director with several assigned talent groups switch the active group.
     */
    public function switchTalentGroup(Request $request): JsonResponse
    {
        $user = $request->user();
        if ((string) $user->role !== 'director') {
            return response()->json(['message' => 'Unauthorized.'], Response::HTTP_FORBIDDEN);
        }

        $data = $request->validate([
            'talent_group' => ['required', 'string', 'max:60'],
        ]);
        $slug = strtolower(trim($data['talent_group']));

        if (! in_array($slug, $this->assignedTalentGroups($user), true)) {
            return response()->json([
                'message' => 'You are not assigned to this talent group.',
            ], Response::HTTP_FORBIDDEN);
        }

        // Keep the group being left so it stays available to switch back to.
        if ((string) $user->talent_group !== '') {
            UserTalentGroup::query()->firstOrCreate([
                'user_id' => $user->id,
                'talent_group' => (string) $user->talent_group,
            ]);
        }

        $user->talent_group = $slug;
        $user->save();

        return response()->json([
            'talent_group'  => $slug,
            'talent_groups' => $this->assignedTalentGroups($user->fresh()),
        ]);
    }

    /**
     * GET /api/v1/position-history
     * Turnover history for the talent director, SSFGO and Cultural Arts head positions.
     */
    public function positionHistory(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = PositionAssignment::query()
            ->with(['user:id,name,suffix,email', 'changedBy:id,name,suffix'])
            ->orderByDesc('starts_at')
            ->orderByDesc('id');

        // Directors only see the history of the talent groups they are assigned to.
        if ((string) $user->role === 'director') {
            $query->whereIn('talent_group', $this->assignedTalentGroups($user));
        }

        // SSFGO and Cultural Arts head only see the history of their own position.
        if (in_array((string) $user->role, ['ssfgo', 'cultural_arts_head'], true)) {
            $query->where('position', (string) $user->role);
        }

        $rows = $query->get();

        return response()->json([
            'data' => $rows->map(fn (PositionAssignment $row) => [
                'id'             => $row->id,
                'position'       => $row->position,
                'talent_group'   => $row->talent_group,
                'holder_name'    => $row->user?->display_name,
                'holder_email'   => $row->user?->email,
                'starts_at'      => $row->starts_at?->toIso8601String(),
                'ends_at'        => $row->ends_at?->toIso8601String(),
                'changed_by'     => $row->changedBy?->display_name,
            ])->values(),
        ]);
    }

    /**
     * POST /api/v1/position-turnover
     * The current holder hands their own position to a new person. The outgoing account
     * is deactivated (directors keep any other group they still hold) and the tenure
     * history is kept in position_assignments.
     */
    public function positionTurnover(Request $request): JsonResponse
    {
        $actor = $request->user();

        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'assignment_id'    => ['required', 'integer', 'exists:position_assignments,id'],
            'existing_user_id' => ['nullable', 'integer', 'exists:users,id'],
        ]);

        if (! Hash::check($data['current_password'], (string) $actor->password)) {
            return response()->json([
                'message' => 'Your password is incorrect.',
                'errors'  => ['current_password' => ['Your password is incorrect.']],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $existingMode = $request->filled('existing_user_id');
        if (! $existingMode) {
            $data += $request->validate([
                'name'     => ['required', 'string', 'max:255'],
                'suffix'   => ['nullable', 'string', 'max:100'],
                'email'    => ['required', 'email', 'max:255', 'unique:users,email'],
                'password' => ['required', 'string', 'min:8', 'max:255'],
            ]);
        }

        $row = PositionAssignment::query()->with('user')->find($data['assignment_id']);
        if ($row === null || $row->ends_at !== null || $row->user === null) {
            return response()->json([
                'message' => 'This position is no longer current.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $holder = $row->user;
        if (! $this->mayActOnAssignment($actor, $row)) {
            return response()->json([
                'message' => 'You can only turn over your own position.',
            ], Response::HTTP_FORBIDDEN);
        }

        $position = (string) $row->position;
        $group = $row->talent_group !== null ? (string) $row->talent_group : null;

        $remainingGroups = [];
        if ($group !== null) {
            $remainingGroups = array_values(array_diff($this->assignedTalentGroups($holder), [$group]));
        }
        $holderDeactivated = $group === null || $remainingGroups === [];

        $target = null;
        if ($existingMode) {
            $target = User::query()->find($data['existing_user_id']);
            if ($target === null || (int) $target->id === (int) $holder->id) {
                return response()->json([
                    'message' => 'Choose a different existing user.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            if ((string) $target->role !== $position) {
                return response()->json([
                    'message' => "The selected user does not have the {$position} role.",
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $alreadyHolds = PositionAssignment::query()
                ->where('user_id', $target->id)
                ->where('position', $position)
                ->whereNull('ends_at')
                ->when($group !== null, fn ($query) => $query->where('talent_group', $group))
                ->exists();
            if ($alreadyHolds) {
                return response()->json([
                    'message' => 'The selected user already holds this position.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        $newUser = DB::transaction(function () use ($actor, $row, $holder, $target, $position, $group, $remainingGroups, $holderDeactivated, $data): User {
            $now = Carbon::now();

            if ($target !== null) {
                $newUser = $target;
                $newUser->is_active = true;
                if ($group !== null && ($newUser->talent_group === null || $newUser->talent_group === '')) {
                    $newUser->talent_group = $group;
                }
                $newUser->save();
            } else {
                $newUser = User::query()->create([
                    'name'                 => $data['name'],
                    'suffix'               => $this->suffixForRole($position, $data['suffix'] ?? null),
                    'email'                => $data['email'],
                    'password'             => Hash::make($data['password']),
                    'role'                 => $position,
                    'talent_group'         => $group,
                    'is_active'            => true,
                    'must_change_password' => true,
                ]);
            }

            if ($group !== null) {
                UserTalentGroup::query()->firstOrCreate([
                    'user_id'      => $newUser->id,
                    'talent_group' => $group,
                ]);
            }

            PositionAssignment::query()->whereKey($row->id)->update(['ends_at' => $now]);

            PositionAssignment::query()->create([
                'user_id'            => $newUser->id,
                'position'           => $position,
                'talent_group'       => $group,
                'starts_at'          => $now,
                'changed_by_user_id' => $actor->id,
            ]);

            if ($group !== null) {
                UserTalentGroup::query()
                    ->where('user_id', $holder->id)
                    ->where('talent_group', $group)
                    ->delete();

                if ((string) $holder->talent_group === $group) {
                    $holder->talent_group = $remainingGroups[0] ?? null;
                }
            }

            if ($holderDeactivated) {
                $holder->is_active = false;
            }
            $holder->save();

            return $newUser;
        });

        if ($holderDeactivated) {
            $holder->tokens()->delete();
        }

        // Sent after the commit, so a mail failure never rolls back the turnover.
        $this->sendPositionTurnoverEmail(
            $newUser,
            $position,
            $group,
            $existingMode ? null : $data['password'],
        );

        return response()->json([
            'message'    => 'Position turned over.',
            'user_id'    => $newUser->id,
            'signed_out' => $holderDeactivated && (int) $holder->id === (int) $actor->id,
        ], Response::HTTP_CREATED);
    }

    /**
     * Tells the incoming holder about their assignment. Only new accounts get the login email and
     * temporary password; existing users are informed without one. Failures are logged, never thrown.
     */
    private function sendPositionTurnoverEmail(User $recipient, string $position, ?string $talentGroup, ?string $temporaryPassword): void
    {
        $roleLabel = match ($position) {
            'ssfgo' => 'SSFGO',
            'director' => 'Director',
            'cultural_arts_head' => 'Head, Cultural and Performing Arts',
            default => $position,
        };
        $assignment = 'You have been assigned the role of ' . $roleLabel;
        if ($position === 'director' && $talentGroup !== null) {
            $assignment .= ' for ' . Str::of(str_replace('-', ' ', $talentGroup))->title();
        }
        $assignment .= ' on TalentTrackUNC.';

        $frontendUrl = $this->frontendUrl();

        if ($temporaryPassword !== null) {
            $subject = 'Your TalentTrackUNC account and role assignment';
            $credentials = [
                'Login email: ' . $recipient->email,
                'Temporary password: ' . $temporaryPassword,
                '',
                'You will be required to change your password the first time you sign in.',
            ];
        } else {
            $subject = 'New role assignment on TalentTrackUNC';
            $credentials = [
                'Sign in with your existing password. If you have forgotten it, use "Forgot password" on the sign-in page.',
            ];
        }

        $body = implode(PHP_EOL, [
            'Dear ' . $recipient->name . ',',
            '',
            $assignment,
            '',
            ...$credentials,
            '',
            'Sign in here: ' . $frontendUrl,
            '',
            'Regards,',
            config('app.name', 'TalentTrackUNC'),
        ]);

        try {
            Mail::to($recipient->email)->send(new PositionTurnoverMail($subject, $body));
        } catch (\Throwable $e) {
            Log::warning('Position turnover email could not be sent.', [
                'user_id' => $recipient->id,
                'position' => $position,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /**
     * GET /api/v1/position-turnover/candidates?assignment_id=...
     * Active users who could take over the given open position, for the "existing user" picker.
     * Visible to the same people allowed to turn the position over, so a director does not
     * need SSFGO access to load it.
     */
    public function positionTurnoverCandidates(Request $request): JsonResponse
    {
        $data = $request->validate([
            'assignment_id' => ['required', 'integer', 'exists:position_assignments,id'],
        ]);

        $row = PositionAssignment::query()->with('user')->find($data['assignment_id']);
        if ($row === null || $row->ends_at !== null || $row->user === null) {
            return response()->json([
                'message' => 'This position is no longer current.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! $this->mayActOnAssignment($request->user(), $row)) {
            return response()->json([
                'message' => 'You can only turn over your own position.',
            ], Response::HTTP_FORBIDDEN);
        }

        $candidates = User::query()
            ->select(['id', 'name', 'suffix', 'email'])
            ->where('role', (string) $row->position)
            ->where('is_active', true)
            ->whereKeyNot($row->user->id)
            ->orderBy('name')
            ->get();

        return response()->json([
            'data' => $candidates->map(fn (User $candidate) => [
                'id'           => $candidate->id,
                'name'         => $candidate->name,
                'display_name' => $candidate->display_name,
                'email'        => $candidate->email,
            ])->values(),
        ]);
    }

    /**
     * SSFGO may act on any open position. Other roles may act only on their own current row.
     */
    private function mayActOnAssignment(User $actor, PositionAssignment $row): bool
    {
        if ((string) $actor->role === 'ssfgo') {
            return true;
        }

        return (int) $row->user_id === (int) $actor->id && (string) $row->position === (string) $actor->role;
    }

    /**
     * Talent groups a user may switch to: the assigned list plus the active group.
     *
     * @return array<int,string>
     */
    private function assignedTalentGroups(User $user): array
    {
        $groups = Schema::hasTable('user_talent_groups')
            ? $user->userTalentGroups()->pluck('talent_group')->all()
            : [];
        if (is_string($user->talent_group) && $user->talent_group !== '') {
            $groups[] = $user->talent_group;
        }

        return array_values(array_unique($groups));
    }

    /**
     * Keeps the position tenure history: closes the open assignment and opens a new one
     * whenever the role or talent group changes, so past holders stay on record.
     *
     * @param array{role: string, talent_group: ?string} $before
     */
    private function recordPositionChange(User $user, array $before, User $actor): void
    {
        $role = (string) $user->role;
        $group = $user->talent_group;

        if ($before['role'] === $role && $before['talent_group'] === $group) {
            return;
        }

        $now = Carbon::now();
        $user->positionAssignments()->whereNull('ends_at')->update(['ends_at' => $now]);

        if (in_array($role, ['ssfgo', 'cultural_arts_head', 'director'], true)) {
            PositionAssignment::query()->create([
                'user_id' => $user->id,
                'position' => $role,
                'talent_group' => $group,
                'starts_at' => $now,
                'changed_by_user_id' => $actor->id,
            ]);
        }

        if ($role === 'director' && is_string($group) && $group !== '') {
            UserTalentGroup::query()->firstOrCreate([
                'user_id' => $user->id,
                'talent_group' => $group,
            ]);
        }
    }
}
