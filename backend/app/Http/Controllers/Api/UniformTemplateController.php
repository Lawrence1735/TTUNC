<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\UniformTemplate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UniformTemplateController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = UniformTemplate::query()->orderBy('set_name');
        $user = $request->user();
        if ($user && $user->isDirectorOrEvaluator() && ! $user->isEvaluator()) {
            $query->where('talent_group', $user->talent_group);
        }

        return response()->json(['data' => $query->get()->map(fn (UniformTemplate $template) => $this->present($template))]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'set_name' => ['required', 'string', 'max:100'],
            'property_type' => ['required', 'in:unc-property,personal-owned'],
            'parts' => ['required', 'array', 'min:1', 'max:50'],
            'parts.*' => ['required', 'string', 'max:40', 'distinct'],
        ]);

        $user = $request->user();
        $talentGroup = null;
        if ($user && $user->isEvaluator()) {
            // Evaluators act across groups, so the template is filed under the group named in the payload (if any).
            $group = $request->input('talent_group');
            $talentGroup = is_string($group) && trim($group) !== '' ? trim($group) : null;
        } elseif ($user && $user->role === 'director') {
            $talentGroup = $user->talent_group;
        }
        abort_if($user && $user->role === 'director' && trim((string) $talentGroup) === '', 403, 'A talent group is required to manage inventory.');

        $template = UniformTemplate::query()->firstOrCreate(
            ['talent_group' => $talentGroup, 'set_name' => trim($data['set_name'])],
            ['property_type' => $data['property_type'], 'parts' => array_values($data['parts'])],
        );

        return response()->json(['data' => $this->present($template)], $template->wasRecentlyCreated ? 201 : 200);
    }

    private function present(UniformTemplate $template): array
    {
        return [
            'id' => $template->id,
            'set_name' => $template->set_name,
            'property_type' => $template->property_type,
            'parts' => $template->parts,
            'created_at' => $template->created_at?->toISOString(),
        ];
    }
}
