<?php

namespace App\Http\Controllers\Concerns;

use App\Models\User;

trait ResolvesTalentGroup
{
    /**
     * Talent-group scopes treat an empty slug as "no filter", so a director
     * without a group must be refused instead of seeing every record.
     * An evaluator returns null, which callers pass to forTalentGroup() as
     * "no filter" to act across every talent group.
     */
    protected function directorTalentGroup(User $actor): ?string
    {
        if ($actor->isEvaluator()) {
            return null;
        }

        $slug = trim((string) $actor->talent_group);
        abort_if($slug === '', 403, 'Your account is not assigned to a talent group.');

        return $slug;
    }
}
