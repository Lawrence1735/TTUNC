# TalentTrackUNC: Application Architecture, Processes & Business Rules Report

Scope: the whole repository. The backend is Laravel 12 in `backend/`. The frontend is React and Vite in `src/`. Claims are based on the code paths, models, middleware, services, and config named below. Existing docs were not used as a source.

## Contents

1. Executive Overview & Tech Stack
2. Core Modules & System Architecture
3. End-to-End Business Processes & Workflows
4. Business Rules, Validations & Constraints
5. Scheduled Jobs, Integrations & Side Effects
6. Codebase Observations / Technical Debt
- Appendix A: Revision-Cycle Impact Report (the previous content of this file)

---

## 1. Executive Overview & Tech Stack

### 1.1 Purpose

TalentTrackUNC manages the University of Nueva Caceres Cultural & Performing Arts program. It covers four talent groups: Band, Glee Club, Dance, and Majorette. The system handles:

- Public applications and an audition/interview pipeline.
- Trainee tracking: chapters, attendance, excuses, and evaluations.
- Promotion of trainees to scholars.
- Scholarship renewals: grade requests, evaluations, contracts, and approvals.
- Engagements (performances and events) with conflict checks, approvals, and attendance.
- Academic records and terms.
- Uniform and product inventory with a lifecycle (issue, return, damage, disposal).
- Notifications, announcements, and documents.

### 1.2 Roles

Defined in [Roles.php](C:/TTUNC/backend/app/Support/Roles.php) and mirrored in [roles.ts](C:/TTUNC/src/app/constants/roles.ts).

| Role | Who | Notes |
|---|---|---|
| `ssfgo` | SSFGO office (scholarship office) | Admin-like. Uploads grades, approves contracts and renewals. |
| `cultural_arts_head` | Cultural Arts head | Admin-like. Endorses contracts and manages the program. |
| `director` | Talent-group director | Manages applications, evaluations, and engagements in their group. |
| `scholar` | Active scholar | Signs contracts and renewal items. |
| `trainee` | Trainee in the training program | Tracks chapters, attendance, and evaluations. |

`student` is accepted as a legacy alias for `trainee`. `registrar` was removed by migration `2026_11_25_000001_remove_registrar_from_users_role_enum.php`. `ADMIN_LIKE` is `ssfgo` and `cultural_arts_head`.

### 1.3 Tech Stack

| Layer | Technology (from manifests and config) |
|---|---|
| Backend language | PHP ^8.2 |
| Backend framework | Laravel ^12.0 |
| API auth | Laravel Sanctum ^4.3 (bearer tokens) |
| Testing | PHPUnit 11.5.50, Mockery, Laravel test kit |
| Code style and dev tools | Pint, Pail, Collision, Tinker |
| Frontend | React 18.3.1, Vite 6.4.5, TypeScript, Tailwind CSS 4.1 |
| Frontend libraries | axios (HTTP), Radix UI, lucide-react (icons), sonner (toasts), jspdf (PDF output), vitest (tests) |
| Database | SQLite by default (`DB_CONNECTION`). Other drivers are supported through config. |
| Cache | `database` by default. Redis and Memcached are configured as options. |
| Queue | `database` by default (`QUEUE_CONNECTION`). The composer `dev` script runs `queue:listen`. |
| Session | `database` |
| File storage | Laravel filesystem disks `public` and `private`. Sensitive files belong on `private`. |
| Mail | Default mailer `log` (`MAIL_MAILER`). Postmark, Resend, and AWS SES entries are present in `config/services.php`. |
| Logging | Stack config with Slack and Papertrail channels available. |
| Timezone | `Asia/Manila` |

**Third-party integrations:**

- PSGC (Philippine Standard Geographic Code) location API, proxied by the backend. See [LocationController.php](C:/TTUNC/backend/app/Http/Controllers/Api/LocationController.php) (`fetchPsgcItems`, `Http::timeout(20)`).
- Mail providers (Postmark, Resend, AWS) are configured in `config/services.php`. Actual delivery depends on the `MAIL_MAILER` environment value.
- Slack and Papertrail logging channels are configured in `config/logging.php`.
- No payment gateway, third-party identity provider (OAuth or SSO), or inbound webhook was found in the code.

---

## 2. Core Modules & System Architecture

All API routes are under `/api/v1` in [api.php](C:/TTUNC/backend/routes/api.php). Protected routes use `auth:sanctum` plus `member-access`, which is `EnsureMemberCanAccessApplication`. Role checks use the `role:` middleware with a comma-separated role list. The `bootstrap/app.php` file registers both aliases and appends `SecurityHeaders` (CSP and Referrer-Policy).

### 2.1 Module Map

| Module | Responsibility | Key models / entities | Key controllers and services | Main API surface | Main frontend views |
|---|---|---|---|---|---|
| Auth and profile | Login, logout, password reset, forced password change, user CRUD, email, profile | `User`, `PersonalAccessToken` (Sanctum) | `AuthController` (1,507 lines, fully read), `MemberAccessPolicy`, `AccountDeactivationService` | `/auth/*`, `/me`, `/users` | `AuthPage`, `TalentTrackLogin`, `AccountRecovery`, `ResetPassword`, `ForcedPasswordChange`, `Settings` |
| Academic records and terms | Grade records, GWA, terms (semesters), term management | `AcademicRecord`, `AcademicTerm`, `SemesterService` | Academic record and term controllers, `SemesterService` | `/academic-records/*`, `/academic-terms/*` | `Settings` (academic-term tab), `ScholarshipDashboard` |
| Dashboard | Role-specific summary cards | Aggregates across modules | Dashboard summary controller (covered by `DashboardSummaryTest`) | `/dashboard/summary` | `AdminDashboard`, `DirectorDashboardEnhanced`, `MemberProfileDashboard`, `TraineeProgressDashboard`, `StudentDashboard` |
| Recruitment | Public application, screening, interview scheduling, approval and rejection | `Application`, `Interview`, `User`, `Trainee` | `RecruitmentController` (about 1,370 lines), `WorkflowTransitionService` | `POST /applications` (public, `throttle:10,1`), `/recruitment/*` | `PublicApplicationForm`, `DirectorRecruitmentTab`, `AdminDashboard` |
| Training | Trainee sessions (chapters), attendance, excuses, evaluations, progress | `Trainee`, `TrainingSession`, `AttendanceRecord`, `TrainingAttendanceExcuse`, `Evaluation`, `EvaluationRevision` | `TrainingController` | `/training/*` | `TraineeProgressDashboard`, `DirectorDashboardEnhanced` |
| Scholarship: promotions | Trainee to scholar promotion and acceptance | `Scholarship`, `ScholarshipContract`, `Trainee` | `ScholarshipController`, `WorkflowTransitionService` | `/scholarship/promotions/*` | `ScholarshipDashboard`, `DocumentsDashboardTabs` |
| Scholarship: renewals | Renewal eligibility, renewal reports, approval | `Scholarship`, `ScholarshipRenewalReport`, `ScholarshipRenewalAttendance` (service) | `ScholarshipRenewalReportController` (about 400 lines), `ScholarshipRenewalEligibility`, `ScholarshipRenewalAttendance` | `/scholarship/renewals/*` | `ScholarshipRenewalReportsPanel`, `ScholarshipDashboard` |
| Scholarship: grade requests | SSFGO requests grades from scholars, and the grades are fulfilled | `ScholarshipGradeRequest`, `AcademicRecord` | `ScholarshipGradeRequestController` | `/scholarship/grade-requests/*` | `ScholarshipDashboard` |
| Scholarship: contracts | Evaluation booking, evaluation result, signing, endorsement, approval | `ScholarshipContract` (signature file paths stored on the contract) | `ScholarshipContractController` (975 lines), `NotificationService` | `/scholarship/contracts/*` | `ScholarshipDashboard`, `MemberProfileDashboard` |
| Schedule conflicts | Slot checks for evaluations and engagements | `ScholarshipContract` (booked slot), `Engagement` | `ScheduleConflictService` (`SLOT_MINUTES = 15`) | `/schedule-conflicts/*` | `DirectorDashboardEnhanced`, `AdminDashboard` |
| Engagements | Events, approvals, attendance, excuses | `Engagement`, `EngagementAttendance`, `EngagementExcuse` | `EngagementController` (about 1,400 lines), `ScheduleConflictService` | `/engagements/*` | `EngagementDashboard`, `DirectorEngagementRehearsalView` |
| Locations | Proxy for PSGC address data | None (external API) | `LocationController::fetchPsgcItems` | `/locations/*` | Application and profile address forms |
| Documents | Uploaded documents, downloads, previews | `Document` | `DocumentController` (about 540 lines) | `/documents/*` | `DocumentsDashboardTabs` |
| Notifications | In-app notifications, read state, filtered visibility | `UserNotification` | `NotificationService`, notification controller | `/notifications/*` | Notification panel in `App.tsx` |
| Announcements | Broadcast announcements | `Announcement` | Announcement controller | `/announcements/*` | `AdminDashboard`, `StudentDashboard` |
| Uniform templates | Sizing and uniform specs | `UniformTemplate` | Uniform template controller | `/uniform-templates/*` | Admin inventory views |
| Products and inventory | Items, assignments, borrowing, returns, damage, disposal, lifecycle events | `Product`, `UniformPiece`, `ProductLifecycleEvent` | `ProductController` (2,007 lines) | `/products/*` | Admin inventory views |
| Position turnover | Officer handover, tenure history, onboarding emails | `PositionAssignment` (tenure history), `User` | `AuthController` (turnover, about line 1185), `PositionTurnoverMail` | `POST /position-turnover` | `Settings` (administration tab) |

Model names were checked against `backend/app/Models/`. Service-to-controller links were checked for the services listed in section 4 only. Controller method names and line numbers came from grep and were not re-verified after the last edit.

### 2.2 Key Entry Points

- **API routes:** [api.php](C:/TTUNC/backend/routes/api.php) (378 lines) is the single route file for the API.
- **Scheduled commands:** [console.php](C:/TTUNC/backend/routes/console.php).
- **Frontend router:** [App.tsx](C:/TTUNC/src/app/App.tsx). It is a state-based router. `currentPage` values are `landing`, `requirements`, `public-application`, `auth`, `login`, `forgot-password`, `reset-password`, and `dashboard`. Inside `dashboard`, the view is chosen by `currentUser.role`. The `settings` view is selected through `currentView`.
- **Frontend dashboard routing by role:**
  - `ssfgo` and `cultural_arts_head`: `AdminDashboard`.
  - `director`: `DirectorDashboardEnhanced`.
  - `scholar`: `MemberProfileDashboard`, with `Settings` as the settings view.
  - `trainee`: `TraineeProgressDashboard`.
  - `student`: routes to `TraineeProgressDashboard` if the user has approved application status, a talent group, or a training status. Otherwise it routes to `StudentDashboard`.
