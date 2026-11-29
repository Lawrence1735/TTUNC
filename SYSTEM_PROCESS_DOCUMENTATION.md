# TalentTrackUNC: System Processes, Workflows & Business Rules

This document describes how TalentTrackUNC works today. Every rule is taken from the code. File references point to the backend and frontend source so the panel can check each statement.

---

## 1. System Overview & Architecture

### Purpose

TalentTrackUNC manages the UNC Cultural & Performing Arts program, which covers four talent groups: **Band**, **Glee Club**, **Dance**, and **Majorettes**. It is also used by **SSFGO** (the student affairs office that handles scholarships and official grades). The system covers:

- Applications, interviews, and trainee onboarding
- Rehearsal and engagement scheduling, with Director approval for engagements
- Attendance tracking and excuse review
- Performance evaluations (Director)
- Official academic records and grade requests
- Scholarship contracts, renewal assessment, and renewal reports
- Officer position turnover with tenure history

### Tech stack

| Layer | Technology | Location |
| --- | --- | --- |
| API | Laravel (PHP), REST JSON under `/api/v1` | `backend/` |
| Routes | Single route file with role middleware | `backend/routes/api.php` |
| Controllers | Thin HTTP handlers in `Api/` | `backend/app/Http/Controllers/Api/` |
| Business services | Workflow, scheduling, renewal, access, notifications | `backend/app/Services/` |
| Models | Eloquent models for workflow entities | `backend/app/Models/` |
| SPA | React + TypeScript | `src/` |
| Role constants (frontend) | Mirror of backend roles | `src/app/constants/roles.ts` |

### Authentication model

- **Token auth with Laravel Sanctum.** Protected routes use `auth:sanctum` and the `member-access` middleware (`backend/routes/api.php`, group starting near line 35).
- **Login** is `POST /auth/login` (`AuthController::login`, `backend/app/Http/Controllers/Api/AuthController.php` line 499). The password is checked with `Hash::check`. Login and password-reset routes are throttled through the `auth` rate limiter (`backend/app/Providers/AppServiceProvider.php` line 26). The general limit is 30 per minute per IP, and a stricter 5-per-minute limit also applies.
- **Forced password change.** Accounts with `must_change_password = true` must change the password before continuing. `changePassword` clears the flag (line 306).
- **Sign-in blocking.** `MemberAccessPolicy::blockedMessage()` (`backend/app/Services/MemberAccessPolicy.php`) blocks sign-in for:
  - Users with `is_active = false` (for example, an officer whose position was turned over)
  - Scholars whose status is `inactive`, `dropped`, or `graduated`
  - Trainees whose status is `inactive` or `dropped`
- **Shared login across talent groups.** A Director may belong to more than one talent group. The Director switches the active group with `PATCH /me/talent-group` (`switchTalentGroup`, route restricted to `role:director`).

---

## 2. User Roles & Access Control

### Canonical roles

Roles are defined in `backend/app/Support/Roles.php`. The frontend mirror is `src/app/constants/roles.ts`.

| Slug | Who | Notes |
| --- | --- | --- |
| `ssfgo` | SSFGO staff/admin | Admin-like. Imports official grades, approves contracts, approves renewal reports, manages users. |
| `cultural_arts_head` | Cultural Arts Head | Admin-like. Creates and endorses engagements, endorses contracts, confirms renewal reports, handles turnover. |
| `director` | Talent group Director | One Director per talent group. Can belong to multiple groups. Approves engagements for their group, runs evaluations, and manages attendance. |
| `scholar` | Scholarship recipient | Views own data, signs contracts, submits excuses. Subject to renewal rules. |
| `trainee` | Active trainee | Views own attendance, evaluations, and academic info. |
| `student` | Legacy alias | Accepted only as a backward-compatible alias for `trainee`. Still listed in some route middleware. The frontend maps `trainee` to `student` internally (`src/app/context/AuthContext.tsx`, line 90). It is not created by any public flow. |

The removed `registrar` role no longer exists. Grade imports, term management, and grade-request fulfillment belong to `ssfgo` (and `cultural_arts_head` where supported).

**Admin-like roles** (`Roles::ADMIN_LIKE`) are `ssfgo` and `cultural_arts_head`.

### Post-nominal suffix rule

- Stored on the `users` table as a nullable `suffix` value (for example `LPT`, `MAEd`, `PhD`).
- Only `ssfgo`, `cultural_arts_head`, and `director` can hold a suffix. For other roles the field is silently dropped, and no 422 is returned.

### Multi-group Director access

