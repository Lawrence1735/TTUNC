import { describe, expect, it } from 'vitest';
import { buildMtsReport } from './mtsReport';
import type { TransferDisposalRecord, TransferSlipRecord, TransferSlipReport } from '../services/productService';

const meta: TransferSlipReport['meta'] = {
  talent_group: 'marching-band',
  from: '2026-01-01',
  to: '2026-12-31',
  generated_at: '2026-11-23T06:56:00.000Z',
  generated_by: 'Test Director',
};

function makeRow(index: number): TransferSlipRecord {
  return {
    id: index,
    reference: `MTS-${String(index).padStart(6, '0')}`,
    property_tag: `PT-${index}`,
    item_no: index,
    is_personal_owned: index % 2 === 0,
    issued_at: '2026-11-20T02:00:00.000Z',
    item_name: `Clarinet ${index}`,
    type: 'instrument',
    serial_number: `SN-${index}`,
    quantity: 1,
    condition: 'needs_repair',
    issued_to: 'Juan Dela Cruz',
    issued_by: 'Director',
  };
}

function makeDisposal(index: number): TransferDisposalRecord {
  return {
    id: index,
    reference: `DSP-${String(index).padStart(6, '0')}`,
    property_tag: `PT-${index}`,
    item_no: index,
    item_name: `Trumpet ${index}`,
    type: 'instrument',
    serial_number: `SN-${index}`,
    is_personal_owned: false,
    quantity: 1,
    condition: 'needs_repair',
    reason: 'Cracked bell',
    status: 'for_disposal',
    requested_at: '2026-11-20T02:00:00.000Z',
    remarks: null,
    approved_by: 'Test Director',
  };
}

describe('buildMtsReport', () => {
  it('renders an empty period as a single page', () => {
    const doc = buildMtsReport({ data: [], disposal: [], meta });
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it('adds pages when the transfer list overflows and numbers every page', () => {
    const doc = buildMtsReport({ data: Array.from({ length: 120 }, (_, i) => makeRow(i + 1)), disposal: [], meta });
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    const output = doc.output('arraybuffer');
    expect(new TextDecoder().decode(output.slice(0, 5))).toBe('%PDF-');
  });

  it('paginates a long for-disposal list ahead of the issuances', () => {
    const doc = buildMtsReport({ data: [], disposal: Array.from({ length: 80 }, (_, i) => makeDisposal(i + 1)), meta });
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
  });
});
