<?php

namespace Database\Factories;

use App\Models\Application;
use App\Models\Interview;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Interview>
 */
class InterviewFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'application_id' => Application::factory(),
            'reviewer_id' => User::factory(),
            'scheduled_at' => fake()->dateTimeBetween('+1 day', '+30 days'),
            'venue' => fake()->randomElement(['Room 101', 'Main Hall', 'Online']),
            'notes' => fake()->optional()->sentence(),
            'outcome' => 'pending',
            'outcome_notes' => null,
            'evaluation' => null,
            'completed_at' => null,
        ];
    }
}
