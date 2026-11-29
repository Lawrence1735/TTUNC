<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Schema;

class Document extends Model
{
    protected $fillable = [
        'title',
        'file_path',
        'file_name',
        'file_size',
        'file_size_bytes',
        'file_type',
        'category',
        'talent_group_id',
        'talent_group',
        'related_to',
        'related_id',
        'uploaded_by',
        'description',
        'tags',
        'status',
        'user_id',
    ];

    protected $casts = [
        'tags'          => 'array',
        'file_size_bytes' => 'integer',
        'uploaded_date' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function talentGroup(): BelongsTo
    {
        return $this->belongsTo(TalentGroup::class);
    }

    public function scopeForTalentGroup(Builder $query, ?string $slug): Builder
    {
        if ($slug === null || $slug === '') {
            return $query;
        }

        if (! Schema::hasTable('talent_groups') || ! Schema::hasColumn($this->getTable(), 'talent_group_id')) {
            return $query->where('talent_group', $slug);
        }

        return $query->whereHas('talentGroup', fn (Builder $q) => $q->where('slug', $slug));
    }

    public function getTalentGroupAttribute(mixed $value): ?string
    {
        if (is_string($value) && trim($value) !== '') {
            return trim($value);
        }

        if (! Schema::hasTable('talent_groups')) {
            return null;
        }

        $loaded = $this->getRelationValue('talentGroup');
        if ($loaded && isset($loaded->slug) && is_string($loaded->slug)) {
            return $loaded->slug;
        }

        $talentGroupId = (int) ($this->attributes['talent_group_id'] ?? 0);
        if ($talentGroupId <= 0) {
            return null;
        }

        $slug = TalentGroup::query()->whereKey($talentGroupId)->value('slug');
        return is_string($slug) ? $slug : null;
    }

    public function setTalentGroupAttribute(mixed $value): void
    {
        $slug = strtolower(trim((string) ($value ?? '')));

        if (Schema::hasColumn($this->getTable(), 'talent_group')) {
            $this->attributes['talent_group'] = $slug !== '' ? $slug : null;
        }

        if (! Schema::hasColumn($this->getTable(), 'talent_group_id')) {
            return;
        }

        if ($slug === '' || ! Schema::hasTable('talent_groups')) {
            $this->attributes['talent_group_id'] = null;
            return;
        }

        $id = TalentGroup::query()->where('slug', $slug)->value('id');
        $this->attributes['talent_group_id'] = $id ? (int) $id : null;
    }
}
