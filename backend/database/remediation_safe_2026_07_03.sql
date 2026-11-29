-- =====================================================================
-- talenttrack_unc - SAFE REMEDIATION SCRIPT (staging-first)
-- Date: 2026-07-03
--
-- PURPOSE
--   Harden integrity and schema consistency with lower risk than direct
--   destructive type/rename operations.
--
-- IMPORTANT
--   1) Run on STAGING first.
--   2) Run each step in order.
--   3) Execute each precheck SELECT before its ALTER/UPDATE.
--   4) DDL in MariaDB/MySQL can auto-commit; do not rely on transaction
--      rollback for ALTER TABLE safety.
-- =====================================================================

-- =====================================================================
-- PRE-FLIGHT (read-only)
-- =====================================================================
SELECT VERSION() AS db_version;

-- Table row counts (quick sanity)
SELECT 'documents' AS tbl, COUNT(*) AS rows_count FROM documents
UNION ALL SELECT 'applications', COUNT(*) FROM applications
UNION ALL SELECT 'evaluations', COUNT(*) FROM evaluations
UNION ALL SELECT 'interviews', COUNT(*) FROM interviews
UNION ALL SELECT 'scholarships', COUNT(*) FROM scholarships;

-- =====================================================================
-- SECTION 1 (HIGH): Integrity and relationship fixes
-- =====================================================================

-- 1.1 documents.user_id -> add FK + index
-- Precheck: orphan user references must be fixed first
SELECT d.id, d.user_id
FROM documents d
LEFT JOIN users u ON u.id = d.user_id
WHERE d.user_id IS NOT NULL AND u.id IS NULL
LIMIT 100;

-- If zero rows returned above, run:
ALTER TABLE documents
  ADD KEY documents_user_id_idx (user_id);

ALTER TABLE documents
  ADD CONSTRAINT documents_user_id_fk
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;


-- 1.2 applications.applicant_age varchar(10) -> tinyint unsigned
-- Precheck A: non-numeric values
SELECT id, applicant_age
FROM applications
WHERE applicant_age IS NOT NULL
  AND applicant_age <> ''
  AND applicant_age NOT REGEXP '^[0-9]+$'
LIMIT 100;

-- Precheck B: out-of-range values for TINYINT UNSIGNED (>255)
SELECT id, applicant_age
FROM applications
WHERE applicant_age REGEXP '^[0-9]+$'
  AND CAST(applicant_age AS UNSIGNED) > 255
LIMIT 100;

-- If both prechecks are clean, run:
ALTER TABLE applications
  MODIFY applicant_age TINYINT(3) UNSIGNED DEFAULT NULL;


-- 1.3 evaluations unique per trainee + academic_year + semester
-- Precheck duplicates
SELECT trainee_id, academic_year, semester, COUNT(*) AS dup_count
FROM evaluations
WHERE academic_year IS NOT NULL AND semester IS NOT NULL
GROUP BY trainee_id, academic_year, semester
HAVING COUNT(*) > 1;

-- If precheck is clean, run:
ALTER TABLE evaluations
  ADD UNIQUE KEY evaluations_trainee_academic_year_semester_unique
  (trainee_id, academic_year, semester);


-- 1.4 scholarships unique per user + semester + year
-- Precheck duplicates
SELECT user_id, semester, year, COUNT(*) AS dup_count
FROM scholarships
GROUP BY user_id, semester, year
HAVING COUNT(*) > 1;

-- If precheck is clean, run:
ALTER TABLE scholarships
  ADD UNIQUE KEY scholarships_user_semester_year_unique
  (user_id, semester, year);


-- 1.5 applications: prevent duplicate ACTIVE app (pending/interview_scheduled)
-- Safer approach: generated guard column + precheck duplicates before unique index
ALTER TABLE applications
  ADD COLUMN active_app_guard VARCHAR(150)
    GENERATED ALWAYS AS (
      CASE
        WHEN status IN ('pending', 'interview_scheduled')
        THEN CONCAT(user_id, '-', talent_group)
        ELSE NULL
      END
    ) STORED AFTER status;

-- Precheck duplicates among active rows
SELECT user_id, talent_group, COUNT(*) AS dup_count
FROM applications
WHERE status IN ('pending', 'interview_scheduled')
GROUP BY user_id, talent_group
HAVING COUNT(*) > 1;

-- If precheck is clean, run:
ALTER TABLE applications
  ADD UNIQUE KEY applications_active_guard_unique (active_app_guard);


-- 1.6 normalize evaluator/reviewer delete behavior to SET NULL
-- evaluations.evaluator_id
ALTER TABLE evaluations
  DROP FOREIGN KEY evaluations_evaluator_id_foreign;

ALTER TABLE evaluations
  MODIFY evaluator_id BIGINT(20) UNSIGNED DEFAULT NULL;

ALTER TABLE evaluations
  ADD CONSTRAINT evaluations_evaluator_id_foreign
    FOREIGN KEY (evaluator_id) REFERENCES users(id) ON DELETE SET NULL;

