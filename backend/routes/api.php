<?php

declare(strict_types=1);

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AnnouncementController;
use App\Http\Controllers\Api\AcademicRecordController;
use App\Http\Controllers\Api\AcademicTermController;
use App\Http\Controllers\Api\DashboardSummaryController;
use App\Http\Controllers\Api\DocumentController;
use App\Http\Controllers\Api\PhotoController;
use App\Http\Controllers\Api\EngagementController;
use App\Http\Controllers\Api\ScheduleConflictController;
use App\Http\Controllers\Api\LocationController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\RecruitmentController;
use App\Http\Controllers\Api\ScholarshipContractController;
use App\Http\Controllers\Api\ScholarshipController;
use App\Http\Controllers\Api\ScholarshipGradeRequestController;
use App\Http\Controllers\Api\ScholarshipRenewalReportController;
use App\Http\Controllers\Api\TrainingController;
use App\Http\Controllers\Api\UniformTemplateController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {

    // ── Public routes ─────────────────────────────────────────────────────────────
    Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:auth');
    Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:auth');
    Route::post('/auth/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:auth');

    // Public application submission (no auth required, rate limited)
    Route::post('/applications', [RecruitmentController::class, 'store'])->middleware('throttle:10,1');

    // Photos are loaded by <img> tags, which cannot send the bearer token; access is granted by the signed URL.
    Route::get('/photos/view', [PhotoController::class, 'show'])->middleware('signed')->name('photos.show');

    // ── Authenticated routes ───────────────────────────────────────────────────────
    Route::middleware(['auth:sanctum', 'member-access'])->group(function (): void {
        // Auth
        Route::post('/logout', [AuthController::class, 'logout'])->name('logout');
        Route::post('/refresh', [AuthController::class, 'refresh'])->name('refresh');
        Route::post('/auth/change-password', [AuthController::class, 'changePassword'])->name('auth.change-password');
        Route::post('/auth/confirm-password', [AuthController::class, 'confirmPassword']);
        Route::get('/me', [AuthController::class, 'me'])->name('me');
        Route::get('/photos/sign', [PhotoController::class, 'sign'])->middleware('throttle:60,1');
        Route::patch('/me', [AuthController::class, 'updateMe'])->name('me.update');
        Route::patch('/me/talent-group', [AuthController::class, 'switchTalentGroup'])
            ->middleware('role:director');
        Route::get('/position-history', [AuthController::class, 'positionHistory'])
            ->middleware('role:director,ssfgo,cultural_arts_head');
        Route::post('/position-turnover', [AuthController::class, 'positionTurnover'])
            ->middleware('role:director,ssfgo,cultural_arts_head');
        Route::get('/position-turnover/candidates', [AuthController::class, 'positionTurnoverCandidates'])
            ->middleware('role:director,ssfgo,cultural_arts_head');

        Route::get('/academic-records', [AcademicRecordController::class, 'index']);
        Route::post('/academic-records/import', [AcademicRecordController::class, 'import'])
            ->middleware('role:ssfgo');

        Route::get('/academic-terms/current', [AcademicTermController::class, 'show']);
        Route::put('/academic-terms/current', [AcademicTermController::class, 'setCurrent'])
            ->middleware('role:ssfgo');

        // ── Dashboard ─────────────────────────────────────────────────────────
        Route::get(
            '/dashboard/summary',
            DashboardSummaryController::class
        )->name('dashboard.summary')
         ->middleware('role:director,ssfgo,cultural_arts_head');

        // ── Recruitment ───────────────────────────────────────────────────────
        Route::prefix('recruitment')->name('recruitment.')->group(function (): void {

            // Application listing (director/ssfgo/cultural arts head only)
            Route::get(
                '/applications',
                [RecruitmentController::class, 'index']
            )->name('applications.index')
             ->middleware('role:director,ssfgo,cultural_arts_head');

            // Interview listing (director/ssfgo/cultural arts head only)
            Route::get(
                '/interviews',
                [RecruitmentController::class, 'indexInterviews']
            )->name('interviews.index')
             ->middleware('role:director,ssfgo,cultural_arts_head');

            // Single application detail
            Route::get(
                '/applications/{application}',
                [RecruitmentController::class, 'show']
            )->name('applications.show')
             ->middleware('role:director,ssfgo,cultural_arts_head');

            // Pipeline state transitions (talent-group director only; controller enforces group scope)
            Route::post(
                '/applications/{application}/schedule-interview',
                [RecruitmentController::class, 'scheduleInterview']
            )->name('applications.schedule-interview')
             ->middleware('role:director');

            Route::post(
                '/applications/{application}/reschedule-interview',
                [RecruitmentController::class, 'rescheduleInterview']
            )->name('applications.reschedule-interview')
             ->middleware('role:director');

            Route::post(
                '/applications/{application}/approve',
                [RecruitmentController::class, 'handleApproveInterview']
            )->name('applications.approve')
             ->middleware('role:director');

            Route::post(
                '/applications/{application}/reject',
                [RecruitmentController::class, 'handleRejectInterview']
            )->name('applications.reject')
             ->middleware('role:director');

            Route::post(
                '/applications/{application}/resend-invitation',
                [RecruitmentController::class, 'resendTraineeInvitation']
            )->name('applications.resend-invitation')
             ->middleware('role:director,ssfgo,cultural_arts_head');

            // Update interview evaluation (talent-group director only; controller enforces group scope)
            Route::patch(
                '/interviews/{interview}',
                [RecruitmentController::class, 'updateInterview']
            )->name('interviews.update')
             ->middleware('role:director');

            // Record whether the applicant attended the interview (talent-group director only)
            Route::patch(
                '/interviews/{interview}/attendance',
                [RecruitmentController::class, 'recordInterviewAttendance']
            )->name('interviews.attendance')
             ->middleware('role:director');
        });

        // ── Training ──────────────────────────────────────────────────────────
        Route::prefix('training')->group(function (): void {
            Route::get('/trainees', [TrainingController::class, 'indexTrainees']);
            Route::post('/trainees/sync-scholars', [TrainingController::class, 'syncScholarTrainees'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::get('/trainees/{trainee}', [TrainingController::class, 'showTrainee']);
            Route::patch('/trainees/{trainee}', [TrainingController::class, 'updateTrainee'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::delete('/trainees/{trainee}', [TrainingController::class, 'destroyTrainee'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::get('/trainees/{trainee}/stats', [TrainingController::class, 'traineeStats']);
            Route::post('/trainees/{trainee}/promote', [TrainingController::class, 'promoteToScholar'])
                ->middleware('role:director,ssfgo,cultural_arts_head');

            // Attendance
            Route::get('/attendance', [TrainingController::class, 'indexAttendance']);
            Route::get('/attendance/sessions', [TrainingController::class, 'indexAttendanceSessions']);
            Route::post('/attendance/sessions', [TrainingController::class, 'storeAttendanceSession'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::post('/attendance/batch', [TrainingController::class, 'batchUpsertAttendance'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::delete('/attendance/session/{sessionDate}', [TrainingController::class, 'deleteAttendanceSession'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::delete('/attendance', [TrainingController::class, 'clearAttendance'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::patch('/attendance/{record}/toggle-no-practice', [TrainingController::class, 'toggleNoPractice'])
                ->middleware('role:director,ssfgo,cultural_arts_head');

            // Attendance excuses
            Route::get('/excuses', [TrainingController::class, 'indexAttendanceExcuses']);
            Route::post('/excuses', [TrainingController::class, 'submitAttendanceExcuse']);
            Route::get('/excuses/{excuse}/attachment', [TrainingController::class, 'downloadAttendanceExcuseAttachment']);
            Route::patch('/excuses/{excuse}/review', [TrainingController::class, 'reviewAttendanceExcuse'])
                ->middleware('role:director');
            Route::get('/evaluations', [TrainingController::class, 'indexEvaluations']);
            Route::post('/evaluations', [TrainingController::class, 'storeEvaluation'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::get('/evaluations/{evaluation}', [TrainingController::class, 'showEvaluation']);
            Route::patch('/evaluations/{evaluation}', [TrainingController::class, 'updateEvaluation'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
        });

        // ── Scholarship ───────────────────────────────────────────────────────
        Route::prefix('scholarship')->group(function (): void {
            Route::get('/benefits', [ScholarshipController::class, 'benefits']);
            Route::get('/renewals', [ScholarshipController::class, 'indexRenewals']);
            Route::get('/promotions', [ScholarshipController::class, 'indexPromotions'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::patch('/promotions/{scholarship}/approve', [ScholarshipController::class, 'approvePromotion'])
                ->middleware('role:ssfgo');
            Route::get('/renewals/{scholarship}/documents/{index}', [ScholarshipController::class, 'downloadRenewalDocument'])
                ->whereNumber('index')
                ->name('scholarship.renewals.document.download');
            Route::get('/grade-requests', [ScholarshipGradeRequestController::class, 'index'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::post('/grade-requests', [ScholarshipGradeRequestController::class, 'store'])
                ->middleware('role:director');
            Route::patch('/grade-requests/{gradeRequest}/fulfill', [ScholarshipGradeRequestController::class, 'fulfill'])
                ->middleware('role:ssfgo');
            Route::get('/renewal-reports', [ScholarshipRenewalReportController::class, 'index'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::post('/renewal-reports', [ScholarshipRenewalReportController::class, 'store'])
                ->middleware('role:director,ssfgo');
            Route::patch('/renewal-reports/{report}/confirm', [ScholarshipRenewalReportController::class, 'confirm'])
                ->middleware('role:ssfgo,cultural_arts_head');
            Route::patch('/renewal-reports/{report}/approve', [ScholarshipRenewalReportController::class, 'approve'])
                ->middleware('role:ssfgo,cultural_arts_head');

            // Evaluation contract workflow: grades -> evaluation -> signatures -> approval
            Route::get('/contracts', [ScholarshipContractController::class, 'index'])
                ->middleware('role:director,ssfgo,cultural_arts_head,scholar,trainee');
            Route::post('/contracts', [ScholarshipContractController::class, 'store'])
                ->middleware('role:director');
            Route::patch('/contracts/{contract}/supplied', [ScholarshipContractController::class, 'markSupplied'])
                ->middleware('role:ssfgo');
            Route::patch('/contracts/{contract}/schedule', [ScholarshipContractController::class, 'schedule'])
                ->middleware('role:director');
            Route::post('/contracts/schedule-scholar', [ScholarshipContractController::class, 'scheduleScholar'])
                ->middleware('role:director');
            Route::get('/contracts/booked-slots', [ScholarshipContractController::class, 'bookedSlots'])
                ->middleware('role:director');
            Route::patch('/contracts/{contract}/cancel-schedule', [ScholarshipContractController::class, 'cancelSchedule'])
                ->middleware('role:director');
            Route::patch('/contracts/{contract}/form', [ScholarshipContractController::class, 'updateForm'])
                ->middleware('role:director,scholar');
            Route::post('/contracts/{contract}/director-sign', [ScholarshipContractController::class, 'directorSign'])
                ->middleware('role:director');
            Route::post('/contracts/{contract}/sign', [ScholarshipContractController::class, 'sign'])
                ->middleware('role:scholar,trainee');
            Route::post('/contracts/{contract}/decline', [ScholarshipContractController::class, 'decline'])
                ->middleware('role:scholar,trainee,ssfgo');
            Route::patch('/contracts/{contract}/evaluate', [ScholarshipContractController::class, 'evaluate'])
                ->middleware('role:director');
            Route::post('/contracts/{contract}/endorse', [ScholarshipContractController::class, 'endorse'])
                ->middleware('role:cultural_arts_head');
            Route::post('/contracts/{contract}/approve', [ScholarshipContractController::class, 'approve'])
                ->middleware('role:ssfgo');
            Route::post('/contracts/{contract}/acknowledge', [ScholarshipContractController::class, 'acknowledge'])
                ->middleware('role:scholar');
            Route::get('/contracts/{contract}/signature', [ScholarshipContractController::class, 'signature'])
                ->middleware('role:director,ssfgo,cultural_arts_head,scholar,trainee');
        });

        // ── Schedule conflicts (events, interviews, renewal/final evaluations) ─
        Route::get('/schedule-conflicts', [ScheduleConflictController::class, 'check'])
            ->middleware('role:director,ssfgo,cultural_arts_head');

        // ── Engagements ───────────────────────────────────────────────────────
        Route::prefix('engagements')->group(function (): void {
            Route::get('/', [EngagementController::class, 'index']);
            Route::get('/rehearsals', [EngagementController::class, 'rehearsals']);
            Route::get('/attendance', [EngagementController::class, 'indexAttendance'])
                ->middleware('role:director,ssfgo,cultural_arts_head,scholar,trainee,student');
            Route::get('/attendance/roster', [EngagementController::class, 'attendanceRoster'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::post('/{engagement}/attendance', [EngagementController::class, 'saveAttendance'])
                ->middleware('role:director');
            Route::get('/{engagement}/attachments/{index}', [EngagementController::class, 'downloadAttachment'])
                ->whereNumber('index')
                ->middleware('role:director,ssfgo,cultural_arts_head,scholar,trainee,student')
                ->name('engagements.attachments.download');
            Route::post('/{engagement}/excuses', [EngagementController::class, 'submitExcuse'])
                ->middleware('role:scholar,trainee,student');
            Route::get('/excuses/pending', [EngagementController::class, 'pendingExcuses'])
                ->middleware('role:director');
            Route::get('/excuses/attachments', [EngagementController::class, 'excuseAttachments'])
                ->middleware('role:director');
            Route::get('/excuses/{excuse}/attachment', [EngagementController::class, 'downloadExcuseAttachment'])
                ->middleware('role:scholar,trainee,student,director')
                ->name('engagements.excuses.attachment');
            Route::patch('/excuses/{excuse}/review', [EngagementController::class, 'reviewExcuse'])
                ->middleware('role:director');
            Route::post('/', [EngagementController::class, 'store'])
                ->middleware('role:director,cultural_arts_head');
            Route::patch('/{engagement}', [EngagementController::class, 'update'])
                ->middleware('role:director,cultural_arts_head');
            Route::delete('/{engagement}', [EngagementController::class, 'destroy'])
                ->middleware('role:director,cultural_arts_head');
        });

            // ── Locations (PSGC) ─────────────────────────────────────────────────
            Route::prefix('locations')->group(function (): void {
                Route::get('/regions', [LocationController::class, 'regions']);
                Route::get('/provinces', [LocationController::class, 'provinces']);
                Route::get('/cities', [LocationController::class, 'cities']);
                Route::get('/barangays', [LocationController::class, 'barangays']);
            });

        // ── Documents ─────────────────────────────────────────────────────────
        Route::prefix('documents')->group(function (): void {
            Route::get('/', [DocumentController::class, 'index']);
            Route::get('/{document}/download', [DocumentController::class, 'download'])
                ->name('documents.download');
            Route::get('/{document}', [DocumentController::class, 'show']);
            Route::post('/', [DocumentController::class, 'store'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::patch('/{document}', [DocumentController::class, 'update'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::delete('/{document}', [DocumentController::class, 'destroy'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
        });

        // ── Notifications ─────────────────────────────────────────────────────
        Route::prefix('notifications')->group(function (): void {
            Route::get('/', [NotificationController::class, 'index']);
            Route::post('/read-all', [NotificationController::class, 'markAllRead']);
            Route::post('/{id}/read', [NotificationController::class, 'markRead']);
            Route::delete('/{id}', [NotificationController::class, 'destroy']);
        });

        // ── Announcements / Latest Updates ───────────────────────────────────
        Route::prefix('announcements')->group(function (): void {
            Route::get('/', [AnnouncementController::class, 'index']);
            Route::post('/', [AnnouncementController::class, 'store'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::patch('/{announcement}', [AnnouncementController::class, 'update'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::delete('/{announcement}', [AnnouncementController::class, 'destroy'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
        });

        Route::get('/uniform-templates', [UniformTemplateController::class, 'index'])
            ->middleware('role:director,ssfgo,cultural_arts_head');
        Route::post('/uniform-templates', [UniformTemplateController::class, 'store'])
            ->middleware('role:director');

        // ── Products / Inventory ──────────────────────────────────────────────
        Route::prefix('products')->group(function (): void {
            Route::get('/', [ProductController::class, 'index']);
            Route::get('/returns/pending', [ProductController::class, 'pendingReturns'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::get('/transfer-slips', [ProductController::class, 'transferSlips'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::get('/{product}/lifecycle-events', [ProductController::class, 'lifecycleEvents'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::post('/{product}/lifecycle', [ProductController::class, 'updateLifecycle'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::get('/{product}/uniform-pieces', [ProductController::class, 'uniformPieces'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::post('/{product}/uniform-pieces/{piece}', [ProductController::class, 'updateUniformPiece'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::post('/{product}/uniform-pieces/{piece}/move', [ProductController::class, 'moveUniformPiece'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::post('/{product}/uniform-pieces/{piece}/request-return', [ProductController::class, 'requestPieceReturn'])
                ->middleware('role:scholar,trainee,student,director,ssfgo,cultural_arts_head');
            Route::post('/{product}/uniform-pieces/{piece}/cancel-return', [ProductController::class, 'cancelPieceReturn'])
                ->middleware('role:scholar,trainee,student,director,ssfgo,cultural_arts_head');
            Route::post('/{product}/assign-accessory', [ProductController::class, 'assignAccessory'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::post('/{product}/request-return', [ProductController::class, 'requestReturn'])
                ->middleware('role:scholar,trainee,student');
            Route::post('/{product}/cancel-return', [ProductController::class, 'cancelReturn'])
                ->middleware('role:scholar,trainee,student,director,ssfgo,cultural_arts_head');
            Route::post('/{product}/complete-return', [ProductController::class, 'completeReturn'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::get('/{product}', [ProductController::class, 'show']);
            Route::post('/', [ProductController::class, 'store'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::patch('/{product}', [ProductController::class, 'update'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
            Route::delete('/{product}', [ProductController::class, 'destroy'])
                ->middleware('role:director,ssfgo,cultural_arts_head');
        });

        // ── Users (listing) ───────────────────────────────────────────────────
        Route::post('/users', [AuthController::class, 'store'])
            ->middleware('role:director,ssfgo,cultural_arts_head');
        Route::get('/users', [AuthController::class, 'index'])
            ->middleware('role:director,ssfgo,cultural_arts_head');
        Route::get('/users/{user}', [AuthController::class, 'show'])
            ->middleware('role:director,ssfgo,cultural_arts_head');
        Route::patch('/users/{user}', [AuthController::class, 'update'])
            ->middleware('role:ssfgo,cultural_arts_head');
    });

});
