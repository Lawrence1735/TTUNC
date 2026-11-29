<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ScholarshipRenewalReport extends Model
{
    protected $fillable = [
        'talent_group',
        'semester',
        'year',
        'results',
        'status',
        'submitted_by',
        'submitted_at',
        'confirmed_by',
        'confirmed_at',
        'approved_by',
        'approved_at',
    ];

    protected $casts = [
        'results' => 'array',
        'year' => 'integer',
        'submitted_at' => 'datetime',
        'confirmed_at' => 'datetime',
        'approved_at' => 'datetime',
    ];

    public function submitter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'submitted_by');
    }

    public function confirmer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'confirmed_by');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}