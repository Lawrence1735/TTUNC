<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AcademicTerm extends Model
{
    protected $fillable = [
        'semester',
        'year',
        'is_current',
    ];

    protected $casts = [
        'year' => 'integer',
        'is_current' => 'boolean',
    ];
}
