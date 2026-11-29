<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class UniformPiece extends Model
{
    protected $fillable = [
        'product_id',
        'piece_key',
        'label',
        'size',
        'serial_number',
        'condition',
        'lifecycle_status',
        'disposal_reason',
        'disposal_requested_at',
        'disposal_approved_by',
        'return_requested_at',
        'returned_at',
    ];

    protected function casts(): array
    {
        return [
            'disposal_requested_at' => 'datetime',
            'return_requested_at' => 'datetime',
            'returned_at' => 'datetime',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function lifecycleEvents(): HasMany
    {
        return $this->hasMany(ProductLifecycleEvent::class, 'uniform_piece_id')->latest();
    }
}
