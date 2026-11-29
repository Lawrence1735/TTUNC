<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Facades\Schema;

class Engagement extends Model
{
    protected $fillable = [
        'event_name',
        'description',
        'date',
        'time',
        'end_time',
        'recurrence_frequency',
        'recurrence_days',
        'recurrence_until',
        'recurrence_exceptions',
        'venue',
        'venue_region',
        'venue_province',
        'venue_city',
        'venue_barangay',
        'venue_street',
        'organization_name',
        'contact_person',
        'contact_email',
        'contact_phone',
        'attachments',
        'talent_groups',
        'rejection_reason',
        'type',
        'status',
        'created_by',
    ];

    protected $appends = ['talent_groups'];

    protected $casts = [
        'attachments'   => 'array',
        'talent_groups' => 'array',
        'date'          => 'date',
        'recurrence_days' => 'array',
        'recurrence_until' => 'date',
        'recurrence_exceptions' => 'array',
    ];

    /**
     * Serialize date-cast attributes as calendar dates (Y-m-d) instead of UTC timestamps,
     * so the frontend does not shift them by a day.
     */
    protected function serializeDate(\DateTimeInterface $date): string
    {
        return $date->format('Y-m-d');
    }

    public function createdBy(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function excuses(): HasMany
    {
        return $this->hasMany(EngagementExcuse::class);
    }

    public function assignedScholars(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'engagement_user')
            ->withPivot('assigned_by')
            ->withTimestamps();
    }

    public function talentGroupsRelation(): BelongsToMany
    {
        return $this->belongsToMany(TalentGroup::class, 'engagement_talent_group');
    }

    public function scopeForTalentGroup(Builder $query, ?string $slug, bool $includeUnscoped = true): Builder
    {
        if ($slug === null || $slug === '') {
            return $includeUnscoped ? $query : $query->whereRaw('1 = 0');
        }

        if (! Schema::hasTable('engagement_talent_group') || ! Schema::hasTable('talent_groups')) {
            return $query->where(function ($q) use ($slug, $includeUnscoped): void {
                $q->whereJsonContains('talent_groups', $slug);
                if ($includeUnscoped) {
                    $q->orWhereNull('talent_groups');
                }
            });
        }

        return $query->where(function ($q) use ($slug, $includeUnscoped): void {
            $q->whereHas('talentGroupsRelation', fn (Builder $gq) => $gq->where('slug', $slug));
            if (Schema::hasColumn($this->getTable(), 'talent_groups')) {
                $q->orWhereJsonContains('talent_groups', $slug);
            }
            if ($includeUnscoped) {
                $q->orWhereDoesntHave('talentGroupsRelation');
            }
        });
    }

    /**
     * @param array<int,string> $slugs
     */
    public function syncTalentGroupsFromSlugs(array $slugs): void
    {
        if (! Schema::hasTable('engagement_talent_group') || ! Schema::hasTable('talent_groups')) {
            return;
        }

        $normalized = array_values(array_filter(array_unique(array_map(function ($value): string {
            $slug = strtolower(trim((string) $value));
            $slug = str_replace('_', '-', $slug);
            return preg_replace('/\s+/', '-', $slug) ?? $slug;
        }, $slugs)), fn (string $v): bool => $v !== ''));

        $ids = TalentGroup::query()->whereIn('slug', $normalized)->pluck('id')->map(fn ($id) => (int) $id)->all();
        $this->talentGroupsRelation()->sync($ids);
    }

    /**
     * @return array<int,string>|null
     */
    public function resolvedTalentGroupSlugs(): ?array
    {
        if (Schema::hasColumn($this->getTable(), 'talent_groups')) {
            $legacyRaw = $this->attributes['talent_groups'] ?? null;
            if (is_array($legacyRaw)) {
                return $legacyRaw;
            }
            if (is_string($legacyRaw) && trim($legacyRaw) !== '') {
                $decoded = json_decode($legacyRaw, true);
                if (is_array($decoded)) {
                    return $decoded;
                }
            }
        }

        if (! Schema::hasTable('engagement_talent_group') || ! Schema::hasTable('talent_groups')) {
            return null;
        }

        $relation = $this->relationLoaded('talentGroupsRelation')
            ? $this->getRelation('talentGroupsRelation')
            : $this->talentGroupsRelation()->get();

        $slugs = $relation->pluck('slug')->map(fn ($slug) => (string) $slug)->all();

        return $slugs === [] ? null : array_values(array_unique($slugs));
    }

    public function getTalentGroupsAttribute(mixed $value): ?array
    {
        if (is_array($value)) {
            return $value;
        }

        if (is_string($value) && trim($value) !== '') {
            $decoded = json_decode($value, true);
            if (is_array($decoded)) {
                return $decoded;
            }
        }

        return $this->resolvedTalentGroupSlugs();
    }
}
