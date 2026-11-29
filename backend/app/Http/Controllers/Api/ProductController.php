<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductLifecycleEvent;
use App\Models\Scholarship;
use App\Models\TalentGroup;
use App\Models\Trainee;
use App\Models\UniformPiece;
use App\Models\User;
use App\Services\NotificationService;
use App\Support\Roles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProductController extends Controller
{
    public function __construct(private NotificationService $notifications)
    {
    }

    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $user = $request->user();
        $relations = ['assignedTo'];
        if (Schema::hasTable('trainees')) {
            $relations[] = 'assignedTo.trainee';
        }
        $query = $this->visibleProductsQuery($request)->with($relations);

        if ($request->filled('assigned_to')) {
            $query->where('assigned_to', $request->input('assigned_to'));
        }

        return $query->get()->each(fn (Product $product) => $this->addReturnReviewFlags($product));
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        $data = $request->validate([
            'name'            => ['required', 'string', 'max:255'],
            'property_tag'    => [Rule::requiredIf(fn () => $request->input('type', 'instrument') !== 'accessory'), 'nullable', 'string', 'max:100', 'unique:products,property_tag'],
            'is_personal_owned' => ['sometimes', 'boolean'],
            'description'     => ['nullable', 'string'],
            'quantity'        => ['nullable', 'integer', 'min:0'],
            'price'           => ['nullable', 'numeric', 'min:0'],
            'assigned_to'     => ['nullable', 'exists:users,id'],
            'type'            => ['nullable', 'in:uniform,instrument,accessory'],
            'condition'       => ['nullable', 'in:excellent,good,fair,needs_repair'],
            'status'          => ['nullable', 'in:available,assigned,borrowed,return_pending,returned,lost,damaged'],
            'talent_group'    => ['nullable', 'string', 'max:100'],
            'serial_number'   => ['nullable', 'string', 'max:255'],
            'property_type'   => ['nullable', 'string', 'max:100'],
            'instrument_type' => ['nullable', 'string', 'max:100'],
            'accessory_type'  => ['nullable', 'string', 'max:100'],
            'uniform_set'     => ['nullable', 'string', 'max:100'],
            'pieces'          => ['nullable', 'array', 'max:50'],
            'pieces.*.key'    => ['required', 'string', 'max:40', 'distinct'],
            'pieces.*.label'  => ['nullable', 'string', 'max:80'],
            'pieces.*.size'   => ['nullable', 'string', 'max:20'],
            'pieces.*.serial_number' => ['nullable', 'string', 'max:255'],
        ]);

        $pieces = $data['pieces'] ?? [];
        unset($data['pieces']);

        $user = $request->user();
        // Evaluators skip this branch and file the record under the payload's talent_group.
        if ($user && $user->role === 'director') {
            abort_if(trim((string) $user->talent_group) === '', 403, 'A talent group is required to manage inventory.');
            $data['talent_group'] = $user->talent_group;
            $data['talent_group_id'] = (int) ($user->talent_group_id ?? 0) ?: null;
        } elseif (array_key_exists('talent_group', $data)) {
            $data['talent_group_id'] = $this->resolveTalentGroupId($data['talent_group']);
        }

        $statusWasProvided = array_key_exists('status', $data);
        $data['quantity'] = $data['quantity'] ?? 1;
        $data['price'] = $data['price'] ?? 0;
        $data['type'] = $data['type'] ?? 'instrument';
        $data['condition'] = $data['condition'] ?? 'good';
        if ($data['type'] === 'instrument') {
            $this->ensureInstrumentTalentGroup((string) ($data['talent_group'] ?? ''));
        }
        $this->ensureInventoryTypeAllowed((string) $data['type'], (string) ($data['talent_group'] ?? ''));

        // Keep assignment and status coherent on create, mirroring update() behavior.
        if (array_key_exists('assigned_to', $data) && ! $statusWasProvided) {
            $data['status'] = ! empty($data['assigned_to']) ? 'assigned' : 'available';
        } else {
            $data['status'] = $data['status'] ?? 'available';
        }

        if (array_key_exists('assigned_to', $data) && ! empty($data['assigned_to'])) {
            $this->ensureAssigneeIsActive((int) $data['assigned_to']);
            $this->ensureAssigneeMatchesTalentGroup((int) $data['assigned_to'], (string) ($data['talent_group'] ?? ''));
            if ($data['type'] === 'instrument') {
                $this->ensureInstrumentMatchesMember(
                    (int) $data['assigned_to'],
                    (string) ($data['instrument_type'] ?? ''),
                    (string) ($data['talent_group'] ?? ''),
                );
                $this->ensureNoOtherInstrumentAssignment((int) $data['assigned_to']);
            }
            if ($data['type'] === 'uniform' && (
                !in_array((string) $data['condition'], ['excellent', 'good'], true)
            )) {
                return response()->json(['message' => 'Uniforms must be clean and in good condition before issue.'], 422);
            }
            if (array_key_exists('status', $data) && $data['status'] !== 'assigned') {
                return response()->json(['message' => 'Newly assigned items must use the assigned status.'], 422);
            }
            $data['status'] = 'assigned';
        } elseif (in_array((string) ($data['status'] ?? ''), ['assigned', 'borrowed', 'return_pending'], true)) {
            return response()->json(['message' => 'An item must be assigned before using this status.'], 422);
        }

        if (! empty($pieces) && $data['type'] !== 'uniform') {
            return response()->json(['message' => 'Only uniform sets can have pieces.'], 422);
        }

        $product = DB::transaction(function () use ($data, $pieces) {
            $data['item_no'] = (int) Product::query()->lockForUpdate()->max('item_no') + 1;

            $this->ensurePieceSerialsAvailable($pieces);

            $product = Product::create($data);
            $serials = [];
            foreach ($pieces as $piece) {
                $serial = trim((string) ($piece['serial_number'] ?? '')) ?: $this->nextUniformPieceSerial((string) $data['name'], (string) $piece['key']);
                $serials[] = $serial;
                $product->uniformPieces()->create([
                    'piece_key' => $piece['key'],
                    'label' => $piece['label'] ?? null,
                    'size' => $piece['size'] ?? null,
                    'serial_number' => $serial,
                ]);
            }
            if ($serials !== [] && empty($product->serial_number)) {
                $product->forceFill(['serial_number' => implode(', ', $serials)])->save();
            }

            return $product;
        })->load('assignedTo');
        if (! empty($product->assigned_to)) {
            $this->recordLifecycleEvent($product, $request, 'issued', null, (string) $product->lifecycle_status, (string) $product->condition, null, [
                'issued_to' => (int) $product->assigned_to,
            ]);
        }

        $talentGroups = $this->resolveProductTalentGroups($product);
        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Inventory item added',
            $product->name . ' was added to inventory.',
            'inventory',
            (string) $product->id,
            '/dashboard?view=admin&section=member-profile',
            null,
            (int) ($request->user()?->id ?? 0),
        );

        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            $talentGroups,
            'Inventory item added',
            $product->name . ' was added to inventory.',
            'inventory',
            (string) $product->id,
            '/dashboard?view=director&section=member-profile',
            (int) ($request->user()?->id ?? 0),
        );

        if (!empty($product->assigned_to)) {
            $type = $product->type === 'instrument' ? 'instrument' : 'inventory';
            $actionUrl = $this->memberDashboardViewForUser((int) $product->assigned_to);
            $this->notifications->notifyUser(
                (int) $product->assigned_to,
                'New item assigned',
                'You were assigned ' . $product->name . '.',
                $type,
                (string) $product->id,
                $actionUrl,
            );
        }

        return $product;
    }

    /**
     * Display the specified resource.
     */
    public function show(Request $request, string $id)
    {
        $product = $this->visibleProductsQuery($request)->with('assignedTo.trainee')->findOrFail($id);
        return $this->addReturnReviewFlags($product);
    }

    public function assignAccessory(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'assigned_to' => ['required', 'integer', 'exists:users,id'],
            'quantity' => ['required', 'integer', 'min:1'],
        ]);

        $assignedProduct = DB::transaction(function () use ($request, $id, $data): Product {
            $stock = $this->managedProductsQuery($request)
                ->where('type', 'accessory')
                ->lockForUpdate()
                ->findOrFail($id);
            $talentGroup = (string) ($stock->talent_group ?? '');

            $this->ensureInventoryTypeAllowed('accessory', $talentGroup);
            if (strtolower(trim($talentGroup)) !== 'majorettes') {
                abort(422, 'Only Majorettes accessories can be assigned through this action.');
            }
            if ((int) ($stock->assigned_to ?? 0) > 0 || ! in_array((string) $stock->status, ['available', 'returned'], true)) {
                abort(422, 'Only unassigned available accessories can be issued.');
            }
            if ((string) ($stock->lifecycle_status ?? 'active') !== 'active') {
                abort(422, 'Only active accessories can be issued.');
            }

            $quantity = (int) $data['quantity'];
            if ($quantity > (int) $stock->quantity) {
                abort(422, 'The requested quantity exceeds the available accessory stock.');
            }

            $assignedTo = (int) $data['assigned_to'];
            $this->ensureAssigneeIsActive($assignedTo);
            $this->ensureAssigneeMatchesTalentGroup($assignedTo, $talentGroup);

            $assigned = $stock->replicate();
            // Unique identifiers belong to the physical stock row; the issued copy needs its own.
            $assigned->item_no = (int) Product::query()->lockForUpdate()->max('item_no') + 1;
            $assigned->property_tag = null;
            $assigned->quantity = $quantity;
            $assigned->assigned_to = $assignedTo;
            $assigned->status = 'assigned';
            $assigned->save();

            $stock->quantity = (int) $stock->quantity - $quantity;
            $stock->save();

            $this->recordLifecycleEvent($assigned, $request, 'issued', 'available', 'assigned', (string) $assigned->condition, null, [
                'issued_to' => $assignedTo,
                'issued_quantity' => $quantity,
                'source_product_id' => (int) $stock->id,
            ]);

            return $assigned->load('assignedTo');
        });

        $talentGroups = $this->resolveProductTalentGroups($assignedProduct);
        $assignmentMessage = $assignedProduct->name . ' (' . (int) $assignedProduct->quantity . ') was assigned to a Majorettes member.';
        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Accessory assigned',
            $assignmentMessage,
            'inventory',
            (string) $assignedProduct->id,
            '/dashboard?view=admin&section=member-profile',
            null,
            (int) ($request->user()?->id ?? 0),
        );
        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            $talentGroups,
            'Accessory assigned',
            $assignmentMessage,
            'inventory',
            (string) $assignedProduct->id,
            '/dashboard?view=director&section=member-profile',
            (int) ($request->user()?->id ?? 0),
        );
        $this->notifications->notifyUser(
            (int) $assignedProduct->assigned_to,
            'New accessory assigned',
            'You were assigned ' . $assignedProduct->name . ' (' . (int) $assignedProduct->quantity . ').',
            'inventory',
            (string) $assignedProduct->id,
            $this->memberDashboardViewForUser((int) $assignedProduct->assigned_to),
        );

        return response()->json(['data' => $assignedProduct], 201);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, string $id)
    {
        $product = $this->managedProductsQuery($request)->findOrFail($id);
        $beforeAssignedTo = (int) ($product->assigned_to ?? 0);
        $beforeStatus = (string) ($product->status ?? '');
        $beforeCondition = (string) ($product->condition ?? '');

        $data = $request->validate([
            'name'            => ['sometimes', 'required', 'string', 'max:255'],
            'property_tag'    => ['sometimes', 'required', 'string', 'max:100', Rule::unique('products', 'property_tag')->ignore($product->id)],
            'is_personal_owned' => ['sometimes', 'boolean'],
            'description'     => ['sometimes', 'nullable', 'string'],
            'quantity'        => ['sometimes', 'integer', 'min:0'],
            'price'           => ['sometimes', 'numeric', 'min:0'],
            'assigned_to'     => ['sometimes', 'nullable', 'exists:users,id'],
            'type'            => ['sometimes', 'in:uniform,instrument,accessory'],
            'condition'       => ['sometimes', 'in:excellent,good,fair,needs_repair'],
            'status'          => ['sometimes', 'in:available,assigned,borrowed,return_pending,returned,lost,damaged'],
            'talent_group'    => ['sometimes', 'nullable', 'string', 'max:100'],
            'serial_number'   => ['sometimes', 'nullable', 'string', 'max:255'],
            'property_type'   => ['sometimes', 'nullable', 'string', 'max:100'],
            'instrument_type' => ['sometimes', 'nullable', 'string', 'max:100'],
            'accessory_type'  => ['sometimes', 'nullable', 'string', 'max:100'],
            'uniform_set'     => ['sometimes', 'nullable', 'string', 'max:100'],
        ]);

        $hasAssignmentUpdate = array_key_exists('assigned_to', $data);
        $effectiveAssigneeId = $hasAssignmentUpdate
            ? (int) ($data['assigned_to'] ?? 0)
            : $beforeAssignedTo;
        $effectiveType = (string) ($data['type'] ?? $product->type);
        $effectiveInstrumentType = (string) ($data['instrument_type'] ?? $product->instrument_type ?? '');
        $effectiveTalentGroup = (string) ($data['talent_group'] ?? $product->talent_group ?? '');
        if ($request->user()?->role === 'director') {
            $effectiveTalentGroup = (string) $request->user()->talent_group;
        }
        $this->ensureInventoryTypeAllowed($effectiveType, $effectiveTalentGroup);
        if ($beforeAssignedTo > 0 && $effectiveType !== (string) $product->type) {
            abort(422, 'Return the assigned item before changing its inventory type.');
        }
        if (
            $effectiveType === 'accessory'
            && $hasAssignmentUpdate
            && $effectiveAssigneeId > 0
            && $effectiveAssigneeId !== $beforeAssignedTo
        ) {
            abort(422, 'Use the accessory assignment action to issue stock by quantity.');
        }
        if (
            (string) $product->type === 'accessory'
            && $beforeAssignedTo > 0
            && array_key_exists('quantity', $data)
            && (int) $data['quantity'] !== (int) $product->quantity
        ) {
            abort(422, 'Return the accessory before changing its assigned quantity.');
        }

        if ($effectiveType === 'instrument') {
            $this->ensureInstrumentTalentGroup($effectiveTalentGroup);
            if ($beforeAssignedTo > 0 && $hasAssignmentUpdate && $effectiveAssigneeId > 0 && $effectiveAssigneeId !== $beforeAssignedTo) {
                return response()->json(['message' => 'Complete the return before reassigning this instrument.'], 422);
            }
            $assigneeChanged = $hasAssignmentUpdate && $effectiveAssigneeId !== $beforeAssignedTo;
            $instrumentTypeChanged = isset($data['instrument_type'])
                && $this->normalizeInstrumentType($effectiveInstrumentType)
                    !== $this->normalizeInstrumentType((string) $product->instrument_type);
            if ($effectiveAssigneeId > 0 && ($assigneeChanged || $instrumentTypeChanged || $effectiveType !== (string) $product->type)) {
                $this->ensureInstrumentMatchesMember($effectiveAssigneeId, $effectiveInstrumentType, $effectiveTalentGroup);
            }
        }

        if (
            $effectiveAssigneeId > 0
            && strtolower(trim($effectiveTalentGroup)) !== strtolower(trim((string) $product->talent_group))
        ) {
            $this->ensureAssigneeMatchesTalentGroup($effectiveAssigneeId, $effectiveTalentGroup);
        }

        if ($beforeAssignedTo > 0 && $hasAssignmentUpdate && $effectiveAssigneeId === 0) {
            return response()->json(['message' => 'Complete the return before removing an item assignment.'], 422);
        }

        if (array_key_exists('status', $data)) {
            $requestedStatus = (string) $data['status'];
            if ($requestedStatus === 'returned' && (
                $beforeStatus !== 'returned'
                || $effectiveAssigneeId > 0
            )) {
                return response()->json(['message' => 'Use the complete-return action to record an item return.'], 422);
            }
            if ($beforeStatus === 'return_pending' && $requestedStatus !== 'return_pending') {
                return response()->json(['message' => 'Use the return-request action to cancel or complete a pending return.'], 422);
            }
            if ($requestedStatus === 'return_pending' && (
                !in_array($beforeStatus, ['assigned', 'borrowed'], true)
                || $effectiveAssigneeId <= 0
            )) {
                return response()->json(['message' => 'Only assigned or borrowed items can be marked for return.'], 422);
            }
            if ($requestedStatus === 'available' && $effectiveAssigneeId > 0) {
                return response()->json(['message' => 'An assigned item cannot be marked available. Complete the return first.'], 422);
            }
            if (in_array($requestedStatus, ['assigned', 'borrowed'], true) && $effectiveAssigneeId <= 0) {
                return response()->json(['message' => 'An item must be assigned before using this status.'], 422);
            }
        }

        // Keep assignment and status coherent unless caller explicitly sets status.
        if (array_key_exists('assigned_to', $data) && ! array_key_exists('status', $data)) {
            $data['status'] = ! empty($data['assigned_to']) ? 'assigned' : 'available';
        }

        if (array_key_exists('assigned_to', $data) && ! empty($data['assigned_to'])) {
            $incomingAssignedTo = (int) $data['assigned_to'];
            if (
                $incomingAssignedTo !== $beforeAssignedTo
                || strtolower(trim($effectiveTalentGroup)) !== strtolower(trim((string) $product->talent_group))
            ) {
                $this->ensureAssigneeMatchesTalentGroup($incomingAssignedTo, $effectiveTalentGroup);
            }
            // Enforce active-only assignment for new/reassigned targets, not for no-op edits.
            if ($incomingAssignedTo !== $beforeAssignedTo) {
                $this->ensureAssigneeIsActive($incomingAssignedTo);
                if ((string) $product->lifecycle_status !== 'active') {
                    return response()->json(['message' => 'Only active inventory items can be issued.'], 422);
                }
                if ($product->type === 'instrument') {
                    $this->ensureNoOtherInstrumentAssignment($incomingAssignedTo, (int) $product->id);
                }
                if ($product->type === 'uniform' && (
                    (string) $product->sanitation_status !== 'clean'
                    || ! in_array((string) $product->condition, ['excellent', 'good'], true)
                )) {
                    return response()->json(['message' => 'Uniforms must be clean and in good condition before reissue.'], 422);
                }
            }
        }

        if ($request->user()?->role === 'director') {
            $data['talent_group'] = $request->user()->talent_group;
        }

        if (array_key_exists('talent_group', $data)) {
            $data['talent_group_id'] = $this->resolveTalentGroupId($data['talent_group']);
        }

        $product->update($data);

        $product = $product->fresh();

        if ($afterAssignedTo = (int) ($product->assigned_to ?? 0)) {
            if ($afterAssignedTo !== $beforeAssignedTo) {
                $this->recordLifecycleEvent($product, $request, 'issued', $beforeStatus, (string) $product->status, null, null, [
                    'issued_to' => $afterAssignedTo,
                ]);
            }
        }
        if ($beforeStatus !== 'return_pending' && (string) $product->status === 'return_pending') {
            $this->flagPiecesForReturn($product);
            $this->recordLifecycleEvent($product, $request, 'return_requested', $beforeStatus, 'return_pending', (string) $product->condition, null, [

                'requested_by' => (int) ($request->user()?->id ?? 0),
            ]);
        }

        $talentGroups = $this->resolveProductTalentGroups($product);
        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Inventory item updated',
            $product->name . ' details were updated.',
            'inventory',
            (string) $product->id,
            '/dashboard?view=admin&section=member-profile',
            null,
            (int) ($request->user()?->id ?? 0),
        );

        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            $talentGroups,
            'Inventory item updated',
            $product->name . ' details were updated.',
            'inventory',
            (string) $product->id,
            '/dashboard?view=director&section=member-profile',
            (int) ($request->user()?->id ?? 0),
        );

        $afterAssignedTo = (int) ($product->assigned_to ?? 0);
        if ($afterAssignedTo > 0 && $afterAssignedTo !== $beforeAssignedTo) {
            $type = $product->type === 'instrument' ? 'instrument' : 'inventory';
            $actionUrl = $this->memberDashboardViewForUser($afterAssignedTo);
            $this->notifications->notifyUser(
                $afterAssignedTo,
                'Item assignment updated',
                'You were assigned ' . $product->name . '.',
                $type,
                (string) $product->id,
                $actionUrl,
            );
        }

        if ($beforeAssignedTo > 0 && $beforeAssignedTo !== $afterAssignedTo) {
            $type = $product->type === 'instrument' ? 'instrument' : 'inventory';
            $actionUrl = $this->memberDashboardViewForUser($beforeAssignedTo);
            $this->notifications->notifyUser(
                $beforeAssignedTo,
                'Item assignment updated',
                $product->name . ' is no longer assigned to you.',
                $type,
                (string) $product->id,
                $actionUrl,
            );
        }

        if ($afterAssignedTo > 0 && ($beforeStatus !== (string) ($product->status ?? '') || $beforeCondition !== (string) ($product->condition ?? ''))) {
            $type = $product->type === 'instrument' ? 'instrument' : 'inventory';
            $actionUrl = $this->memberDashboardViewForUser($afterAssignedTo);
            $newStatus = (string) ($product->status ?? '');

            if ($newStatus === 'return_pending') {
                $this->notifications->notifyUser(
                    $afterAssignedTo,
                    'Return required for assigned item',
                    $product->name . ' is now marked for return. Please coordinate handover with your director/admin.',
                    $type,
                    (string) $product->id,
                    $actionUrl,
                );
            } else {
                $this->notifications->notifyUser(
                    $afterAssignedTo,
                    'Assigned item status updated',
                    $product->name . ' is now ' . $newStatus . ' (' . (string) ($product->condition ?? '') . ').',
                    $type,
                    (string) $product->id,
                    $actionUrl,
                );
            }
        }

        return $product->load('assignedTo');
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Request $request, string $id)
    {
        $product = $this->managedProductsQuery($request)->findOrFail($id);
        $assignedTo = (int) ($product->assigned_to ?? 0);
        if ($assignedTo > 0) {
            return response()->json(['message' => 'Complete the return before removing an assigned item.'], 422);
        }
        if (ProductLifecycleEvent::query()->where('product_id', $product->id)->exists()) {
            return response()->json(['message' => 'Inventory with lifecycle history cannot be deleted.'], 422);
        }

        $name = (string) $product->name;
        $type = $product->type === 'instrument' ? 'instrument' : 'inventory';
        $talentGroups = $this->resolveProductTalentGroups($product);

        $product->delete();

        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Inventory item deleted',
            $name . ' was removed from inventory.',
            'inventory',
            (string) $id,
            '/dashboard?view=admin&section=member-profile',
            null,
            (int) ($request->user()?->id ?? 0),
        );

        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            $talentGroups,
            'Inventory item deleted',
            $name . ' was removed from inventory.',
            'inventory',
            (string) $id,
            '/dashboard?view=director&section=member-profile',
            (int) ($request->user()?->id ?? 0),
        );

        if ($assignedTo > 0) {
            $actionUrl = $this->memberDashboardViewForUser($assignedTo);
            $this->notifications->notifyUser(
                $assignedTo,
                'Assigned item removed',
                $name . ' was removed from inventory.',
                $type,
                (string) $id,
                $actionUrl,
            );
        }

        return response()->json(['message' => 'Deleted successfully']);
    }

    /**
     * Return items assigned to a specific user.
     */
    public function productsByUser(User $user)
    {
        return $user->assignedProducts()->with('assignedTo')->get();
    }

    /**
     * Assign a product to a scholar.
     */
    public function assign(Request $request, string $id)
    {
        $product = Product::findOrFail($id);
        $beforeAssignedTo = (int) ($product->assigned_to ?? 0);

        $request->validate([
            'assigned_to' => 'required|exists:users,id',
        ]);

        $assignedTo = (int) $request->input('assigned_to');
        $this->ensureAssigneeIsActive($assignedTo);
        if ($product->type === 'instrument') {
            $this->ensureInstrumentMatchesMember(
                $assignedTo,
                (string) ($product->instrument_type ?? ''),
                (string) ($product->talent_group ?? ''),
            );
            if ($beforeAssignedTo > 0 && $beforeAssignedTo !== $assignedTo) {
                return response()->json(['message' => 'Complete the return before reassigning this instrument.'], 422);
            }
            $this->ensureNoOtherInstrumentAssignment($assignedTo, (int) $product->id);
        }

        if ((string) ($product->lifecycle_status ?? 'active') !== 'active') {
            return response()->json(['message' => 'Only active inventory items can be issued.'], 422);
        }
        if ($product->type === 'uniform' && (
            (string) ($product->sanitation_status ?? 'clean') !== 'clean'
            || ! in_array((string) $product->condition, ['excellent', 'good'], true)
        )) {
            return response()->json(['message' => 'Uniforms must be clean and in good condition before reissue.'], 422);
        }

        $product->assigned_to = $assignedTo;
        if (in_array((string) $product->status, ['available', 'returned', 'return_pending', 'assigned'], true)) {
            $product->status = 'assigned';
        }
        $product->save();
        if ($product->type === 'uniform') {
            $product->uniformPieces()->update(['return_requested_at' => null, 'returned_at' => null]);
        }

        $type = $product->type === 'instrument' ? 'instrument' : 'inventory';

        if ($beforeAssignedTo > 0 && $beforeAssignedTo !== $assignedTo) {
            $actionUrl = $this->memberDashboardViewForUser($beforeAssignedTo);
            $this->notifications->notifyUser(
                $beforeAssignedTo,
                'Item reassigned',
                $product->name . ' was reassigned to another member.',
                $type,
                (string) $product->id,
                $actionUrl,
            );
        }

        $assignedActionUrl = $this->memberDashboardViewForUser($assignedTo);
        $this->notifications->notifyUser(
            $assignedTo,
            'New item assigned',
            'You were assigned ' . $product->name . '.',
            $type,
            (string) $product->id,
            $assignedActionUrl,
        );

        return $product->load('assignedTo');
    }

    /**
     * Scholar/trainee/student requests return of assigned item.
     */
    public function requestReturn(Request $request, string $id): JsonResponse
    {
        $product = Product::with('assignedTo')->findOrFail($id);
        $actor = $request->user();
        $actorId = (int) ($actor?->id ?? 0);

        if ($actorId <= 0 || (int) ($product->assigned_to ?? 0) !== $actorId) {
            return response()->json(['message' => 'You can only request return for your assigned items.'], 403);
        }

        $currentStatus = (string) ($product->status ?? '');
        if (!in_array($currentStatus, ['assigned', 'borrowed'], true)) {
            return response()->json(['message' => 'Only assigned or borrowed items can be marked for return.'], 422);
        }

        $product->status = 'return_pending';
        $product->save();
        $this->flagPiecesForReturn($product);
        $this->recordLifecycleEvent($product, $request, 'return_requested', $currentStatus, 'return_pending', (string) $product->condition, null, [
            'requested_by' => $actorId,
        ]);

        $talentGroups = $this->resolveProductTalentGroups($product);
        $message = ($actor?->name ?? 'A member') . ' requested return for ' . (string) $product->name . '.';

        $this->notifications->notifyRoles(
            ['ssfgo', 'cultural_arts_head'],
            'Inventory return requested',
            $message,
            'inventory',
            (string) $product->id,
            '/dashboard?view=admin&section=member-profile',
            null,
            $actorId,
        );

        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            $talentGroups,
            'Inventory return requested',
            $message,
            'inventory',
            (string) $product->id,
            '/dashboard?view=director&section=member-profile',
            $actorId,
        );

        return response()->json(['data' => $product->load('assignedTo')]);
    }

    /**
     * Assigned member (or director/ssfgo/cultural arts head) cancels a pending return request.
     */
    public function cancelReturn(Request $request, string $id): JsonResponse
    {
        $actor = $request->user();
        $actorId = (int) ($actor?->id ?? 0);
        $actorRole = (string) ($actor?->role ?? '');

        $productQuery = in_array($actorRole, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true)
            ? $this->managedProductsQuery($request)
            : Product::query()->where('assigned_to', $actorId);
        $product = $productQuery->with('assignedTo')->findOrFail($id);

        $assignedUserId = (int) ($product->assigned_to ?? 0);
        if ($assignedUserId <= 0) {
            return response()->json(['message' => 'This item is not currently assigned.'], 422);
        }

        $isManager = in_array($actorRole, [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true);
        if (! $isManager && $actorId !== $assignedUserId) {
            return response()->json(['message' => 'You can only cancel return request for your assigned items.'], 403);
        }

        $currentStatus = (string) ($product->status ?? '');
        if ($currentStatus !== 'return_pending') {
            return response()->json(['message' => 'Only pending return requests can be cancelled.'], 422);
        }

        $lastRequest = ProductLifecycleEvent::query()
            ->where('product_id', $product->id)
            ->where('event_type', 'return_requested')
            ->latest()
            ->first();
        $restoredStatus = in_array((string) ($lastRequest?->from_status ?? ''), ['assigned', 'borrowed'], true)
            ? (string) $lastRequest->from_status
            : 'assigned';

        if ($product->type === 'uniform') {
            $product->uniformPieces()->whereNotNull('return_requested_at')->update(['return_requested_at' => null]);
        }
        $product->status = $restoredStatus;
        $product->save();
        $this->recordLifecycleEvent($product, $request, 'return_request_cancelled', $currentStatus, $restoredStatus, (string) $product->condition, null, [
            'cancelled_by' => $actorId,
        ]);

        $type = $product->type === 'instrument' ? 'instrument' : 'inventory';
        $talentGroups = !empty($product->talent_group) ? [(string) $product->talent_group] : null;
        $message = ($actor?->name ?? 'A member') . ' cancelled return request for ' . (string) $product->name . '.';

        if (! $isManager) {
            $this->notifications->notifyRoles(
                ['ssfgo', 'cultural_arts_head'],
                'Inventory return request cancelled',
                $message,
                'inventory',
                (string) $product->id,
                '/dashboard?view=admin&section=member-profile',
                null,
                $actorId,
            );

            $this->notifications->notifyRolesInTalentGroups(
                ['director'],
                $talentGroups,
                'Inventory return request cancelled',
                $message,
                'inventory',
                (string) $product->id,
                '/dashboard?view=director&section=member-profile',
                $actorId,
            );
        }

        $this->notifications->notifyUser(
            $assignedUserId,
            'Inventory return request cancelled',
            'Return request for ' . (string) $product->name . ' was cancelled.',
            $type,
            (string) $product->id,
            $this->memberDashboardViewForUser($assignedUserId),
        );

        return response()->json(['data' => $product->load('assignedTo')]);
    }

    /**
     * Director/SSFGO/Cultural Arts head completes return after receiving item.
     */
    public function completeReturn(Request $request, string $id): JsonResponse
    {
        $product = $this->managedProductsQuery($request)->with('assignedTo')->findOrFail($id);
        $currentStatus = (string) ($product->status ?? '');

        $data = $request->validate([
            'condition' => ['nullable', 'in:excellent,good,fair,needs_repair,bad'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'pieces' => ['nullable', 'array'],
            'pieces.*.id' => ['required', 'integer'],
            'pieces.*.condition' => ['required', 'in:excellent,good,fair,needs_repair,damaged'],
        ]);

        if (! in_array($currentStatus, ['return_pending', 'assigned', 'borrowed'], true)) {
            return response()->json(['message' => 'Only assigned, borrowed, or pending return items can be completed.'], 422);
        }

        $assignedUserId = (int) ($product->assigned_to ?? 0);
        if ($assignedUserId <= 0 && $currentStatus !== 'return_pending') {
            return response()->json(['message' => 'This item is not currently assigned.'], 422);
        }

        // Only pieces not yet returned are still with the scholar.
        $piecesWithScholar = collect();
        if ($product->type === 'uniform') {
            $piecesWithScholar = $product->uniformPieces()->whereNull('returned_at')->get()->keyBy('id');
        }

        $pieceReturns = collect($data['pieces'] ?? []);
        $returnedPieces = collect();
        if ($pieceReturns->isNotEmpty()) {
            if ($product->type !== 'uniform') {
                return response()->json(['message' => 'Per-piece return conditions only apply to uniform sets.'], 422);
            }
            foreach ($pieceReturns as $pieceReturn) {
                $piece = $piecesWithScholar->get((int) $pieceReturn['id']);
                if (! $piece) {
                    return response()->json(['message' => 'One or more pieces are not with the scholar on this uniform set.'], 422);
                }
                if (in_array((string) $piece->lifecycle_status, ['for_disposal', 'disposed'], true)) {
                    return response()->json(['message' => 'Pieces approved for disposal or already disposed cannot be returned as usable.'], 422);
                }
                $returnedPieces->push([$piece, (string) $pieceReturn['condition']]);
            }
        } elseif ($product->type === 'uniform' && $piecesWithScholar->isNotEmpty()) {
            // Uniform sets are always returned piece by piece; a whole-set return is selected in the modal.
            return response()->json(['message' => 'Select at least one piece to return.'], 422);
        }

        $isPartialReturn = $product->type === 'uniform'
            && $returnedPieces->count() > 0
            && $returnedPieces->count() < $piecesWithScholar->count();

        $beforeLifecycle = (string) ($product->lifecycle_status ?? 'active');

        DB::transaction(function () use ($request, $product, $returnedPieces, $data, $assignedUserId, $currentStatus, $beforeLifecycle, $isPartialReturn): void {
            $returnedAt = now();
            foreach ($returnedPieces as [$piece, $pieceCondition]) {
                $beforePieceStatus = (string) $piece->lifecycle_status;
                $piece->returned_at = $returnedAt;
                $piece->return_requested_at = null;
                if ($pieceCondition !== null) {
                    // "damaged" routes the piece to the MTS disposal list; needs_repair stays active until repaired.
                    $piece->condition = $pieceCondition === 'damaged' ? 'needs_repair' : $pieceCondition;
                    if ($pieceCondition === 'damaged' && $beforePieceStatus === 'active') {
                        $piece->lifecycle_status = 'damaged';
                        $piece->disposal_reason = 'Returned as damaged';
                    }
                }
                $piece->save();
                if ($pieceCondition !== null) {
                    $this->recordLifecycleEvent(
                        $product,
                        $request,
                        'piece_returned',
                        $beforePieceStatus,
                        (string) $piece->lifecycle_status,
                        (string) $piece->condition,
                        trim((string) ($data['notes'] ?? '')),
                        ['piece_key' => $piece->piece_key, 'serial_number' => $piece->serial_number],
                        (int) $piece->id,
                    );
                }
            }

            if ($isPartialReturn) {
                // The scholar keeps the remaining pieces, so the set stays assigned until they are returned too.
                $product->status = 'assigned';
                $product->save();
                $this->syncUniformSetStatus($product);
                $this->recordLifecycleEvent($product, $request, 'partial_returned', $beforeLifecycle, (string) $product->lifecycle_status, (string) $product->condition, trim((string) ($data['notes'] ?? '')), [
                    'returned_by' => $assignedUserId,
                    'pieces_returned' => $returnedPieces->count(),
                    'pieces_remaining' => $product->uniformPieces()->whereNull('returned_at')->count(),
                ]);
                return;
            }

            if ($product->type === 'uniform' && $returnedPieces->isNotEmpty()) {
                // The set condition is the worst condition across all of its pieces, not only the ones returned now.
                $rank = ['excellent' => 0, 'good' => 1, 'fair' => 2, 'needs_repair' => 3];
                $worst = $product->uniformPieces()->get()
                    ->map(fn (UniformPiece $piece) => (string) $piece->condition)
                    ->sortByDesc(fn (string $condition) => $rank[$condition] ?? 0)
                    ->first();
                $product->condition = $worst ?? 'good';
            } elseif (! empty($data['condition'])) {
                $incomingCondition = (string) $data['condition'];
                $product->condition = $incomingCondition === 'bad' ? 'needs_repair' : $incomingCondition;
            }

            $product->assigned_to = null;
            $product->status = 'returned';
            if ($product->type === 'uniform') {
                $product->sanitation_status = 'needs_cleaning';
            }
            $product->save();
            $this->syncUniformSetStatus($product);
            $this->recordLifecycleEvent($product, $request, 'returned', $beforeLifecycle, (string) $product->lifecycle_status, (string) $product->condition, (string) ($data['notes'] ?? ''), [
                'returned_by' => $assignedUserId,
                'sanitation_status' => $product->sanitation_status,
            ]);
        });

        $type = $product->type === 'instrument' ? 'instrument' : 'inventory';
        $notes = trim((string) ($data['notes'] ?? ''));

        if ($assignedUserId > 0 && $isPartialReturn) {
            $this->notifications->notifyUser(
                $assignedUserId,
                'Uniform pieces received',
                (string) $product->name . ' — ' . $returnedPieces->count() . ' piece(s) received. The remaining pieces are still assigned to you.',
                $type,
                (string) $product->id,
                $this->memberDashboardViewForUser($assignedUserId),
            );
        } elseif ($assignedUserId > 0) {
            $this->notifications->notifyUser(
                $assignedUserId,
                'Inventory return completed',
                (string) $product->name . ' was received and marked returned.' . ($notes !== '' ? ' Notes: ' . $notes : ''),
                $type,
                (string) $product->id,
                $this->memberDashboardViewForUser($assignedUserId),
            );
        }

        return response()->json(['data' => $product->load('assignedTo')]);
    }

    public function updateLifecycle(Request $request, string $id): JsonResponse
    {
        $product = $this->managedProductsQuery($request)->findOrFail($id);
        $data = $request->validate([
            'action' => ['required', 'in:mark_damaged,request_disposal,dispose,mark_clean'],
            'reason' => ['required_if:action,mark_damaged,request_disposal,dispose', 'nullable', 'string', 'max:2000'],
            'remarks' => ['nullable', 'string', 'max:2000'],
            'quantity' => ['required_if:action,dispose', 'nullable', 'integer', 'min:1', 'max:' . (int) $product->quantity],
            'condition' => ['nullable', 'in:excellent,good,fair,needs_repair'],
        ]);

        $currentStatus = (string) ($product->lifecycle_status ?? 'active');
        $action = (string) $data['action'];
        $remarks = trim((string) ($data['remarks'] ?? ''));
        $reason = trim((string) ($data['reason'] ?? ''));

        if (in_array($action, ['request_disposal', 'dispose'], true) && ! $request->user()->isDirectorOrEvaluator()) {
            return response()->json(['message' => 'Only directors can approve or record inventory disposal.'], 403);
        }

        if ($action === 'mark_damaged') {
            if ($currentStatus !== 'active') {
                return response()->json(['message' => 'Only active items can be marked damaged.'], 422);
            }
            if ($product->assigned_to) {
                return response()->json(['message' => 'Return the assigned item before marking it damaged.'], 422);
            }
            $product->lifecycle_status = 'damaged';
            $product->condition = $data['condition'] ?? 'needs_repair';
        } elseif ($action === 'request_disposal') {
            if ($currentStatus !== 'damaged') {
                return response()->json(['message' => 'Mark an item damaged or unusable before requesting disposal.'], 422);
            }
            if ((int) $product->quantity <= 0) {
                return response()->json(['message' => 'There is no remaining quantity to approve for disposal.'], 422);
            }
            if ($product->assigned_to) {
                return response()->json(['message' => 'Return the item before requesting disposal.'], 422);
            }
            $product->lifecycle_status = 'for_disposal';
            $product->disposal_reason = $reason;
            $product->disposal_requested_at = now();
            $product->disposal_approved_by = (int) $request->user()->id;
            $product->disposal_remarks = $remarks !== '' ? $remarks : null;
        } elseif ($action === 'dispose') {
            if ($currentStatus !== 'for_disposal') {
                return response()->json(['message' => 'Only items approved for disposal can be disposed.'], 422);
            }
            if ($product->assigned_to) {
                return response()->json(['message' => 'Return the item before disposing of it.'], 422);
            }
            $disposedQuantity = (int) $data['quantity'];
            $previousQuantity = (int) $product->quantity;
            if ($previousQuantity <= 0) {
                return response()->json(['message' => 'There is no remaining quantity to dispose.'], 422);
            }
            $product->quantity = max(0, $previousQuantity - $disposedQuantity);
            $product->lifecycle_status = $product->quantity === 0 ? 'disposed' : 'for_disposal';
            $product->status = 'damaged';
            $product->disposed_at = $product->quantity === 0 ? now() : null;
            $product->disposal_reason = $reason !== '' ? $reason : $product->disposal_reason;
            $product->disposal_remarks = $remarks !== '' ? $remarks : $product->disposal_remarks;
            $product->save();
            $this->recordLifecycleEvent($product, $request, 'disposed', $currentStatus, (string) $product->lifecycle_status, (string) $product->condition, $product->disposal_remarks, [
                'disposed_quantity' => $disposedQuantity,
                'quantity_before' => $previousQuantity,
                'quantity_after' => (int) $product->quantity,
                'reason' => $product->disposal_reason,
            ]);

            return response()->json(['data' => $product->load('assignedTo')]);
        } else {
            if ($product->type !== 'uniform' || (string) $product->sanitation_status !== 'needs_cleaning') {
                return response()->json(['message' => 'Only returned uniforms awaiting sanitation can be marked clean.'], 422);
            }
            if ($product->assigned_to) {
                return response()->json(['message' => 'Return the assigned uniform before marking it clean.'], 422);
            }
            if (! in_array((string) $product->condition, ['excellent', 'good'], true)) {
                return response()->json(['message' => 'Uniforms in damaged or unusable condition cannot be reissued.'], 422);
            }
            $product->sanitation_status = 'clean';
        }

        $product->save();
        $this->syncUniformSetStatus($product);
        $this->recordLifecycleEvent($product, $request, $action, $currentStatus, (string) $product->lifecycle_status, (string) $product->condition, $remarks !== '' ? $remarks : $reason);

        return response()->json(['data' => $product->load('assignedTo')]);
    }

    public function uniformPieces(Request $request, string $id): JsonResponse
    {
        $product = $this->managedProductsQuery($request)->findOrFail($id);
        if ($product->type === 'uniform' && ! $product->uniformPieces()->exists()) {
            $this->backfillUniformPieces($product);
        }
        return response()->json(['data' => $product->uniformPieces()->get()]);
    }

    /**
     * Flags every active, unreturned piece of a uniform set as in return. Damaged pieces are skipped.
     */
    private function flagPiecesForReturn(Product $product): void
    {
        if ($product->type !== 'uniform') {
            return;
        }
        $product->uniformPieces()->where('lifecycle_status', 'active')->whereNull('returned_at')
            ->whereNull('return_requested_at')
            ->update(['return_requested_at' => now()]);
    }

    /**
     * Recalculates a uniform set's status from its pieces. With a scholar, the set is return_pending while any piece
     * is in return and assigned otherwise. Without one, it is available only when every piece is active and serviceable;
     * otherwise it is held as returned until the unserviceable pieces are repaired or replaced.
     */
    private function syncUniformSetStatus(Product $product): void
    {
        if ($product->type !== 'uniform') {
            return;
        }

        $pieces = $product->uniformPieces()->get();
        $status = (string) $product->status;

        if ($product->assigned_to) {
            if (! in_array($status, ['assigned', 'return_pending'], true)) {
                return;
            }
            $next = $pieces->whereNull('returned_at')->contains(fn (UniformPiece $piece) => $piece->return_requested_at !== null)
                ? 'return_pending'
                : 'assigned';
        } else {
            if (! in_array($status, ['available', 'returned'], true)) {
                return;
            }
            $serviceable = $pieces->every(fn (UniformPiece $piece) => $piece->lifecycle_status === 'active'
                && in_array((string) $piece->condition, ['excellent', 'good', 'fair'], true));
            $next = $serviceable ? 'available' : 'returned';
        }

        if ($next !== $status) {
            $product->status = $next;
            $product->save();
        }
    }

    /**
     * Rejects manually entered piece serials that repeat within the set or already belong to another piece.
     */
    private function ensurePieceSerialsAvailable(array $pieces): void
    {
        $provided = array_values(array_filter(array_map(
            fn ($piece) => trim((string) ($piece['serial_number'] ?? '')),
            $pieces,
        ), fn ($serial) => $serial !== ''));

        if (count(array_unique($provided)) !== count($provided)) {
            throw ValidationException::withMessages(['pieces' => 'Piece serial numbers must be unique within a set.']);
        }

        $taken = UniformPiece::query()->whereIn('serial_number', $provided)->value('serial_number');
        if ($taken !== null) {
            throw ValidationException::withMessages(['pieces' => "Serial number {$taken} is already in use."]);
        }
    }

    /**
     * Generates the next unused piece serial: first letter and last letter of the set name,
     * two-digit year, first letter of the piece key, then a three-digit sequence (e.g. UE26H001).
     */
    private function nextUniformPieceSerial(string $setName, string $pieceKey): string
    {
        $letters = preg_replace('/[^A-Za-z]/', '', $setName) ?: 'X';
        $prefix = strtoupper($letters[0] . substr($letters, -1) . now()->format('y') . $pieceKey[0]);
        $pattern = '/^' . preg_quote($prefix, '/') . '(\d{3,})$/';

        $sequence = UniformPiece::query()
            ->where('serial_number', 'like', $prefix . '%')
            ->pluck('serial_number')
            ->reduce(function (int $max, string $serial) use ($pattern): int {
                return preg_match($pattern, $serial, $matches) ? max($max, (int) $matches[1]) : $max;
            }, 0);

        do {
            $sequence++;
            $serial = $prefix . str_pad((string) $sequence, 3, '0', STR_PAD_LEFT);
        } while (UniformPiece::query()->where('serial_number', $serial)->exists());

        return $serial;
    }

    /**
     * Creates piece rows for uniform sets saved before per-piece tracking,
     * using the parts recorded in the set's description metadata.
     */
    private function backfillUniformPieces(Product $product): void
    {
        $prefix = 'TTUNC_UNIFORM_META::';
        $description = (string) $product->description;
        if (! str_starts_with($description, $prefix)) {
            return;
        }
        $meta = json_decode(substr($description, strlen($prefix)), true);
        $parts = is_array($meta['parts'] ?? null) ? $meta['parts'] : [];
        $serials = array_map('trim', explode(',', (string) $product->serial_number));

        DB::transaction(function () use ($product, $parts, $serials): void {
            foreach (array_values($parts) as $index => $part) {
                if (! is_array($part) || empty($part['key']) || (($part['enabled'] ?? true) === false)) {
                    continue;
                }
                $key = (string) $part['key'];
                $serial = trim((string) ($part['serialNumber'] ?? ''));
                if ($serial === '') {
                    $serial = $serials[$index] ?? '';
                }
                $product->uniformPieces()->firstOrCreate(
                    ['piece_key' => $key],
                    [
                        'label' => (string) ($part['label'] ?? ucfirst(str_replace('_', ' ', $key))),
                        'size' => isset($part['size']) ? (string) $part['size'] : null,
                        'serial_number' => $serial,
                    ]
                );
            }
        });
    }


    /**
     * Scholar requests return of one piece of an assigned uniform set. The set stays assigned until every piece is back.
     */
    public function requestPieceReturn(Request $request, string $id, string $pieceId): JsonResponse
    {
        $actor = $request->user();
        $actorId = (int) ($actor?->id ?? 0);
        $isManager = in_array((string) ($actor?->role ?? ''), [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true);

        $product = ($isManager ? $this->managedProductsQuery($request) : Product::query())
            ->with('assignedTo')
            ->findOrFail($id);

        if ($product->type !== 'uniform') {
            return response()->json(['message' => 'Only uniform sets have pieces to return.'], 422);
        }
        if (! $isManager && ($actorId <= 0 || (int) ($product->assigned_to ?? 0) !== $actorId)) {
            return response()->json(['message' => 'You can only request return for your assigned items.'], 403);
        }

        $currentStatus = (string) ($product->status ?? '');
        if (! in_array($currentStatus, ['assigned', 'borrowed', 'return_pending'], true)) {
            return response()->json(['message' => 'Only assigned or borrowed items can be marked for return.'], 422);
        }

        $piece = $product->uniformPieces()->findOrFail($pieceId);
        if ($piece->returned_at !== null || ! in_array((string) $piece->lifecycle_status, ['active', 'damaged'], true)) {
            return response()->json(['message' => 'This piece is not with you.'], 422);
        }

        $piece->return_requested_at = now();
        $piece->save();

        if ($currentStatus !== 'return_pending') {
            $product->status = 'return_pending';
            $product->save();
        }
        $this->recordLifecycleEvent(
            $product,
            $request,
            'piece_return_requested',
            $currentStatus,
            'return_pending',
            (string) $piece->condition,
            null,
            ['piece_key' => $piece->piece_key, 'serial_number' => $piece->serial_number, 'requested_by' => $actorId],
            (int) $piece->id,
        );

        $talentGroups = $this->resolveProductTalentGroups($product);
        $message = ($actor?->name ?? 'A member') . ' requested return of piece ' . (string) $piece->serial_number . ' from ' . (string) $product->name . '.';

        $this->notifications->notifyRolesInTalentGroups(
            ['director'],
            $talentGroups,
            'Uniform piece return requested',
            $message,
            'inventory',
            (string) $product->id,
            '/dashboard?view=director&section=member-profile',
            $actorId,
        );

        return response()->json(['data' => $product->load('assignedTo')]);
    }

    /**
     * Cancels the return of one piece. The set reverts to assigned once no piece is still in return.
     */
    public function cancelPieceReturn(Request $request, string $id, string $pieceId): JsonResponse
    {
        $actor = $request->user();
        $actorId = (int) ($actor?->id ?? 0);
        $isManager = in_array((string) ($actor?->role ?? ''), [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true);

        $product = ($isManager ? $this->managedProductsQuery($request) : Product::query())
            ->with('assignedTo')
            ->findOrFail($id);

        if ($product->type !== 'uniform') {
            return response()->json(['message' => 'Only uniform sets have pieces to return.'], 422);
        }
        if (! $isManager && ($actorId <= 0 || (int) ($product->assigned_to ?? 0) !== $actorId)) {
            return response()->json(['message' => 'You can only cancel return for your assigned items.'], 403);
        }

        $currentStatus = (string) ($product->status ?? '');
        if ($currentStatus !== 'return_pending') {
            return response()->json(['message' => 'Only pieces in a pending return can be cancelled.'], 422);
        }

        $piece = $product->uniformPieces()->findOrFail($pieceId);
        if ($piece->returned_at !== null || $piece->return_requested_at === null) {
            return response()->json(['message' => 'This piece is not in return.'], 422);
        }

        $piece->return_requested_at = null;
        $piece->save();
        $this->syncUniformSetStatus($product);

        $this->recordLifecycleEvent(
            $product,
            $request,
            'piece_return_cancelled',
            $currentStatus,
            (string) $product->status,
            (string) $piece->condition,
            null,
            ['piece_key' => $piece->piece_key, 'serial_number' => $piece->serial_number, 'cancelled_by' => $actorId],
            (int) $piece->id,
        );

        return response()->json(['data' => $product->load('assignedTo')]);
    }

    /**
     * Per-piece condition check and damage/unusable marking for a uniform set.
     */
    public function updateUniformPiece(Request $request, string $id, string $pieceId): JsonResponse
    {
        $product = $this->managedProductsQuery($request)->findOrFail($id);
        $piece = $product->uniformPieces()->findOrFail($pieceId);
        $data = $request->validate([
            'action' => ['required', 'in:set_condition,mark_damaged,restore,request_disposal,dispose'],
            'condition' => ['required_if:action,set_condition', 'nullable', 'in:excellent,good,fair,needs_repair'],
            'reason' => ['required_if:action,mark_damaged,request_disposal,dispose', 'nullable', 'string', 'max:2000'],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ]);

        $action = (string) $data['action'];
        $remarks = trim((string) ($data['remarks'] ?? ''));
        $reason = trim((string) ($data['reason'] ?? ''));
        $beforeStatus = (string) $piece->lifecycle_status;
        // A piece is with the scholar until it is returned; it can only be damaged or disposed once it is back or in return.
        $withScholar = (bool) $product->assigned_to && $piece->returned_at === null;
        $lockedForReturn = $withScholar && $piece->return_requested_at === null;

        if (in_array($action, ['request_disposal', 'dispose'], true) && ! $request->user()->isDirectorOrEvaluator()) {
            return response()->json(['message' => 'Only directors can approve or record inventory disposal.'], 403);
        }

        if ($action === 'mark_damaged') {
            if ($beforeStatus !== 'active') {
                return response()->json(['message' => 'Only active pieces can be marked damaged or unusable.'], 422);
            }
            if ($lockedForReturn) {
                return response()->json(['message' => 'Mark this piece for return before marking it damaged.'], 422);
            }
            $piece->lifecycle_status = 'damaged';
            $piece->condition = $data['condition'] ?? 'needs_repair';
            $piece->disposal_reason = $reason;
        } elseif ($action === 'restore') {
            if ($beforeStatus !== 'damaged') {
                return response()->json(['message' => 'Only damaged pieces can be restored.'], 422);
            }
            $piece->lifecycle_status = 'active';
            $piece->disposal_reason = null;
        } elseif ($action === 'request_disposal') {
            if ($beforeStatus !== 'damaged') {
                return response()->json(['message' => 'Mark the piece damaged or unusable before requesting disposal.'], 422);
            }
            if ($withScholar) {
                return response()->json(['message' => 'Return this piece before requesting its disposal.'], 422);
            }
            $piece->lifecycle_status = 'for_disposal';
            $piece->disposal_reason = $reason;
            $piece->disposal_requested_at = now();
            $piece->disposal_approved_by = (int) $request->user()->id;
        } elseif ($action === 'dispose') {
            if ($beforeStatus !== 'for_disposal') {
                return response()->json(['message' => 'Only pieces approved for disposal can be disposed.'], 422);
            }
            if ($withScholar) {
                return response()->json(['message' => 'Return this piece before disposing of it.'], 422);
            }
            $piece->lifecycle_status = 'disposed';
            $piece->disposal_reason = $reason;
        } else {
            $piece->condition = (string) $data['condition'];
        }

        $piece->save();
        $this->syncUniformSetStatus($product);
        $this->recordLifecycleEvent(
            $product,
            $request,
            'piece_' . $action,
            $beforeStatus,
            (string) $piece->lifecycle_status,
            (string) $piece->condition,
            $remarks !== '' ? $remarks : $reason,
            ['piece_key' => $piece->piece_key, 'serial_number' => $piece->serial_number],
            (int) $piece->id,
        );

        return response()->json(['data' => $piece->fresh()]);
    }

    /**
     * Moves an active piece (serial kept) into another uniform set. If the target set already holds a
     * piece of the same type, that piece is exchanged back into the source set.
     */
    public function moveUniformPiece(Request $request, string $id, string $pieceId): JsonResponse
    {
        $source = $this->managedProductsQuery($request)->findOrFail($id);
        $piece = $source->uniformPieces()->findOrFail($pieceId);
        $data = $request->validate([
            'target_product_id' => ['required', 'integer', 'different:id'],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ]);

        if ($source->type !== 'uniform') {
            return response()->json(['message' => 'Only uniform pieces can be moved.'], 422);
        }
        $target = $this->managedProductsQuery($request)->where('type', 'uniform')->findOrFail((int) $data['target_product_id']);

        if ($source->assigned_to) {
            return response()->json(['message' => 'Return the source uniform before moving one of its pieces.'], 422);
        }
        if (in_array((string) $piece->lifecycle_status, ['for_disposal', 'disposed'], true)) {
            return response()->json(['message' => 'Pieces approved for disposal or already disposed cannot be moved.'], 422);
        }

        $remarks = trim((string) ($data['remarks'] ?? ''));
        $pieceKey = (string) $piece->piece_key;
        $swapped = null;

        DB::transaction(function () use ($request, $source, $target, $piece, $pieceKey, $remarks, &$swapped): void {
            $swapped = $target->uniformPieces()->where('piece_key', $pieceKey)->first();

            // Park the moving piece under a temporary key so the (product_id, piece_key) unique index
            // never sees two pieces with the same key in one set during the exchange.
            $piece->piece_key = 'moving-' . $piece->id;
            $piece->save();

            if ($swapped) {
                $swapped->product_id = (int) $source->id;
                $swapped->save();
                $swapMetadata = [
                    'from_product_id' => (int) $target->id,
                    'to_product_id' => (int) $source->id,
                    'serial_number' => $swapped->serial_number,
                ];
                $this->recordLifecycleEvent($target, $request, 'piece_moved_out', null, null, (string) $swapped->condition, $remarks !== '' ? $remarks : 'Exchanged for another piece', $swapMetadata, (int) $swapped->id);
                $this->recordLifecycleEvent($source, $request, 'piece_moved_in', null, null, (string) $swapped->condition, $remarks !== '' ? $remarks : 'Exchanged piece returned from ' . (string) $target->name, $swapMetadata, (int) $swapped->id);
            }

            $piece->product_id = (int) $target->id;
            $piece->piece_key = $pieceKey;
            $piece->save();

            $moveMetadata = [
                'from_product_id' => (int) $source->id,
                'to_product_id' => (int) $target->id,
                'serial_number' => $piece->serial_number,
            ];
            $this->recordLifecycleEvent($source, $request, 'piece_moved_out', null, null, (string) $piece->condition, $remarks !== '' ? $remarks : 'Moved to ' . (string) $target->name, $moveMetadata, (int) $piece->id);
            $this->recordLifecycleEvent($target, $request, 'piece_moved_in', null, null, (string) $piece->condition, $remarks !== '' ? $remarks : 'Moved from ' . (string) $source->name, $moveMetadata, (int) $piece->id);
        });

        $this->syncUniformSetStatus($source);
        $this->syncUniformSetStatus($target);

        return response()->json([
            'data' => [
                'piece' => $piece->fresh(),
                'swapped_piece' => $swapped?->fresh(),
            ],
        ]);
    }

    private function recordLifecycleEvent(
        Product $product,
        Request $request,
        string $eventType,
        ?string $fromStatus,
        ?string $toStatus,
        ?string $condition = null,
        ?string $remarks = null,
        ?array $metadata = null,
        ?int $uniformPieceId = null,
    ): void {
        ProductLifecycleEvent::query()->create([
            'product_id' => (int) $product->id,
            'uniform_piece_id' => $uniformPieceId,
            'actor_id' => (int) ($request->user()?->id ?? 0) ?: null,
            'event_type' => $eventType,
            'from_status' => $fromStatus,
            'to_status' => $toStatus,
            'condition' => $condition,
            'remarks' => $remarks,
            'metadata' => $metadata,
        ]);
    }

    /**
     * Director/SSFGO/Cultural Arts head list of pending return requests.
     */
    public function pendingReturns(Request $request)
    {
        return $this->managedProductsQuery($request)
            ->with('assignedTo')
            ->where('status', 'return_pending')
            ->orderByDesc('updated_at')
            ->get();
    }

    public function lifecycleEvents(Request $request, string $id): JsonResponse
    {
        $product = $this->managedProductsQuery($request)->findOrFail($id);
        $data = $request->validate([
            'uniform_piece_id' => ['nullable', 'integer'],
        ]);
        $events = $product->lifecycleEvents()
            ->when(array_key_exists('uniform_piece_id', $data), fn ($query) => $query->where('uniform_piece_id', $data['uniform_piece_id']))
            ->with('actor:id,name')
            ->get();
        return response()->json(['data' => $events]);
    }

    /**
     * Issuance records (material transfers) and items approved for disposal, for the MTS report,
     * limited to the caller's managed inventory.
     */
    public function transferSlips(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from' => ['nullable', 'date'],
            'to'   => ['nullable', 'date', 'after_or_equal:from'],
        ]);

        $events = ProductLifecycleEvent::query()
            ->where('event_type', 'issued')
            ->whereIn('product_id', $this->managedProductsQuery($request)->select('id'))
            ->when(! empty($data['from']), fn ($query) => $query->whereDate('created_at', '>=', $data['from']))
            ->when(! empty($data['to']), fn ($query) => $query->whereDate('created_at', '<=', $data['to']))
            ->with(['product:id,name,property_tag,item_no,type,serial_number,is_personal_owned,quantity', 'actor:id,name'])
            ->orderBy('created_at')
            ->get();

        $recipientIds = $events->map(fn (ProductLifecycleEvent $event) => (int) ($event->metadata['issued_to'] ?? 0))
            ->filter()
            ->unique()
            ->values();
        $recipientNames = User::query()->whereIn('id', $recipientIds)->pluck('name', 'id');

        $rows = $events->map(fn (ProductLifecycleEvent $event) => [
            'id'                => (int) $event->id,
            'reference'         => sprintf('MTS-%06d', $event->id),
            'issued_at'         => $event->created_at?->toIso8601String(),
            'property_tag'      => $event->product?->property_tag,
            'item_no'           => $event->product?->item_no,
            'item_name'         => $event->product?->name,
            'type'              => $event->product?->type,
            'serial_number'     => $event->product?->serial_number,
            'is_personal_owned' => (bool) $event->product?->is_personal_owned,
            'quantity'          => (int) ($event->metadata['issued_quantity'] ?? $event->product?->quantity ?? 1),
            'condition'         => $event->condition,
            'issued_to'         => $recipientNames[(int) ($event->metadata['issued_to'] ?? 0)] ?? null,
            'issued_by'         => $event->actor?->name,
        ]);

        $disposalProducts = $this->managedProductsQuery($request)
            ->where('lifecycle_status', 'for_disposal')
            ->orderBy('disposal_requested_at')
            ->get();
        $disposalPieces = UniformPiece::query()
            ->whereIn('product_id', $this->managedProductsQuery($request)->where('type', 'uniform')->select('id'))
            ->whereIn('lifecycle_status', ['damaged', 'for_disposal'])
            ->with('product:id,name,property_tag,item_no,is_personal_owned')
            ->orderBy('updated_at')
            ->get();
        $approverNames = User::query()
            ->whereIn('id', $disposalProducts->pluck('disposal_approved_by')
                ->merge($disposalPieces->pluck('disposal_approved_by'))
                ->filter()->unique())
            ->pluck('name', 'id');

        $productDisposal = $disposalProducts->map(fn (Product $product) => [
            'id'                => (int) $product->id,
            'reference'         => sprintf('DSP-%06d', $product->id),
            'property_tag'      => $product->property_tag,
            'item_no'           => $product->item_no,
            'item_name'         => $product->name,
            'type'              => $product->type,
            'serial_number'     => $product->serial_number,
            'is_personal_owned' => (bool) $product->is_personal_owned,
            'quantity'          => (int) $product->quantity,
            'condition'         => $product->condition,
            'reason'            => $product->disposal_reason,
            'requested_at'      => $product->disposal_requested_at
                ? \Illuminate\Support\Carbon::parse($product->disposal_requested_at)->toIso8601String()
                : null,
            'remarks'           => $product->disposal_remarks,
            'approved_by'       => $approverNames[(int) $product->disposal_approved_by] ?? null,
            'status'            => 'for_disposal',
        ]);

        $pieceDisposal = $disposalPieces->map(fn (UniformPiece $piece) => [
            'id'                => (int) $piece->id,
            'reference'         => sprintf('DSP-P%06d', $piece->id),
            'property_tag'      => $piece->product?->property_tag,
            'item_no'           => $piece->product?->item_no,
            'item_name'         => trim(($piece->product?->name ?? '') . ' - ' . ($piece->label ?: $piece->piece_key)),
            'type'              => 'uniform',
            'serial_number'     => $piece->serial_number,
            'is_personal_owned' => (bool) $piece->product?->is_personal_owned,
            'quantity'          => 1,
            'condition'         => $piece->condition,
            'reason'            => $piece->disposal_reason,
            'requested_at'      => $piece->disposal_requested_at
                ? \Illuminate\Support\Carbon::parse($piece->disposal_requested_at)->toIso8601String()
                : null,
            'remarks'           => null,
            'approved_by'       => $approverNames[(int) $piece->disposal_approved_by] ?? null,
            'status'            => (string) $piece->lifecycle_status,
        ]);

        $disposal = $productDisposal->concat($pieceDisposal);

        $user = $request->user();

        return response()->json([
            'data' => $rows->values(),
            'disposal' => $disposal->values(),
            'meta' => [
                'talent_group'  => $user?->role === 'director' ? $user->talent_group : null,
                'from'          => $data['from'] ?? null,
                'to'            => $data['to'] ?? null,
                'generated_at'  => now()->toIso8601String(),
                'generated_by'  => $user?->name,
            ],
        ]);
    }

    private function visibleProductsQuery(Request $request)
    {
        $user = $request->user();
        if (in_array((string) ($user?->role ?? ''), [...Roles::DIRECTOR_LEVEL, Roles::SSFGO, Roles::CULTURAL_ARTS_HEAD], true)) {
            return $this->managedProductsQuery($request);
        }

        return Product::query()->where('assigned_to', (int) ($user?->id ?? 0));
    }

    private function managedProductsQuery(Request $request)
    {
        $query = Product::query();
        $user = $request->user();

        if ($user?->isDirectorOrEvaluator()) {
            // An evaluator's group is null: no group filter and no per-group type restriction.
            $talentGroup = $user->isEvaluator() ? null : trim((string) $user->talent_group);
            if ($talentGroup === '') {
                return $query->whereRaw('1 = 0');
            }

            if ($talentGroup !== null) {
                $query->forTalentGroup($talentGroup);
                $allowedTypes = match (strtolower($talentGroup)) {
                    'marching-band' => ['uniform', 'instrument'],
                    'glee-club' => ['uniform'],
                    'majorettes' => ['uniform', 'accessory'],
                    'dance-club' => [],
                    default => null,
                };
                if ($allowedTypes !== null) {
                    if ($allowedTypes === []) {
                        $query->whereRaw('1 = 0');
                    } else {
                        $query->whereIn('type', $allowedTypes);
                    }
                }
            }
        }

        return $query;
    }

    private function addReturnReviewFlags(Product $product): Product
    {
        $assignee = $product->assignedTo;
        $reasons = [];

        if ($assignee) {
            $status = null;
            if ((string) $assignee->role === 'scholar') {
                $status = $this->memberStatusFromUser($assignee);
            } elseif (Schema::hasTable('trainees')) {
                $rawStatus = (string) (
                    $assignee->trainee?->current_status
                    ?? $assignee->trainee?->status
                    ?? ''
                );
                $status = $this->normalizeMemberStatus($rawStatus);
            }

            if ($status === null && (string) $assignee->role === 'scholar' && Schema::hasTable('scholarships')) {
                $scholarshipStatus = strtolower(trim((string) Scholarship::query()
                    ->where('user_id', $assignee->id)
                    ->orderByDesc('created_at')
                    ->orderByDesc('id')
                    ->value('status')));
                if ($scholarshipStatus === 'completed') {
                    $status = 'completed';
                }
            }

            if (in_array($status, ['inactive', 'completed'], true)) {
                $reasons[] = $status === 'completed'
                    ? ((string) $assignee->role === 'scholar' ? 'Scholar graduated' : 'Member completed training')
                    : 'Member is inactive';
            }

            if ($product->type === 'instrument') {
                $assignedInstrument = (string) ($assignee->trainee?->instrument ?? '');
                $inventoryInstrument = (string) $product->instrument_type;
                if (
                    $assignedInstrument !== ''
                    && $inventoryInstrument !== ''
                    && $this->normalizeInstrumentType($assignedInstrument) !== $this->normalizeInstrumentType($inventoryInstrument)
                ) {
                    $reasons[] = 'Assigned instrument changed';
                }
            }

            $itemGroup = strtolower(trim((string) $product->talent_group));
            $memberGroup = strtolower(trim((string) $assignee->talent_group));
            if ($itemGroup !== '' && $memberGroup !== '' && $itemGroup !== $memberGroup) {
                $reasons[] = 'Scholar moved to another talent group';
            }

            $product->setAttribute('assigned_member_status', $status);
            $product->setAttribute('assigned_member_talent_group', $memberGroup !== '' ? $memberGroup : null);
        }

        $product->setAttribute('return_review_required', $reasons !== []);
        $product->setAttribute('return_review_reason', $reasons !== [] ? implode('; ', $reasons) : null);

        return $product;
    }

    private function ensureInstrumentTalentGroup(string $talentGroup): void
    {
        if (strtolower(trim($talentGroup)) !== 'marching-band') {
            abort(422, 'Instrument inventory is only available to the marching band talent group.');
        }
    }

    private function ensureInventoryTypeAllowed(string $type, string $talentGroup): void
    {
        $allowedTypes = match (strtolower(trim($talentGroup))) {
            'marching-band' => ['uniform', 'instrument'],
            'glee-club' => ['uniform'],
            'majorettes' => ['uniform', 'accessory'],
            'dance-club' => [],
            default => null,
        };

        if ($allowedTypes !== null && ! in_array($type, $allowedTypes, true)) {
            abort(422, sprintf('%s inventory is not available to the %s talent group.', ucfirst($type), $talentGroup));
        }
    }

    private function ensureAssigneeMatchesTalentGroup(int $assigneeId, string $talentGroup): void
    {
        $group = strtolower(trim($talentGroup));
        if (! in_array($group, ['marching-band', 'glee-club', 'majorettes', 'dance-club'], true)) {
            return;
        }

        $assignee = User::query()->find($assigneeId);
        if (! $assignee) {
            abort(422, 'Assignee not found.');
        }

        if (strtolower(trim((string) $assignee->talent_group)) !== $group) {
            abort(422, 'Inventory items can only be assigned to members of the same talent group.');
        }
    }

    private function ensureInstrumentMatchesMember(int $assigneeId, string $instrumentType, string $talentGroup): void
    {
        $this->ensureInstrumentTalentGroup($talentGroup);
        $assignee = User::query()->find($assigneeId);
        if (! $assignee) {
            abort(422, 'Assignee not found.');
        }

        if (strtolower(trim((string) $assignee->talent_group)) !== 'marching-band') {
            abort(422, 'Instruments can only be assigned to marching band members.');
        }

        $memberInstrument = Schema::hasTable('trainees')
            ? (string) (Trainee::query()
                ->where('user_id', $assigneeId)
                ->orderByDesc('updated_at')
                ->orderByDesc('id')
                ->value('instrument') ?? '')
            : '';

        if (
            $memberInstrument === ''
            || $this->normalizeInstrumentType($memberInstrument) !== $this->normalizeInstrumentType($instrumentType)
        ) {
            abort(422, "This item must match the member's assigned instrument. Reassign the member's instrument before issuing a different one.");
        }
    }

    private function normalizeInstrumentType(string $instrumentType): string
    {
        return preg_replace('/[^a-z0-9]/', '', strtolower(trim($instrumentType))) ?? '';
    }

    private function ensureAssigneeIsActive(int $assigneeId): void
    {
        if ($assigneeId <= 0) {
            return;
        }

        $user = User::query()->find($assigneeId);
        if (!$user) {
            abort(422, 'Assignee not found.');
        }

        if (!in_array((string) $user->role, ['scholar', 'trainee', 'student'], true)) {
            return;
        }

        $status = $this->memberLifecycleStatus((int) $user->id);
        if ($status !== 'active') {
            abort(422, sprintf('Only active members can receive inventory assignments. %s is currently "%s".', (string) ($user->name ?? 'Selected member'), $status));
        }
    }

    private function ensureNoOtherInstrumentAssignment(int $assigneeId, ?int $exceptProductId = null): void
    {
        $query = Product::query()
            ->where('assigned_to', $assigneeId)
            ->where('type', 'instrument')
            ->whereIn('status', ['assigned', 'borrowed', 'return_pending']);

        if ($exceptProductId !== null) {
            $query->whereKeyNot($exceptProductId);
        }

        if ($query->exists()) {
            abort(422, 'Complete the return of the currently assigned instrument before assigning another.');
        }
    }

    private function memberLifecycleStatus(int $userId): string
    {
        if ($userId <= 0) {
            return 'active';
        }

        $user = User::query()->find($userId);
        if (! $user) {
            return 'active';
        }

        $memberStatus = $this->memberStatusFromUser($user);
        if ($memberStatus !== null) {
            return $memberStatus;
        }

        $statusColumn = Trainee::statusColumn();
        $rawStatus = (string) (
            Trainee::query()
                ->where('user_id', $userId)
                ->orderByDesc('updated_at')
                ->orderByDesc('id')
                ->value($statusColumn)
            ?? 'active'
        );

        return $this->normalizeMemberStatus($rawStatus) ?? 'active';
    }

    private function memberStatusFromUser(User $user): ?string
    {
        if ((string) $user->role === 'scholar') {
            if (Schema::hasColumn('users', 'member_status')) {
                $memberStatus = $this->normalizeMemberStatus((string) ($user->member_status ?? ''));
                if ($memberStatus !== null) {
                    return $memberStatus;
                }
            }

            if (! Schema::hasTable('scholarships')) {
                return 'active';
            }

            $latestScholarshipStatus = Scholarship::query()
                ->where('user_id', $user->id)
                ->orderByDesc('created_at')
                ->orderByDesc('id')
                ->value('status');

            $normalizedScholarshipStatus = strtolower(trim((string) ($latestScholarshipStatus ?? '')));
            if ($normalizedScholarshipStatus === 'completed') {
                return 'completed';
            }

            if ($normalizedScholarshipStatus !== '') {
                return 'active';
            }

            return 'active';
        }

        static $statusColumns = null;
        static $hasIsActiveColumn = null;

        if ($statusColumns === null) {
            $candidates = ['member_status', 'training_status', 'current_status'];
            $statusColumns = array_values(array_filter(
                $candidates,
                fn (string $column): bool => Schema::hasColumn('users', $column)
            ));
            $hasIsActiveColumn = Schema::hasColumn('users', 'is_active');
        }

        foreach ($statusColumns as $column) {
            $value = $user->getAttribute($column);
            if ($value === null || $value === '') {
                continue;
            }

            $normalized = $this->normalizeMemberStatus((string) $value);
            if ($normalized !== null) {
                return $normalized;
            }
        }

        if ($hasIsActiveColumn && $user->getAttribute('is_active') !== null) {
            return (bool) $user->getAttribute('is_active') ? 'active' : 'inactive';
        }

        return null;
    }

    private function normalizeMemberStatus(string $rawStatus): ?string
    {
        $normalized = strtolower(trim($rawStatus));
        $normalized = str_replace([' ', '-'], '_', $normalized);

        if (in_array($normalized, ['active', 'in_progress', 'in_training', 'participating'], true)) {
            return 'active';
        }

        if (in_array($normalized, ['completed', 'qualified', 'graduated', 'graduate'], true)) {
            return 'completed';
        }

        if (in_array($normalized, ['inactive', 'dropped', 'deactivated', 'not_joining', 'not_active'], true)) {
            return 'inactive';
        }

        return null;
    }

    private function memberDashboardViewForUser(int $userId): string
    {
        if ($userId <= 0) {
            return '/dashboard?view=training';
        }

        $role = (string) (User::query()->whereKey($userId)->value('role') ?? '');
        return $role === 'scholar'
            ? '/dashboard?view=member-profile'
            : '/dashboard?view=training';
    }

    private function resolveTalentGroupId(mixed $slug): ?int
    {
        $slug = strtolower(trim((string) ($slug ?? '')));
        if ($slug === '' || ! Schema::hasTable('talent_groups')) {
            return null;
        }

        $id = TalentGroup::query()->where('slug', $slug)->value('id');
        return $id ? (int) $id : null;
    }

    /**
     * @return array<int,string>|null
     */
    private function resolveProductTalentGroups(Product $product): ?array
    {
        if (!empty($product->talent_group)) {
            return [(string) $product->talent_group];
        }

        if (! Schema::hasTable('talent_groups') || empty($product->talent_group_id)) {
            return null;
        }

        $slug = TalentGroup::query()->whereKey((int) $product->talent_group_id)->value('slug');
        if (! is_string($slug) || trim($slug) === '') {
            return null;
        }

        return [trim($slug)];
    }
}