- A Director's `talent_group` is the active group. A Director can also hold other groups through `user_talent_groups`.
- When a Director acts on an engagement, the Director's group must already be one of the engagement's `talent_groups`. This is checked by `canDirectorAccess`.
- On approval, the controller ignores any `talent_groups` sent by the Director, so existing groups are preserved (`EngagementController::update`, around lines 900–910).

### Permissions matrix

Role gates come from `backend/routes/api.php`. `✔` means allowed by role middleware. `—` means no direct role gate, but the route still requires authentication and the normal scoping checks apply.

| Module / action | ssfgo | cultural_arts_head | director | scholar | trainee |
| --- | :---: | :---: | :---: | :---: | :---: |
| Sign in, change own password, update own profile | ✔ | ✔ | ✔ | ✔ | ✔ |
| Submit application (public, `throttle:10,1`) | Public | Public | Public | Public | Public |
| Manage users, edit roles/suffix (`PUT` user) | ✔ | ✔ | — | — | — |
| Position turnover (`POST /position-turnover`) | ✔ | ✔ | ✔ | — | — |
| Position history | ✔ | ✔ | ✔ | — | — |
| Create rehearsal (immediately `scheduled`) | — | — | ✔ | — | — |
| Create engagement (`pending_director_approval`) | — | ✔ | ✔ | — | — |
| Approve / reject engagement | — | Admin-approval path only | ✔ (own group) | — | — |
| Save engagement attendance | — | — | ✔ | — | — |
| Submit attendance excuse | — | — | — | ✔ | ✔ |
| Review attendance excuse | — | — | ✔ | — | — |
| Import official academic records | ✔ | — | — | — | — |
| Change current academic term | ✔ | ✔ | — | — | — |
| Grade requests (fulfill) | ✔ | ✔ | — | — | — |
| Create scholarship contract | — | — | ✔ | — | — |
| Mark contract supplied / schedule evaluation | — | — | ✔ | — | — |
| Sign contract (scholar) | — | — | — | ✔ | — |
| Evaluate (renewal) | — | — | ✔ | — | — |
| Endorse contract | — | ✔ | — | — | — |
| Approve contract (final) | ✔ | — | — | — | — |
| Director countersign contract | — | — | ✔ | — | — |
| Create renewal report | ✔ | — | ✔ | — | — |
| Confirm renewal report | ✔ | ✔ | — | — | — |
| Approve renewal report | ✔ | ✔ | — | — | — |
| Performance evaluations (create/update) | — | — | ✔ | — | — |
| View own evaluations, attendance, academic record | — | — | — | ✔ | ✔ |

Notes:
- Scholar and trainee self-service access is enforced by controllers, which only return the signed-in user's own records.
- `student` still appears in some route middleware lists (for example `routes/api.php`, around lines 249–263 and 330–332). It is treated the same as `trainee`.

---

## 3. End-to-End Core Processes & Business Rules

### 3.1 Audition, application & trainee onboarding

**Applicant requirements.** The public Requirements page (`src/app/components/RequirementsPage.tsx`) states that applicants must:
- Be currently enrolled at UNC
- Pass the audition / screening process

Applicants have **no grade or GWA requirement**.

**Application submission.** `POST /applications` is public and throttled to 10 requests per minute (`routes/api.php`, line 32). It creates an `Application` with status `pending`.

**Statuses (application):**

| Status | Meaning |
| --- | --- |
| `pending` | Submitted, awaiting interview scheduling or decision |
| `interview_scheduled` | An `Interview` has been booked (legacy `scheduled` is treated the same) |
| `approved` | Accepted into the trainee workflow |
| `rejected` | Rejected (`RecruitmentController::handleRejectInterview`) |

**Interviews.**
- `scheduleInterview` moves a `pending` application to `interview_scheduled` inside a transaction (`RecruitmentController`, around line 416).
- Scheduling checks for conflicts with `ScheduleConflictService::conflictsFor()`. This service checks interviews and evaluation bookings at the same venue within one slot length.
- Interview outcome is recorded with `updateInterview` and `recordInterviewAttendance`. Interview history is kept in `InterviewEvaluationHistory`.

**Approval to trainee** (`WorkflowTransitionService::approveApplicationToTrainee`, `backend/app/Services/WorkflowTransitionService.php`):
1. Locks the application row, then the user row. Only `pending`, `interview_scheduled`, or `scheduled` applications can be approved. Any other status throws a `DomainException`.
2. If no account exists for the applicant email, a new `User` is created with a hashed temporary password. The role is `trainee` (resolved by `resolveRoleForTraineeTransition`).
3. If the account exists and is `inactive` or `deactivated`, approval is refused.
4. For existing accounts, the password is left unchanged. Profile fields are filled only where they are currently empty.
5. The application is set to `approved`, and a single `Trainee` record is created or reused for that user. The application cannot link to a different trainee record. Trainee defaults are `status = active`, `current_status = active`, `total_expected_sessions = 30`.
6. Account setup email is sent after commit. A failure is logged as a warning and does not block the approval.