- **Forced password change:** when `must_change_password` is set, `renderCurrentPage` shows `ForcedPasswordChange` before any other page.

---

## 3. End-to-End Business Processes & Workflows

### 3.1 Public Application to Trainee

- **Trigger:** A public user submits the application form. The endpoint is `POST /api/v1/applications`, throttled to 10 requests per minute.
- **Flow:**
  1. The frontend `PublicApplicationForm` posts the application through `applicationClient.ts`.
  2. `RecruitmentController::store` (about line 195) validates the payload and creates an `Application` with status `pending`.
  3. A director or admin schedules an interview (`RecruitmentController::schedule`, about line 392). The application moves to `interview_scheduled`. The legacy value `scheduled` is still accepted.
  4. Approval runs `WorkflowTransitionService::approveApplicationToTrainee` (about line 729 in the controller). It runs in a transaction with row locks. It creates or reuses the `User`, sets the role to `trainee`, and creates or links a `Trainee` with 30 expected sessions. Privileged roles and deactivated accounts are rejected.
  5. Rejection is handled by `RecruitmentController::reject` (about line 867).
- **State transitions:**

| From | Action | To | Guard |
|---|---|---|---|
| (none) | Public submit | `pending` | Rate limit 10/min |
| `pending` | Schedule interview | `interview_scheduled` | Director or admin |
| `pending`, `interview_scheduled`, `scheduled` (legacy) | Approve (`handleApproveInterview`, director of the talent group) | `approved` (user becomes `trainee`) | Requires a completed interview with an accepted recommendation, and attendance `attended`. Transaction with locks in `WorkflowTransitionService`. Target must not be privileged or deactivated. |
| `pending`, `interview_scheduled`, `scheduled` (legacy) | Reject (`handleRejectInterview`, director of the talent group) | `rejected` | Requires `denial_reason`. `denial_feedback` min 10. Returns 409 if already decided. |
| `pending` | Schedule interview (`scheduleInterview`, director of the talent group) | `interview_scheduled` | `scheduled_at` must be in the future. Row lock. Sends email. |

Verified by full read of `RecruitmentController.php` (about 1,370 lines). Application statuses in `Application.php:12`: `pending`, `interview_scheduled`, `approved`, `rejected`. `scheduled` is still accepted by guards. The `index` response maps values for display.

Interview fields (`Interview.php`, no status column):
- `outcome`: `pending`, `passed`, `failed`.
- `attendance`: `attended`, `no_show`, or null until recorded.
- `evaluation.recommendation`: `accepted`, `accepted_probation`, `waitlisted`, `not_qualified`.

Form request classes `ApproveApplicationRequest` and `RejectApplicationRequest` exist but no controller uses them. The controller uses inline `validate()` instead, and the two sets of rules conflict (see section 6).

Verified by full read of `RecruitmentController.php` (about 1,370 lines). Application statuses in `Application.php:12` are `pending`, `interview_scheduled`, `approved`, and `rejected`. Guards still accept the legacy `scheduled`. The `index` response maps values for display.

### 3.2 Training Progress to Final Evaluation

- **Trigger:** Director or trainee updates a chapter, attendance, excuse, or evaluation.
- **Flow:** The frontend calls `trainingClient.ts`. `TrainingController` records attendance, excuses, chapter completion, and evaluations. Excuse review is `PATCH /training/excuses/{excuse}/review` (director only). Evaluation writes are `POST` and `PATCH /training/evaluations` (director, ssfgo, cultural_arts_head).
- **Roles on the progress endpoints:** trainee and attendance reads have no role middleware (the controller scopes them). Attendance writes, batch upserts, session deletes, and chapter or trainee edits are limited to director, ssfgo, and cultural_arts_head. Submitting an excuse has no role middleware.
- **Final evaluation gate** (`WorkflowTransitionService::assertTraineeReadyForFinalEvaluation`, lines 295 to 341). Each check is a hard failure:
  - Account block: `accountBlockReason` rejects inactive or graduated users and trainees whose `current_status` is inactive.
  - All 30 chapters are completed. Otherwise: "Promotion requires completion of all 30 training chapters."
  - Each of the 30 chapters has a passing chapter evaluation.
  - Attendance is at least 75%. Every three excused absences count as one absence. No-practice sessions are excluded.

### 3.3 Trainee to Scholar Promotion

- **Trigger:** Director, ssfgo, or cultural_arts_head calls `POST /training/trainees/{trainee}/promote` (`TrainingController::promoteToScholar`).
- **Gate** (`WorkflowTransitionService::promoteTraineeToScholar`, lines 154 to 234, run in a transaction with `lockForUpdate` on the trainee):
  - A `trainee_final` evaluation must exist with `recommendation = 'continue'` and `rating >= 75`. Its status must not be `draft`. Otherwise: "Promotion requires a passing trainee_final evaluation."
  - `assertTraineeReadyForFinalEvaluation` must pass (see 3.2).
  - The user's role must be `student`, `applicant`, `trainee`, or `scholar`.
- **Flow:**
  1. `Scholarship` is created or updated (keyed by `evaluation_id`) with status `pending`. If it is already `approved`, it stays `approved`. `review_notes` is "Awaiting admin review of trainee promotion."
  2. `ScholarshipContract` is created or reused (keyed by user, semester, and year) with status `evaluated`. Its percentage comes from `scholarshipPercentageForScore(rating)`.
  3. The trainee remains a trainee until an admin accepts.
  4. Acceptance is `PATCH /scholarship/promotions/{scholarship}/approve`, which is **ssfgo only**. `ScholarshipController::approvePromotion` (lines 112 to 149) rejects with 422 when:
     - the evaluation is not `trainee_final`;
     - the scholarship is already `approved`;
     - the trainee or user is missing;
     - the promotion contract is not `completed`.
  5. `WorkflowTransitionService::acceptPromotion` (lines 276 to 292, in a transaction) calls `activateTraineeAsScholar`, then sets the scholarship to `approved`, with `reviewed_at` set and `review_notes` cleared. The user is notified with "Scholarship approved."
  6. `activateTraineeAsScholar` (lines 237 to 273): the trainee's `status` and `current_status` become `completed`. Final and renewal evaluation schedule and venue columns are cleared where present. `became_scholar_at` is set if empty. The user's `role` becomes `scholar`, and `member_status` becomes `active` when that column exists.
- **Listing:** `GET /scholarship/promotions` (`ScholarshipController::indexPromotions`, line 87) is open to director, ssfgo, and cultural_arts_head. Pending items sort first. Directors see only their own talent group.
- **Second acceptance path:** `ScholarshipContractController::approve` (lines 712 to 745, route `POST /scholarship/contracts/{contract}/approve`, ssfgo only) also calls `acceptPromotion` at line 729. It does not call `approvePromotion`, so it diverges from the primary path in three ways:
  - It sets the contract to `completed` itself, so the `completed` gate is met by its own write, not by a prior contract state.
  - It finds the promotion by query (same user, semester, and year, status not `approved`, evaluation type `trainee_final`) instead of by the promotion ID with `approvePromotion`'s checks.
  - If no promotion matches, it does nothing and returns no error.

  Both paths end in the same `acceptPromotion`, so the side effects are identical. The second path is documented, not changed.

### 3.4 Scholarship Renewal Contract Lifecycle

Verified by full read of `ScholarshipContractController.php` (975 lines) and `ScholarshipContract.php`. Status constants are at `ScholarshipContract.php:10-18`: `grades_requested`, `not_eligible`, `ready_for_evaluation`, `evaluation_scheduled`, `evaluated`, `pending_cultural_endorsement`, `pending_ssfgo_approval`, `completed`, `lapsed`.

| From (guard as coded) | Action (method, role) | To | Validation and side effects |
|---|---|---|---|
| (none) | `store` (director) | `grades_requested` | Requires `scholar_ids` (min 1), `semester`, `year` (2000 to 2100). Scholars are filtered to the talent group and account-block checks. Duplicate unique violations are caught. Notifies SSFGO. |
| `grades_requested`, `not_eligible` | `markSupplied` (SSFGO) | `ready_for_evaluation` | Requires an academic record. Runs account, evaluation, and block checks. Notifies the requester. No transaction. |
| `ready_for_evaluation`, `evaluation_scheduled`, `lapsed` | `schedule` (director) | `evaluation_scheduled` | `evaluation_at` must be a future date. Reschedule reason is needed if the current slot has not passed. Uses a 15-minute slot and `ScheduleConflictService`. Resets signatures, results, and snapshot. Syncs the trainee renewal schedule. Notifies the scholar. |
| `grades_requested`, `not_eligible` | `scheduleScholar` (director, creates contract) | `grades_requested`, or delegates to `schedule` | Returns 409 while grades are still requested. |
| `evaluation_scheduled` | `cancelSchedule` (director) | `ready_for_evaluation` | Clears schedule fields. Calls `syncTraineeRenewalSchedule(null)`. No notification. |
| `evaluation_scheduled` | `evaluate` (director, after slot start) | `evaluated`, or `lapsed` if rating is below 75 | Requires a scholar renewal `Evaluation`. Rating below 75 notifies the scholar of lapse and schedules deactivation. A pass notifies the scholar and cancels deactivation. No transaction. |
| `evaluated` | `sign` (scholar owner) | Stays `evaluated` until both parties sign | PNG, JPG, or JPEG signature up to 2 MB. Old file is deleted after save. When both have signed, moves to `pending_cultural_endorsement`. |
| `evaluated` | `directorSign` (director) | Same as above | Requires the scholar signature first. |
| `evaluated` | `decline` (scholar owner) | `lapsed` | Notifies the requester. |
| `pending_ssfgo_approval` | `decline` (SSFGO) | `lapsed` | Notifies the scholar. |
| `pending_cultural_endorsement` | `endorse` (cultural_arts_head) | `pending_ssfgo_approval` | Saves endorser signature. Notifies SSFGO. |
| `pending_ssfgo_approval` | `approve` (SSFGO) | `completed` | Saves approver signature. Notifies scholar. If a `trainee_final` scholarship exists, calls `acceptPromotion` and notifies. No transaction. |
| `completed` | `acknowledge` (scholar) | No change | Sets `acknowledged_at` only. |
| Any | `updateForm` | No change | Edits `form_snapshot` only. |

