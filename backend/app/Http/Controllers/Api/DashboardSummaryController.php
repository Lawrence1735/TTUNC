<?php

declare(strict_types=1);
 
namespace App\Http\Controllers\Api;
 
use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\Interview;
use App\Models\Trainee;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\Response;
 
final class DashboardSummaryController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $user        = $request->user();
        $talentGroup = $user->talent_group;
        $statusColumn = Trainee::statusColumn();
        $applicationDateColumn = Schema::hasColumn('applications', 'applied_at')
            ? 'applied_at'
            : 'created_at';
        $completionSelect = Schema::hasColumn('trainees', 'completion_rate')
            ? ['chapters_completed', 'completion_rate']
            : ['chapters_completed'];
 
            $applicationBaseQuery = Application::query()
                ->when($talentGroup, fn($q) => $q->forTalentGroup((string) $talentGroup));

            $metrics = (object) [
                'pending_count' => (clone $applicationBaseQuery)
                    ->where('status', 'pending')
                    ->count(),
                'scheduled_count' => (clone $applicationBaseQuery)
                    ->where('status', 'interview_scheduled')
                    ->count(),
                'this_week_count' => (clone $applicationBaseQuery)
                    ->where($applicationDateColumn, '>=', Carbon::now()->subDays(7))
                    ->count(),
            ];
 
        $traineeStats = Trainee::query()
            ->where($statusColumn, 'active')
            ->when($talentGroup, fn($q) => $q->whereHas('user', fn($q2) => $q2->forTalentGroup((string) $talentGroup)))
            ->selectRaw('COUNT(*) AS active_count')
            ->first();

        $activeTrainees = Trainee::query()
            ->where($statusColumn, 'active')
            ->when($talentGroup, fn($q) => $q->whereHas('user', fn($q2) => $q2->forTalentGroup((string) $talentGroup)))
            ->get($completionSelect);

        $avgCompletionRate = $activeTrainees->isNotEmpty()
            ? $activeTrainees
                ->map(fn (Trainee $trainee): float => (float) $trainee->resolved_completion_rate)
                ->avg()
            : 0.0;
 
        $pipelineItems = Application::with('interview')
            ->when($talentGroup, fn($q) => $q->forTalentGroup((string) $talentGroup))
            ->whereIn('status', ['pending', 'interview_scheduled'])
            ->orderByDesc($applicationDateColumn)
            ->limit(20)
            ->get();
 
        $calendarEvents = Interview::with('application')
            ->where('scheduled_at', '>=', Carbon::now())
            ->where('scheduled_at', '<=', Carbon::now()->addDays(30))
            ->when($talentGroup, fn($q) => $q->whereHas('application', fn($q2) => $q2->forTalentGroup((string) $talentGroup)))
            ->orderBy('scheduled_at')
            ->get();
 
        $weeklyGrowth = Application::query()
            ->when($talentGroup, fn($q) => $q->forTalentGroup((string) $talentGroup))
            ->where($applicationDateColumn, '>=', Carbon::now()->subDays(6)->startOfDay())
            ->selectRaw("DATE({$applicationDateColumn}) AS date, COUNT(*) AS count")
            ->groupByRaw("DATE({$applicationDateColumn})")
            ->orderByRaw("DATE({$applicationDateColumn})")
            ->get();
 
        return response()->json([
            'data' => [
                'pending_applications_count'   => (int) ($metrics->pending_count   ?? 0),
                'scheduled_interviews_count'   => (int) ($metrics->scheduled_count ?? 0),
                'applications_this_week_count' => (int) ($metrics->this_week_count ?? 0),
                'active_trainees_count'        => (int) ($traineeStats->active_count ?? 0),
                'avg_completion_rate'          => round((float) $avgCompletionRate, 1),
                'pipeline_items'               => $pipelineItems,
                'calendar_events'              => $calendarEvents,
                'weekly_growth'                => $weeklyGrowth,
            ],
        ], Response::HTTP_OK);
    }
}
