<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\UserNotification;
use App\Support\Roles;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Str;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class NotificationController extends Controller
{
    /**
     * GET /api/v1/notifications
     */
    public function index(Request $request): JsonResponse
    {
        $perPage = (int) $request->query('per_page', 50);
        $perPage = max(1, min($perPage, 100));
        $page = max(1, (int) $request->query('page', 1));
        $user = $request->user();

        $allNotifications = UserNotification::where('user_id', $user->id)
            ->orderByDesc('created_at')
            ->get()
            ->filter(fn (UserNotification $notification): bool => $this->isNotificationVisibleToUser($notification, $user))
            ->values();

        $notifications = new LengthAwarePaginator(
            $allNotifications->forPage($page, $perPage)->values(),
            $allNotifications->count(),
            $perPage,
            $page
        );

        return response()->json([
            'data' => $notifications->items(),
            'meta' => [
                'current_page' => $notifications->currentPage(),
                'per_page' => $notifications->perPage(),
                'total' => $notifications->total(),
                'last_page' => $notifications->lastPage(),
                'unread_count' => $allNotifications->where('read', false)->count(),
            ],
        ]);
    }

    /**
     * POST /api/v1/notifications/{notification}/read
     */
    public function markRead(Request $request, int $id): JsonResponse
    {
        $notification = UserNotification::where('user_id', $request->user()->id)
            ->findOrFail($id);

        $notification->update(['read' => true]);

        return response()->json(['data' => $notification]);
    }

    /**
     * POST /api/v1/notifications/read-all
     */
    public function markAllRead(Request $request): JsonResponse
    {
        UserNotification::where('user_id', $request->user()->id)
            ->where('read', false)
            ->update(['read' => true]);

        return response()->json(['message' => 'All notifications marked as read']);
    }

    /**
     * DELETE /api/v1/notifications/{notification}
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $notification = UserNotification::where('user_id', $request->user()->id)
            ->findOrFail($id);

        $notification->delete();

        return response()->json(null, Response::HTTP_NO_CONTENT);
    }

    private function isNotificationVisibleToUser(UserNotification $notification, User $user): bool
    {
        $role = strtolower((string) $user->role);

        if (in_array($role, Roles::ADMIN_LIKE, true)) {
            return $this->isAdminAllowedNotification($notification);
        }

        if ($role === Roles::TRAINEE) {
            return $this->isTraineeAllowedNotification($notification);
        }

        if ($role === Roles::SCHOLAR) {
            return $this->isScholarAllowedNotification($notification);
        }

        return true;
    }

    private function isAdminAllowedNotification(UserNotification $notification): bool
    {
        $type = strtolower((string) $notification->type);
        $text = strtolower(trim(sprintf('%s %s', (string) $notification->title, (string) $notification->message)));

        if (
            $type === 'interview' ||
            $type === 'inventory' ||
            $type === 'instrument' ||
            Str::contains($text, 'interview') ||
            Str::contains($text, 'applicant') ||
            Str::contains($text, 'application') ||
            Str::contains($text, 'inventory')
        ) {
            return false;
        }

        $isEngagementType = $type === 'engagement' || $type === 'request';
        $hasEngagementKeyword = Str::contains($text, 'engagement') || Str::contains($text, 'event');
        $hasScholarshipKeyword = Str::contains($text, 'scholarship') || Str::contains($text, 'renewal');

        return $this->targetsEngagementOrScholarshipFromActionUrl($notification) ||
            $isEngagementType ||
            $hasEngagementKeyword ||
            $hasScholarshipKeyword;
    }

    private function isTraineeAllowedNotification(UserNotification $notification): bool
    {
        $type = strtolower((string) $notification->type);
        return ! in_array($type, ['engagement', 'request'], true);
    }

    private function isScholarAllowedNotification(UserNotification $notification): bool
    {
        $type = strtolower((string) $notification->type);
        $text = strtolower(trim(sprintf('%s %s', (string) $notification->title, (string) $notification->message)));
        $actionUrl = strtolower((string) $notification->action_url);

        return ! (
            $type === 'evaluation' &&
            Str::contains($actionUrl, 'view=training') &&
            (Str::contains($text, 'final evaluation') || Str::contains($text, 'training module'))
        );
    }

    private function targetsEngagementOrScholarshipFromActionUrl(UserNotification $notification): bool
    {
        $rawUrl = trim((string) $notification->action_url);
        if ($rawUrl === '') {
            return false;
        }

        $queryString = parse_url($rawUrl, PHP_URL_QUERY);
        if (! is_string($queryString) || $queryString === '') {
            return false;
        }

        $query = [];
        parse_str($queryString, $query);

        $view = strtolower((string) ($query['view'] ?? ''));
        $section = strtolower((string) ($query['section'] ?? ''));

        return $view === 'engagement' ||
            $view === 'scholarship' ||
            ($view === 'admin' && in_array($section, ['engagement', 'scholarship'], true));
    }
}
