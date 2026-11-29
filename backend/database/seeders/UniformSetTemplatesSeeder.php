<?php

namespace Database\Seeders;

use App\Models\Product;
use Illuminate\Database\Seeder;

class UniformSetTemplatesSeeder extends Seeder
{
    public function run(): void
    {
        $templates = [
            [
                'name' => 'Type A Barong',
                'description' => 'Band uniform template: Type A Barong.',
                'talent_group' => 'marching-band',
                'uniform_set' => 'Type A',
            ],
            [
                'name' => 'Type A Black Gala',
                'description' => 'Band uniform template: Type A Black Gala.',
                'talent_group' => 'marching-band',
                'uniform_set' => 'Type A',
            ],
            [
                'name' => 'Type A Dress Gala',
                'description' => 'Majorettes uniform template: Type A Dress Gala.',
                'talent_group' => 'majorettes',
                'uniform_set' => 'Type A',
            ],
            [
                'name' => 'Type C Red Dress',
                'description' => 'Majorettes uniform template: Type C Red Dress.',
                'talent_group' => 'majorettes',
                'uniform_set' => 'Type C',
            ],
            [
                'name' => 'Barong',
                'description' => 'Glee club uniform template: Barong.',
                'talent_group' => 'glee-club',
                'uniform_set' => 'Type A',
            ],
            [
                'name' => 'Type C Polo Shirt',
                'description' => 'Glee club uniform template: Type C Polo Shirt.',
                'talent_group' => 'glee-club',
                'uniform_set' => 'Type C',
            ],
        ];

        foreach ($templates as $template) {
            Product::query()->updateOrCreate(
                [
                    'name' => $template['name'],
                    'type' => 'uniform',
                    'talent_group' => $template['talent_group'],
                ],
                [
                    'description' => $template['description'],
                    'quantity' => 1,
                    'price' => 0,
                    'assigned_to' => null,
                    'condition' => 'good',
                    'status' => 'available',
                    'serial_number' => null,
                    'property_type' => 'university',
                    'instrument_type' => null,
                    'accessory_type' => null,
                    'uniform_set' => $template['uniform_set'],
                ]
            );
        }

        $this->command?->info('Uniform templates created/updated for marching-band, glee-club, and majorettes.');
    }
}
