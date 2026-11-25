<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Services\MemberAccessPolicy;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class EnsureMemberCanAccessApplication
{
    private const PASSWORD_CHANGE_ALLOWED_ROUTES = ['me', 'logout', 'auth.change-password'];

    public function __construct(private MemberAccessPolicy $memberAccess)
    {
    }

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user === null) {
            return $next($request);
        }

        $message = $this->memberAccess->blockedMessage($user);
        if ($message === null) {
            if ($user->must_change_password === true && ! $request->routeIs(...self::PASSWORD_CHANGE_ALLOWED_ROUTES)) {
                return response()->json([
                    'code' => 'password_change_required',
                    'message' => 'You must change your temporary password before continuing.',
                ], Response::HTTP_FORBIDDEN);
            }

            return $next($request);
        }

        $user->tokens()->delete();

        return response()->json([
            'code' => 'account_access_disabled',
            'message' => $message,
        ], Response::HTTP_UNAUTHORIZED);
    }
}
