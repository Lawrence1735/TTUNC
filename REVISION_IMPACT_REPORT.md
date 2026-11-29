# TalentTrackUNC: System Revision & Process Impact Report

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
| Backend tests (`php artisan test`) | 224 passed, 1268 assertions |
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
