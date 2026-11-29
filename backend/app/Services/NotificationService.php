<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\User;
use App\Models\UserNotification;

final class NotificationService
{
    public function notifyUser(
        ?int $userId,
        string $title,
        string $message,
        string $type = 'general',
        ?string $relatedId = null,
        ?string $actionUrl = null,
    ): void {
        if (! $userId) {
            return;
        }

        UserNotification::create([
            'user_id' => $userId,
            'title' => $title,
            'message' => $message,
            'type' => $type,
            'read' => false,
            'related_id' => $relatedId,
            'action_url' => $actionUrl,
        ]);
    }

    /**
     * @param array<int,string> $roles
     */
    public function notifyRoles(
        array $roles,
        string $title,
        string $message,
        string $type = 'general',
        ?string $relatedId = null,
        ?string $actionUrl = null,
        ?string $talentGroup = null,
        ?int $excludeUserId = null,
    ): void {
        $query = User::query()->whereIn('role', $roles);

        if ($talentGroup !== null && $talentGroup !== '') {
            $query->forTalentGroup($talentGroup);
        }

        if ($excludeUserId !== null) {
            $query->where('id', '!=', $excludeUserId);
        }

        $userIds = $query->pluck('id')->all();

        $this->notifyUserIds($userIds, $title, $message, $type, $relatedId, $actionUrl);
    }

    /**
     * @param array<int,string> $roles
     * @param array<int,string>|null $talentGroups
     */
    public function notifyRolesInTalentGroups(
        array $roles,
        ?array $talentGroups,
        string $title,
        string $message,
        string $type = 'general',
        ?string $relatedId = null,
        ?string $actionUrl = null,
        ?int $excludeUserId = null,
    ): void {
        $query = User::query()->whereIn('role', $roles);

        if (is_array($talentGroups) && count($talentGroups) > 0) {
            $query->forTalentGroups($talentGroups);
        }

        if ($excludeUserId !== null) {
            $query->where('id', '!=', $excludeUserId);
        }

        $userIds = $query->pluck('id')->all();

        $this->notifyUserIds($userIds, $title, $message, $type, $relatedId, $actionUrl);
    }

    /**
     * @param array<int,int|string> $userIds
     */
    public function notifyUserIds(
        array $userIds,
        string $title,
        string $message,
        string $type = 'general',
        ?string $relatedId = null,
        ?string $actionUrl = null,
    ): void {
        $normalized = array_values(array_unique(array_filter(array_map(
            static fn ($id) => is_numeric($id) ? (int) $id : null,
            $userIds,
        ))));

        if (count($normalized) === 0) {
            return;
        }

        $now = now();
        $rows = [];

        foreach ($normalized as $userId) {
            $rows[] = [
                'user_id' => $userId,
                'title' => $title,
                'message' => $message,
                'type' => $type,
                'read' => false,
                'related_id' => $relatedId,
                'action_url' => $actionUrl,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        UserNotification::insert($rows);
    }

    /**
     * @param array<int,int|string> $userIds
     */
    public function notifyUserIdsDedupedRecent(
        array $userIds,
        string $title,
        string $message,
        string $type = 'general',
        ?string $relatedId = null,
        ?string $actionUrl = null,
        int $cooldownMinutes = 10,
    ): void {
        $normalized = array_values(array_unique(array_filter(array_map(
            static fn ($id) => is_numeric($id) ? (int) $id : null,
            $userIds,
        ))));

        if (count($normalized) === 0) {
            return;
        }

        $query = UserNotification::query()
            ->whereIn('user_id', $normalized)
            ->where('type', $type)
            ->where('title', $title)
            ->where('related_id', $relatedId)
            ->where('created_at', '>=', now()->subMinutes(max(1, $cooldownMinutes)));

        if ($actionUrl === null) {
            $query->whereNull('action_url');
        } else {
            $query->where('action_url', $actionUrl);
        }

        $existingUserIds = $query->pluck('user_id')->map(fn ($id) => (int) $id)->all();
        $targets = array_values(array_diff($normalized, $existingUserIds));

        if (count($targets) === 0) {
            return;
        }

        $this->notifyUserIds($targets, $title, $message, $type, $relatedId, $actionUrl);
    }
}