Other rules:
- `markReadyIfRecorded` (private) promotes `grades_requested` to `ready_for_evaluation` when grades are already recorded. It runs inside `store`, `schedule`, and `loadContract`, which are write paths. `index` is read-only: `withGradeFlags` shows READY in memory through `readyAttributesIfRecorded` and does not save. The hourly command `scholarship:mark-ready-contracts` (`markReadyContracts`) persists READY for contracts whose grades are on file.
- The contract status `not_eligible` (`ScholarshipContract::STATUS_NOT_ELIGIBLE`) had no writer anywhere in the repo. Its guard branches and constant were removed. Renewal-eligibility `not_eligible` (section 4.3) is a separate, live status and is unchanged. Note: rows already holding a contract status of `not_eligible` in an existing database would no longer match the guards. Check for them before deploying.
- Race risk: `sign`, `evaluate`, `endorse`, `approve`, and `decline` check status and then save with no lock or transaction.

### 3.5 Renewal Report

Verified by full read of `ScholarshipRenewalReportController.php` (about 406 lines). Status values are string literals, with no constants on the model.

| From (guard as coded) | Action (method, role) | To | Validation and side effects |
|---|---|---|---|
| (none) | `store` (director, or SSFGO for any talent group) | `submitted` | Requires `semester`, `year`, and `talent_group` (the last is SSFGO only). A duplicate report returns 409. A DB transaction creates the report. A unique-violation race returns 409. Notifies SSFGO and cultural_arts_head. |
| `submitted` | `confirm` (cultural_arts_head) | `confirmed` | No transaction and no lock. Notifies the submitter. |
| `confirmed` | `approve` (SSFGO) | `approved` | Re-checks status under `lockForUpdate` in a transaction. Passed scholars need an evaluation. The linked contract must be `completed`. Failed scholars must still match. Activates passed scholars and schedules deactivation for failed ones. Notifies each scholar after commit. |

### 3.6 Grade Request

Verified by full read of `ScholarshipGradeRequestController.php`. Status values are string literals.

| From (guard as coded) | Action (method, role) | To | Validation and side effects |
|---|---|---|---|
| (none) | `store` (director) | `pending` | Requires `semester`, `year`, and `scholar_ids` (min 1). Uses `firstOrCreate`. Returns 409 if the existing request is `fulfilled`. Syncs scholars without detaching. Notifies SSFGO only when newly created. No transaction. |
| Any except `fulfilled` | `fulfill` (SSFGO) | `fulfilled` | Returns 422 if no scholars, or if any record is missing or waiting. Save runs in a transaction, but there is no lock, so concurrent fulfills can race. Notifies the requester. |


### 3.7 Engagement Lifecycle

Verified by full read of `EngagementController.php` (about 1,400 lines) and `ScheduleConflictService.php`.

- **Trigger:** A director creates a rehearsal, or a cultural_arts_head creates another engagement type. Both require talent groups (except rehearsals).
- **Flow:**
  1. `store` (about line 758) validates the record. A conflict returns 409. Attachments are stored (up to 10 files, 5 MB each). Directors are notified when a cultural_arts_head creates an engagement.
  2. `update` (about line 882) approves or rejects. Approval moves `pending_director_approval` to `scheduled` (director only). It moves `pending_admin_approval` to `scheduled` (cultural_arts_head only). A past date returns 422. A conflict returns 409.
  3. Expiry no longer runs during requests. The hourly command `engagements:expire-pending` calls `expirePastPendingItems`. It rejects past-dated pending engagements with reason "Event date passed before it was decided." It rejects pending excuses that are more than 2 days old and syncs attendance to absent. `index` and `rehearsals` (GET) only present past-dated pending engagements as `rejected` in the response and do not save. `update` still returns 422 for a past date, and `reviewExcuse` still returns 422 once the window closes. Expired excuse rows and their attendance stay pending until the hourly run.
  4. `saveAttendance` records `present` or `absent` for scholars. Directors may only save today's date.
  5. `submitExcuse` (about line 466) creates a `pending` excuse. Only scholars and trainees in the group may submit, and only while the window is open (closed on `session_date + 2 days`). `reviewExcuse` (about line 705) approves or rejects. Approval sets attendance to `excused`. A rejection requires `review_notes`.

**Status enums (verified):**

| Field | Values | Where validated |
|---|---|---|
| `Engagement.status` | `scheduled`, `completed`, `cancelled`, `pending_admin_approval`, `pending_director_approval`, `rejected` | `store` and `update` |
| `Engagement.type` | `performance`, `rehearsal`, `workshop`, `competition` | `store` and `update` |
| `EngagementAttendance.status` | `present`, `absent` (`excused` is written only by excuse review) | `saveAttendance` |
| `EngagementExcuse.status` | `pending` (on submit), `approved`, `rejected` (review or auto-expiry) | `reviewExcuse` |

- Rehearsals can be created only as `scheduled`, `completed`, or `cancelled`.
- Any role with group access can set `pending_*` statuses through `update`, because no role gate applies to those targets.
- Excuse window: submit and review close when `session_date + 2 days <= today`. Auto-reject triggers only when `session_date < today - 2`. Day 2 is therefore closed for review but not yet auto-rejected.

### 3.8 Product Lifecycle (Inventory)

Verified by full read of `ProductController.php` (2,007 lines) and `ProductLifecycleEvent.php`.

Item status (`Product.status`). Validated in `store` (line 61) and `update` (line 315):

| Status | Set by |
|---|---|
| `available` | Default on create, or from a return |
| `assigned` | Assignment, accessory split |
| `borrowed` | Borrow workflow |
| `return_pending` | `requestReturn`, `update` |
| `returned` | `completeReturn` full return |
| `lost` | Validation list only |
| `damaged` | Set in `completeReturn`, or by disposal |

Transitions in the code:

| From (guard as coded) | Action (method, role) | To | Validation and side effects |
|---|---|---|---|
| `available` or `returned` (accessory); unassigned | `assignAccessory` | New row `assigned`. Stock is reduced. | Requires `active` lifecycle. Stock row lock. Creates an `issued` event. |
| Any visible | `update` (assigns `assigned_to`) | `assigned` | Uniform items require `sanitation_status = clean`. Creates an `issued` event. |
| `assigned`, `borrowed` | `requestReturn` (holder only, scholar, trainee, or student) | `return_pending` | Stores `from_status` in a `return_requested` event. Flags pieces. No lock. |
| `return_pending` | `cancelReturn` | From the last `return_requested` event's `from_status`, otherwise `assigned` | Clears return flags. Creates `return_request_cancelled`. |
| `return_pending`, `assigned`, `borrowed` | `completeReturn` (full) | `returned` | Sets `assigned_to = null` and `sanitation_status = needs_cleaning` on uniforms. Sets set status with `syncUniformSetStatus`. Transaction. |
| `assigned` | `completeReturn` (partial, uniform only) | `assigned`, or `return_pending` if flagged pieces remain | Damaged active pieces move to lifecycle `damaged`. Records `partial_returned` with lifecycle values, not product status. |
| `returned` | `updateLifecycle` `mark_clean` | `sanitation_status = clean` | Director or staff. |

Item lifecycle (`Product.lifecycle_status`): `active`, `damaged`, `for_disposal`, `disposed`. The only input list is the action list in `updateLifecycle`.

| Action | Requires | Result | Role |
|---|---|---|---|
| `mark_damaged` | `active`, no assignee | `damaged` | Staff |
| `request_disposal` | `damaged`, `quantity > 0`, no assignee | `for_disposal`, with `disposal_reason` required | Director only |
| `dispose` | `for_disposal`, no assignee, `quantity` 1 to current quantity | Quantity reduced. Lifecycle `disposed` when 0, else stays `for_disposal`. `status` set to `damaged`. | Director only |

Uniform pieces have their own lifecycle through `updateUniformPiece` and `requestPieceReturn`. `moveUniformPiece` swaps a piece between sets.

Known issues found in this read:
- `dispose` and the other return and disposal writes are not in a transaction or under a row lock. Concurrent requests can race.
- `productsByUser` and `assign` are not routed, and `assign` does not write a lifecycle event.
- `assignAccessory` (lines 209 to 296) runs `$stock->replicate()` at line 243. The copy kept `item_no`, which `ProductController::store` always sets (line 133) and the migration makes `unique` (`2026_11_23_000002_add_property_tag_and_item_no_to_products_table.php:14`). **Confirmed by a test:** `ProductLifecycleTest::test_accessory_created_through_store_can_be_assigned_without_unique_item_no_collision` failed with `SQLSTATE[23000]: Integrity constraint violation: UNIQUE constraint failed: products.item_no` at the copy's `save()`. The existing test inserts its source with `item_no` NULL, which does not conflict, so it never reached this path. **Fixed:** the copy now gets `item_no = max + 1` under the stock row lock, inside the same transaction, and `property_tag` is cleared on the copy. The stock row keeps its tag.
- `property_tag` was also copied. It is nullable and unique, so a non-null tag would have hit the same constraint. It is now cleared on the issued copy.
- `moveUniformPiece` only blocks `for_disposal` and `disposed` pieces, even though its docblock says "active piece". It does not check whether the target set is with a scholar.


### 3.9 Password Reset and Account Setup

- **Reset:** `AuthController` (about lines 183 to 295) handles forgot-password and reset-password. Forgot-password uses `Mail::to()->queue(PasswordResetLinkMail)`, which goes to the database queue. It is throttled with `throttle:auth`.
- **Account setup (position turnover):** a new account gets a temporary password and `must_change_password = true`. The user must change it before using other pages (see `EnsureMemberCanAccessApplication`).

### 3.10 Position Turnover

- **Trigger:** An admin reassigns an officer position.
- **Flow:** The turnover runs in a transaction, which writes the tenure history. After commit, `PositionTurnoverMail` is sent synchronously inside a `try/catch` (about `AuthController.php:1390`). A mail failure is logged and does not roll back the turnover.
- **State:** The outgoing holder's tenure is closed. The incoming holder's account is created or reused.

### 3.11 Account Deactivation

- **Trigger:** An admin schedules deactivation for a user (`AccountDeactivationService::schedule`).
- **Flow:** `users.deactivation_due_at` is set to 7 days later (`GRACE_DAYS`). `cancel` clears it. The hourly command `accounts:deactivate-failed` calls `deactivateDue`.
- **Effects:**
  - Scholars: `member_status` becomes `inactive` (graduated scholars are not changed).
  - Trainees: `trainees.current_status` becomes `inactive`.