**Scholar promotion.** `TrainingController::promoteToScholar` (around line 1383) promotes a trainee to scholar.

### 3.2 Rehearsal & engagement scheduling

**Two creation paths** (`EngagementController::store`, around line 800):

| Event type | Created by | Initial status |
| --- | --- | --- |
| Rehearsal (`type = rehearsal`) | Director only (`Only directors can create rehearsals`, 403) | `scheduled` immediately |
| Performance / workshop / competition | Director or Cultural Arts Head | `pending_director_approval` |

**Engagement statuses:** `scheduled`, `completed`, `cancelled`, `pending_admin_approval`, `pending_director_approval`, `rejected`.

**Approval authority** (`EngagementController::update`, around lines 888–916):
- Moving `pending_director_approval` to `scheduled` or to `rejected` requires the `director` role. The Director's group must be one of the engagement's `talent_groups`.
- Moving `pending_admin_approval` to `scheduled` or `rejected` requires `cultural_arts_head`.
- Any other transition from a non-pending state to `scheduled` or `rejected` returns 422: `This engagement is not awaiting approval.`
- Accepting an engagement whose event date has passed returns 422.

**Schedule conflicts** (`ScheduleConflictService::engagementConflict`, `backend/app/Services/ScheduleConflictService.php`, lines 125–193):
- Cancelled engagements are ignored.
- The end time must be later than the start time.
- Two engagements conflict only when they share at least one assigned scholar **or** the same venue (case-insensitive), **and** their time windows overlap on a shared date.
- Recurring events are expanded through `recurrenceDates()`, so each occurrence is checked.
- When a conflict is found, the API returns **HTTP 409** with the conflict message (`EngagementController`, lines 782 and 967).

**Multi-group preservation.** When a Director approves, the Director's own group is not used to overwrite `talent_groups`. The existing groups are kept as they are. The UI also shows the green/red availability status beside Approve and Reject.

**Automatic expiry.** Pending engagements whose event date has already passed are set to `rejected` with the reason `Event date passed before it was decided.` The creator is notified (`EngagementController::expirePastPendingItems`, around line 1116).

**Notifications.** Creators are notified when an engagement is approved (`scheduled`) or rejected. Notifications go through `NotificationService` (`notifyUser`).

### 3.3 Attendance & excuses

**Attendance records.**
- Rehearsal attendance is kept in `AttendanceRecord` (per trainee, per session date). The Director can save attendance for a group. Session statuses are `present`, `absent`, and `excused`.
- Engagement attendance is kept in `EngagementAttendance` (`engagement_id`, `user_id`, `session_date`). Saving attendance is restricted to the Director (`routes/api.php`, line 251). Attendance can only be saved for a `scheduled` or `completed` engagement (`EngagementController`, lines 189 and 428).

**Excuse workflow:**
1. A scholar or trainee submits an excuse for a session (`EngagementExcuse` or `TrainingAttendanceExcuse`). The excuse starts as `pending`.
2. The Director reviews it and sets it to `approved` or `rejected`. Rejection requires review notes (`EngagementController`, around line 679).
3. Approved excuses set the attendance for that occurrence to **`excused`**. Rejected excuses set it to **`absent`** (`syncExcuseAttendance`, `EngagementController`, lines 336–366).
4. If the Director has already marked the session `present`, the excuse does not change it.
5. Excuses still pending **after the two-day grace period** are rejected automatically, with the review note `The two-day excuse review window passed before the excuse was reviewed.`

**Manual excuse marking.** A Director cannot mark a session `excused` by hand. The `excused` state only comes from an approved excuse.

**Attendance minimum:** `ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT = 75.0` (`backend/app/Services/ScholarshipRenewalAttendance.php`, line 17). Attendance is counted for the term window across rehearsals and engagements. Only `scheduled` and `completed` engagements count (line 181).

### 3.4 Performance evaluation (Director)

- Director evaluations use a **0–100** score, validated as `min:1 max:100` (`TrainingController::storeEvaluation`, line 970).
- The passing cutoff is **75** (`TrainingController::PASSING_SCORE_PERCENT = 75`, line 40; `ScholarshipRenewalEligibility::PASSING_SCORE = 75`).
- This is a deliberate exception to the 1.0–5.0 academic scale. Evaluations are performance scores, not grades.
- Renewal scholarship percentage from an evaluation score (`ScholarshipRenewalEligibility::scholarshipPercentageForScore`):
  - Score below 75 → **0%**
  - Score 75–84 → **50%**
  - Score 85 or above → **100%**
