<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class UniformTemplate extends Model
{
    protected $fillable = [
        'talent_group',
        'set_name',
        'property_type',
        'parts',
    ];

    protected $casts = [
        'parts' => 'array',
    ];
}
