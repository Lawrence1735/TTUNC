<?php

namespace App\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Schema;

class Product extends Model
{
    protected $fillable = [
        'name',
        'description',
        'quantity',
        'price',
        'assigned_to',
        'type',
        'condition',
        'status',
        'lifecycle_status',
        'sanitation_status',
        'disposal_reason',
        'disposal_requested_at',
        'disposed_at',
        'disposal_approved_by',
        'disposal_remarks',
        'talent_group_id',
        'talent_group',
        'item_no',
        'property_tag',
        'property_tag',
        'serial_number',
        'is_personal_owned',
        'property_type',
        'instrument_type',
        'accessory_type',
        'uniform_set',
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'is_personal_owned' => 'boolean',
        'item_no' => 'integer',
    ];

    public function assignedTo()
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function lifecycleEvents()
    {
        return $this->hasMany(ProductLifecycleEvent::class)->latest();
    }

    public function uniformPieces()
    {
        return $this->hasMany(UniformPiece::class)->orderBy('id');
    }

    public function scopeAssignedTo($query, $userId)
    {
        return $query->where('assigned_to', $userId);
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
