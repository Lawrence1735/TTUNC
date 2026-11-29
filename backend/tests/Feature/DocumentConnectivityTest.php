<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Document;
use App\Models\Engagement;
use App\Models\EngagementExcuse;
use App\Models\Scholarship;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

final class DocumentConnectivityTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->ensureMinimalSchema();
        $this->resetTables();
    }

    private function ensureMinimalSchema(): void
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
                $table->rememberToken();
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

        if (! Schema::hasTable('documents')) {
            Schema::create('documents', function (Blueprint $table): void {
                $table->id();
                $table->string('title');
                $table->string('file_path');
                $table->string('file_name')->nullable();
                $table->string('file_type')->nullable();
                $table->string('category', 80)->default('scholar-records');
                $table->string('talent_group', 60)->nullable();
                $table->unsignedBigInteger('related_id')->nullable();
                $table->string('related_type', 80)->nullable();
                $table->text('description')->nullable();
                $table->json('tags')->nullable();
                $table->string('status', 30)->default('pending');
                $table->unsignedBigInteger('file_size_bytes')->nullable();
                $table->unsignedBigInteger('user_id');
                $table->timestamps();
            });
        }
    }

    private function ensureScholarshipSchema(): void
    {
        if (! Schema::hasTable('scholarships')) {
            Schema::create('scholarships', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->unsignedBigInteger('evaluation_id')->nullable();
                $table->string('semester')->nullable();
                $table->unsignedSmallInteger('year')->nullable();
                $table->decimal('gpa', 4, 2)->nullable();
                $table->json('documents')->nullable();
                $table->string('status')->default('pending');
                $table->timestamp('reviewed_at')->nullable();
                $table->text('review_notes')->nullable();
                $table->timestamps();
            });
        }
    }

    private function resetTables(): void
    {
        if (Schema::hasTable('scholarships')) {
            DB::table('scholarships')->delete();
        }
        if (Schema::hasTable('engagement_excuses')) {
            DB::table('engagement_excuses')->delete();
        }
        if (Schema::hasTable('engagements')) {
            DB::table('engagements')->delete();
        }
        DB::table('documents')->delete();
        DB::table('personal_access_tokens')->delete();
        DB::table('users')->delete();
    }

    private function ensureEngagementExcuseSchema(): void
    {
        if (! Schema::hasTable('engagements')) {
            Schema::create('engagements', function (Blueprint $table): void {
                $table->id();
                $table->string('event_name');
                $table->date('date')->nullable();
                $table->string('time')->nullable();
                $table->string('venue')->nullable();
                $table->json('talent_groups')->nullable();
                $table->string('type')->default('performance');
                $table->string('status')->default('scheduled');
                $table->timestamps();
            });
        }
        if (! Schema::hasTable('engagement_excuses')) {
            Schema::create('engagement_excuses', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('engagement_id');
                $table->unsignedBigInteger('user_id');
                $table->text('reason');
                $table->string('attachment_path')->nullable();
                $table->string('attachment_name')->nullable();
                $table->string('attachment_mime')->nullable();
                $table->unsignedBigInteger('attachment_size')->nullable();
                $table->string('status')->default('pending');
                $table->timestamp('submitted_at')->nullable();
                $table->timestamp('reviewed_at')->nullable();
                $table->unsignedBigInteger('reviewed_by')->nullable();
                $table->text('review_notes')->nullable();
                $table->timestamps();
            });
        }
    }

    public function test_document_upload_and_response_shape_stays_frontend_compatible(): void
    {
        Storage::fake('public');

        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);

        Sanctum::actingAs($director);

        $response = $this->postJson('/api/v1/documents', [
            'title' => 'Scholar Contract',
            'file_path' => 'documents/contracts/contract.pdf',
            'file_type' => 'application/pdf',
            'category' => 'scholarship-contract',
            'talent_group' => 'glee-club',
            'related_to' => '123',
            'description' => 'Initial contract',
            'status' => 'pending',
        ]);

        $response
            ->assertStatus(201)
            ->assertJsonPath('data.title', 'Scholar Contract')
            ->assertJsonPath('data.related_to', '123')
            ->assertJsonPath('data.uploaded_by', null);

        $this->assertDatabaseHas('documents', [
            'title' => 'Scholar Contract',
            'related_id' => 123,
        ]);

        $documentId = (int) $response->json('data.id');
        $this->assertNull($response->json('data.file_size'));

        $this->patchJson("/api/v1/documents/{$documentId}", [
            'related_to' => '456',
            'description' => 'Updated relation',
        ])
            ->assertOk()
            ->assertJsonPath('data.related_to', '456');

        $this->assertDatabaseHas('documents', [
            'id' => $documentId,
            'related_id' => 456,
        ]);
    }

    public function test_document_search_uses_related_id_fallback_when_related_to_column_is_missing(): void
    {
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);

        $otherDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);

        Document::query()->create([
            'title' => 'Evaluation Result',
            'file_path' => 'documents/evals/eval.pdf',
            'file_name' => 'eval.pdf',
            'file_type' => 'application/pdf',
            'category' => 'performance-report',
            'talent_group' => 'glee-club',
            'related_id' => 789,
            'status' => 'approved',
            'file_size_bytes' => 4096,
            'user_id' => $director->id,
        ]);

        Document::query()->create([
            'title' => 'Other Group File',
            'file_path' => 'documents/other/file.pdf',
            'file_name' => 'file.pdf',
            'file_type' => 'application/pdf',
            'category' => 'scholar-records',
            'talent_group' => 'marching-band',
            'related_id' => 999,
            'status' => 'approved',
            'file_size_bytes' => 2048,
            'user_id' => $otherDirector->id,
        ]);

        Sanctum::actingAs($director);

        $this->getJson('/api/v1/documents?search=789')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'Evaluation Result')
            ->assertJsonPath('data.0.related_to', '789');
    }

    public function test_multipart_upload_sets_file_size_bytes_and_returns_human_file_size(): void
    {
        Storage::fake('public');
        Storage::fake('private');

        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);

        Sanctum::actingAs($director);

        $file = UploadedFile::fake()->create('report.pdf', 120, 'application/pdf');

        $response = $this->post('/api/v1/documents', [
            'file' => $file,
            'title' => 'Scholarship Contract',
            'category' => 'scholarship-contract',
            'talent_group' => 'glee-club',
            'related_to' => '321',
            'description' => 'Quarterly report',
            'status' => 'approved',
        ]);

        $response
            ->assertStatus(201)
            ->assertJsonPath('data.title', 'Scholarship Contract')
            ->assertJsonPath('data.related_to', '321');

        $documentId = (int) $response->json('data.id');

        $document = Document::query()->findOrFail($documentId);
        $this->assertNotNull($document->file_size_bytes);
        $this->assertGreaterThan(0, (int) $document->file_size_bytes);

        $this->assertIsString($response->json('data.file_size'));
        $this->assertStringContainsString('KB', (string) $response->json('data.file_size'));
        $this->assertStringContainsString("/api/v1/documents/{$documentId}/download", $response->json('data.download_url'));
        Storage::disk('private')->assertExists($document->file_path);
        Storage::disk('public')->assertMissing($document->file_path);
    }

    public function test_document_download_requires_authorized_access(): void
    {
        Storage::fake('private');
        $owner = User::factory()->create(['role' => 'student']);
        $otherStudent = User::factory()->create(['role' => 'student']);
        $path = 'documents/student-record.pdf';
        Storage::disk('private')->put($path, 'confidential');

        $document = Document::query()->create([
            'title' => 'Student Record',
            'file_path' => $path,
            'file_name' => 'student-record.pdf',
            'file_type' => 'application/pdf',
            'category' => 'scholar-records',
            'user_id' => $owner->id,
        ]);

        $this->get("/api/v1/documents/{$document->id}/download")
            ->assertUnauthorized();

        Sanctum::actingAs($otherStudent);
        $this->get("/api/v1/documents/{$document->id}/download")
            ->assertForbidden();

        Sanctum::actingAs($owner);
        $this->get("/api/v1/documents/{$document->id}/download")
            ->assertOk()
            ->assertDownload('student-record.pdf');
    }

    public function test_director_download_is_limited_to_their_talent_group(): void
    {
        Storage::fake('private');
        $owner = User::factory()->create([
            'role' => 'student',
            'talent_group' => 'glee-club',
        ]);
        $sameGroupDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $otherGroupDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $path = 'documents/glee-club-record.pdf';
        Storage::disk('private')->put($path, 'group confidential');

        $document = Document::query()->create([
            'title' => 'Glee Club Record',
            'file_path' => $path,
            'file_name' => 'glee-club-record.pdf',
            'file_type' => 'application/pdf',
            'category' => 'scholar-records',
            'talent_group' => 'glee-club',
            'user_id' => $owner->id,
        ]);

        Sanctum::actingAs($sameGroupDirector);
        $this->get("/api/v1/documents/{$document->id}/download")
            ->assertOk()
            ->assertDownload('glee-club-record.pdf');

        Sanctum::actingAs($otherGroupDirector);
        $this->get("/api/v1/documents/{$document->id}/download")
            ->assertForbidden();
    }

    public function test_director_without_talent_group_sees_no_documents(): void
    {
        $unassignedDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => null,
        ]);

        Document::query()->create([
            'title' => 'Group Contract',
            'file_path' => 'documents/contracts/group.pdf',
            'file_name' => 'group.pdf',
            'file_type' => 'application/pdf',
            'category' => 'scholarship-contract',
            'talent_group' => 'glee-club',
            'status' => 'approved',
            'file_size_bytes' => 1024,
            'user_id' => $unassignedDirector->id,
        ]);

        Sanctum::actingAs($unassignedDirector);

        $this->getJson('/api/v1/documents')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_directors_can_access_admin_documents_targeted_to_their_group_only(): void
    {
        Storage::fake('private');
        $admin = User::factory()->create(['role' => 'ssfgo']);
        $gleeDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        $bandDirector = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'marching-band',
        ]);
        $path = 'documents/glee-club-contract.pdf';
        Storage::disk('private')->put($path, 'group contract');

        $document = Document::query()->create([
            'title' => 'Glee Club Contract',
            'file_path' => $path,
            'file_name' => 'glee-club-contract.pdf',
            'file_type' => 'application/pdf',
            'category' => 'scholarship-contract',
            'talent_group' => 'glee-club',
            'user_id' => $admin->id,
        ]);

        Sanctum::actingAs($gleeDirector);
        $this->getJson('/api/v1/documents')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $document->id);
        $this->get("/api/v1/documents/{$document->id}/download")
            ->assertOk()
            ->assertDownload('glee-club-contract.pdf');

        Sanctum::actingAs($bandDirector);
        $this->getJson('/api/v1/documents')
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->get("/api/v1/documents/{$document->id}/download")
            ->assertForbidden();
    }

    public function test_directors_cannot_upload_documents_for_another_group(): void
    {
        Storage::fake('private');
        $director = User::factory()->create([
            'role' => 'director',
            'talent_group' => 'glee-club',
        ]);
        Sanctum::actingAs($director);

        $this->post('/api/v1/documents', [
            'file' => UploadedFile::fake()->create('contract.pdf', 20, 'application/pdf'),
            'title' => 'Other Group Contract',
            'category' => 'scholarship-contract',
            'talent_group' => 'marching-band',
        ])->assertForbidden()
            ->assertJsonPath('message', 'Directors can only upload documents for their own talent group.');

        $this->assertDatabaseCount('documents', 0);
    }

    public function test_excuse_attachment_download_is_private_and_authorized(): void
    {
        $this->ensureEngagementExcuseSchema();

        Storage::fake('private');
        $owner = User::factory()->create(['role' => 'student', 'talent_group' => 'glee-club']);
        $otherStudent = User::factory()->create(['role' => 'student', 'talent_group' => 'glee-club']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $otherDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $engagement = Engagement::query()->create([
            'event_name' => 'Performance',
            'date' => now()->addDay()->toDateString(),
            'talent_groups' => ['glee-club'],
        ]);
        $path = 'excuses/medical-note.pdf';
        Storage::disk('private')->put($path, 'private excuse');
        $excuse = EngagementExcuse::query()->create([
            'engagement_id' => $engagement->id,
            'user_id' => $owner->id,
            'reason' => 'Unable to attend due to illness.',
            'attachment_path' => $path,
            'attachment_name' => 'medical-note.pdf',
        ]);

        Sanctum::actingAs($otherStudent);
        $this->get("/api/v1/engagements/excuses/{$excuse->id}/attachment")
            ->assertForbidden();

        Sanctum::actingAs($director);
        $this->get("/api/v1/engagements/excuses/{$excuse->id}/attachment")
            ->assertOk()
            ->assertDownload('medical-note.pdf');

        Sanctum::actingAs($otherDirector);
        $this->get("/api/v1/engagements/excuses/{$excuse->id}/attachment")
            ->assertForbidden();

        Sanctum::actingAs($owner);
        $this->get("/api/v1/engagements/excuses/{$excuse->id}/attachment")
            ->assertOk()
            ->assertDownload('medical-note.pdf');
    }

    public function test_excuse_attachment_list_includes_reviewed_excuses_and_is_group_scoped(): void
    {
        $this->ensureEngagementExcuseSchema();

        Storage::fake('private');
        $owner = User::factory()->create(['role' => 'student', 'talent_group' => 'glee-club']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $otherDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $sameGroupEvent = Engagement::query()->create([
            'event_name' => 'Glee Club Performance',
            'date' => now()->addDay()->toDateString(),
            'talent_groups' => ['glee-club'],
        ]);
        $otherGroupEvent = Engagement::query()->create([
            'event_name' => 'Marching Band Performance',
            'date' => now()->addDay()->toDateString(),
            'talent_groups' => ['marching-band'],
        ]);

        $sameGroupPath = 'excuses/approved-note.pdf';
        $otherGroupPath = 'excuses/other-group-note.pdf';
        Storage::disk('private')->put($sameGroupPath, 'approved note');
        Storage::disk('private')->put($otherGroupPath, 'other group note');

        $approvedExcuse = EngagementExcuse::query()->create([
            'engagement_id' => $sameGroupEvent->id,
            'user_id' => $owner->id,
            'reason' => 'Unable to attend due to illness.',
            'attachment_path' => $sameGroupPath,
            'attachment_name' => 'approved-note.pdf',
            'status' => 'approved',
        ]);
        EngagementExcuse::query()->create([
            'engagement_id' => $otherGroupEvent->id,
            'user_id' => $owner->id,
            'reason' => 'Unable to attend due to illness.',
            'attachment_path' => $otherGroupPath,
            'attachment_name' => 'other-group-note.pdf',
            'status' => 'rejected',
        ]);

        Sanctum::actingAs($director);
        $this->getJson('/api/v1/engagements/excuses/attachments')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $approvedExcuse->id)
            ->assertJsonPath('data.0.status', 'approved')
            ->assertJsonPath('data.0.attachment_available', true);
        $this->getJson('/api/v1/engagements/excuses/pending')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        Sanctum::actingAs($otherDirector);
        $this->getJson('/api/v1/engagements/excuses/attachments')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.attachment_name', 'other-group-note.pdf');
    }

    public function test_renewal_download_is_private_and_scoped_to_owner_or_director_group(): void
    {
        $this->ensureScholarshipSchema();
        Storage::fake('private');
        $owner = User::factory()->create(['role' => 'student', 'talent_group' => 'glee-club']);
        $otherStudent = User::factory()->create(['role' => 'student', 'talent_group' => 'glee-club']);
        $director = User::factory()->create(['role' => 'director', 'talent_group' => 'glee-club']);
        $otherDirector = User::factory()->create(['role' => 'director', 'talent_group' => 'marching-band']);
        $path = 'renewals/renewal-proof.pdf';
        Storage::disk('private')->put($path, 'private renewal document');
        $renewal = Scholarship::query()->create([
            'user_id' => $owner->id,
            'semester' => 'First',
            'year' => 2026,
            'documents' => [['name' => 'renewal-proof.pdf', 'path' => $path]],
            'status' => 'pending',
        ]);

        Sanctum::actingAs($otherStudent);
        $this->get("/api/v1/scholarship/renewals/{$renewal->id}/documents/0")
            ->assertForbidden();

        Sanctum::actingAs($director);
        $this->get("/api/v1/scholarship/renewals/{$renewal->id}/documents/0")
            ->assertOk()
            ->assertDownload('renewal-proof.pdf');

        Sanctum::actingAs($otherDirector);
        $this->get("/api/v1/scholarship/renewals/{$renewal->id}/documents/0")
            ->assertForbidden();

        Sanctum::actingAs($owner);
        $this->get("/api/v1/scholarship/renewals/{$renewal->id}/documents/0")
            ->assertOk()
            ->assertDownload('renewal-proof.pdf');
    }

    public function test_documents_secure_command_moves_public_files_and_verifies_private_copy(): void
    {
        $this->ensureEngagementExcuseSchema();
        Storage::fake('public');
        Storage::fake('private');
        $director = User::factory()->create(['role' => 'director']);
        $path = 'documents/legacy-report.pdf';
        Storage::disk('public')->put($path, 'legacy confidential data');
        $renewalPath = 'renewals/orphan-legacy-proof.pdf';
        Storage::disk('public')->put($renewalPath, 'legacy renewal data');

        Document::query()->create([
            'title' => 'Legacy Report',
            'file_path' => $path,
            'file_name' => 'legacy-report.pdf',
            'file_type' => 'application/pdf',
            'category' => 'performance-report',
            'user_id' => $director->id,
        ]);

        $engagement = Engagement::query()->create([
            'event_name' => 'Performance',
            'date' => now()->addDay()->toDateString(),
            'talent_groups' => ['glee-club'],
        ]);
        $excusePath = 'excuses/legacy-note.pdf';
        Storage::disk('public')->put($excusePath, 'legacy excuse data');
        EngagementExcuse::query()->create([
            'engagement_id' => $engagement->id,
            'user_id' => $director->id,
            'reason' => 'Unable to attend due to illness.',
            'attachment_path' => $excusePath,
            'attachment_name' => 'legacy-note.pdf',
        ]);

        $this->assertSame(0, Artisan::call('private-files:secure'));
        Storage::disk('private')->assertExists($path);
        Storage::disk('public')->assertMissing($path);
        $this->assertSame('legacy confidential data', Storage::disk('private')->get($path));
        Storage::disk('private')->assertExists($excusePath);
        Storage::disk('public')->assertMissing($excusePath);
        $this->assertSame('legacy excuse data', Storage::disk('private')->get($excusePath));
        Storage::disk('private')->assertExists($renewalPath);
        Storage::disk('public')->assertMissing($renewalPath);
        $this->assertSame('legacy renewal data', Storage::disk('private')->get($renewalPath));
    }
}
