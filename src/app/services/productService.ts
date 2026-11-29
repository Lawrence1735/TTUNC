import { api } from './api';

export interface TransferSlipRecord {
  id: number;
  reference: string;
  property_tag: string | null;
  item_no: number | null;
  is_personal_owned: boolean;
  issued_at: string | null;
  item_name: string | null;
  type: ApiProduct['type'] | null;
  serial_number: string | null;
  quantity: number;
  condition: string | null;
  issued_to: string | null;
  issued_by: string | null;
}

export interface TransferDisposalRecord {
  id: number;
  reference: string;
  property_tag: string | null;
  item_no: number | null;
  item_name: string | null;
  type: ApiProduct['type'] | null;
  serial_number: string | null;
  is_personal_owned: boolean;
  quantity: number;
  condition: string | null;
  reason: string | null;
  status: 'damaged' | 'for_disposal';
  requested_at: string | null;
  remarks: string | null;
  approved_by: string | null;
}

export interface TransferSlipReport {
  data: TransferSlipRecord[];
  disposal: TransferDisposalRecord[];
  meta: {
    talent_group: string | null;
    from: string | null;
    to: string | null;
    generated_at: string;
    generated_by: string | null;
  };
}

export type UniformPieceCondition = 'excellent' | 'good' | 'fair' | 'needs_repair';

export interface UniformPiece {
  id: number;
  product_id: number;
  piece_key: string;
  label: string | null;
  size: string | null;
  serial_number: string;
  condition: UniformPieceCondition;
  lifecycle_status: 'active' | 'damaged' | 'for_disposal' | 'disposed';
  disposal_reason?: string | null;
  disposal_requested_at?: string | null;
  disposal_approved_by?: number | null;
  return_requested_at?: string | null;
  returned_at?: string | null;
}

export interface UniformTemplate {
  id: number;
  set_name: string;
  property_type: 'unc-property' | 'personal-owned';
  parts: string[];
  created_at: string | null;
}

export interface ApiProduct {
  id: number;
  name: string;
  description: string | null;
  quantity: number;
  price: string;
  type: 'uniform' | 'instrument' | 'accessory';
  condition: 'excellent' | 'good' | 'fair' | 'needs_repair';
  status: 'available' | 'assigned' | 'borrowed' | 'return_pending' | 'returned' | 'lost' | 'damaged';
  lifecycle_status?: 'active' | 'damaged' | 'for_disposal' | 'disposed';
  sanitation_status?: 'clean' | 'needs_cleaning';
  disposal_reason?: string | null;
  disposal_requested_at?: string | null;
  disposed_at?: string | null;
  disposal_approved_by?: number | null;
  disposal_remarks?: string | null;
  talent_group: string | null;
  serial_number: string | null;
  property_tag: string | null;
  item_no: number | null;
  is_personal_owned: boolean;
  property_type: string | null;
  instrument_type: string | null;
  accessory_type: string | null;
  uniform_set: string | null;
  assigned_to: number | null;
}

const productService = {
  getProducts: (params?: { talent_group?: string; type?: string }) =>
    api.get<ApiProduct[]>('products', { params }).then(r => r.data),

  createProduct: (data: Partial<ApiProduct>) =>
    api.post<ApiProduct>('products', data).then(r => r.data),

  updateProduct: (id: number, data: Partial<ApiProduct>) =>
    api.patch<ApiProduct>(`products/${id}`, data).then(r => r.data),

  assignAccessory: (id: number, data: { assigned_to: number; quantity: number }) =>
    api.post<{ data: ApiProduct }>(`products/${id}/assign-accessory`, data).then(r => r.data.data),

  requestReturn: (id: number) =>
    api.post<{ data: ApiProduct }>(`products/${id}/request-return`).then(r => r.data.data),

  cancelReturn: (id: number) =>
    api.post<{ data: ApiProduct }>(`products/${id}/cancel-return`).then(r => r.data.data),

  completeReturn: (id: number, data?: {
    condition?: ApiProduct['condition'];
    notes?: string;
    pieces?: Array<{ id: number; condition: UniformPieceCondition | 'damaged' }>;
  }) =>
    api.post<{ data: ApiProduct }>(`products/${id}/complete-return`, data ?? {}).then(r => r.data.data),

  updateLifecycle: (id: number, data: {
    action: 'mark_damaged' | 'request_disposal' | 'dispose' | 'mark_clean';
    reason?: string;
    remarks?: string;
    quantity?: number;
    condition?: ApiProduct['condition'];
  }) => api.post<{ data: ApiProduct }>(`products/${id}/lifecycle`, data).then(r => r.data.data),

  getLifecycleEvents: (id: number, uniformPieceId?: number) =>
    api.get<{ data: Array<Record<string, unknown>> }>(`products/${id}/lifecycle-events`, {
      params: uniformPieceId !== undefined ? { uniform_piece_id: uniformPieceId } : undefined,
    }).then(r => r.data.data),

  getUniformPieces: (id: number) =>
    api.get<{ data: UniformPiece[] }>(`products/${id}/uniform-pieces`).then(r => r.data.data),

  getUniformTemplates: () =>
    api.get<{ data: UniformTemplate[] }>('uniform-templates').then(r => r.data.data),

  createUniformTemplate: (data: { set_name: string; property_type: UniformTemplate['property_type']; parts: string[] }) =>
    api.post<{ data: UniformTemplate }>('uniform-templates', data).then(r => r.data.data),

  updateUniformPiece: (id: number, pieceId: number, data: {
    action: 'set_condition' | 'mark_damaged' | 'restore' | 'request_disposal' | 'dispose';
    condition?: UniformPiece['condition'];
    reason?: string;
    remarks?: string;
  }) => api.post<{ data: UniformPiece }>(`products/${id}/uniform-pieces/${pieceId}`, data).then(r => r.data.data),

  requestPieceReturn: (id: number, pieceId: number) =>
    api.post<{ data: ApiProduct }>(`products/${id}/uniform-pieces/${pieceId}/request-return`).then(r => r.data.data),

  cancelPieceReturn: (id: number, pieceId: number) =>
    api.post<{ data: ApiProduct }>(`products/${id}/uniform-pieces/${pieceId}/cancel-return`).then(r => r.data.data),

  moveUniformPiece: (id: number, pieceId: number, data: { target_product_id: number }) =>
    api.post<{ data: { piece: UniformPiece; swapped_piece: UniformPiece | null } }>(
      `products/${id}/uniform-pieces/${pieceId}/move`,
      data,
    ).then(r => r.data.data),

  getPendingReturns: () =>
    api.get<ApiProduct[]>('products/returns/pending').then(r => r.data),

  getTransferSlips: (params?: { from?: string; to?: string }) =>
    api.get<TransferSlipReport>('products/transfer-slips', { params }).then(r => r.data),

  deleteProduct: (id: number) =>
    api.delete(`products/${id}`),
};

export default productService;