### 3.12 Notifications

`NotificationService` creates in-app notifications. The notification list is paginated and filtered by visibility (`NotificationVisibilityFilterTest`). Reminder commands in section 5 create notifications and send deduplicated director notices (720-minute dedupe window).

---

## 4. Business Rules, Validations & Constraints

### 4.1 Access Control (RBAC)

| Control | Where | Rule |
|---|---|---|
| Authentication | `auth:sanctum` | Bearer token required. Unauthenticated API calls return JSON 401. |
| Account block | `EnsureMemberCanAccessApplication` | If `MemberAccessPolicy` blocks the account, all tokens are deleted and the response is 401 with code `account_access_disabled`. |
| Forced password change | `EnsureMemberCanAccessApplication` | If `must_change_password` is set, the response is 403 with code `password_change_required`. Allowed routes: `me`, `logout`, and `auth.change-password`. |
| Role | `role:` middleware (`RoleMiddleware`) | Route-level role lists. Routes that accept `student` also accept `trainee` through the alias. |
| Privileged roles | `WorkflowTransitionService` | Users with privileged roles cannot be approved as trainees. |
| Evaluator cross-group director | `User::isDirectorOrEvaluator()`, `User::canManageTalentGroup()`, `ResolvesTalentGroup::directorTalentGroup` | An `evaluator` passes every director check with no group filter. A `director` is limited to its own `talent_group`. Records an evaluator creates are filed under the payload group, never the evaluator's own group. Attendance writes and destructive attendance actions are scoped by group (see 4.12). Evaluators can create only rehearsal engagements (`EngagementController::store`). |
| Scholar contract actions | `ScholarshipContractController` | `sign` and `decline` (scholar) require the contract to be `evaluated`. `decline` by SSFGO requires `pending_ssfgo_approval`. |
| Director scope | `canDirectorManage` in `ScholarshipContractController` | A director can manage contracts only for scholars in their talent group (`scholarIdsInGroup`). |
| Renewal visibility | `canAccessRenewal` in `ScholarshipController` | Access to renewals depends on the actor's role and talent group. |

**Per-route role matrix** (from a full read of `backend/routes/api.php`). All routes sit under `/api/v1`. Every route except the public ones also uses `auth:sanctum` and `member-access`. "Any" means authenticated with no `role:` middleware. The controller may still scope by talent group or ownership. Role strings match the literals in `api.php` and the constants in `Roles.php`. `evaluator` is not listed in `api.php`. `RoleMiddleware` admits `evaluator` on every `role:director` route, so cross-group director access applies to those routes automatically. Scope is described in section 6.

| Area | Endpoint(s) | Allowed roles |
|---|---|---|
| Public | `POST /auth/login`, `forgot-password`, `reset-password` (throttle auth); `POST /applications` (throttle 10/min); `GET /photos/view` (signed) | None |
| Auth and profile | `logout`, `refresh`, `auth/change-password`, `auth/confirm-password`, `GET /me`, `PATCH /me` | Any |
| Auth and profile | `PATCH /me/talent-group` | director |
| Position history | `GET /position-history`, `POST /position-turnover`, `GET /position-turnover/candidates` | director, ssfgo, cultural_arts_head |
| Users | `POST /users`, `GET /users`, `GET /users/{user}` | director, ssfgo, cultural_arts_head |
| Users | `PATCH /users/{user}` | ssfgo, cultural_arts_head (not director) |
| Academic records | `GET /academic-records`; `POST /academic-records/import` | Any; ssfgo |
| Academic terms | `GET /academic-terms/current`; `PUT /academic-terms/current` | Any; ssfgo |
| Dashboard | `GET /dashboard/summary` | director, ssfgo, cultural_arts_head |
| Recruitment | `GET /recruitment/applications`, `/interviews`, `/applications/{id}` | director, ssfgo, cultural_arts_head |
| Recruitment | `schedule-interview`, `reschedule-interview`, `approve`, `reject`; `PATCH /interviews/{id}`, `PATCH /interviews/{id}/attendance` | director |
| Recruitment | `POST /recruitment/applications/{id}/resend-invitation` | director, ssfgo, cultural_arts_head |
| Training | `GET /training/trainees`, `GET /trainees/{id}`, `GET /trainees/{id}/stats` | Any |
| Training | `POST /trainees/sync-scholars`, `PATCH` and `DELETE /trainees/{id}`, `POST /trainees/{id}/promote` | director, ssfgo, cultural_arts_head |
| Training attendance | `GET /attendance`, `GET /attendance/sessions` | Any |
| Training attendance | `POST /attendance/sessions`, `POST /attendance/batch`, `DELETE /attendance/session/{date}`, `DELETE /attendance`, `PATCH /attendance/{id}/toggle-no-practice` | director, ssfgo, cultural_arts_head |
| Training excuses | `GET /excuses`, `GET /excuses/{id}/attachment`; `POST /excuses` | Any |
| Training excuses | `PATCH /excuses/{id}/review` | director |
| Training evaluations | `GET /evaluations`, `GET /evaluations/{id}` | Any |
| Training evaluations | `POST /evaluations`, `PATCH /evaluations/{id}` | director, ssfgo, cultural_arts_head |
| Scholarship promotions | `GET /scholarship/promotions` | director, ssfgo, cultural_arts_head |
| Scholarship promotions | `PATCH /scholarship/promotions/{id}/approve` | ssfgo |
| Scholarship renewals | `GET /scholarship/benefits`, `GET /scholarship/renewals`, renewal document download | Any |
| Grade requests | `GET /scholarship/grade-requests` | director, ssfgo, cultural_arts_head |
| Grade requests | `POST /scholarship/grade-requests` | director |
| Grade requests | `PATCH /scholarship/grade-requests/{id}/fulfill` | ssfgo |
| Renewal reports | `GET /scholarship/renewal-reports` | director, ssfgo, cultural_arts_head |
| Renewal reports | `POST /scholarship/renewal-reports` | director, ssfgo |
| Renewal reports | `PATCH .../confirm`; `PATCH .../approve` | ssfgo, cultural_arts_head |
| Contracts | `GET /scholarship/contracts`; `GET /contracts/{id}/signature` | director, ssfgo, cultural_arts_head, scholar, trainee |
| Contracts | `POST /scholarship/contracts`; `schedule`; `schedule-scholar`; `booked-slots`; `cancel-schedule`; `director-sign`; `evaluate` | director |
| Contracts | `PATCH /contracts/{id}/form` | director, scholar |
| Contracts | `POST /contracts/{id}/sign` | scholar, trainee |
| Contracts | `POST /contracts/{id}/decline` | scholar, trainee, ssfgo |
| Contracts | `PATCH /contracts/{id}/supplied`; `POST /contracts/{id}/approve` | ssfgo |
| Contracts | `POST /contracts/{id}/endorse` | cultural_arts_head |
| Contracts | `POST /contracts/{id}/acknowledge` | scholar |
| Schedule conflicts | `GET /schedule-conflicts` | director, ssfgo, cultural_arts_head |
| Engagements | `GET /engagements/`, `GET /engagements/rehearsals` | Any |
| Engagements | `GET /engagements/attendance`; attachment download | director, ssfgo, cultural_arts_head, scholar, trainee, student |
| Engagements | `GET /engagements/attendance/roster` | director, ssfgo, cultural_arts_head |
| Engagements | `POST /engagements/{id}/attendance`; `GET /excuses/pending`; `GET /excuses/attachments`; `PATCH /excuses/{id}/review` | director |
| Engagements | `POST /engagements/{id}/excuses` | scholar, trainee, student |
| Engagements | Excuse attachment download | scholar, trainee, student, director |
| Engagements | `POST /engagements`, `PATCH /engagements/{id}`, `DELETE /engagements/{id}` | director, cultural_arts_head |
| Locations | `GET /locations/*` (regions, provinces, cities, barangays) | Any |
| Documents | `GET /documents`, `GET /documents/{id}`, download | Any |
| Documents | `POST`, `PATCH`, `DELETE /documents` | director, ssfgo, cultural_arts_head |
| Notifications | All `/notifications` routes | Any |
| Announcements | `GET /announcements` | Any |
| Announcements | `POST`, `PATCH`, `DELETE /announcements` | director, ssfgo, cultural_arts_head |
| Uniform templates | `GET /uniform-templates` | director, ssfgo, cultural_arts_head |
| Uniform templates | `POST /uniform-templates` | director |
| Products | `GET /products`, `GET /products/{id}` | Any |
| Products | `GET /products/returns/pending`, `transfer-slips`, `lifecycle-events`; `POST /products/{id}/lifecycle`; uniform-piece `GET`, update, `move`; `assign-accessory`; `complete-return`; `POST`, `PATCH`, `DELETE /products` | director, ssfgo, cultural_arts_head |
| Products | `POST /products/{id}/request-return` | scholar, trainee, student |
| Products | Uniform `request-return` and `cancel-return`; product `cancel-return` | scholar, trainee, student, director, ssfgo, cultural_arts_head |

Routes with `role:` middleware are checked before the controller runs. Some controllers add their own talent-group or ownership checks, for example recruitment and training.

### 4.2 Account and Member Status

| Subject | Blocked when | Message or code |
|---|---|---|
| User | `users.is_active === false` | Sign-in blocked with the "turned over" message |
| Scholar | `member_status` is `inactive`, `dropped`, or `graduated` | Sign-in blocked (`MemberAccessPolicy`) |
| Trainee or student | Latest `trainees.current_status` is inactive or dropped | Sign-in blocked |
| Evaluation or contract | `accountBlockReason`: `member_status` is `inactive` or `graduated`, or trainee `current_status` is `inactive` | "Inactive or graduated accounts are not eligible for evaluation." |

### 4.3 Grades and Scholarship Eligibility

Source: [ScholarshipRenewalEligibility.php](C:/TTUNC/backend/app/Services/ScholarshipRenewalEligibility.php).

| Rule | Value | Result |
|---|---|---|
| Passing score | `PASSING_SCORE = 75` | Score below 75 gives 0% scholarship. |
| Scholarship percentage | Score 85 or higher: 100%. Score 75 to 84: 50%. Below 75: 0%. | `scholarshipPercentageForScore` |
| Grade scale | 1.0 to 5.0 | Grades or GWA outside the range give `waiting` |
| Failing subject | Any numeric subject grade above 3.0 | `not_eligible` |
| Term GWA | Above 3.0 | `not_eligible` |
| Dropped course | Any grade `D` | `not_eligible` |
| In progress | Any grade `IP` | `waiting` |
| Missing grades | No academic record, or incomplete grade list | `missing` or `waiting` |
| Event attendance | Below 75% (`MINIMUM_ATTENDANCE_PERCENT = 75.0`) | `not_eligible` |
| Attendance not recorded | Zero counted events, or null rate | `waiting` |

