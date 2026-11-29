<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Schema;

/**
 * @property int         $id
 * @property int|null    $user_id
 * @property string      $talent_group
 * @property string      $status            pending|interview_scheduled|approved|rejected
 * @property string      $applicant_name    Denorm — always stored (mirrors user.name once account exists)
 * @property string      $applicant_email   Denorm — always stored
 * @property string|null $applicant_student_id
 * @property \Carbon\Carbon $applied_at
 */
class Application extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'user_id',
        'talent_group_id',
        'talent_group',
        'status',
        // Applicant info (denorm; required even when user_id is set so application is self-contained)
        'applicant_name',
        'applicant_email',
        'applicant_student_id',
        'applicant_phone',
        'applicant_birthdate',
        'applicant_address',
        'residing_address',
        'applicant_gender',
        'applicant_year_level',
        'applicant_course',
        'applicant_department',
        'guardian_name',
        'guardian_phone',
        'guardian_relationship',
        'photo_path',
        // Outcome
        'denial_reason',
        'denial_feedback',
        'approval_notes',
        'email_delivery_type',
        'email_delivery_status',
        'email_sent_at',
        'applied_at',
        // Removed (not part of the application form):
        //   social_media, vocal_range, primary_dance_genre, years_of_experience, documents, portfolio_url
    ];

    protected $casts = [
        'applied_at'          => 'datetime',
        'applicant_birthdate' => 'date',
        'email_sent_at' => 'datetime',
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

    public function interview(): HasOne
    {
        return $this->hasOne(Interview::class);
    }
}
