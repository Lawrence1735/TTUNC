<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class AcademicRecord extends Model
{
    protected $fillable = [
        'user_id',
        'student_id',
        'semester',
        'year',
        'course',
        'gpa',
        'grades',
        'source_file',
        'import_batch_id',
        'imported_by',
    ];

    protected $casts = [
        'year' => 'integer',
        'gpa' => 'float',
        'grades' => 'array',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function importer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'imported_by');
    }

    public function audits(): HasMany
    {
        return $this->hasMany(AcademicRecordAudit::class);
    }
}