Scheduling rules (`schedulingBlockReason`):

- Blocked when there is no record, or the grade status is `missing` or `waiting`.
- Blocked when grades failed and attendance is below 75%.

Evaluation rules (`evaluationBlockReason`):

- Blocked when grades or attendance are not final.
- Blocked when grades and attendance both fail.
- A scholar who fails only one part can still be evaluated.

### 4.3 Renewal Criteria Parity (Frontend vs. Backend)

`src/app/utils/renewalCriteria.ts` has no thresholds. It only builds display rows from the renewal evaluation sections. The thresholds and the pass or fail decision are in the backend.

| Rule | Backend (authoritative) | Frontend | Parity |
|---|---|---|---|
| Passing score | `ScholarshipRenewalEligibility::PASSING_SCORE = 75` | `trainingEvaluation.ts` (`rating >= 75`) and the fallback in `ScholarshipRenewalReportsPanel.tsx:378` | Match |
| Scholarship percentage | Below 75 gives 0, 85 or above gives 100, otherwise 50 | `evaluationScoring.ts:9` `getScholarshipPercentage` | Match |
| Attendance | `ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT = 75.0` (`ScholarshipRenewalAttendance.php:17`) | Display and the `met` flag from the backend. Also a literal 75 in `TraineeProgressDashboard.tsx:476` and `DirectorTrainingTab.tsx:345` (display only) | Match, but the backend `met` flag is the source |
| Grades | Any `D` gives `not_eligible`. Any `IP` gives `waiting`. GWA above 3.0 or any subject above 3.0 gives `not_eligible`. Missing values give `waiting` | No grade rules. Reads `renewal_grade_eligibility.status` from the backend | Backend only |
| Renewal status | `ScholarshipRenewalEligibility::assess` | `ScholarshipRenewalReportsPanel.tsx:357-398` (`getRenewalStatus`) and `ScholarContractDetailDrawer.tsx:66-74`. Both re-derive `eligible`, `conditional`, `not_eligible`, or `pending` from the backend flags | Same rule as the backend, but duplicated. Drift risk |

Mismatches: none found in the thresholds. The risk is that the frontend re-derives the renewal status from the backend's grade and attendance flags. If the backend's combination rules change, the client will not follow. The client's `not_eligible` logic also differs from the backend's `waiting` (an unknown grade is shown as "pending" in the frontend and as `waiting` in the backend).

### 4.4 Trainee Training Rules

| Rule | Value | Source |
|---|---|---|
| Chapters required | 30 chapters, all completed | `assertTraineeReadyForFinalEvaluation` |
| Chapter pass | Each chapter has a passing evaluation | Same |
| Attendance | At least 75%. Excused absences count as one absence per three. | Same |
| Expected sessions on create | 30 | `approveApplicationToTrainee` |
| Final evaluation pass for scholar promotion | Rating at least 75, recommendation `continue`, not a draft | `promoteTraineeToScholar` |

### 4.5 Scheduling and Conflicts

- Slot length is 15 minutes (`ScheduleConflictService::SLOT_MINUTES`).
- Evaluation bookings and engagement recurrence are both checked against conflicts.
- Engagement approvals show conflict results but do not auto-reject. The approver decides.

### 4.6 Academic Terms

- The current academic year defaults to `2025-2026` (`config/semesters.php`).
- Renewal and grade records are tied to a semester and year (`AcademicRecord`).

### 4.7 Inventory and Products

- Status values are constrained by `in:` validation (`ProductController`, about line 61 and line 315).
- An item must be assigned before it can use `assigned`, `borrowed`, or `return_pending` (line 124 and line 401).
- Newly assigned items must use the `assigned` status (line 121).
- Uniform items need `sanitation_status = clean` before they can be assigned (line 428).
- A disposed item requires quantity 0 (line 1029).

### 4.8 Documents and Uploads

- Sensitive files should be stored on the `private` disk. Renewal documents and signatures are downloaded through controller streams (`downloadRenewalDocument`, `signature`).
- Photos are served through signed URLs (`/photos/view` with the `signed` middleware) because `<img>` tags cannot send bearer tokens.
- Some delete paths still remove from both `public` and `private` for legacy files (`AuthController.php` about lines 623 to 635, `EngagementController.php` about lines 534 to 535, `DocumentController.php` about lines 385 to 386).

### 4.9 Validation Summary

Validation is written inline in each controller with `$request->validate` or `Validator::make`. There are no shared Form Request classes that were checked. The roles field uses `Roles::assignableRule()`, which produces an `in:` rule.

### 4.10 Edge Cases and Error Handling

| Situation | Behavior |
|---|---|
| Concurrent approval of the same application | Row locks in `WorkflowTransitionService` prevent double approval. |
| Turnover email fails | Turnover is kept. The error is logged. |
| Contract signed by scholar but not by director | Stays `evaluated`. Endorsement starts only after both sign. |
| Scholar fails grades only | Can still be evaluated. Status is `not_eligible` and the contract can be re-supplied. |
| Scholar fails evaluation | Contract goes to `lapsed`. It can be scheduled again from `lapsed`. |
| Account blocked while logged in | Next request revokes all tokens and returns 401. |
| Contract status conflict | Controller returns an error when the status does not match the required source state (for example `if ($contract->status !== ...)`). |
| Overdue contracts | `markOverdue` flags them. Hourly reminders notify scholars. |

---

### 4.11 Authentication, Sessions & Passwords

Verified by full read of `AuthController.php` (1,507 lines) and `EnsureMemberCanAccessApplication`.

| Rule | Behavior | Location |
|---|---|---|
| Login | Validates `email`, `password` (`required`, `string`), and optional `role`. Invalid credentials return 401. A role mismatch returns 422. A blocked account returns 403 with code `account_access_disabled`. | `AuthController::login` (about lines 512 to 561) |
| Token issue | Sanctum token named `api-token-{id}`. Keeps the 5 newest tokens and deletes the rest. | `login`, lines 543 to 556 |
| Token revocation | `logout` deletes only the current token. `resetPassword` deletes all tokens. `changePassword` deletes all tokens except the current one, so the session making the change stays signed in. `positionTurnover` deletes the outgoing holder's tokens after commit. | `logout` (571), `resetPassword` (256), `changePassword` (revocation at 323 to 328, after the save at 321), `positionTurnover` (1331) |
| Token refresh | Deletes the current token and issues a new one with the same abilities. | `refresh`, lines 667 to 694 |
| Password rules | Login has no complexity rule. `store` uses `min:8` and `max:255` when a password is supplied, otherwise generates a 12-character one. `resetPassword` and `changePassword` require `min:8` and `confirmed`. No complexity rules were found. | `store` (44), `resetPassword` (233), `changePassword` (296) |
| Password reuse | `changePassword` rejects a new password equal to the current one. | Lines 312 to 317 |
| Change vs reset | `changePassword` verifies the current password, rotates `remember_token`, and revokes every other token. `resetPassword` revokes all tokens. | `changePassword` 296 to 334, `resetPassword` 256 |
| Forced change | `must_change_password` is set for new turnover accounts. `changePassword` clears it. It is not set by `store` or `resetPassword`. | Turnover at 1282, cleared at 320 |
| Reset link | Expires after 60 minutes. Forgot-password returns a generic 200 to prevent account enumeration. Production requires `FRONTEND_URL`. | `config/auth.php:99`, `AuthController` lines 183 to 199 |
| Throttling | Route `throttle:auth` on login, forgot, and reset. Rate limiter: 30/min per IP, and 5/min per IP plus email plus path. | `routes/api.php:29-31`, `AppServiceProvider.php:26-38` |
| Account setup email | Sent synchronously with `Mail::raw` on user creation. | `store`, line 171 |

### 4.12 Training & Attendance Rules

Verified by full read of `TrainingController.php` and `WorkflowTransitionService` (promotion and final-evaluation gates).

| Rule | Value | Location |
|---|---|---|
| Max evaluation attempts | 3 (`MAX_EVALUATION_ATTEMPTS`), and 3 for scholar renewal | `TrainingController.php:38-39` |
| Passing score | 75 (`PASSING_SCORE_PERCENT`) | Line 40 |
| Training chapters | 30 expected (`MAX_TRAINING_CHAPTERS`) | Line 41 |
| Section sizes | 5, 7, and 5 items. Each item scores 1 to 4 (`MAX_INDICATOR_POINTS`). | Lines 42 to 48 |
| Weights | 25, 60, and 15 percent | Lines 45 to 47 |
| Final recommendation | `continue` and `probation` need a score of at least `PASSING_SCORE_PERCENT` (75). `waitlisted` is `WAITLIST_SCORE_PERCENT` (60) up to 74. `discontinue` is below 60. | `assertTraineeFinalRecommendationMatchesScore`, 1258 to 1266 (`TrainingController.php:40-41`) |
| Chapter pass | A newly completed chapter needs a non-draft chapter evaluation scoring at least 75 | `assertNewChaptersHavePassingEvaluations`, 1699 to 1728 |
| Attendance rate | attended / (attended + absent + excused / 3) | `traineeStats`, 511 to 535 |
| Attendance statuses | `present`, `absent`, `excused`. Batch accepts `present`, `absent`, `unmarked`. `excused` is set only by excuse approval. | `AttendanceRecord.php:16`, batch around 698, review at 1631 |
| Excuse statuses | `pending` on submit. `approved` or `rejected` on review. | `submitAttendanceExcuse` 1555, `reviewAttendanceExcuse` around 1600 |
| Excuse window | Submit allowed until `session + 2 days`. Review uses a date comparison, and the boundary is not verified. | Lines 1518 to 1520 |
| Evaluation status | `draft` or `submitted` (default `submitted`) | Around 989 and 1173 |
| Evaluation types | `chapter`, `trainee_final`, `scholar_renewal` | Around 974 |
| Trainee status values | `active`, `inactive`, `completed`, `dropped` (`current_status`). Scholar `member_status`: `active`, `inactive`, `graduated`. | Lines 221 to 223 |

Final-evaluation gate (`WorkflowTransitionService::assertTraineeReadyForFinalEvaluation`): all 30 chapters completed, a passing chapter evaluation for each, and attendance at least 75%.

