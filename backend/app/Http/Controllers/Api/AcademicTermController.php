<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicTerm;
use App\Services\SemesterService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class AcademicTermController extends Controller
{
    public function show(): JsonResponse
    {
        return response()->json(['data' => $this->termPayload()]);
    }

    public function setCurrent(Request $request): JsonResponse
    {
        $data = $request->validate([
            'semester' => ['required', 'string', 'in:' . implode(',', array_keys(config('semesters.semesters', [])))],
            'year' => ['required', 'integer', 'between:2000,2100'],
        ]);

        DB::transaction(function () use ($data): void {
            AcademicTerm::query()->where('is_current', true)->update(['is_current' => false]);

            $term = AcademicTerm::query()->firstOrCreate([
                'semester' => $data['semester'],
                'year' => (int) $data['year'],
            ]);
            $term->update(['is_current' => true]);
        });

        return response()->json([
            'message' => 'Current academic term updated.',
            'data' => $this->termPayload(),
        ]);
    }

    /**
     * @return array{current: array<string, mixed>, semesters: list<array<string, mixed>>}
     */
    private function termPayload(): array
    {
        $semesters = collect(config('semesters.semesters', []))
            ->map(static fn (array $semester, string $key): array => [
                'key' => $key,
                'name' => $semester['name'] ?? "Semester {$key}",
                'months' => $semester['months'] ?? [],
                'renewal_deadline_days' => $semester['renewal_deadline_days'] ?? 90,
            ])
            ->values()
            ->all();

        return [
            'current' => SemesterService::getCurrentSemester(),
            'semesters' => $semesters,
        ];
    }
}
