<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicRecord;
use App\Models\AcademicRecordAudit;
use App\Models\Evaluation;
use App\Models\ScholarshipGradeRequest;
use App\Models\User;
use App\Services\ScholarshipRenewalAttendance;
use App\Services\ScholarshipRenewalEligibility;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class AcademicRecordController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        $userColumns = ['id', 'name', 'student_id'];
        if (Schema::hasColumn('users', 'talent_group')) {
            $userColumns[] = 'talent_group';
        }
        if (Schema::hasColumn('users', 'talent_group_id')) {
            $userColumns[] = 'talent_group_id';
        }

        $query = AcademicRecord::query()->with([
            'user:' . implode(',', $userColumns),
            'importer:id,name',
        ]);
        if (Schema::hasTable('talent_groups') && in_array('talent_group_id', $userColumns, true)) {
            $query->with('user.talentGroup:id,slug');
        }

        if ($actor->role === 'scholar') {
            $query->where('user_id', (int) $actor->id);
        } elseif ($actor->isDirectorOrEvaluator()) {
            // Evaluators span every talent group. For directors, an empty slug would make forTalentGroup() a no-op and expose every record.
            if (! $actor->isEvaluator()) {
                if (empty($actor->talent_group)) {
                    return response()->json(['data' => []]);
                }
                $query->whereHas('user', function ($userQuery) use ($actor): void {
                    $userQuery->forTalentGroup((string) $actor->talent_group);
                });
            }
        } elseif (! in_array($actor->role, ['ssfgo', 'cultural_arts_head'], true)) {
            return response()->json(['message' => 'You are not authorized to view academic records.'], 403);
        }

        $records = $query->orderByDesc('year')->orderByDesc('updated_at')->orderByDesc('semester')->get();
        $records->each(static function (AcademicRecord $record): void {
            $attendance = ScholarshipRenewalAttendance::summarize(
                (int) $record->user_id,
                (string) $record->semester,
                (int) $record->year,
            );
            $record->setAttribute('renewal_attendance', [
                'rate' => $attendance['rate'] === null ? null : round($attendance['rate'], 1),
                'counted' => $attendance['counted'],
                'attended' => $attendance['attended'],
                'minimum_percent' => ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT,
                'met' => $attendance['rate'] !== null
                    && $attendance['rate'] >= ScholarshipRenewalAttendance::MINIMUM_ATTENDANCE_PERCENT,
                'breakdown' => collect($attendance['breakdown'])->map(static fn (array $part): array => [
                    'rate' => $part['rate'] === null ? null : round($part['rate'], 1),
                    'counted' => $part['counted'],
                    'attended' => $part['attended'],
                ])->all(),
                'absences' => $attendance['absences'],
            ]);
            $renewalEvaluation = Evaluation::query()
                ->whereHas('trainee', static fn ($query) => $query->where('user_id', (int) $record->user_id))
                ->where('evaluation_type', 'scholar_renewal')
                ->where('semester', (string) $record->semester)
                ->where('academic_year', (string) $record->year)
                ->orderByDesc('evaluation_date')
                ->orderByDesc('id')
                ->first();
            $record->setAttribute('renewal_evaluation', $renewalEvaluation === null ? null : [
                'rating' => $renewalEvaluation->rating,
                'adjectival_rating' => $renewalEvaluation->adjectival_rating,
                'recommendation' => $renewalEvaluation->recommendation,
                'evaluation_date' => $renewalEvaluation->evaluation_date?->toDateString(),
                'strengths' => $renewalEvaluation->strengths,
                'improvements' => $renewalEvaluation->improvements,
                'notes' => $renewalEvaluation->notes,
                'section_a' => $renewalEvaluation->section_a,
                'section_b' => $renewalEvaluation->section_b,
                'section_c' => $renewalEvaluation->section_c,
            ]);
            $record->setAttribute('renewal_grade_eligibility', ScholarshipRenewalEligibility::assess($record));
            $record->setAttribute('renewal_eligibility', ScholarshipRenewalEligibility::assess($record, $attendance));
        });

        $data = $records->map(static function (AcademicRecord $record): array {
            $payload = $record->toArray();
            if (isset($payload['user']) && $record->user) {
                $payload['user']['talent_group'] = $record->user->talent_group;
            }

            return $payload;
        });

        return response()->json(['data' => $data]);
    }

    public function import(Request $request): JsonResponse
    {
        $data = $request->validate([
            'file' => ['required', 'file', 'max:10240', 'mimes:csv,txt'],
            'grade_request_id' => ['nullable', 'integer', 'exists:scholarship_grade_requests,id'],
        ]);
        $gradeRequest = isset($data['grade_request_id'])
            ? ScholarshipGradeRequest::query()->findOrFail((int) $data['grade_request_id'])
            : null;
        if ($gradeRequest && $gradeRequest->status !== 'pending') {
            return response()->json(['message' => 'This grade request has already been fulfilled.'], 409);
        }

        $file = $data['file'];
        $stream = fopen($file->getRealPath(), 'r');
        if ($stream === false) {
            return response()->json(['message' => 'The uploaded CSV could not be read.'], 422);
        }

        $headers = fgetcsv($stream);
        if (! is_array($headers) || $headers === []) {
            fclose($stream);
            return response()->json(['message' => 'The CSV file is empty.'], 422);
        }

        $headers = array_map(static fn ($header): string => self::normalizeHeader((string) $header), $headers);
        foreach (['student_id', 'semester', 'year'] as $requiredHeader) {
            if (! in_array($requiredHeader, $headers, true)) {
                fclose($stream);
                return response()->json([
                    'message' => "CSV is missing the required '{$requiredHeader}' column. Found columns: ".implode(', ', $headers).'.',
                ], 422);
            }
        }

        $reserved = ['student_id', 'semester', 'year', 'gpa', 'course', 'grades'];
        $sourceFile = basename((string) $file->getClientOriginalName());
        $batchId = (string) Str::uuid();
        $rows = [];
        $lineNumber = 1;

        while (($values = fgetcsv($stream)) !== false) {
            $lineNumber++;
            if ($values === [null] || count(array_filter($values, static fn ($value): bool => trim((string) $value) !== '')) === 0) {
                continue;
            }

            $values = array_pad(array_slice($values, 0, count($headers)), count($headers), '');
            $row = array_combine($headers, $values);
            if ($row === false) {
                fclose($stream);
                throw ValidationException::withMessages(["rows.{$lineNumber}" => 'The CSV row does not match the header columns.']);
            }

            $studentId = trim((string) ($row['student_id'] ?? ''));
            $semester = trim((string) ($row['semester'] ?? ''));
            $year = filter_var($row['year'] ?? null, FILTER_VALIDATE_INT);
            $user = $studentId !== ''
                ? User::query()->where('student_id', $studentId)->where('role', 'scholar')->first()
                : null;

            if (! $user) {
                fclose($stream);
                throw ValidationException::withMessages(["rows.{$lineNumber}" => "No scholar account matches student ID '{$studentId}'."]);
            }
            if ($semester === '' || strlen($semester) > 50 || $year === false || $year < 2000 || $year > 2100) {
                fclose($stream);
                throw ValidationException::withMessages(["rows.{$lineNumber}" => 'Semester and year must be valid.']);
            }
            if ($gradeRequest && (
                $semester !== (string) $gradeRequest->semester
                || (int) $year !== (int) $gradeRequest->year
            )) {
                fclose($stream);
                throw ValidationException::withMessages([
                    "rows.{$lineNumber}" => "This CSV row does not match the {$gradeRequest->semester} {$gradeRequest->year} grade request.",
                ]);
            }
            if ($gradeRequest) {
                $user = User::query()
                    ->where('role', 'scholar')
                    ->forTalentGroup((string) $gradeRequest->talent_group)
                    ->where('student_id', $studentId)
                    ->first();
                if (! $user) {
                    fclose($stream);
                    throw ValidationException::withMessages([
                        "rows.{$lineNumber}" => "Student ID '{$studentId}' is not a scholar in the requested talent group.",
                    ]);
                }
            }

            $gpa = trim((string) ($row['gpa'] ?? ''));
            if ($gpa !== '' && (! is_numeric($gpa) || (float) $gpa < 1 || (float) $gpa > 5)) {
                fclose($stream);
                throw ValidationException::withMessages(["rows.{$lineNumber}" => 'GPA must be a number from 1.00 to 5.00.']);
            }

            $grades = [];
            foreach ($row as $column => $value) {
                if (! in_array($column, $reserved, true) && trim((string) $value) !== '') {
                    $grades[$column] = trim((string) $value);
                }
            }
            $gradesCell = trim((string) ($row['grades'] ?? ''));
            if ($gradesCell !== '') {
                $decodedGrades = json_decode($gradesCell, true);
                if (! is_array($decodedGrades)) {
                    fclose($stream);
                    throw ValidationException::withMessages(["rows.{$lineNumber}" => 'The grades column must contain a JSON object when provided.']);
                }
                $grades = array_merge($grades, $decodedGrades);
            }

            if ($grades === [] || $gpa === '') {
                fclose($stream);
                throw ValidationException::withMessages(["rows.{$lineNumber}" => 'Provide both a term GWA and at least one subject grade.']);
            }

            $rows[] = [
                'user_id' => (int) $user->id,
                'student_id' => $studentId,
                'semester' => $semester,
                'year' => (int) $year,
                'course' => trim((string) ($row['course'] ?? '')) ?: null,
                'gpa' => $gpa === '' ? null : (float) $gpa,
                'grades' => $grades,
                'source_file' => $sourceFile,
                'import_batch_id' => $batchId,
                'imported_by' => (int) $request->user()->id,
                'row_number' => $lineNumber,
            ];
        }
        fclose($stream);

        if ($rows === []) {
            return response()->json(['message' => 'The CSV contains no academic records.'], 422);
        }

        $records = DB::transaction(function () use ($rows, $sourceFile, $request): array {
            $saved = [];
            foreach ($rows as $row) {
                $record = AcademicRecord::query()
                    ->where('user_id', $row['user_id'])
                    ->where('semester', $row['semester'])
                    ->where('year', $row['year'])
                    ->first();
                $before = $record?->only(['student_id', 'semester', 'year', 'course', 'gpa', 'grades']);
                $action = $record ? 'updated' : 'created';
                $record ??= new AcademicRecord();
                $record->fill(collect($row)->except('row_number')->all());
                $record->save();

                AcademicRecordAudit::query()->create([
                    'academic_record_id' => (int) $record->id,
                    'actor_id' => (int) $request->user()->id,
                    'action' => $action,
                    'before_data' => $before,
                    'after_data' => $record->only(['student_id', 'semester', 'year', 'course', 'gpa', 'grades']),
                    'source_file' => $sourceFile,
                    'row_number' => $row['row_number'],
                ]);
                $saved[] = $record->load(['user:id,name,student_id', 'importer:id,name']);
            }

            return $saved;
        });

        return response()->json([
            'message' => count($records) . ' academic record(s) imported.',
            'batch_id' => $batchId,
            'data' => $records,
        ], 201);
    }

    private static function normalizeHeader(string $header): string
    {
        $header = preg_replace('/^\xEF\xBB\xBF/', '', $header) ?? $header;

        return trim((string) preg_replace('/[\s\-]+/', '_', strtolower(trim($header, " \t\n\r\0\x0B\"'"))));
    }
}