- Evaluation edits are recorded in `EvaluationRevision`. Attempts are grouped and the highest attempt is used for reporting.
- Accounts that are inactive or graduated cannot be evaluated (`ScholarshipRenewalEligibility::accountBlockReason`). Trainees who are inactive are also blocked from final evaluation.

### 3.5 Academic records & 1.0–5.0 grading

**Scale:** 1.0 is the highest grade. **3.0 is the passing cutoff.** The valid range is 1.0–5.0.

**Official imports.** Only `ssfgo` can run `POST /academic-records/import` (`routes/api.php`, line 53). The import runs in a transaction (`AcademicRecordController::import`, line 253). Each row needs a semester (up to 50 characters) and a year between 2000 and 2100 (line 179). Every import is audited in `AcademicRecordAudit`.

**Grade-request workflow:**
1. A scholar or Director needs an official grade that is missing. A `ScholarshipGradeRequest` is created with status `pending`.
2. `ssfgo` or `cultural_arts_head` fulfills the request (`routes/api.php`, line 195). Status changes to `fulfilled`.
3. A request that was already fulfilled returns **HTTP 409** `This grade request has already been fulfilled.` (`AcademicRecordController`, line 124; `ScholarshipGradeRequestController`, line 159).

**Special grade codes** (`ScholarshipRenewalEligibility::assess`, `backend/app/Services/ScholarshipRenewalEligibility.php`):

| Condition | Result |
| --- | --- |
| Any subject marked `D` (Dropped) | `not_eligible` |
| Any subject marked `IP` (In Progress) | `waiting` |
| Term GWA above 3.0 | `not_eligible` |
| Term GWA outside 1.0–5.0 | `waiting` |
| Any numeric subject grade above 3.0 | `not_eligible` (lists failed subjects) |
| Subject grade outside 1.0–5.0 | `waiting` |
| Missing grades or GWA | `waiting` |

**Renewal eligibility logic.** The system first checks the grades. When grades pass, it then checks attendance. The result is `eligible` only when both the grades and the attendance pass:
- Attendance with no counted events, or no rate, returns `waiting`.
- Attendance below 75% returns `not_eligible` (`Event attendance is X%, below the 75% requirement.`).

**Evaluation blocking** (`evaluationBlockReason`): evaluation is blocked while grades or attendance are missing or not final. Evaluation is also blocked when the scholar failed **both** grades and performance. A scholar who fails only one of the two can still be evaluated.

**Applicant vs. scholar rules.** The 1.0–5.0 GWA ≤ 3.00 rule applies **only after someone becomes a scholar**, as a retention requirement together with ≥ 75% attendance and passing evaluations. Applicants have no grade requirement.

### 3.6 Scholarship contracts & renewal assessment

**Contract statuses** (`backend/app/Models/ScholarshipContract.php`, lines 7–15):

| Status | Meaning |
| --- | --- |
| `grades_requested` | Waiting for official grades |
| `ready_for_evaluation` | Grades supplied (`markSupplied`) |
| `evaluation_scheduled` | Evaluation slot booked (`schedule`) |
| `evaluated` | Evaluation passed |
| `lapsed` | Evaluation failed, or contract lapsed (`evaluate`, line 587) |
| `not_eligible` | Not eligible for a contract |
| `pending_cultural_endorsement` | Waiting for Cultural Arts Head endorsement |
| `pending_ssfgo_approval` | Endorsed, waiting for final SSFGO approval |
| `completed` | Final approval done (`approve`, line 668) |

**Sequence:**
1. **Create** (`ScholarshipContractController::store`, Director). Creates one contract per scholar. Status starts at `grades_requested`.
2. **Mark supplied** (grades received). Status becomes `ready_for_evaluation`.
3. **Schedule** an evaluation slot (`schedule` / `scheduleScholar`). Conflicts are checked with `ScheduleConflictService`. Status becomes `evaluation_scheduled`.
4. **Scholar signs** (`sign`). The signature is recorded with the timestamp.
5. **Evaluate** (`evaluate`). Status becomes `evaluated`, or `lapsed` if the scholar failed the evaluation.
6. **Endorse** (`endorse`, `cultural_arts_head`). Status becomes `pending_ssfgo_approval`.
7. **Final approval** (`approve`, `ssfgo`). Status becomes `completed`.
A Director can also countersign the contract (`directorSign`). The scholar can acknowledge the completed contract (`acknowledge`).

