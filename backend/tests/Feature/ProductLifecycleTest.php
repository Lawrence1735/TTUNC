<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class ProductLifecycleTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->ensureSchema();
        DB::table('product_lifecycle_events')->delete();
        DB::table('products')->delete();
        DB::table('uniform_templates')->delete();
        DB::table('users')->delete();
    }

    private function ensureSchema(): void
    {
        if (! Schema::hasTable('users')) {
            Schema::create('users', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->string('email')->unique();
                $table->timestamp('email_verified_at')->nullable();
                $table->string('password');
                $table->string('role', 30)->default('student');
                $table->string('talent_group', 60)->nullable();
                $table->string('student_id', 50)->nullable();
                $table->rememberToken();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('trainees')) {
            Schema::create('trainees', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id')->unique();
                $table->string('current_status', 24)->default('active');
                $table->string('instrument', 80)->nullable();
                $table->string('voice', 80)->nullable();
                $table->softDeletes();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('personal_access_tokens')) {
            Schema::create('personal_access_tokens', function (Blueprint $table): void {
                $table->id();
                $table->morphs('tokenable');
                $table->string('name');
                $table->string('token', 64)->unique();
                $table->text('abilities')->nullable();
                $table->timestamp('last_used_at')->nullable();
                $table->timestamp('expires_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('notifications')) {
            Schema::create('notifications', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->string('title');
                $table->text('message');
                $table->string('type', 30);
                $table->boolean('read')->default(false);
                $table->string('related_id')->nullable();
                $table->string('action_url')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('uniform_templates')) {
            Schema::create('uniform_templates', function (Blueprint $table): void {
                $table->id();
                $table->string('talent_group', 100)->nullable();
                $table->string('set_name', 100);
                $table->string('property_type', 32)->default('unc-property');
                $table->json('parts');
                $table->timestamps();
                $table->unique(['talent_group', 'set_name']);
            });
        }

        if (! Schema::hasTable('products')) {
            Schema::create('products', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->text('description')->nullable();
                $table->integer('quantity')->default(1);
                $table->decimal('price', 10, 2)->default(0);
                $table->unsignedBigInteger('assigned_to')->nullable();
                $table->string('type', 24)->default('instrument');
                $table->string('condition', 24)->default('good');
                $table->string('status', 24)->default('available');
                $table->string('lifecycle_status', 24)->default('active');
                $table->string('sanitation_status', 24)->default('clean');
                $table->text('disposal_reason')->nullable();
                $table->dateTime('disposal_requested_at')->nullable();
                $table->dateTime('disposed_at')->nullable();
                $table->unsignedBigInteger('disposal_approved_by')->nullable();
                $table->text('disposal_remarks')->nullable();
                $table->unsignedBigInteger('talent_group_id')->nullable();
                $table->string('talent_group')->nullable();
                $table->string('serial_number')->nullable();
                $table->string('property_type')->nullable();
                $table->string('instrument_type')->nullable();
                $table->string('accessory_type')->nullable();
                $table->string('uniform_set')->nullable();
                $table->string('property_tag', 100)->nullable()->unique();
                $table->unsignedInteger('item_no')->nullable()->unique();
                $table->boolean('is_personal_owned')->default(false);
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('uniform_pieces')) {
            Schema::create('uniform_pieces', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('product_id');
                $table->string('piece_key', 40);
                $table->string('label', 80)->nullable();
                $table->string('size', 20)->nullable();
                $table->string('serial_number', 255);
                $table->string('condition', 24)->default('good');
                $table->string('lifecycle_status', 24)->default('active');
                $table->text('disposal_reason')->nullable();
                $table->timestamp('disposal_requested_at')->nullable();
                $table->unsignedBigInteger('disposal_approved_by')->nullable();
                $table->timestamp('return_requested_at')->nullable();
                $table->timestamp('returned_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('product_lifecycle_events')) {
            Schema::create('product_lifecycle_events', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('product_id');
                $table->unsignedBigInteger('uniform_piece_id')->nullable();
                $table->unsignedBigInteger('actor_id')->nullable();
                $table->string('event_type', 32);
                $table->string('from_status', 24)->nullable();
                $table->string('to_status', 24)->nullable();
                $table->string('condition', 24)->nullable();
                $table->text('remarks')->nullable();
                $table->json('metadata')->nullable();
                $table->timestamps();
            });
        }
    }

    public function test_disposal_is_sequential_audited_and_decrements_quantity(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $productId = DB::table('products')->insertGetId([
            'name' => 'Practice instrument',
            'quantity' => 3,
            'price' => 0,
            'type' => 'instrument',
            'condition' => 'good',
            'status' => 'available',
            'lifecycle_status' => 'active',
            'sanitation_status' => 'clean',
            'talent_group' => 'marching-band',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($director);

        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'mark_damaged',
            'reason' => 'Cracked body',
        ])->assertOk();
        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'request_disposal',
            'reason' => 'Repair is not economical',
        ])->assertOk();
        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'dispose',
            'reason' => 'Approved disposal',
            'quantity' => 1,
        ])->assertOk();

        $this->assertDatabaseHas('products', [
            'id' => $productId,
            'quantity' => 2,
            'lifecycle_status' => 'for_disposal',
            'status' => 'damaged',
            'disposed_at' => null,
        ]);

        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'dispose',
            'reason' => 'Approved disposal',
            'quantity' => 2,
        ])->assertOk();

        $this->assertDatabaseHas('products', [
            'id' => $productId,
            'quantity' => 0,
            'lifecycle_status' => 'disposed',
        ]);
        $this->assertSame(4, DB::table('product_lifecycle_events')->where('product_id', $productId)->count());
        $this->assertDatabaseHas('product_lifecycle_events', [
            'product_id' => $productId,
            'actor_id' => $director->id,
            'event_type' => 'disposed',
        ]);
    }

    public function test_admin_cannot_approve_or_record_inventory_disposal(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $productId = DB::table('products')->insertGetId([
            'name' => 'Damaged instrument',
            'quantity' => 1,
            'price' => 0,
            'type' => 'instrument',
            'condition' => 'needs_repair',
            'status' => 'available',
            'lifecycle_status' => 'damaged',
            'sanitation_status' => 'clean',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($admin);

        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'request_disposal',
            'reason' => 'No longer usable',
        ])->assertForbidden();

        DB::table('products')->where('id', $productId)->update(['lifecycle_status' => 'for_disposal']);
        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'dispose',
            'reason' => 'Disposed by director approval',
            'quantity' => 1,
        ])->assertForbidden();
    }

    public function test_uniform_requires_cleaning_before_reissue(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $productId = DB::table('products')->insertGetId([
            'name' => 'Uniform set',
            'quantity' => 1,
            'price' => 0,
            'type' => 'uniform',
            'condition' => 'good',
            'status' => 'returned',
            'lifecycle_status' => 'active',
            'sanitation_status' => 'needs_cleaning',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($admin);

        $this->patchJson("/api/v1/products/{$productId}", [
            'assigned_to' => $admin->id,
        ])->assertStatus(422)->assertJsonPath('message', 'Uniforms must be clean and in good condition before reissue.');

        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'mark_clean',
        ])->assertOk();

        $this->assertDatabaseHas('products', [
            'id' => $productId,
            'sanitation_status' => 'clean',
            'status' => 'available',
        ]);
    }

    public function test_members_only_see_and_request_returns_for_their_assigned_items(): void
    {
        $member = User::factory()->create(['role' => 'student']);
        $otherMember = User::factory()->create(['role' => 'student']);
        $ownProductId = DB::table('products')->insertGetId([
            'name' => 'Borrowed instrument',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $member->id,
            'type' => 'instrument',
            'condition' => 'good',
            'status' => 'borrowed',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $otherProductId = DB::table('products')->insertGetId([
            'name' => 'Other member instrument',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $otherMember->id,
            'type' => 'instrument',
            'condition' => 'good',
            'status' => 'assigned',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($member);

        $this->getJson('/api/v1/products')->assertOk()->assertJsonCount(1);
        $this->getJson("/api/v1/products/{$ownProductId}")->assertOk();
        $this->getJson("/api/v1/products/{$otherProductId}")->assertNotFound();
        $this->postJson("/api/v1/products/{$ownProductId}/request-return")->assertOk();
        $this->postJson("/api/v1/products/{$otherProductId}/request-return")->assertForbidden();
        $this->postJson("/api/v1/products/{$ownProductId}/cancel-return")->assertOk();

        $this->assertDatabaseHas('products', [
            'id' => $ownProductId,
            'status' => 'borrowed',
        ]);
        $this->assertDatabaseHas('product_lifecycle_events', [
            'product_id' => $ownProductId,
            'event_type' => 'return_requested',
        ]);
    }

    public function test_transfer_slips_only_include_the_directors_group_issuances(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $recipient = User::factory()->create(['role' => 'student']);
        $ownId = DB::table('products')->insertGetId([
            'name' => 'Clarinet', 'quantity' => 1, 'price' => 0, 'type' => 'instrument',
            'condition' => 'good', 'status' => 'assigned', 'lifecycle_status' => 'active',
            'talent_group' => 'marching-band', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $otherId = DB::table('products')->insertGetId([
            'name' => 'Uniform', 'quantity' => 1, 'price' => 0, 'type' => 'uniform',
            'condition' => 'good', 'status' => 'assigned', 'lifecycle_status' => 'active',
            'talent_group' => 'glee-club', 'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach ([$ownId, $otherId] as $productId) {
            DB::table('product_lifecycle_events')->insert([
                'product_id' => $productId, 'actor_id' => $director->id, 'event_type' => 'issued',
                'to_status' => 'assigned', 'condition' => 'good',
                'metadata' => json_encode(['issued_to' => $recipient->id]),
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        Sanctum::actingAs($director);
        $this->getJson('/api/v1/products/transfer-slips')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.item_name', 'Clarinet')
            ->assertJsonPath('data.0.issued_to', $recipient->name)
            ->assertJsonPath('meta.talent_group', 'marching-band');

        Sanctum::actingAs($recipient);
        $this->getJson('/api/v1/products/transfer-slips')->assertForbidden();
    }

    public function test_transfer_slips_list_items_approved_for_disposal_first_within_group(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        DB::table('products')->insert([
            'name' => 'Old Trumpet', 'quantity' => 1, 'price' => 0, 'type' => 'instrument',
            'condition' => 'needs_repair', 'status' => 'available', 'lifecycle_status' => 'for_disposal',
            'disposal_reason' => 'Cracked bell', 'disposal_requested_at' => now(),
            'disposal_approved_by' => $director->id, 'talent_group' => 'marching-band',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('products')->insert([
            'name' => 'Other Uniform', 'quantity' => 1, 'price' => 0, 'type' => 'uniform',
            'condition' => 'fair', 'status' => 'available', 'lifecycle_status' => 'for_disposal',
            'disposal_reason' => 'Torn', 'disposal_requested_at' => now(),
            'talent_group' => 'glee-club', 'created_at' => now(), 'updated_at' => now(),
        ]);

        Sanctum::actingAs($director);
        $this->getJson('/api/v1/products/transfer-slips')
            ->assertOk()
            ->assertJsonCount(0, 'data')
            ->assertJsonCount(1, 'disposal')
            ->assertJsonPath('disposal.0.item_name', 'Old Trumpet')
            ->assertJsonPath('disposal.0.reason', 'Cracked bell')
            ->assertJsonPath('disposal.0.approved_by', $director->name);
    }

    public function test_uniform_set_stores_pieces_and_damage_is_tracked_per_piece(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Band Uniform Set A',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-900',
            'quantity' => 1,
            'pieces' => [
                ['key' => 'jacket', 'label' => 'Jacket', 'size' => 'M', 'serial_number' => 'JKT-1'],
                ['key' => 'pants', 'label' => 'Pants', 'size' => 'M', 'serial_number' => 'PNT-1'],
            ],
        ])->assertCreated()->json('id');

        $pieces = $this->getJson("/api/v1/products/{$productId}/uniform-pieces")->assertOk()->json('data');
        $this->assertCount(2, $pieces);

        $jacketId = $pieces[0]['id'];
        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}", [
            'action' => 'mark_damaged',
            'reason' => 'Torn sleeve',
        ])->assertOk()->assertJsonPath('data.lifecycle_status', 'damaged');

        $this->getJson("/api/v1/products/{$productId}/uniform-pieces")
            ->assertJsonPath('data.0.lifecycle_status', 'damaged')
            ->assertJsonPath('data.1.lifecycle_status', 'active');

        $this->getJson("/api/v1/products/{$productId}/lifecycle-events?uniform_piece_id={$jacketId}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.event_type', 'piece_mark_damaged');
    }

    public function test_legacy_uniform_set_backfills_pieces_from_its_metadata(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($director);

        $meta = 'TTUNC_UNIFORM_META::' . json_encode(['parts' => [
            ['key' => 'jacket', 'label' => 'Jacket', 'size' => 'M', 'serialNumber' => 'JKT-9'],
            ['key' => 'pants', 'label' => 'Pants', 'size' => 'L', 'serialNumber' => 'PNT-9'],
        ]]);
        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Legacy Band Set',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-902',
            'quantity' => 1,
            'serial_number' => 'JKT-9, PNT-9',
            'description' => $meta,
        ])->assertCreated()->json('id');

        $this->getJson("/api/v1/products/{$productId}/uniform-pieces")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.serial_number', 'JKT-9')
            ->assertJsonPath('data.1.serial_number', 'PNT-9')
            ->assertJsonPath('data.1.size', 'L');

        $this->getJson("/api/v1/products/{$productId}/uniform-pieces")->assertJsonCount(2, 'data');
    }

    public function test_piece_serials_are_generated_unique_and_conflict_checked(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($director);
        $yy = now()->format('y');

        $first = $this->postJson('/api/v1/products', [
            'name' => 'Uniform Practice',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-910',
            'quantity' => 1,
            'pieces' => [
                ['key' => 'headdress', 'label' => 'Headpiece', 'size' => 'M'],
                ['key' => 'top', 'label' => 'Top', 'size' => 'M'],
            ],
        ])->assertCreated();
        $firstId = $first->json('id');
        $this->assertSame("UE{$yy}H001", $this->getJson("/api/v1/products/{$firstId}/uniform-pieces")->json('data.0.serial_number'));
        $this->assertSame("UE{$yy}T001", $this->getJson("/api/v1/products/{$firstId}/uniform-pieces")->json('data.1.serial_number'));

        $secondId = $this->postJson('/api/v1/products', [
            'name' => 'Uniform Practice',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-911',
            'quantity' => 1,
            'pieces' => [['key' => 'headdress', 'label' => 'Headpiece', 'size' => 'L']],
        ])->assertCreated()->json('id');
        $this->assertSame("UE{$yy}H002", $this->getJson("/api/v1/products/{$secondId}/uniform-pieces")->json('data.0.serial_number'));

        $this->postJson('/api/v1/products', [
            'name' => 'Uniform Practice',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-912',
            'quantity' => 1,
            'pieces' => [['key' => 'pants', 'serial_number' => "UE{$yy}H002"]],
        ])->assertUnprocessable();
    }

    public function test_uniform_templates_are_saved_and_scoped_to_talent_group(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/uniform-templates', [
            'set_name' => 'Gala 2027',
            'property_type' => 'unc-property',
            'parts' => ['top', 'pants'],
        ])->assertCreated()->assertJsonPath('data.set_name', 'Gala 2027');

        $this->postJson('/api/v1/uniform-templates', [
            'set_name' => 'Gala 2027',
            'property_type' => 'unc-property',
            'parts' => ['top'],
        ])->assertOk();

        $this->getJson('/api/v1/uniform-templates')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.parts', ['top', 'pants']);

        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => 'color-guard']));
        $this->getJson('/api/v1/uniform-templates')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_damaged_piece_appears_in_mts_disposal_until_it_is_disposed(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Disposal Set',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-930',
            'quantity' => 1,
            'pieces' => [
                ['key' => 'jacket', 'label' => 'Jacket', 'size' => 'M'],
                ['key' => 'pants', 'label' => 'Pants', 'size' => 'M'],
            ],
        ])->assertCreated()->json('id');
        $jacketId = $this->pieceIdFor($productId, 'jacket');

        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}", [
            'action' => 'mark_damaged',
            'reason' => 'Torn sleeve',
        ])->assertOk();

        $this->getJson('/api/v1/products/transfer-slips')
            ->assertJsonCount(1, 'disposal')
            ->assertJsonPath('disposal.0.status', 'damaged')
            ->assertJsonPath('disposal.0.reason', 'Torn sleeve');

        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}", [
            'action' => 'request_disposal',
            'reason' => 'Beyond repair',
        ])->assertOk()->assertJsonPath('data.lifecycle_status', 'for_disposal');

        $this->getJson('/api/v1/products/transfer-slips')
            ->assertJsonPath('disposal.0.status', 'for_disposal')
            ->assertJsonPath('disposal.0.approved_by', $director->name);

        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}", [
            'action' => 'dispose',
            'reason' => 'Recorded in the disposal log',
        ])->assertOk()->assertJsonPath('data.lifecycle_status', 'disposed');

        $this->getJson('/api/v1/products/transfer-slips')->assertJsonCount(0, 'disposal');
    }

    public function test_piece_return_conditions_mark_damaged_pieces_and_drive_the_set_condition(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $student = User::factory()->create(['role' => 'student']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Return Set',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-931',
            'quantity' => 1,
            'pieces' => [
                ['key' => 'jacket', 'label' => 'Jacket', 'size' => 'M'],
                ['key' => 'pants', 'label' => 'Pants', 'size' => 'M'],
            ],
        ])->assertCreated()->json('id');
        DB::table('products')->where('id', $productId)->update(['assigned_to' => $student->id, 'status' => 'assigned']);
        $jacketId = $this->pieceIdFor($productId, 'jacket');
        $pantsId = $this->pieceIdFor($productId, 'pants');

        $this->postJson("/api/v1/products/{$productId}/complete-return", [
            'notes' => 'Jacket torn',
            'pieces' => [
                ['id' => $jacketId, 'condition' => 'damaged'],
                ['id' => $pantsId, 'condition' => 'good'],
            ],
        ])->assertOk()
            ->assertJsonPath('data.status', 'returned')
            ->assertJsonPath('data.condition', 'needs_repair');

        $this->getJson("/api/v1/products/{$productId}/uniform-pieces")
            ->assertJsonPath('data.0.piece_key', 'jacket')
            ->assertJsonPath('data.0.lifecycle_status', 'damaged')
            ->assertJsonPath('data.0.condition', 'needs_repair')
            ->assertJsonPath('data.1.lifecycle_status', 'active');

        $this->getJson('/api/v1/products/transfer-slips')
            ->assertJsonCount(1, 'disposal')
            ->assertJsonPath('disposal.0.status', 'damaged');
    }

    public function test_piece_can_move_between_sets_keeping_its_serial_and_exchanging_the_same_type(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $student = User::factory()->create(['role' => 'student']);
        Sanctum::actingAs($director);

        $setA = $this->postJson('/api/v1/products', [
            'name' => 'Set Alpha', 'type' => 'uniform', 'property_tag' => 'UNC-PT-932', 'quantity' => 1,
            'pieces' => [['key' => 'jacket', 'label' => 'Jacket'], ['key' => 'pants', 'label' => 'Pants']],
        ])->assertCreated()->json('id');
        $setB = $this->postJson('/api/v1/products', [
            'name' => 'Set Beta', 'type' => 'uniform', 'property_tag' => 'UNC-PT-933', 'quantity' => 1,
            'pieces' => [['key' => 'jacket', 'label' => 'Jacket']],
        ])->assertCreated()->json('id');
        $damagedJacketA = $this->pieceIdFor($setA, 'jacket');
        $this->postJson("/api/v1/products/{$setA}/uniform-pieces/{$damagedJacketA}", [
            'action' => 'mark_damaged', 'reason' => 'Torn sleeve',
        ])->assertOk();
        DB::table('products')->where('id', $setA)->update(['assigned_to' => $student->id, 'status' => 'assigned']);
        $spareJacketB = $this->pieceIdFor($setB, 'jacket');
        $spareSerial = DB::table('uniform_pieces')->where('id', $spareJacketB)->value('serial_number');

        // Source set B is not assigned, so its spare jacket can move into the assigned set A.
        $this->postJson("/api/v1/products/{$setB}/uniform-pieces/{$spareJacketB}/move", [
            'target_product_id' => $setA,
        ])->assertOk()
            ->assertJsonPath('data.piece.product_id', $setA)
            ->assertJsonPath('data.swapped_piece.product_id', $setB);

        $this->assertSame($spareSerial, DB::table('uniform_pieces')->where('id', $spareJacketB)->value('serial_number'));
        $this->assertSame($setB, (int) DB::table('uniform_pieces')->where('id', $damagedJacketA)->value('product_id'));
        $this->assertSame(2, DB::table('uniform_pieces')->where('product_id', $setA)->count());
        $this->assertSame(1, DB::table('uniform_pieces')->where('product_id', $setB)->count());
        $this->assertDatabaseHas('product_lifecycle_events', [
            'product_id' => $setA,
            'uniform_piece_id' => $spareJacketB,
            'event_type' => 'piece_moved_in',
        ]);

        // Moving a piece out of an assigned set is refused.
        $pantsA = $this->pieceIdFor($setA, 'pants');
        $this->postJson("/api/v1/products/{$setA}/uniform-pieces/{$pantsA}/move", [
            'target_product_id' => $setB,
        ])->assertUnprocessable();
    }

    public function test_pieces_are_returned_one_at_a_time_and_the_set_is_available_after_the_last_piece(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $student = User::factory()->create(['role' => 'student']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Partial Return Set',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-932',
            'quantity' => 1,
            'pieces' => [
                ['key' => 'jacket', 'label' => 'Jacket', 'size' => 'M'],
                ['key' => 'pants', 'label' => 'Pants', 'size' => 'M'],
            ],
        ])->assertCreated()->json('id');
        DB::table('products')->where('id', $productId)->update(['assigned_to' => $student->id, 'status' => 'assigned']);
        $jacketId = $this->pieceIdFor($productId, 'jacket');
        $pantsId = $this->pieceIdFor($productId, 'pants');

        Sanctum::actingAs($student);
        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}/request-return")
            ->assertOk()
            ->assertJsonPath('data.status', 'return_pending');

        Sanctum::actingAs($director);
        $this->postJson("/api/v1/products/{$productId}/complete-return", [
            'pieces' => [['id' => $jacketId, 'condition' => 'good']],
        ])->assertOk()
            ->assertJsonPath('data.status', 'assigned')
            ->assertJsonPath('data.assigned_to.id', $student->id);(DB::table('uniform_pieces')->where('id', $jacketId)->value('returned_at'));
        $this->assertNull(DB::table('uniform_pieces')->where('id', $pantsId)->value('returned_at'));

        $this->postJson("/api/v1/products/{$productId}/complete-return", [
            'pieces' => [['id' => $pantsId, 'condition' => 'good']],
        ])->assertOk()
            ->assertJsonPath('data.status', 'available')
            ->assertJsonPath('data.assigned_to', null);
    }

    public function test_complete_return_requires_at_least_one_selected_piece(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $student = User::factory()->create(['role' => 'student']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Selection Set', 'type' => 'uniform', 'property_tag' => 'UNC-PT-934', 'quantity' => 1,
            'pieces' => [['key' => 'jacket', 'label' => 'Jacket'], ['key' => 'pants', 'label' => 'Pants']],
        ])->assertCreated()->json('id');
        DB::table('products')->where('id', $productId)->update(['assigned_to' => $student->id, 'status' => 'assigned']);

        $this->postJson("/api/v1/products/{$productId}/complete-return", [])->assertUnprocessable();
        $this->assertSame(0, DB::table('uniform_pieces')->where('product_id', $productId)->whereNotNull('returned_at')->count());
        $this->assertSame('assigned', DB::table('products')->where('id', $productId)->value('status'));
    }

    public function test_cancelling_the_last_piece_return_reverts_the_set_to_assigned(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $student = User::factory()->create(['role' => 'student']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Cancel Piece Set', 'type' => 'uniform', 'property_tag' => 'UNC-PT-935', 'quantity' => 1,
            'pieces' => [['key' => 'jacket', 'label' => 'Jacket'], ['key' => 'pants', 'label' => 'Pants']],
        ])->assertCreated()->json('id');
        DB::table('products')->where('id', $productId)->update(['assigned_to' => $student->id, 'status' => 'assigned']);
        $jacketId = $this->pieceIdFor($productId, 'jacket');
        $pantsId = $this->pieceIdFor($productId, 'pants');

        Sanctum::actingAs($student);
        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}/request-return")->assertOk();
        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$pantsId}/request-return")->assertOk();

        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}/cancel-return")
            ->assertOk()
            ->assertJsonPath('data.status', 'return_pending');
        $this->assertNull(DB::table('uniform_pieces')->where('id', $jacketId)->value('return_requested_at'));

        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$pantsId}/cancel-return")
            ->assertOk()
            ->assertJsonPath('data.status', 'assigned');
        $this->assertNull(DB::table('uniform_pieces')->where('id', $pantsId)->value('return_requested_at'));
    }

    public function test_set_is_held_until_an_unserviceable_piece_is_repaired(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $student = User::factory()->create(['role' => 'student']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Repair Hold Set', 'type' => 'uniform', 'property_tag' => 'UNC-PT-936', 'quantity' => 1,
            'pieces' => [['key' => 'jacket', 'label' => 'Jacket'], ['key' => 'pants', 'label' => 'Pants']],
        ])->assertCreated()->json('id');
        DB::table('products')->where('id', $productId)->update(['assigned_to' => $student->id, 'status' => 'assigned']);
        $jacketId = $this->pieceIdFor($productId, 'jacket');
        $pantsId = $this->pieceIdFor($productId, 'pants');

        $this->postJson("/api/v1/products/{$productId}/complete-return", [
            'pieces' => [
                ['id' => $jacketId, 'condition' => 'needs_repair'],
                ['id' => $pantsId, 'condition' => 'good'],
            ],
        ])->assertOk()->assertJsonPath('data.status', 'returned');
        $this->assertSame('active', DB::table('uniform_pieces')->where('id', $jacketId)->value('lifecycle_status'));

        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}", [
            'action' => 'set_condition', 'condition' => 'good',
        ])->assertOk();
        $this->assertSame('available', DB::table('products')->where('id', $productId)->value('status'));
    }

    public function test_serial_of_a_disposed_piece_is_never_reissued(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($director);

        $firstSet = $this->postJson('/api/v1/products', [
            'name' => 'Serial Set', 'type' => 'uniform', 'property_tag' => 'UNC-PT-937', 'quantity' => 1,
            'pieces' => [['key' => 'jacket', 'label' => 'Jacket']],
        ])->assertCreated()->json('id');
        $jacketId = $this->pieceIdFor($firstSet, 'jacket');
        $disposedSerial = DB::table('uniform_pieces')->where('id', $jacketId)->value('serial_number');

        $this->postJson("/api/v1/products/{$firstSet}/uniform-pieces/{$jacketId}", ['action' => 'mark_damaged', 'reason' => 'Torn'])->assertOk();
        $this->postJson("/api/v1/products/{$firstSet}/uniform-pieces/{$jacketId}", ['action' => 'request_disposal', 'reason' => 'Beyond repair'])->assertOk();
        $this->postJson("/api/v1/products/{$firstSet}/uniform-pieces/{$jacketId}", ['action' => 'dispose', 'reason' => 'Beyond repair'])->assertOk();

        $secondSet = $this->postJson('/api/v1/products', [
            'name' => 'Serial Set', 'type' => 'uniform', 'property_tag' => 'UNC-PT-938', 'quantity' => 1,
            'pieces' => [['key' => 'jacket', 'label' => 'Jacket']],
        ])->assertCreated()->json('id');
        $newSerial = DB::table('uniform_pieces')->where('product_id', $secondSet)->value('serial_number');

        $this->assertNotSame($disposedSerial, $newSerial);
    }

    public function test_piece_still_with_the_scholar_cannot_be_marked_damaged_until_it_is_requested_for_return(): void

    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $student = User::factory()->create(['role' => 'student']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Lock Set',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-933',
            'quantity' => 1,
            'pieces' => [
                ['key' => 'jacket', 'label' => 'Jacket', 'size' => 'M'],
                ['key' => 'pants', 'label' => 'Pants', 'size' => 'M'],
            ],
        ])->assertCreated()->json('id');
        DB::table('products')->where('id', $productId)->update(['assigned_to' => $student->id, 'status' => 'assigned']);
        $jacketId = $this->pieceIdFor($productId, 'jacket');
        $pantsId = $this->pieceIdFor($productId, 'pants');

        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}", [
            'action' => 'mark_damaged',
            'reason' => 'Torn',
        ])->assertUnprocessable();

        Sanctum::actingAs($student);
        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}/request-return")->assertOk();

        Sanctum::actingAs($director);
        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}", [
            'action' => 'mark_damaged',
            'reason' => 'Torn',
        ])->assertOk()->assertJsonPath('data.lifecycle_status', 'damaged');

        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$pantsId}", [
            'action' => 'mark_damaged',
            'reason' => 'Stained',
        ])->assertUnprocessable();
    }

    public function test_director_can_mark_a_piece_for_return_on_the_scholars_behalf(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $student = User::factory()->create(['role' => 'student']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Director Return Set',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-934',
            'quantity' => 1,
            'pieces' => [
                ['key' => 'jacket', 'label' => 'Jacket', 'size' => 'M'],
            ],
        ])->assertCreated()->json('id');
        DB::table('products')->where('id', $productId)->update(['assigned_to' => $student->id, 'status' => 'assigned']);
        $jacketId = $this->pieceIdFor($productId, 'jacket');

        $this->postJson("/api/v1/products/{$productId}/uniform-pieces/{$jacketId}/request-return")
            ->assertOk()
            ->assertJsonPath('data.status', 'return_pending');

        $this->assertNotNull(DB::table('uniform_pieces')->where('id', $jacketId)->value('return_requested_at'));
        $this->assertDatabaseHas('products', ['id' => $productId, 'status' => 'return_pending']);
    }

    private function pieceIdFor(int $productId, string $pieceKey): int
    {
        $pieces = $this->getJson("/api/v1/products/{$productId}/uniform-pieces")->assertOk()->json('data');

        return (int) collect($pieces)->firstWhere('piece_key', $pieceKey)['id'];
    }

    public function test_only_uniform_sets_accept_pieces(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/products', [
            'name' => 'Practice instrument',
            'type' => 'instrument',
            'property_tag' => 'UNC-PT-901',
            'pieces' => [['key' => 'body', 'serial_number' => 'X-1']],
        ])->assertUnprocessable();
    }

    public function test_products_require_unique_property_tags_and_get_sequential_item_numbers(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/products', [
            'name' => 'Untagged clarinet',
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
        ])->assertStatus(422)->assertJsonValidationErrors('property_tag');

        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => 'majorettes']));
        $this->postJson('/api/v1/products', [
            'name' => 'Bulk baton',
            'type' => 'accessory',
            'accessory_type' => 'Baton',
            'quantity' => 5,
        ])->assertCreated();
        Sanctum::actingAs($director);

        $first = $this->postJson('/api/v1/products', [
            'name' => 'Clarinet A',
            'property_tag' => 'PT-ITEMNO-1',
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
        ])->assertCreated();
        $second = $this->postJson('/api/v1/products', [
            'name' => 'Clarinet B',
            'property_tag' => 'PT-ITEMNO-2',
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
        ])->assertCreated();

        $this->assertNotNull($first->json('item_no'));
        $this->assertSame($first->json('item_no') + 1, $second->json('item_no'));

        $this->postJson('/api/v1/products', [
            'name' => 'Clarinet duplicate tag',
            'property_tag' => 'PT-ITEMNO-1',
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
        ])->assertStatus(422)->assertJsonValidationErrors('property_tag');
    }

    public function test_director_inventory_and_return_actions_are_group_scoped(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'inventory-test-group',
        ]);
        $member = User::factory()->create(['role' => 'student']);
        $ownProductId = DB::table('products')->insertGetId([
            'name' => 'Group instrument',
            'quantity' => 1,
            'price' => 0,
            'type' => 'instrument',
            'condition' => 'good',
            'status' => 'available',
            'talent_group' => 'inventory-test-group',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $otherProductId = DB::table('products')->insertGetId([
            'name' => 'Other group return',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $member->id,
            'type' => 'accessory',
            'condition' => 'good',
            'status' => 'return_pending',
            'talent_group' => 'inventory-other-group',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($director);

        $this->getJson('/api/v1/products')->assertOk()->assertJsonCount(1);
        $this->getJson('/api/v1/products/returns/pending')->assertOk()->assertJsonCount(0);
        $this->getJson("/api/v1/products/{$otherProductId}")->assertNotFound();
        $this->getJson("/api/v1/products/{$otherProductId}/lifecycle-events")->assertNotFound();
        $this->patchJson("/api/v1/products/{$otherProductId}", ['name' => 'Changed'])->assertNotFound();
        $this->postJson("/api/v1/products/{$otherProductId}/cancel-return")->assertNotFound();
        $this->postJson("/api/v1/products/{$otherProductId}/complete-return")->assertNotFound();
        $this->postJson("/api/v1/products/{$otherProductId}/lifecycle", [
            'action' => 'mark_damaged',
            'reason' => 'Test',
        ])->assertNotFound();
        $this->deleteJson("/api/v1/products/{$otherProductId}")->assertNotFound();

        $this->assertDatabaseHas('products', [
            'id' => $ownProductId,
            'status' => 'available',
        ]);
        $this->assertDatabaseHas('products', ['id' => $otherProductId]);
    }

    public function test_product_created_with_assignee_starts_as_assigned(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $member = $admin;
        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/v1/products', [
            'name' => 'New assigned instrument',
            'property_tag' => 'PT-NEW-ASSIGNED',
            'type' => 'accessory',
            'assigned_to' => $member->id,
        ])->assertCreated();

        $this->assertSame('assigned', $response->json('status'));
        $this->assertDatabaseHas('products', [
            'id' => $response->json('id'),
            'assigned_to' => $member->id,
            'status' => 'assigned',
        ]);
    }

    public function test_inventory_updates_cannot_bypass_return_and_uniform_sanitation(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $member = User::factory()->create(['role' => 'student']);
        $productId = DB::table('products')->insertGetId([
            'name' => 'Assigned uniform',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $member->id,
            'type' => 'uniform',
            'condition' => 'good',
            'status' => 'assigned',
            'lifecycle_status' => 'active',
            'sanitation_status' => 'clean',
            'talent_group' => 'marching-band',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($director);

        $this->patchJson("/api/v1/products/{$productId}", ['assigned_to' => null])->assertStatus(422);
        $this->patchJson("/api/v1/products/{$productId}", ['status' => 'returned'])->assertStatus(422);
        $this->patchJson("/api/v1/products/{$productId}", ['status' => 'available'])->assertStatus(422);
        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'mark_damaged',
            'reason' => 'Stained while assigned',
        ])->assertStatus(422);

        $this->assertDatabaseHas('products', [
            'id' => $productId,
            'assigned_to' => $member->id,
            'status' => 'assigned',
            'sanitation_status' => 'clean',
        ]);
    }

    public function test_director_return_pending_update_records_a_lifecycle_event(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $member = User::factory()->create(['role' => 'student']);
        $productId = DB::table('products')->insertGetId([
            'name' => 'Assigned instrument',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $member->id,
            'type' => 'instrument',
            'condition' => 'good',
            'status' => 'assigned',
            'lifecycle_status' => 'active',
            'sanitation_status' => 'clean',
            'talent_group' => 'marching-band',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($director);

        $this->patchJson("/api/v1/products/{$productId}", ['status' => 'return_pending'])->assertOk();

        $this->assertDatabaseHas('product_lifecycle_events', [
            'product_id' => $productId,
            'actor_id' => $director->id,
            'event_type' => 'return_requested',
            'from_status' => 'assigned',
            'to_status' => 'return_pending',
        ]);
    }

    public function test_director_whole_set_return_pending_marks_every_active_piece(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $student = User::factory()->create(['role' => 'student']);
        Sanctum::actingAs($director);

        $productId = $this->postJson('/api/v1/products', [
            'name' => 'Whole Set Return',
            'type' => 'uniform',
            'property_tag' => 'UNC-PT-935',
            'quantity' => 1,
            'pieces' => [
                ['key' => 'jacket', 'label' => 'Jacket', 'size' => 'M'],
                ['key' => 'pants', 'label' => 'Pants', 'size' => 'M'],
            ],
        ])->assertCreated()->json('id');
        DB::table('products')->where('id', $productId)->update(['assigned_to' => $student->id, 'status' => 'assigned']);
        $jacketId = $this->pieceIdFor($productId, 'jacket');
        $pantsId = $this->pieceIdFor($productId, 'pants');
        DB::table('uniform_pieces')->where('id', $pantsId)->update(['lifecycle_status' => 'damaged']);

        $this->patchJson("/api/v1/products/{$productId}", ['status' => 'return_pending'])->assertOk();

        $this->assertNotNull(DB::table('uniform_pieces')->where('id', $jacketId)->value('return_requested_at'));
        $this->assertNull(DB::table('uniform_pieces')->where('id', $pantsId)->value('return_requested_at'));
    }

    public function test_assigned_uniform_cannot_be_marked_clean(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $member = User::factory()->create(['role' => 'student']);
        $productId = DB::table('products')->insertGetId([
            'name' => 'Uniform awaiting cleaning',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $member->id,
            'type' => 'uniform',
            'condition' => 'good',
            'status' => 'assigned',
            'lifecycle_status' => 'active',
            'sanitation_status' => 'needs_cleaning',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($admin);

        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'mark_clean',
        ])->assertStatus(422);

        $this->assertDatabaseHas('products', [
            'id' => $productId,
            'assigned_to' => $member->id,
            'status' => 'assigned',
            'sanitation_status' => 'needs_cleaning',
        ]);
    }

    public function test_inventory_with_assignments_or_lifecycle_history_cannot_be_deleted(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $member = User::factory()->create(['role' => 'student']);
        $assignedProductId = DB::table('products')->insertGetId([
            'name' => 'Assigned instrument',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $member->id,
            'type' => 'instrument',
            'condition' => 'good',
            'status' => 'assigned',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $auditedProductId = DB::table('products')->insertGetId([
            'name' => 'Audited instrument',
            'quantity' => 1,
            'price' => 0,
            'type' => 'instrument',
            'condition' => 'needs_repair',
            'status' => 'damaged',
            'lifecycle_status' => 'damaged',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('product_lifecycle_events')->insert([
            'product_id' => $auditedProductId,
            'event_type' => 'mark_damaged',
            'from_status' => 'active',
            'to_status' => 'damaged',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($admin);

        $this->deleteJson("/api/v1/products/{$assignedProductId}")->assertStatus(422);
        $this->deleteJson("/api/v1/products/{$auditedProductId}")->assertStatus(422);

        $this->assertDatabaseHas('products', ['id' => $assignedProductId]);
        $this->assertDatabaseHas('products', ['id' => $auditedProductId]);
        $this->assertDatabaseHas('product_lifecycle_events', ['product_id' => $auditedProductId]);
    }

    public function test_zero_quantity_cannot_be_approved_or_recorded_for_disposal(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $productId = DB::table('products')->insertGetId([
            'name' => 'Empty damaged instrument',
            'quantity' => 0,
            'price' => 0,
            'type' => 'instrument',
            'condition' => 'needs_repair',
            'status' => 'damaged',
            'lifecycle_status' => 'damaged',
            'talent_group' => 'marching-band',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($director);

        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'request_disposal',
            'reason' => 'No stock remains',
        ])->assertStatus(422);

        DB::table('products')->where('id', $productId)->update(['lifecycle_status' => 'for_disposal']);
        $this->postJson("/api/v1/products/{$productId}/lifecycle", [
            'action' => 'dispose',
            'reason' => 'No stock remains',
            'quantity' => 1,
        ])->assertStatus(422);

        $this->assertDatabaseHas('products', [
            'id' => $productId,
            'quantity' => 0,
            'lifecycle_status' => 'for_disposal',
        ]);
        $this->assertDatabaseMissing('product_lifecycle_events', ['product_id' => $productId]);
    }

    public function test_instruments_must_be_returned_before_reassignment_or_another_assignment(): void
    {
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $member = User::factory()->create(['role' => 'student', 'talent_group' => 'marching-band']);
        $otherMember = User::factory()->create(['role' => 'student', 'talent_group' => 'marching-band']);
        DB::table('trainees')->insert([
            [
                'user_id' => $member->id,
                'current_status' => 'active',
                'instrument' => 'Clarinet',
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'user_id' => $otherMember->id,
                'current_status' => 'active',
                'instrument' => 'Trumpet',
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);
        $assignedInstrumentId = DB::table('products')->insertGetId([
            'name' => 'Current instrument',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $member->id,
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
            'talent_group' => 'marching-band',
            'condition' => 'good',
            'status' => 'assigned',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $availableInstrumentId = DB::table('products')->insertGetId([
            'name' => 'Replacement instrument',
            'quantity' => 1,
            'price' => 0,
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
            'talent_group' => 'marching-band',
            'condition' => 'good',
            'status' => 'available',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($admin);

        $this->patchJson("/api/v1/products/{$assignedInstrumentId}", [
            'assigned_to' => $otherMember->id,
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Complete the return before reassigning this instrument.');
        $this->patchJson("/api/v1/products/{$availableInstrumentId}", [
            'assigned_to' => $member->id,
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Complete the return of the currently assigned instrument before assigning another.');
        $this->postJson('/api/v1/products', [
            'name' => 'Third instrument',
            'property_tag' => 'PT-THIRD',
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
            'talent_group' => 'marching-band',
            'assigned_to' => $member->id,
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Complete the return of the currently assigned instrument before assigning another.');
        $this->postJson('/api/v1/products', [
            'name' => 'Trumpet for clarinet scholar',
            'property_tag' => 'PT-TRUMPET-CLARINET',
            'type' => 'instrument',
            'instrument_type' => 'Trumpet',
            'talent_group' => 'marching-band',
            'assigned_to' => $member->id,
        ])->assertStatus(422)
            ->assertJsonPath('message', "This item must match the member's assigned instrument. Reassign the member's instrument before issuing a different one.");

        $this->postJson("/api/v1/products/{$assignedInstrumentId}/complete-return")->assertOk();
        $this->patchJson("/api/v1/products/{$availableInstrumentId}", [
            'assigned_to' => $member->id,
        ])->assertOk();

        $this->assertDatabaseHas('products', [
            'id' => $assignedInstrumentId,
            'assigned_to' => null,
            'status' => 'returned',
        ]);
        $this->assertDatabaseHas('products', [
            'id' => $availableInstrumentId,
            'assigned_to' => $member->id,
            'status' => 'assigned',
        ]);

        DB::table('trainees')->where('user_id', $member->id)->update([
            'instrument' => 'Trumpet',
            'updated_at' => now(),
        ]);
        $this->getJson('/api/v1/products')->assertOk()->assertJsonFragment([
            'id' => $availableInstrumentId,
            'return_review_required' => true,
            'return_review_reason' => 'Assigned instrument changed',
        ]);
        $this->patchJson("/api/v1/products/{$availableInstrumentId}", [
            'status' => 'return_pending',
        ])->assertOk();
        $this->postJson("/api/v1/products/{$availableInstrumentId}/complete-return")->assertOk();

        $reassignedInstrument = $this->postJson('/api/v1/products', [
            'name' => 'Trumpet for reassigned scholar',
            'property_tag' => 'PT-TRUMPET-REASSIGNED',
            'type' => 'instrument',
            'instrument_type' => 'Trumpet',
            'talent_group' => 'marching-band',
            'assigned_to' => $member->id,
        ])->assertCreated();
        $this->assertSame('Trumpet', $reassignedInstrument->json('instrument_type'));
    }

    public function test_only_band_directors_can_manage_instrument_inventory(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/products', [
            'name' => 'Glee club instrument',
            'property_tag' => 'PT-GLEE-INSTRUMENT',
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Instrument inventory is only available to the marching band talent group.');
    }

    public function test_inventory_types_follow_talent_group_rules(): void
    {
        $bandDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        Sanctum::actingAs($bandDirector);
        $this->postJson('/api/v1/products', [
            'name' => 'Band uniform',
            'property_tag' => 'PT-BAND-UNIFORM',
            'type' => 'uniform',
        ])->assertCreated();
        $this->postJson('/api/v1/products', [
            'name' => 'Band instrument',
            'property_tag' => 'PT-BAND-INSTRUMENT',
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
        ])->assertCreated();
        $this->postJson('/api/v1/products', [
            'name' => 'Band accessory',
            'property_tag' => 'PT-BAND-ACCESSORY',
            'type' => 'accessory',
        ])->assertStatus(422);

        $gleeDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        Sanctum::actingAs($gleeDirector);
        $this->postJson('/api/v1/products', [
            'name' => 'Glee uniform',
            'property_tag' => 'PT-GLEE-UNIFORM',
            'type' => 'uniform',
        ])->assertCreated();
        $this->postJson('/api/v1/products', [
            'name' => 'Glee accessory',
            'property_tag' => 'PT-GLEE-ACCESSORY',
            'type' => 'accessory',
        ])->assertStatus(422);

        $danceDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'dance-club']);
        Sanctum::actingAs($danceDirector);
        $this->postJson('/api/v1/products', [
            'name' => 'Dance uniform',
            'property_tag' => 'PT-DANCE-UNIFORM',
            'type' => 'uniform',
        ])->assertStatus(422);

        $majoretteDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'majorettes']);
        Sanctum::actingAs($majoretteDirector);
        $this->postJson('/api/v1/products', [
            'name' => 'Majorette uniform',
            'property_tag' => 'PT-MAJORETTE-UNIFORM',
            'type' => 'uniform',
        ])->assertCreated();
        $this->postJson('/api/v1/products', [
            'name' => 'Majorette instrument',
            'property_tag' => 'PT-MAJORETTE-INSTRUMENT',
            'type' => 'instrument',
            'instrument_type' => 'Trumpet',
        ])->assertStatus(422);

        $this->postJson('/api/v1/products', [
            'name' => 'Majorette baton accessory',
            'property_tag' => 'PT-MAJORETTE-BATON',
            'type' => 'accessory',
            'accessory_type' => 'Baton',
            'quantity' => 3,
        ])->assertCreated();

        $this->assertDatabaseHas('products', [
            'name' => 'Majorette baton accessory',
            'type' => 'accessory',
            'talent_group' => 'majorettes',
        ]);
    }

    public function test_evaluator_files_products_under_payload_group_and_directors_only_see_their_own(): void
    {
        $evaluator = User::factory()->create(['role' => 'evaluator', 'talent_group' => null]);
        $gleeDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        Sanctum::actingAs($evaluator);

        $majorettesProductId = (int) $this->postJson('/api/v1/products', [
            'name' => 'Majorette baton',
            'type' => 'accessory',
            'accessory_type' => 'Baton',
            'talent_group' => 'majorettes',
            'quantity' => 3,
        ])->assertCreated()->json('id');
        $this->assertSame('majorettes', DB::table('products')->where('id', $majorettesProductId)->value('talent_group'));

        $this->assertTrue(collect($this->getJson('/api/v1/products')->assertOk()->json())->pluck('id')->contains($majorettesProductId));

        Sanctum::actingAs($gleeDirector);
        $this->assertFalse(collect($this->getJson('/api/v1/products')->assertOk()->json())->pluck('id')->contains($majorettesProductId));
    }

    public function test_accessories_cannot_be_assigned_across_talent_groups(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'majorettes']);
        $member = User::factory()->create(['role' => 'student', 'talent_group' => 'glee-club']);
        Sanctum::actingAs($director);

        $this->postJson('/api/v1/products', [
            'name' => 'Majorette baton',
            'property_tag' => 'PT-MAJORETTE-BATON-ASSIGN',
            'type' => 'accessory',
            'accessory_type' => 'Baton',
            'assigned_to' => $member->id,
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Inventory items can only be assigned to members of the same talent group.');
    }

    public function test_accessory_created_through_store_can_be_assigned_without_unique_item_no_collision(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'majorettes']);
        $member = User::factory()->create(['role' => 'student', 'talent_group' => 'majorettes']);
        Sanctum::actingAs($director);

        $sourceId = (int) $this->postJson('/api/v1/products', [
            'name' => 'Stored baton ribbon',
            'type' => 'accessory',
            'accessory_type' => 'Ribbon',
            'talent_group' => 'majorettes',
            'quantity' => 4,
        ])->assertCreated()->json('id');
        $this->assertNotNull(DB::table('products')->where('id', $sourceId)->value('item_no'));

        $assigned = $this->postJson("/api/v1/products/{$sourceId}/assign-accessory", [
            'assigned_to' => $member->id,
            'quantity' => 2,
        ])->assertCreated();

        $assignedId = (int) $assigned->json('data.id');
        $this->assertNotSame($sourceId, $assignedId);
        $this->assertNotNull(DB::table('products')->where('id', $assignedId)->value('item_no'));
        $this->assertNotSame(
            DB::table('products')->where('id', $sourceId)->value('item_no'),
            DB::table('products')->where('id', $assignedId)->value('item_no'),
        );
        $this->assertDatabaseHas('products', ['id' => $sourceId, 'quantity' => 2]);

        Sanctum::actingAs($director);
        $copyItemNo = DB::table('products')->where('id', $assignedId)->value('item_no');
        $this->getJson('/api/v1/products/transfer-slips')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.item_no', $copyItemNo)
            ->assertJsonPath('data.0.property_tag', null)
            ->assertJsonPath('data.0.quantity', 2)
            ->assertJsonPath('data.0.issued_to', $member->name);
        $this->getJson("/api/v1/products/{$assignedId}/lifecycle-events")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.event_type', 'issued');
    }

    public function test_accessory_assignment_consumes_only_requested_stock_and_records_audited_quantity(): void
    {
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'majorettes']);
        $member = User::factory()->create(['role' => 'student', 'talent_group' => 'majorettes']);
        $sourceId = DB::table('products')->insertGetId([
            'name' => 'Baton ribbon',
            'description' => 'Red practice ribbons',
            'quantity' => 5,
            'price' => 0,
            'type' => 'accessory',
            'condition' => 'good',
            'status' => 'available',
            'lifecycle_status' => 'active',
            'sanitation_status' => 'clean',
            'talent_group' => 'majorettes',
            'accessory_type' => 'Ribbon',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($director);

        $assigned = $this->postJson("/api/v1/products/{$sourceId}/assign-accessory", [
            'assigned_to' => $member->id,
            'quantity' => 2,
        ])->assertCreated()
            ->assertJsonPath('data.quantity', 2)
            ->assertJsonPath('data.assigned_to.id', $member->id)
            ->assertJsonPath('data.status', 'assigned');

        $assignedId = (int) $assigned->json('data.id');
        $this->assertNotSame($sourceId, $assignedId);
        $this->assertDatabaseHas('products', [
            'id' => $sourceId,
            'quantity' => 3,
            'assigned_to' => null,
            'status' => 'available',
        ]);
        $this->assertDatabaseHas('products', [
            'id' => $assignedId,
            'quantity' => 2,
            'assigned_to' => $member->id,
            'status' => 'assigned',
        ]);

        $this->assertDatabaseHas('product_lifecycle_events', [
            'product_id' => $assignedId,
            'event_type' => 'issued',
            'to_status' => 'assigned',
        ]);
        $eventMetadata = json_decode(
            (string) DB::table('product_lifecycle_events')->where('product_id', $assignedId)->value('metadata'),
            true,
        );
        $this->assertSame(2, $eventMetadata['issued_quantity'] ?? null);
        $this->assertSame($sourceId, $eventMetadata['source_product_id'] ?? null);

        $this->patchJson("/api/v1/products/{$sourceId}", [
            'assigned_to' => $member->id,
            'status' => 'assigned',
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Use the accessory assignment action to issue stock by quantity.');
        $this->patchJson("/api/v1/products/{$assignedId}", [
            'quantity' => 3,
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Return the accessory before changing its assigned quantity.');

        Sanctum::actingAs($member);
        $this->postJson("/api/v1/products/{$assignedId}/request-return")->assertOk();
        Sanctum::actingAs($director);
        $this->postJson("/api/v1/products/{$assignedId}/complete-return")->assertOk();
        $this->assertDatabaseHas('products', [
            'id' => $assignedId,
            'quantity' => 2,
            'assigned_to' => null,
            'status' => 'returned',
        ]);

        $secondMember = User::factory()->create(['role' => 'student', 'talent_group' => 'majorettes']);
        $reassigned = $this->postJson("/api/v1/products/{$assignedId}/assign-accessory", [
            'assigned_to' => $secondMember->id,
            'quantity' => 1,
        ])->assertCreated();
        $this->assertDatabaseHas('products', [
            'id' => $assignedId,
            'quantity' => 1,
            'assigned_to' => null,
            'status' => 'returned',
        ]);
        $this->assertDatabaseHas('products', [
            'id' => $reassigned->json('data.id'),
            'quantity' => 1,
            'assigned_to' => $secondMember->id,
            'status' => 'assigned',
        ]);

        $this->postJson("/api/v1/products/{$sourceId}/assign-accessory", [
            'assigned_to' => $member->id,
            'quantity' => 4,
        ])->assertStatus(422)
            ->assertJsonPath('message', 'The requested quantity exceeds the available accessory stock.');

        $this->assertDatabaseHas('products', ['id' => $sourceId, 'quantity' => 3]);
        $this->assertDatabaseCount('products', 3);
    }

    public function test_director_inventory_listing_exposes_only_allowed_types(): void
    {
        $majoretteDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'majorettes']);
        $majoretteIds = [];
        foreach (['uniform', 'instrument', 'accessory'] as $type) {
            $majoretteIds[$type] = DB::table('products')->insertGetId([
                'name' => 'Majorette ' . $type,
                'type' => $type,
                'condition' => 'good',
                'status' => 'available',
                'lifecycle_status' => 'active',
                'sanitation_status' => 'clean',
                'talent_group' => 'majorettes',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        Sanctum::actingAs($majoretteDirector);
        $this->getJson('/api/v1/products')
            ->assertOk()
            ->assertJsonCount(2)
            ->assertJsonFragment(['id' => $majoretteIds['uniform']])
            ->assertJsonFragment(['id' => $majoretteIds['accessory']])
            ->assertJsonMissing(['id' => $majoretteIds['instrument']]);

        $gleeIds = [];
        foreach (['uniform', 'accessory'] as $type) {
            $gleeIds[$type] = DB::table('products')->insertGetId([
                'name' => 'Glee ' . $type,
                'type' => $type,
                'condition' => 'good',
                'status' => 'available',
                'lifecycle_status' => 'active',
                'sanitation_status' => 'clean',
                'talent_group' => 'glee-club',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']));
        $this->getJson('/api/v1/products')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonFragment(['id' => $gleeIds['uniform']])
            ->assertJsonMissing(['id' => $gleeIds['accessory']]);

        $bandIds = [];
        foreach (['uniform', 'instrument', 'accessory'] as $type) {
            $bandIds[$type] = DB::table('products')->insertGetId([
                'name' => 'Band ' . $type,
                'type' => $type,
                'condition' => 'good',
                'status' => 'available',
                'lifecycle_status' => 'active',
                'sanitation_status' => 'clean',
                'talent_group' => 'marching-band',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        Sanctum::actingAs(User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']));
        $this->getJson('/api/v1/products')
            ->assertOk()
            ->assertJsonCount(2)
            ->assertJsonFragment(['id' => $bandIds['uniform']])
            ->assertJsonFragment(['id' => $bandIds['instrument']])
            ->assertJsonMissing(['id' => $bandIds['accessory']]);

        DB::table('products')->insert([
            'name' => 'Dance uniform',
            'type' => 'uniform',
            'condition' => 'good',
            'status' => 'available',
            'lifecycle_status' => 'active',
            'sanitation_status' => 'clean',
            'talent_group' => 'dance-club',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $danceDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'dance-club']);
        Sanctum::actingAs($danceDirector);
        $this->getJson('/api/v1/products')->assertOk()->assertJsonCount(0);
    }

    public function test_departed_scholar_assignments_are_flagged_for_director_review(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $inactiveMember = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'marching-band',
        ]);
        $movedMember = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'dance-club',
        ]);
        DB::table('trainees')->insert([
            [
                'user_id' => $inactiveMember->id,
                'current_status' => 'completed',
                'instrument' => 'Clarinet',
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'user_id' => $movedMember->id,
                'current_status' => 'active',
                'instrument' => 'Trumpet',
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);
        $completedItemId = DB::table('products')->insertGetId([
            'name' => 'Completed scholar clarinet',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $inactiveMember->id,
            'type' => 'instrument',
            'instrument_type' => 'Clarinet',
            'status' => 'assigned',
            'talent_group' => 'marching-band',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $movedItemId = DB::table('products')->insertGetId([
            'name' => 'Moved scholar trumpet',
            'quantity' => 1,
            'price' => 0,
            'assigned_to' => $movedMember->id,
            'type' => 'instrument',
            'instrument_type' => 'Trumpet',
            'status' => 'assigned',
            'talent_group' => 'marching-band',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Sanctum::actingAs($director);

        $response = $this->getJson('/api/v1/products')->assertOk();
        $response->assertJsonFragment([
            'id' => $completedItemId,
            'return_review_required' => true,
            'return_review_reason' => 'Member completed training',
        ]);
        $response->assertJsonFragment([
            'id' => $movedItemId,
            'return_review_required' => true,
            'return_review_reason' => 'Scholar moved to another talent group',
        ]);
    }
}