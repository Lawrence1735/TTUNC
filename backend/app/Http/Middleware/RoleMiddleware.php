<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RoleMiddleware
{
    /**
     * Handle an incoming request.
     *
     * @param  string  ...$roles  Allowed roles (e.g. 'director', 'ssfgo', 'cultural_arts_head')
     */
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();

        // An evaluator is a director of every talent group, so director-gated routes admit them too.
        if (in_array(\App\Support\Roles::DIRECTOR, $roles, true)) {
            $roles = array_values(array_unique(array_merge($roles, \App\Support\Roles::DIRECTOR_LEVEL)));
        }

        if (!$user || !in_array($user->role, $roles, true)) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        return $next($request);
    }
}
