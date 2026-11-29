<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Application;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\Response;

class PhotoController extends Controller
{
    private const PATH_PATTERN = '/^(application|profile)-photos\/[A-Za-z0-9][A-Za-z0-9._-]*$/';

    private const URL_TTL_MINUTES = 30;

    public static function signedUrlFor(?string $path, User $viewer): ?string
    {
        if ($path === null || ! self::isValidPath($path) || ! self::viewerCanAccess($viewer, $path)) {
            return null;
        }

        return URL::temporarySignedRoute('photos.show', now()->addMinutes(self::URL_TTL_MINUTES), ['path' => $path]);
    }

    public function sign(Request $request): JsonResponse
    {
        $path = (string) $request->query('path', '');
        abort_unless(self::isValidPath($path), Response::HTTP_NOT_FOUND);

        $url = self::signedUrlFor($path, $request->user());
        abort_if($url === null, Response::HTTP_FORBIDDEN);

        return response()->json(['data' => ['url' => $url]]);
    }

    public function show(Request $request): Response
    {
        $path = (string) $request->query('path', '');
        abort_unless(self::isValidPath($path), Response::HTTP_NOT_FOUND);

        foreach (['private', 'public'] as $disk) {
            if (Storage::disk($disk)->exists($path)) {
                return Storage::disk($disk)->response($path);
            }
        }

        abort(Response::HTTP_NOT_FOUND);
    }

    private static function isValidPath(string $path): bool
    {
        return preg_match(self::PATH_PATTERN, $path) === 1;
    }

    private static function viewerCanAccess(User $viewer, string $path): bool
    {
        if ($viewer->isEvaluator() || in_array($viewer->role, ['ssfgo', 'cultural_arts_head'], true)) {
            return true;
        }

        $viewerGroup = trim((string) $viewer->talent_group);

        $application = Application::query()->where('photo_path', $path)->latest('id')->first();
        if ($application !== null) {
            if ((int) $application->user_id === (int) $viewer->id) {
                return true;
            }

            return $viewer->isDirectorOrEvaluator()
                && $viewerGroup !== ''
                && Application::query()
                    ->whereKey((int) $application->id)
                    ->forTalentGroup($viewerGroup)
                    ->exists();
        }

        if (! Schema::hasColumn('users', 'profile_photo_path')) {
            return false;
        }

        $owner = User::query()->where('profile_photo_path', $path)->first();
        if ($owner === null) {
            return false;
        }

        if ((int) $owner->id === (int) $viewer->id) {
            return true;
        }

        return $viewer->isDirectorOrEvaluator()
            && $viewerGroup !== ''
            && trim((string) $owner->talent_group) === $viewerGroup;
    }
}
