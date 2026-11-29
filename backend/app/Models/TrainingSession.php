<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TrainingSession extends Model
{
    protected $fillable = [
        'session_date',
        'talent_group',
        'no_practice',
    ];

    protected $casts = [
        'session_date' => 'date',
        'no_practice' => 'boolean',
    ];
}
