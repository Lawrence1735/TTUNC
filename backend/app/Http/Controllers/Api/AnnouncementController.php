<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\ResolvesTalentGroup;
use App\Http\Controllers\Controller;
use App\Models\Announcement;
use App\Models\User;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;

final class AnnouncementController extends Controller
{
    use ResolvesTalentGroup;

    public function __construct(private NotificationService $notifications)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $query = Announcement::query()->with('creator:id,name');
        $hasTalentGroupIdColumn = Schema::hasColumn('announcements', 'talent_group_id');

        if ($request->user()->role === 'director') {
            $talentGroup = $this->directorTalentGroup($request->user());
            $query->where(function ($q) use ($talentGroup, $hasTalentGroupIdColumn): void {
                $q->forTalentGroup($talentGroup);
                if ($hasTalentGroupIdColumn) {
                    $q->orWhereNull('talent_group_id');
                }
            });
        }

        $records = $query->orderByDesc('date')->orderByDesc('created_at')->get();

        return response()->json(['data' => $records]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'category'     => ['required', 'string', 'max:60'],
            'date'         => ['required', 'date'],
            'icon'         => ['nullable', 'string', 'max:60'],
            'title'        => ['required', 'string', 'max:255'],
            'description'  => ['required', 'string'],
            'talent_group' => ['nullable', 'string', 'max:60'],
        ]);

        if ($request->user()->role === 'director') {
            $data['talent_group'] = $request->user()->talent_group;
        }

        $data['created_by'] = $request->user()->id;

        $record = Announcement::create($data)->load('creator:id,name');

        $this->notifications->notifyRolesInTalentGroups(
            ['student', 'trainee', 'scholar', 'director', 'ssfgo', 'cultural_arts_head'],
            $record->talent_group ? [(string) $record->talent_group] : null,
            'New announcement',
            (string) $record->title,
            'general',
            (string) $record->id,
            '/dashboard',
            (int) $request->user()->id,
        );

        return response()->json(['data' => $record], 201);
    }

    public function update(Request $request, Announcement $announcement): JsonResponse
    {
        $actor = $request->user();

        if ($actor->role === 'director') {
            $this->abortUnlessDirectorOwns($actor, $announcement);
        }

        $data = $request->validate([
            'category'     => ['sometimes', 'string', 'max:60'],
            'date'         => ['sometimes', 'date'],
            'icon'         => ['sometimes', 'nullable', 'string', 'max:60'],
            'title'        => ['sometimes', 'string', 'max:255'],
            'description'  => ['sometimes', 'string'],
            'talent_group' => ['sometimes', 'nullable', 'string', 'max:60'],
        ]);

        if ($actor->role === 'director' && array_key_exists('talent_group', $data)
            && $data['talent_group'] !== $this->directorTalentGroup($actor)) {
            abort(403, 'Directors cannot move announcements to another talent group.');
        }

        $announcement->update($data);

        $fresh = $announcement->fresh()->load('creator:id,name');

        $this->notifications->notifyRolesInTalentGroups(
            ['student', 'trainee', 'scholar', 'director', 'ssfgo', 'cultural_arts_head'],
            $fresh->talent_group ? [(string) $fresh->talent_group] : null,
            'Announcement updated',
            (string) $fresh->title,
            'general',
            (string) $fresh->id,
            '/dashboard',
            (int) $request->user()->id,
        );

        return response()->json(['data' => $fresh]);
    }

    public function destroy(Request $request, Announcement $announcement): JsonResponse
    {
        if ($request->user()->role === 'director') {
            $this->abortUnlessDirectorOwns($request->user(), $announcement);
        }

        $announcement->delete();

        return response()->json(['message' => 'Announcement deleted.']);
    }

    /** Directors may only touch announcements in their own talent group; global (null) ones are off-limits. */
    private function abortUnlessDirectorOwns(User $actor, Announcement $announcement): void
    {
        $group = $this->directorTalentGroup($actor);

        abort_unless($announcement->talent_group !== null && $announcement->talent_group === $group, 403, 'You can only manage announcements for your talent group.');
    }
}
