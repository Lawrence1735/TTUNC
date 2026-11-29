<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /** Roles whose holders may carry a post-nominal suffix (e.g. "LPT", "PhD"). */
    public const SUFFIX_ROLES = ['ssfgo', 'cultural_arts_head', 'director'];

    protected $fillable = [
        'name',
        'suffix',
        'first_name',
        'middle_name',
        'last_name',
        'email',
        'password',
        'role',
        'is_active',
        'must_change_password',
        'member_status',
        'deactivation_due_at',
        'talent_group_id',
        'talent_group',
        'student_id',
        'birthdate',
        'gender',
        'phone',
        'year_level',
        'course',
        'department',
        'address',
        'permanent_street',
        'permanent_barangay',
        'permanent_city',
        'permanent_province',
        'permanent_region',
        'residing_address',
        'emergency_contact_name',
        'emergency_contact_relationship',
        'emergency_contact_mobile',
        // Note: application_status removed — use Application::status instead
        // Note: training_status removed — use Trainee::status accessor instead
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $appends = ['display_name'];

    /**
     * "Carl Ariel Fausto, LPT" when a suffix is set, otherwise the plain name.
     */
    public function getDisplayNameAttribute(): string
    {
        $name = trim((string) ($this->attributes['name'] ?? ''));
        $suffix = trim((string) ($this->attributes['suffix'] ?? ''));

        return $suffix !== '' ? "{$name}, {$suffix}" : $name;
    }

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password'          => 'hashed',
            'is_active'         => 'boolean',
            'must_change_password' => 'boolean',
        ];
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

    public function isEvaluator(): bool
    {
        return $this->role === \App\Support\Roles::EVALUATOR;
    }

    public function isDirectorOrEvaluator(): bool
    {
        return in_array($this->role, \App\Support\Roles::DIRECTOR_LEVEL, true);
    }

    /** Evaluators manage every talent group; a director manages only their own. */
    public function canManageTalentGroup(?string $talentGroup): bool
    {
        if ($this->isEvaluator()) {
            return true;
        }

        $group = trim((string) $talentGroup);

        return $this->role === \App\Support\Roles::DIRECTOR
            && $group !== ''
            && $group === (string) $this->talent_group;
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

    /**
     * @param array<int,string> $slugs
     */
    public function scopeForTalentGroups(Builder $query, array $slugs): Builder
    {
        $slugs = array_values(array_filter(array_unique(array_map('strval', $slugs)), fn (string $v): bool => $v !== ''));
        if ($slugs === []) {
            return $query;
        }

        if (! Schema::hasTable('talent_groups') || ! Schema::hasColumn($this->getTable(), 'talent_group_id')) {
            return $query->whereIn('talent_group', $slugs);
        }

        return $query->whereHas('talentGroup', fn (Builder $q) => $q->whereIn('slug', $slugs));
    }

    public function trainee(): HasOne
    {
        return $this->hasOne(Trainee::class);
    }

    public function applications(): HasMany
    {
        return $this->hasMany(Application::class);
    }

    public function reviewedInterviews(): HasMany
    {
        return $this->hasMany(Interview::class, 'reviewer_id');
    }

    public function evaluations(): HasMany
    {
        return $this->hasMany(Evaluation::class, 'evaluator_id');
    }

    public function engagementExcuses(): HasMany
    {
        return $this->hasMany(EngagementExcuse::class);
    }

    public function userTalentGroups(): HasMany
    {
        return $this->hasMany(UserTalentGroup::class);
    }

    public function positionAssignments(): HasMany
    {
        return $this->hasMany(PositionAssignment::class);
    }
}