**Renewal reports** (`ScholarshipRenewalReportController`):
- Created by `director` or `ssfgo` (`store`, around line 52). Each scholar's eligibility is checked. Scholars with status `waiting`, `not_eligible`, or `missing` are not submitted (line 134). The report is created in a transaction (line 159), and each submitted scholar is set to `submitted` (line 165).
- `confirm` (`ssfgo`, `cultural_arts_head`) sets the report to `confirmed` (line 205).
- `approve` (`ssfgo`, `cultural_arts_head`) sets the report and scholars to `approved` inside a transaction (line 320).

### 3.7 Position turnover & automated onboarding

**Endpoint:** `POST /api/v1/position-turnover`, restricted to `director`, `ssfgo`, and `cultural_arts_head` (`routes/api.php`, lines 47–50). `AuthController::positionTurnover` (line 1170).

**Rules:**
- The actor must confirm their **current password** (line 1180). A wrong password is rejected.
- The turnover runs in one database transaction (line 1248). The outgoing holder's account is deactivated (`is_active = false`, line 1300). Their tenure is recorded in position history, which can be read with `GET /position-history`.
- If the incoming person is a **new** user, the account is created with `is_active = true` and `must_change_password = true` (lines 1253 and 1266–1267). No email verification link is required.
- If the incoming person is an **existing** user, their password is not changed.
- A Director's talent group is included in the assignment for Director positions.

**Email notification** (sent after commit, inside `try/catch`):
- **New user:** the email contains the role, the talent group (for Directors), the login email, the temporary password, and a reminder to change the password at first sign-in. The subject is `Your TalentTrackUNC account and role assignment`.
- **Existing user:** the email contains the role and talent group, with no password. It tells the user to sign in with their existing password. The subject is `New role assignment on TalentTrackUNC`.
- Delivery is **synchronous** (no queue). If the mail server fails or is slow, the error is logged (`Position turnover email could not be sent.`) and the turnover is **not** rolled back.

**Candidate list:** `GET /position-turnover/candidates` returns active users who can take over the position. It is available to the same three roles as the turnover itself.

---

## 4. API & Data Integrity Rules

### Validation

- All write endpoints validate input with `$request->validate()` before they change any data. Enum fields use `in:` lists, for example `status` for engagements (`EngagementController`, line 881) and `rating` for evaluations (`min:1 max:100`).
- Grades are validated against the 1.0–5.0 range (`AcademicRecordController`, around line 209, and `ScholarshipRenewalEligibility`).
- Academic term years are limited to 2000–2100.
- Suffixes are accepted only for `ssfgo`, `cultural_arts_head`, and `director`.

### Conflict prevention (HTTP 409)

Three places return HTTP 409:

| Location | Trigger | Response |
| --- | --- | --- |
| `EngagementController` (around line 782) | Engagement create overlaps another engagement for a shared scholar or venue | 409 with the conflict message |
| `EngagementController` (around line 967) | Engagement update or approval overlaps another engagement | 409 with the conflict message |
| `AcademicRecordController` (line 124) | Grade request already fulfilled | 409 `This grade request has already been fulfilled.` |

Other business-rule failures return **422** (for example, approving a passed-date engagement or approving an application that is not pending). Permission failures return **403**.

### Transactions and locking

- Approvals and status changes use `DB::transaction` with `lockForUpdate()` on the affected rows (for example, `WorkflowTransitionService::approveApplicationToTrainee`, the position turnover transaction, and renewal report approval). This prevents duplicate trainee records and partial turnovers.
- Notifications and emails are sent **after** the transaction. Their failures are logged and do not roll back the main change.

### Account protection

- Sign-in is blocked for turned-over, inactive, dropped, and graduated accounts (see Section 1).
- Failed passwords are rejected with `Hash::check`.
- Temporary-password accounts must change their password on first sign-in.

### Automated test coverage

- Backend: `php artisan test` runs **224 tests** with **1,268 assertions**, all passing.
- Frontend: `npm run typecheck` is clean.
- Browser checks were run at desktop (1440px) and mobile (375px) widths for the Portal Login, engagement approval status lines, and applicant/scholar requirement copy.

---

## Known Limits & Notes for the Panel

- **Evaluations use 0–100, grades use 1.0–5.0.** This is intentional. Evaluations are performance scores, and grades are academic results.
- **Engagement approval is single-approval.** Any Director whose group is on the engagement can approve it. Multi-group engagements are not required to be approved by every group.
- **`student` is a legacy alias** for `trainee`. It is not created by any public flow. It still appears in some route lists.
- **Excused status is never entered by hand.** It comes only from an approved excuse.
