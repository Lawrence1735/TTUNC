<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        RateLimiter::for('auth', function (Request $request): array {
            $limits = [
                Limit::perMinute(30)->by('auth-ip:'.$request->ip()),
            ];
            $email = Str::lower(trim((string) $request->input('email')));

            if ($email !== '') {
                $emailKey = hash('sha256', $email);
                $limits[] = Limit::perMinute(5)->by(
                    'auth-ip-email:'.$request->ip().':'.$request->path().':'.$emailKey
                );
            }

            return $limits;
        });
    }
}
