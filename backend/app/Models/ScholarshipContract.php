<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ScholarshipContract extends Model
{
    public const STATUS_GRADES_REQUESTED = 'grades_requested';
    public const STATUS_NOT_ELIGIBLE = 'not_eligible';
    public const STATUS_READY = 'ready_for_evaluation';
    public const STATUS_SCHEDULED = 'evaluation_scheduled';
    public const STATUS_EVALUATED = 'evaluated';
    public const STATUS_PENDING_ENDORSEMENT = 'pending_cultural_endorsement';
    public const STATUS_PENDING_APPROVAL = 'pending_ssfgo_approval';
    public const STATUS_COMPLETED = 'completed';
    public const STATUS_LAPSED = 'lapsed';

    protected $fillable = [
        'user_id',
        'semester',
        'year',
        'status',
        'eligibility_reason',
        'requested_by',
        'requested_at',
        'supplied_by',
        'supplied_at',
        'evaluation_scheduled_at',
        'evaluation_venue',
        'reschedule_reason',
        'scheduled_by',
        'form_snapshot',
        'signature_path',
        'signed_at',
        'director_signature_path',
        'director_signed_at',
        'director_signed_by',
        'scholarship_percentage',
        'evaluation_notes',
        'evaluated_by',
        'evaluated_at',
        'signing_deadline_at',
        'last_reminded_at',
        'endorsed_by',
        'endorsed_at',
        'approved_by',
        'approved_at',
        'approver_signature_path',
        'endorser_signature_path',
        'acknowledged_at',
    ];

    protected $casts = [
        'year' => 'integer',
        'scholarship_percentage' => 'integer',
        'form_snapshot' => 'array',
        'requested_at' => 'datetime',
        'supplied_at' => 'datetime',
        'evaluation_scheduled_at' => 'datetime',
        'signed_at' => 'datetime',
        'director_signed_at' => 'datetime',
        'evaluated_at' => 'datetime',
        'signing_deadline_at' => 'datetime',
        'last_reminded_at' => 'datetime',
        'approved_at' => 'datetime',
        'acknowledged_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    public function evaluator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'evaluated_by');
    }

    public function endorser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'endorsed_by');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function directorSigner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'director_signed_by');
    }
}