Threshold constants: the passing score comes from `ScholarshipRenewalEligibility::PASSING_SCORE` (75), which `TrainingController`, `ScholarshipRenewalReportController`, and the trainee promotion gates in `WorkflowTransitionService` all reference. The attendance minimum comes from `ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT`. The waitlist cutoff (60) is `TrainingController::WAITLIST_SCORE_PERCENT`. `guardScholarRenewalEvaluation` (line 1379) uses the shared constant. The literal-threshold issue is resolved.

Evaluator attendance scoping (Batch 5, `TrainingController`: `attendanceWriteGroup`, `attendanceScopeGroup`, `evaluatorAttendanceGroup`):
- `POST /attendance/sessions` and `POST /attendance/batch` by an evaluator need a `talent_group` that matches an existing `talent_groups` slug. Otherwise they return 422 and nothing is saved, so no rows are written under `'*'`. In the batch, every trainee must also belong to that group (`user.talent_group`), or the whole transaction returns 422 and rolls back.
- A director keeps defaulting to its own `talent_group`. SSFGO and Cultural Arts heads keep `'*'`.
- `DELETE /attendance/session/{date}` and `DELETE /attendance` by an evaluator need a valid `talent_group` (422 if missing). The delete and clear then touch only that group's records and session.
- `talent_groups` still returns every row (there is no active flag). `recordPositionChange` still excludes evaluators.
- Frontend: the "Manage Training Dates" dialog in `DirectorDashboardEnhanced.tsx` shows a talent group picker to evaluators, defaulting to their first group. Every attendance save, batch upsert, clear, and per-date removal sends the selected group. Those actions stay disabled until a group is chosen. Directors send no group and are unchanged. The date list is filtered by the selected group. `GET /training/attendance/sessions` accepts an optional `talent_group` for evaluators, and the dialog reloads when the picker changes. Directors ignore the parameter. An evaluator with no group sees an empty list. An evaluator who sends no `talent_group` still gets every group's dates. Removing a date that belongs to another group deletes nothing, and the dialog shows an error and refreshes.

Remaining known issues in this read: creating a draft evaluation still notifies. `WorkflowTransitionService::promoteTraineeToScholar` and `activateTraineeAsScholar` set trainee status with `forceFill` and skip the normalization used by `updateTrainee`.

---

## 5. Scheduled Jobs, Integrations & Side Effects

### 5.1 Scheduled Commands

Defined in [console.php](C:/TTUNC/backend/routes/console.php). They require `php artisan schedule:run` to be run every minute by the system cron. This was not verified in the repository.

| Command | Schedule | Effect |
|---|---|---|
| `scholarship:remind-unsigned-contracts` | Hourly | Reminds scholars whose contract has been `evaluated` for more than 12 hours without signing |
| `scholarship:remind-renewal-requirements` | Hourly | Reminds scholars whose renewal evaluation is within 24 hours and who have no renewal record created before that time. Also notifies directors. Deduped over 720 minutes. |
| `accounts:deactivate-failed` | Hourly | Applies deactivation for accounts past `deactivation_due_at` |
| `engagements:expire-pending` | Hourly | Rejects past-dated pending engagement requests and pending excuses older than 2 days, with notifications. Replaces the former writes on `GET /engagements` and `GET /engagements/rehearsals`. |
| `scholarship:mark-ready-contracts` | Hourly | Saves `ready_for_evaluation` on scholarship contracts in `grades_requested` whose grades are already recorded (`ScholarshipContractController::markReadyContracts`). Replaces the write that `GET /scholarship/contracts` used to make. |
| `users:backfill-talent-groups` | Manual, one-time (not scheduled) | Persists resolved `users.talent_group` for users whose value is null (`UserTalentGroupResolver::backfill`). Replaces the write that `GET /users` used to make. |
| `private-files:secure` | Manual | Moves sensitive files from `public` to `private` disk and verifies SHA-256 |

### 5.2 Background Work and Queues

- The default queue connection is `database`. The `jobs` table holds queued work.
- Only the password-reset mail is queued (`Mail::to()->queue(PasswordResetLinkMail)`).
- No application classes implementing `ShouldQueue` were found. No custom jobs were found.
- Other mail is sent synchronously: position turnover (in `try/catch`), recruitment mail (`Mail::raw`, about `RecruitmentController.php:1105`), and account setup (`AuthController.php:171`).
- Outbound mail only leaves the server when `MAIL_MAILER` is set to a real provider. The default `log` writes emails to the log file.

### 5.3 External Integrations

| Integration | Direction | Purpose | Notes |
|---|---|---|---|
| PSGC API | Outbound (HTTP GET) | Province, city, and barangay lists | `Http::timeout(20)` in `LocationController` |
| Mail providers (Postmark, Resend, AWS SES) | Outbound | Transactional email | Selected by `MAIL_MAILER` |
| Slack | Outbound | Log channel | Config only |
| Papertrail | Outbound | Log channel | Config only |
| Redis, Memcached | Optional | Cache and queue backends | Config only |

No inbound webhooks, payment gateways, or external identity providers were found.

### 5.4 Side Effects Summary

| Action | Side effects |
|---|---|
| Application approved | User created or reused, role set to `trainee`, trainee record created |
| Trainee promoted | Scholarship (`pending`) and contract (`evaluated`) created. Notification sent. |
| Contract signed by both | Status moves to `pending_cultural_endorsement` |
| Contract approved | Status `completed`. Scholar notified. |
| Contract lapsed | Scholar notified (`notifyScholarLapsed`) |
| Grade request created | SSFGO notified (`notifyGradesRequested`) |
| Position turnover | Tenure history written. Email sent after commit. |
| Account deactivation scheduled | `deactivation_due_at` set. Cancelled on `cancel`. |
| Product returned | Lifecycle event recorded. Uniform items need cleaning. |

---

## 6. Codebase Observations / Technical Debt

