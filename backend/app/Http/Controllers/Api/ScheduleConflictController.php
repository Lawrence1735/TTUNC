<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Trainee;
use App\Services\ScheduleConflictService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ScheduleConflictController extends Controller
{
    public function __construct(private ScheduleConflictService $conflicts)
    {
    }

    public function check(Request $request): JsonResponse
    {
        $data = $request->validate([
            'scheduled_at' => ['required', 'date'],
            'venue' => ['nullable', 'string', 'max:200'],
            'trainee_id' => ['nullable', 'integer', 'exists:trainees,id'],
        ]);

        $trainee = isset($data['trainee_id']) ? Trainee::find($data['trainee_id']) : null;

        return response()->json([
            'conflicts' => $this->conflicts->conflictsFor(
                Carbon::parse($data['scheduled_at']),
                $data['venue'] ?? null,
                $trainee?->user_id !== null ? (int) $trainee->user_id : null,
                $trainee?->id,
            ),
        ]);
    }
}