-- interviews.reviewer_id
ALTER TABLE interviews
  DROP FOREIGN KEY interviews_reviewer_id_foreign;

ALTER TABLE interviews
  MODIFY reviewer_id BIGINT(20) UNSIGNED DEFAULT NULL;

ALTER TABLE interviews
  ADD CONSTRAINT interviews_reviewer_id_foreign
    FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL;


-- 1.7 documents polymorphic relation (non-destructive version)
-- IMPORTANT: do NOT replace related_to directly yet.
-- Add new columns first, then backfill, keep legacy related_to until app is updated.
ALTER TABLE documents
  ADD COLUMN related_id BIGINT(20) UNSIGNED DEFAULT NULL AFTER related_to,
  ADD COLUMN related_type VARCHAR(60) DEFAULT NULL AFTER related_id;

ALTER TABLE documents
  ADD KEY documents_related_type_related_id_idx (related_type, related_id);

-- Optional partial backfill: only purely numeric related_to values
UPDATE documents
SET related_id = CAST(related_to AS UNSIGNED)
WHERE related_to IS NOT NULL
  AND related_to REGEXP '^[0-9]+$'
  AND related_id IS NULL;

-- Inspect leftovers requiring manual mapping policy
SELECT id, related_to
FROM documents
WHERE related_to IS NOT NULL
  AND (related_to NOT REGEXP '^[0-9]+$' OR related_type IS NULL)
LIMIT 100;


-- =====================================================================
-- SECTION 2 (MEDIUM): Safer normalization for today
-- =====================================================================

-- 2.1 widen selected varchar lengths (low risk)
ALTER TABLE applications MODIFY applicant_student_id VARCHAR(30) DEFAULT NULL;
ALTER TABLE applications MODIFY applicant_gender VARCHAR(30) DEFAULT NULL;
ALTER TABLE applications MODIFY applicant_phone VARCHAR(30) DEFAULT NULL;
ALTER TABLE applications MODIFY guardian_phone VARCHAR(30) DEFAULT NULL;
ALTER TABLE users MODIFY phone VARCHAR(30) DEFAULT NULL;
ALTER TABLE users MODIFY gender VARCHAR(30) DEFAULT NULL;


-- 2.2 documents.file_size migration strategy (safe path)
-- Do NOT convert existing file_size directly because it can contain human-readable text.
-- Add new canonical bytes column first.
ALTER TABLE documents
  ADD COLUMN file_size_bytes BIGINT(20) UNSIGNED DEFAULT NULL AFTER file_size;

-- Backfill only rows that are plain numeric already
UPDATE documents
SET file_size_bytes = CAST(file_size AS UNSIGNED)
WHERE file_size IS NOT NULL
  AND file_size REGEXP '^[0-9]+$'
  AND file_size_bytes IS NULL;

-- Review rows still needing parser/manual conversion
SELECT id, file_size
FROM documents
WHERE file_size IS NOT NULL
  AND file_size_bytes IS NULL
LIMIT 100;


-- =====================================================================
-- SECTION 3 (LOW): indexes and cleanup
-- =====================================================================

-- 3.1 add helpful indexes
ALTER TABLE documents
  ADD KEY documents_status_category_index (status, category);

ALTER TABLE products
  ADD KEY products_status_talent_group_index (status, talent_group);

ALTER TABLE scholarships
  ADD KEY scholarships_status_index (status),
  ADD KEY scholarships_semester_year_index (semester, year);


-- 3.2 DEFERRED: trainees.current_status -> status
-- Do NOT run this rename yet.
-- Current API/controllers/models still read/write `current_status` directly
-- (TrainingController, DashboardSummaryController, AuthController, Trainee model).
-- Renaming now will break those endpoints.
--
-- Future cutover plan:
--   1) Update backend code to use `status` (or support both fields temporarily).
--   2) Deploy app code.
--   3) Run the schema rename below in a separate release window:
--      ALTER TABLE trainees
--        CHANGE current_status status
--        ENUM('active','inactive','completed','dropped') NOT NULL DEFAULT 'active';
--   4) Rename/rebuild index name if desired.


-- 3.3 engagements.time varchar(10) -> TIME
-- Precheck format
SELECT DISTINCT time
FROM engagements
WHERE time NOT REGEXP '^[0-9]{2}:[0-9]{2}(:[0-9]{2})?$'
LIMIT 100;

-- If precheck is clean, run:
ALTER TABLE engagements
  MODIFY time TIME NOT NULL;


-- 3.4 module_names remains untouched for now (already intentionally retained)
-- If product confirms removal later:
-- DROP TABLE module_names;

-- =====================================================================
-- POST-RUN QUICK VALIDATION
-- =====================================================================
SHOW CREATE TABLE documents;
SHOW CREATE TABLE applications;
SHOW CREATE TABLE evaluations;
SHOW CREATE TABLE interviews;
SHOW CREATE TABLE scholarships;
SHOW CREATE TABLE trainees;
SHOW CREATE TABLE engagements;
