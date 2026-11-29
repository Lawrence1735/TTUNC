<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Interview extends Model
{
    use HasFactory;

    protected $fillable = [
        'application_id',
        'reviewer_id',
        'scheduled_at',
        'venue',
        'notes',
        'outcome',
        'outcome_notes',
        'evaluation',
        'completed_at',
        'attendance',
        'attendance_recorded_at',
        'attendance_recorded_by',
    ];

    protected $casts = [
        'scheduled_at' => 'datetime',
        'completed_at' => 'datetime',
        'attendance_recorded_at' => 'datetime',
        'evaluation' => 'array',
    ];

    public function application(): BelongsTo
    {
        return $this->belongsTo(Application::class);
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewer_id');
    }

    public function evaluationHistories(): HasMany
    {
        return $this->hasMany(InterviewEvaluationHistory::class)->latest('superseded_at');
    }
}
