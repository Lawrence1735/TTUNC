<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Schema;

class Trainee extends Model
{
    use HasFactory, SoftDeletes;

    private static ?string $cachedStatusColumn = null;

    protected $fillable = [
        'user_id',
        'application_id',    // FK to applications — null for old members seeded directly
        'completion_rate',   // cached % — update on chapters_completed save
        'status',
        'current_status',
        'chapter_number',
        'chapter',           // human-readable label for current chapter (e.g. "Chapter 5")
        'chapters_completed',
        'instrument',        // source of truth for marching-band classification
        'voice',             // source of truth for glee-club classification
        'deactivation_note',
        'total_expected_sessions',
        'date_joined',
        'final_evaluation_scheduled_at',
        'final_evaluation_venue',
        'renewal_evaluation_scheduled_at',
        'renewal_evaluation_venue',
        'renewal_evaluation_semester',
        'renewal_evaluation_year',
        'is_probationary',
    ];

    protected $casts = [
        'date_joined'        => 'date',
        'chapters_completed' => 'array',
        'final_evaluation_scheduled_at' => 'datetime',
        'renewal_evaluation_scheduled_at' => 'datetime',
        'is_probationary' => 'boolean',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function application(): BelongsTo
    {
        return $this->belongsTo(Application::class);
    }

    public function attendanceRecords(): HasMany
    {
        return $this->hasMany(AttendanceRecord::class);
    }

    public function evaluations(): HasMany
    {
        return $this->hasMany(Evaluation::class);
    }

    public static function statusColumn(): string
    {
        if (self::$cachedStatusColumn !== null) {
            return self::$cachedStatusColumn;
        }

        self::$cachedStatusColumn = Schema::hasColumn('trainees', 'status')
            ? 'status'
            : 'current_status';

        return self::$cachedStatusColumn;
    }

    public function getStatusAttribute(): ?string
    {
        if (array_key_exists('status', $this->attributes)) {
            return $this->attributes['status'];
        }

        return $this->attributes['current_status'] ?? null;
    }

    public function setStatusAttribute(?string $value): void
    {
        if (Schema::hasColumn('trainees', 'status')) {
            $this->attributes['status'] = $value;
        }

        if (Schema::hasColumn('trainees', 'current_status')) {
            $this->attributes['current_status'] = $value;
        }
    }

    public function getCurrentStatusAttribute(): ?string
    {
        if (array_key_exists('current_status', $this->attributes)) {
            return $this->attributes['current_status'];
        }

        return $this->attributes['status'] ?? null;
    }

    public function setCurrentStatusAttribute(?string $value): void
    {
        $this->setStatusAttribute($value);
    }

    public function getResolvedCompletionRateAttribute(): float
    {
        $chapters = $this->chapters_completed;

        if (! is_array($chapters)) {
            $decoded = json_decode((string) $chapters, true);
            $chapters = is_array($decoded) ? $decoded : [];
        }

        if (empty($chapters)) {
            return (float) ($this->completion_rate ?? 0);
        }

        // Denominator is the expected session total, matching the stored completion_rate in TrainingController::updateTrainee.
        $total = max(1, (int) ($this->total_expected_sessions ?? 30));
        $completed = count(array_filter($chapters, fn ($value) => (bool) $value));

        return min(100, ($completed / $total) * 100);
    }
}
