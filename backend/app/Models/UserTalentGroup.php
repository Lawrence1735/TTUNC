<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserTalentGroup extends Model
{
    protected $fillable = ['user_id', 'talent_group'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