- **Large files.** Exact line counts: `DirectorDashboardEnhanced.tsx` 6,416; `ProductController.php` 2,007; `RecruitmentController.php` 1,373; `EngagementController.php` 1,403; `TrainingController.php` 1,748; `AuthController.php` 1,507; `ScholarshipContractController.php` 975; `WorkflowTransitionService.php` 362. These are hard to review and test. Splitting them by feature is recommended.
- **Legacy `student` role.** `student` is still accepted in many middleware lists and frontend branches. The routing in `App.tsx` decides between trainee and student views using `applicationStatus`, `talentGroup`, and `trainingStatus`. This makes the role check depend on several fields.
- **Legacy application statuses.** `scheduled` is accepted alongside `interview_scheduled`. Trainee role values `applicant` and `student` are accepted as legacy inputs.
- **`evaluator` role reference (now a live role).** `WorkflowTransitionService::resolveRoleForTraineeTransition` rejects `evaluator` with the privileged-account message, the same as `director`. The role is active across the backend and frontend (see section 6, Batch 4 item). The `evaluator_id` columns in the tests and migrations, and the `evaluator` fields in the frontend, are different concepts (the evaluation's evaluator).
- **ENUM cleanup.** The stored `users.role` ENUM still allows `evaluator`, `admin`, and `applicant`. `2026_11_25_000001_remove_registrar_from_users_role_enum.php` only rewrites the column on MySQL and keeps those values. A cleanup migration is needed on MySQL to remove them. It must first move any existing rows with those values, for example to `trainee` or `student`, and revoke their tokens, as the registrar migration does. SQLite does not enforce ENUMs. No cleanup migration has been written. That is a schema decision for the team.
- **Other stale ENUM values.** The final MySQL ENUM also keeps `admin` and `applicant`, which `Roles.php` does not define (see ENUM cleanup above). Only `student` is accepted as a legacy member role.
- **Frontend API coupling.** The frontend calls the API directly from client files. `src/api/applicationClient.ts` covers the recruitment endpoints (`applications`, `recruitment/applications/{id}`, `schedule-interview`, `approve`, `reject`). `src/api/trainingClient.ts` covers trainees, attendance, attendance sessions, batch attendance, evaluations, and promotion. `src/app/services/authService.ts` covers logout, confirm-password, and change-password. `engagementService.ts` covers engagement attendance and delete. These client paths must be kept in sync with `api.php` by hand, since there is no generated client.
- **Mixed role enforcement.** Each controller applies its own role checks. For example, excuse review is described as director-only, but `authorizeTrainee(write=true)` also admits SSFGO and cultural_arts_head. Route-level `role:` middleware and in-controller checks should be reviewed together.
- **Engagement status gaps.** Any group-scoped user can set `pending_*` statuses through `EngagementController::update`. `ScheduleConflictService::engagementConflict` only excludes `cancelled`, so rejected and pending engagements still block slots.
- **GET requests with writes.** `TrainingController::indexTrainees` does not write; an earlier version of this report was wrong to say so. `GET /users` (`AuthController::index`) no longer writes. It resolves the talent group in memory through `UserTalentGroupResolver::resolve`. The one-time persistence for legacy users moved to the `users:backfill-talent-groups` command (not scheduled, run once per environment). Until that command runs, legacy users with no stored `users.talent_group` will not match director `forTalentGroup` filters, because those filters read the stored column. The scholarship contract case is fixed: `GET /scholarship/contracts` only shows READY in memory, and the hourly `scholarship:mark-ready-contracts` command persists it. The engagement case is also fixed: `GET /engagements` and `GET /engagements/rehearsals` no longer write, and an hourly command performs the expiry (see 3.7).
- **Dead FormRequests (removed).** `ApproveApplicationRequest` and `RejectApplicationRequest` had zero references and were deleted. `RecruitmentController` keeps its inline rules, so no behavior changed.
- **Locked transitions.** `ScholarshipContractController::approve` locks the contract row (`lockForUpdate`) and re-checks PENDING_APPROVAL. A conflict returns 409. `WorkflowTransitionService::acceptPromotion` locks the scholarship row and throws if it is already approved, and `ScholarshipController::approvePromotion` returns 409 for that. Renewal `approve` already used `lockForUpdate`. Other status transitions in the product and grade request controllers still check status and then save without a lock or transaction.
- **Unverified items.** None remain open in this report. The `WorkflowTransitionService` acceptance path is verified (see 3.3). The second acceptance path in `ScholarshipContractController::approve` is traced (see 3.3). The `evaluator` role is implemented as a live role (see the Batch 4 item above).
- **Assigned accessory uniqueness (fixed).** `assignAccessory` copied `item_no` with `replicate()`, which broke the unique index for store-created accessories. A feature test confirmed it, and the fix assigns a new `item_no` and clears `property_tag` on the copy, inside the same transaction (see 3.8).
- **Duplicate `$fillable` entry.** `Product.php` lists `property_tag` twice (lines 32 and 33).
- **Renewal status re-derived in the frontend.** `ScholarshipRenewalReportsPanel.tsx` (`getRenewalStatus`, lines 357 to 398) and `ScholarContractDetailDrawer.tsx` (lines 66 to 74) recompute renewal status from the backend grade and attendance flags. The thresholds match today, but the rule is duplicated. Move the status into the backend response.
- **Test coverage.** The test folder has 15 feature test files covering scholarship contracts, product lifecycle, engagements, notifications, training progress, and account setup. The unit suite has only the example test. The last run passed 282 tests with 1608 assertions.
- **Stale comments.** `WorkflowTransitionService` has comments describing the trainee staying a trainee until an admin accepts. That may not match current behavior. Verify before editing.
- **Duplicate docblocks.** `ScholarshipRenewalEligibility::schedulingBlockReason` has two stacked docblocks. The first describes the pending-scholar rule and is misplaced.
- **Duplicated grade logic.** Grade checks are repeated across `assess`, `schedulingBlockReason`, and `evaluationBlockReason`. A single helper would reduce drift.
- **Mixed file storage.** Both `public` and `private` disks are still used for sensitive files, and some delete paths clean both for compatibility. Migrate old files with `private-files:secure` and then remove the dual-disk deletes.
- **Duplicate migration timestamps.** `2026_10_09_000004_*`, `2026_11_25_000001_*`, and `2026_11_12_000001_*` each have two files with the same prefix. Laravel orders them by file name, so this is fragile.
- **Committed `bootstrap/cache/*.php`.** Cache files should not be in version control.
- **Mail default.** `MAIL_MAILER=log` means emails are not delivered unless configured. The turnover email feature depends on this setting.
- **Synchronous mail.** Most mail is sent inline. Only password reset is queued. A slow provider would delay requests.
- **No `ShouldQueue` jobs.** The `queue:listen` script in the dev flow has nothing to process except password reset mail.
- **Schema drift risk.** `cleaned_schema.sql` was not compared to the migrations.
- **Verification gaps.** None open in this report. The second `acceptPromotion` path is traced (see 3.3).
- **Evaluator cross-group director (implemented, Batches 4 and 5).** Rule: an `evaluator` has director permissions across all talent groups. A regular `director` stays limited to their own `talent_group`. Central helpers: `Roles::EVALUATOR`, `Roles::DIRECTOR_LEVEL`, `User::isEvaluator()`, `User::isDirectorOrEvaluator()`, and `User::canManageTalentGroup()`. `ResolvesTalentGroup::directorTalentGroup` returns `null` for an evaluator (no group filter) and still aborts 403 for a director with no group. `RoleMiddleware` admits evaluators on every `role:director` route. `NotificationService` expands `director` to `evaluator` and dedupes recipients. Batch 5 migrated the inline checks in `TrainingController`, `EngagementController`, `ProductController`, `UniformTemplateController`, `PhotoController`, `AcademicRecordController`, `DocumentController`, `RecruitmentController`, `ScholarshipController`, `ScholarshipRenewalReportController`, `ScholarshipGradeRequestController`, `ScholarshipContractController`, and `AuthController`. `AnnouncementController` needed no change: it only restricts `role === 'director'`, so evaluators already see every announcement and file new ones under the payload group. Left unchanged on purpose: `position === 'director'` (`AuthController.php`), `evaluator_id` / `evaluator()` relations, self-approval guards, and `['director']` notification recipient lists (covered by `NotificationService`). `Roles::assignableRule()` includes `evaluator`. `AuthController::switchTalentGroup` and `assignedTalentGroups` are evaluator-aware. The frontend adds `evaluator` to `OFFICIAL_ROLES` and `isDirectorLikeRole()`, and `App.tsx` routes evaluators to the director dashboard.
  - Attendance (Batch 5): evaluators must name a valid `talent_group` for session creation, batch upserts, session delete, and clear (422 otherwise). See 4.12. Records are never stored under `'*'` by an evaluator.
  - Decisions confirmed: the evaluator batch-membership rule (every trainee must belong to the named group, else 422). Same-day attendance edit limits now apply to evaluators as well. The evaluator group picker is built in `DirectorDashboardEnhanced.tsx` (see 4.12), so evaluator attendance no longer sends unscoped calls.
  - Open: `talent_groups` has no active flag, so "all active talent groups" currently means every row.
  - Test coverage (Batch 5): Training and Announcement (`WorkflowEnforcementTest`), Engagement (`EngagementSchedulingTest`, rehearsal creation and approval across groups), and Product (`ProductLifecycleTest`, files under the payload group, directors see only their own). Scholarship cross-group coverage already exists from Batch 4 (`ScholarshipContractWorkflowTest`, around lines 1277 to 1345). Attendance scoping tests are in `WorkflowEnforcementTest`.

---

## Scope and Verification Notes

**Fully read (direct source reads of the full methods and related models or services):**
- `ScholarshipContractController`, `ScholarshipRenewalReportController`, `ScholarshipGradeRequestController`, and `ScholarshipContract`. Used for sections 3.4 to 3.6.
- `ProductController`, and the product lifecycle event model. Used for section 3.8. The `assignAccessory` and migration check is in 3.8 and section 6.
- `RecruitmentController`, `EngagementController`, and `ScheduleConflictService`. Used for sections 3.1, 3.7, and the application and engagement enums.
- `TrainingController`, `AuthController`, and the training models they reference. Used for sections 4.11 and 4.12.
- `WorkflowTransitionService` promotion, final-evaluation gate, and acceptance methods (`promoteTraineeToScholar`, `assertTraineeReadyForFinalEvaluation`, `acceptPromotion`, `activateTraineeAsScholar`). Used for sections 3.2 and 3.3.
- `ScholarshipController::indexPromotions` and `approvePromotion`. Used for section 3.3.
- `routes/api.php` (full file). Used for the per-route role matrix in 4.1.
- `bootstrap/app.php`, `routes/console.php`, `Support/Roles.php`, the account and access middleware and services, `ScholarshipRenewalEligibility`, and `App.tsx` (routing). These were read directly in the first pass.
- `src/app/utils/renewalCriteria.ts`, `evaluationScoring.ts`, and the renewal panel and drawers. Used for the parity check in 4.3.
- The `evaluator` role search covers all migrations, seeders, `WorkflowTransitionService`, and `src/`. The final role ENUM migration was read in full.

**Partly read or not traced:**
- None for the items in this report. The second `acceptPromotion` path (`ScholarshipContractController::approve`) is now traced.
- `ScheduleConflictService`: read in full by agent, but line numbers marked with `~` in agent output were not confirmed.
- Section 2.1 controller line numbers for `ScholarshipController`, `DocumentController`, the notification controller, and the other controllers not listed above were not re-read.

**Verified in this pass:**
- Test suite (latest): `php artisan test` in `backend/` gave 281 passed, 1599 assertions, exit code 0, after Batch 5. Batch 5 adds the evaluator attendance 422 and single-group delete/clear tests, plus Engagement and Product multi-group tests. Frontend `npm run typecheck` passes. The earlier run gave 275 passed, 1567 assertions. Batch 3 accounts for 266 of them: the 264 from Batch 2 plus two Batch 3 tests. Batch 4 adds four evaluator tests in `ScholarshipContractWorkflowTest`. Batch 5 adds five tests in `WorkflowEnforcementTest`: an evaluator with no group sees trainees from every group, a director's trainee list stays in its own group, a director with no group is still forbidden from training, an evaluator's announcement is filed under the payload group, and a director's announcement is stamped with its own group. Frontend `npm run typecheck` passes. Batch 3 tests: `test_listing_users_shows_resolved_talent_group_without_writing_to_the_database` (captures INSERT, UPDATE, and DELETE during `GET /users`) and `test_backfill_command_persists_resolved_talent_group_for_legacy_users`.
- Renewal parity: thresholds match (75 passing, 85 for 100%, 75% attendance). The renewal status is re-derived in the frontend (drift risk, see section 6).
- `assignAccessory` and `replicate()`: confirmed by a failing test with a store-created source (`UNIQUE constraint failed: products.item_no`), then fixed. The new test passes.

**Open decisions and checks:**
- Whether to write the MySQL ENUM cleanup migration for `evaluator`, `admin`, and `applicant` (see section 6). This is a schema decision and has not been made.
- Evaluator cross-group director access is implemented across Batches 4 and 5 (see section 6). The evaluator attendance group picker is built, and the date list is filtered by the selected group (see 4.12).
- Deployment checklist: verify on the staging and production hosts (crontabs live outside this repo) that this line runs: `* * * * * cd /path-to-project && php artisan schedule:run >> /dev/null 2>&1`.
- Run `php artisan users:backfill-talent-groups` once per environment before relying on director group lists for legacy users.

---

# Appendix A: Revision-Cycle Impact Report

Update (attendance filter): the current backend suite is 282 tests (1608 assertions). Update (Batch 5): the backend suite was 281 tests (1599 assertions), and evaluator cross-group director access is implemented (see sections 4.1, 4.12, and 6). The rest of this appendix describes the earlier branch and was not updated item by item. The content below is the previous report for branch `cleanup/unused-code`. It covers the revisions committed from the User Management and Position Turnover work through the grading-copy and requirements cleanup. Its section numbers (1 to 3 and below) belong to this appendix. Its test and commit claims were not re-run for this report.

Prepared for the capstone panel defense. Covers the revisions committed on branch `cleanup/unused-code`, from the User Management and Position Turnover work through the grading-copy and requirements cleanup.

## 1. Executive Summary

TalentTrackUNC is the talent-group management system for the University of Nueva Caceres Cultural & Performing Arts program. It covers the Band, Glee Club, Dance, and Majorette groups, with scholarship tracking, engagements, attendance, and evaluations.

This revision cycle fixed workflow gaps that affected who can act on a record, how records are kept, and how officers are onboarded:

- **Officer lifecycle:** position turnovers now keep a tenure history and send onboarding emails. Email failures do not roll back the turnover.
- **Approvals:** engagement approvals show schedule conflicts, and approving no longer drops the other talent groups on a multi-group event.
- **Roles:** the legacy `registrar` role was removed. The five official roles are defined in one backend constant and one frontend module.
- **Grading:** scholarship eligibility uses the 1.0–5.0 scale consistently. Applicant requirements no longer include grade rules; only scholars face the GWA retention rule.

**Verification status**

| Check | Result |
|---|---|
| Backend tests (`php artisan test`) | 224 passed, 1268 assertions at the time of the original revision. Re-run for this report: 264 passed, 1533 assertions (exit code 0). |
| Frontend typecheck (`npm run typecheck`) | Clean |
| Browser checks | Requirements page at 1440px and 375px; engagement availability line with a temporary Director account (deleted afterward) |

Commits in scope: `566b25f`, `596d14f`, `53abd75`, `5ed1758`, `5810401`, `70d5c6c`.

## 2. Summary Table: Before vs. After & Process Impact

| Module | Previous Behavior (Before) | Implemented Fix (After) | Key Files / Commits | Impact on Current University Process |
|---|---|---|---|---|
| **User Management & Post-Nominal Suffixes** | Officer accounts could not be changed cleanly when a holder changed. The same Director had to use separate emails for each talent group. Officer names had no credentials suffix. | Shared login across talent groups for the same Director. Optional `suffix` (e.g., `LPT`, `MAEd`, `PhD`) for `ssfgo`, `cultural_arts_head`, and `director`. Suffix is kept only for those roles and is shown after the name in displays. | `566b25f`; `backend/app/Http/Controllers/Api/` (profile, user create/update); `src/app/components/Settings.tsx` | Officers can be identified with credentials on official records. One Director account covers multiple groups. |
| **Position Turnover & Automated Onboarding Notifications** | Turnovers changed the holder with no history of the prior tenure. No notice went to new or existing officers. | Each turnover is logged to a tenure history table. The turnover runs in a transaction. After commit, the new holder gets an email: a new account gets its role, login email, and temporary password with a forced password change; an existing user gets a role notice with no password. Mail is sent inside `try/catch`, so a mail failure is logged and does not roll back the turnover. Delivery is synchronous, so no queue worker is required for demos. | `566b25f`; `backend/app/Http/Controllers/Api/` (`POST /api/v1/position-turnover`); `Mail::fake()` tests | The outgoing officer's tenure is kept for records. Incoming officers get access instructions immediately. An unreachable mail server does not block the turnover. |
| **Engagement Approval Workflow & Conflict Detection** | Approvers had no schedule conflict info next to Accept/Reject. Approving overwrote `talent_groups` with only the approving Director's group. | Band Head is the Band talent group's Director, with no separate role. `ScheduleConflictService` results display as a green/red availability line next to Accept/Reject in the Director and Admin views. Approval keeps all listed groups. Single approval still completes the event, and a rejection still applies. | `596d14f`; `DirectorEngagementRehearsalView.tsx`, `DirectorDashboardEnhanced.tsx`, `AdminDashboard.tsx`; `ScheduleConflictService` | The approver sees conflicts before deciding, so double-booked dates are caught at the approval step. Multi-group events keep every participating group. |
| **Role Standardization (Removal of Legacy `registrar`)** | `registrar` was a separate role with its own grade and records access, duplicating SSFGO duties. Role strings were hardcoded across the backend and frontend. | Migration removes `registrar` from the role enum and handles any existing rows safely. Grade import, term management, and grade request fulfillment belong to `ssfgo` and `cultural_arts_head`. The five official roles (`ssfgo`, `cultural_arts_head`, `director`, `scholar`, `trainee`) are defined in `backend/app/Support/Roles.php` and the frontend `roles.ts`. The `student` value is kept as a legacy alias for `trainee`. | `53abd75`; `backend/app/Support/Roles.php`; registrar migration; `AuthController.php`; `routes/api.php`; `App.tsx` | One fewer role to manage. Grade handling stays with SSFGO, who already run the scholarship office. Role changes are made in one place. |
| **1.0–5.0 Grading Scale, Performance Status & Applicant vs. Scholar Requirements** | The Requirements page showed an applicant GPA ≥ 2.0 rule, which does not apply to auditioners. Some copy still said "Registrar". A duplicate, unreachable branch sat in the renewal status logic. | Applicants: enrolled at UNC and pass the audition/screening, with no grade or GWA requirement. Scholars: term GWA of 3.00 or better on the 1.0–5.0 scale (3.0 is the passing cutoff), at least 75% attendance, and passing evaluations. The "Registrar" copy is replaced with SSFGO or official wording. The duplicate branch is removed. | `5ed1758`, `5810401`, `70d5c6c`; `RequirementsPage.tsx`; `ScholarshipRenewalEligibility.php`; `ScholarshipRenewalReportsPanel.tsx`; `DocumentsDashboardTabs.tsx`; `ScholarshipDashboard.tsx` | Applicants are not screened out by a grade rule that does not apply to them. Retention rules are stated in the requirements text and enforced in renewal eligibility. |

## 3. Detailed Workflow & Process Impact Breakdown

### 3.1 User Management & Post-Nominal Suffixes

**What changed in the system**
- A Director holds one login, and that login reaches each talent group the Director manages. The previous setup required a separate email per group.
- The `users` table gained a nullable `suffix` column. The field is accepted on profile update, admin user update, user creation, and turnover-created users.
- Suffixes are stored only for `ssfgo`, `cultural_arts_head`, and `director`. Other roles drop the value silently, so the UI does not need a validation error.
- `Settings.tsx` shows a "Post-Nominal / Suffix" input for those three roles. The turnover dialog shows the same field when "Create a new user" is chosen.

**How the UNC workflow operates now**
- A Director who manages Dance and Majorettes signs in once and switches groups.
- The SSFGO office can correct a typo in a Director's or Cultural Arts Head's post-nominal from the admin user edit screen.
- Displays and exports that show officer names append the suffix, for example `Carl Ariel Fausto, LPT`.

### 3.2 Position Turnover & Automated Onboarding Notifications

**What changed in the system**
- `POST /api/v1/position-turnover` runs the turnover in a database transaction. The tenure history row is written in the same transaction.
- After commit, the endpoint sends one email to the incoming holder:
  - **New user:** role, talent group (for Directors), login email, temporary password, and a notice that the password must be changed on first sign-in. The account is active immediately, with no verification link.
  - **Existing user:** role and talent-group assignment notice, with no password.
- Delivery uses the same mail setup as trainee acceptance emails. The `Mail::to(...)` call sits inside `try/catch`. A failure is logged and the turnover stays committed.
- Delivery is synchronous, after commit, so demos do not depend on a queue worker.

**How the UNC workflow operates now**
- When a position changes hands (for example, a new Band Master), the outgoing holder's tenure is preserved for records.
- The incoming officer receives access details immediately. A mail outage does not block the official change, but the failure is logged so an administrator can resend.

### 3.3 Engagement Approval Workflow & Conflict Detection

**What changed in the system**
- Band Head authority is held by the Director of the Band talent group. No `band_head` role was added.
- When an engagement includes one or more talent groups, each group's Director checks availability through `ScheduleConflictService` and approves or rejects for their group.
- The Director and Admin views show a green or red availability line next to Accept/Reject, so the conflict status is visible before the decision.
- Approval no longer overwrites `talent_groups`. A Dance and Band event still lists both groups after approval.
- Single-approval completion is kept. Once any listed group's Director approves with no conflicts, the event is scheduled. A rejection by any Director still rejects the request.
- A stale Approval Queue was reproduced and checked in the browser. The item leaves the queue after the refetch, so no code change was needed.

**How the UNC workflow operates now**
- A trainee or staff member submits an engagement request that lists the groups involved.
- Each involved Director sees the conflict status for the date and decides. The decision is visible at a glance, and the multi-group record stays intact.

### 3.4 Role Standardization (Removal of Legacy `registrar`)

**What changed in the system**
- A migration removes `registrar` from the `users.role` enum. Any existing `registrar` rows are handled safely.
- `AuthController.php`, `routes/api.php`, `AcademicRecordController.php`, `ScholarshipGradeRequestController.php`, `App.tsx`, and `ScholarshipRenewalReportsPanel.tsx` no longer reference `registrar`.
- Grade import, term management, and grade request fulfillment belong to `ssfgo`, with `cultural_arts_head` where already supported.
- Role definitions are centralized in `backend/app/Support/Roles.php` (backend) and the frontend `roles.ts`.
- `student` is kept as a legacy alias for `trainee` and was left untouched.

**How the UNC workflow operates now**
- SSFGO imports grades, manages terms, and fulfills grade requests. This matches how the scholarship office already works, so no separate Registrar login is needed.
- Account administration uses the five roles, which map directly to the program's staff structure.

### 3.5 1.0–5.0 Grading Scale, Performance Status & Applicant vs. Scholar Requirements

**What changed in the system**
- The grading scale is 1.0–5.0 throughout. Lower is better, 1.0 is highest, and 3.0 is the passing cutoff. No input accepts 0–100 grades.
- Eligibility messages are generated by `ScholarshipRenewalEligibility.php`, which is the service `AcademicRecordController.php` uses. The messages now refer to official grades and SSFGO, not the Registrar.
- The duplicate branch in `ScholarshipRenewalReportsPanel.tsx` was removed.
- `RequirementsPage.tsx` shows applicant and scholar requirements as separate statements.

**How the UNC workflow operates now**
- **Applicants** must be currently enrolled at UNC and pass the audition or screening. They have no grade or GWA requirement.
- **Scholars** keep their scholarship only if they maintain a term GWA of 3.00 or better, have at least 75% event attendance, and pass evaluations. These rules are applied during renewal.
- Official grades arrive through SSFGO or admin import, and are labeled as such.

## 4. Verification & Quality Assurance Summary

**Automated tests**
- Backend: `php artisan test` passed with 224 tests and 1268 assertions after the role cleanup and the grading-copy changes.
- Mail behavior for turnovers is covered by `Mail::fake()` tests for both new-user and existing-user cases.
- Multi-group approval is covered by a test confirming Dance and Band both survive approval.
- Suffix behavior is covered by backend tests confirming the value is saved for officer roles and dropped for others.

**Static checks**
- `npm run typecheck` is clean after each commit in this cycle, including `70d5c6c`.

**Browser checks**
- Requirements page (`RequirementsPage.tsx`) rendered at 1440px desktop and 375px mobile. The eligibility banner, the applicant line, and the scholar retention line display without overflow.
- Engagement availability line was verified in the browser with a temporary Director account. The account and its tokens were deleted afterward.
- Portal Login was checked at narrow widths so it remains reachable on small screens.

**Known open items**
- Some unrelated working-tree changes in other files were not part of these commits and remain uncommitted.
- The grading and Performance Status module was reviewed read-only. No percentage-based grade inputs were found.
