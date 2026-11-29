<?php

use App\Models\ScholarshipContract;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// The old flow stored contract_signed before the evaluation. Under the new flow, signatures happen after the evaluation,
// so these rows return to evaluation_scheduled and their old signatures are cleared for re-signing.
return new class extends Migration
{
    public function up(): void
    {
        DB::table('scholarship_contracts')
            ->where('status', 'contract_signed')
            ->update([
                'status' => ScholarshipContract::STATUS_SCHEDULED,
                'signature_path' => null,
                'signed_at' => null,
                'director_signature_path' => null,
                'director_signed_at' => null,
                'director_signed_by' => null,
            ]);
    }

    public function down(): void
    {
        // Signatures cleared by up() cannot be restored.
    }
};
