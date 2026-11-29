<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class ScholarshipGradeRequest extends Model
{
    protected $fillable = [
        'talent_group',
        'semester',
        'year',
        'status',
        'requested_by',
        'requested_at',
        'fulfilled_by',
        'fulfilled_at',
    ];

    protected $casts = [
        'year' => 'integer',
        'requested_at' => 'datetime',
        'fulfilled_at' => 'datetime',
    ];

    public function scholars(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'scholarship_grade_request_scholars', 'grade_request_id', 'user_id');
    }

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    public function fulfiller(): BelongsTo
    {
        return $this->belongsTo(User::class, 'fulfilled_by');
    }
}