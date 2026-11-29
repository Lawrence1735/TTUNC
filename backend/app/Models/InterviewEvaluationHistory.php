<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InterviewEvaluationHistory extends Model
{
    protected $fillable = [
        'interview_id',
        'reviewer_id',
        'outcome',
        'outcome_notes',
        'evaluation',
        'completed_at',
        'superseded_at',
    ];

    protected $casts = [
        'evaluation' => 'array',
        'completed_at' => 'datetime',
        'superseded_at' => 'datetime',
    ];

    public function interview(): BelongsTo
    {
        return $this->belongsTo(Interview::class);
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewer_id');
    }
}
