import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import productService from '../services/productService';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';

type LifecycleAction = 'mark_damaged' | 'request_disposal' | 'dispose' | 'mark_clean';

interface ProductLifecycleControlsProps {
  product: any;
  onAction?: (itemId: string, payload: {
    action: LifecycleAction;
    reason?: string;
    remarks?: string;
    quantity?: number;
  }) => Promise<void>;
}

export function ProductLifecycleControls({ product, onAction }: ProductLifecycleControlsProps) {
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [history, setHistory] = useState<Array<Record<string, any>>>([]);
  const [isSaving, setIsSaving] = useState(false);
  const persistedLifecycleStatus = String(product.lifecycleStatus ?? product.lifecycle_status ?? 'active');
  const persistedSanitationStatus = String(product.sanitationStatus ?? product.sanitation_status ?? 'clean');
  const [localLifecycleStatus, setLocalLifecycleStatus] = useState(persistedLifecycleStatus);
  const [localSanitationStatus, setLocalSanitationStatus] = useState(persistedSanitationStatus);
  const lifecycleStatus = localLifecycleStatus;
  const sanitationStatus = localSanitationStatus;
  const condition = String(product.condition ?? 'good');
  const isUniform = String(product.type ?? '') === 'uniform';

  useEffect(() => {
    setLocalLifecycleStatus(persistedLifecycleStatus);
    setLocalSanitationStatus(persistedSanitationStatus);
  }, [persistedLifecycleStatus, persistedSanitationStatus]);

  useEffect(() => {
    const id = Number(product.id);
    if (!Number.isFinite(id)) return;
    productService.getLifecycleEvents(id).then(setHistory).catch(() => setHistory([]));
  }, [product.id]);

  const submit = async (action: LifecycleAction) => {
    if (!onAction) return;
    if (action !== 'mark_clean' && !reason.trim() && lifecycleStatus !== 'for_disposal') {
      toast.error('Enter a reason for this lifecycle change.');
      return;
    }
    const requestedQuantity = Number(quantity);
    if (action === 'dispose' && (!Number.isInteger(requestedQuantity) || requestedQuantity < 1 || requestedQuantity > Number(product.quantity ?? 0))) {
      toast.error('Enter a disposal quantity within the available inventory count.');
      return;
    }

    try {
      setIsSaving(true);
      await onAction(String(product.id), {
        action,
        reason: reason.trim() || String(product.disposalReason ?? product.disposal_reason ?? ''),
        remarks: remarks.trim() || undefined,
        quantity: action === 'dispose' ? requestedQuantity : undefined,
      });
      if (action === 'mark_damaged') setLocalLifecycleStatus('damaged');
      if (action === 'request_disposal') setLocalLifecycleStatus('for_disposal');
      if (action === 'dispose') {
        setLocalLifecycleStatus(requestedQuantity >= Number(product.quantity ?? 0) ? 'disposed' : 'for_disposal');
      }
      if (action === 'mark_clean') setLocalSanitationStatus('clean');
      const message = action === 'mark_clean'
        ? 'Uniform marked clean and ready for reissue.'
        : action === 'dispose'
          ? 'Inventory quantity updated and disposal recorded.'
          : action === 'request_disposal'
            ? 'Item approved for disposal.'
            : 'Item marked damaged.';
      toast.success(message);
      setReason('');
      setRemarks('');
      const id = Number(product.id);
      if (Number.isFinite(id)) setHistory(await productService.getLifecycleEvents(id));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Lifecycle update failed.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="space-y-3 border-t border-slate-200 pt-4" aria-labelledby={`lifecycle-${product.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`lifecycle-${product.id}`} className="text-sm font-semibold text-slate-800">Item lifecycle</h3>
        <span className="text-sm text-slate-600">
          {lifecycleStatus.replace(/_/g, ' ')}{isUniform ? ` / ${sanitationStatus.replace(/_/g, ' ')}` : ''}
        </span>
      </div>

      {(lifecycleStatus === 'active' || lifecycleStatus === 'damaged' || lifecycleStatus === 'for_disposal') && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`lifecycle-reason-${product.id}`}>Reason</Label>
            <Input
              id={`lifecycle-reason-${product.id}`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Reason for change"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`lifecycle-remarks-${product.id}`}>Remarks</Label>
            <Textarea
              id={`lifecycle-remarks-${product.id}`}
              rows={1}
              className="h-11 min-h-11 resize-y overflow-y-auto py-2"
              value={remarks}
              onChange={(event) => setRemarks(event.target.value)}
              placeholder="Optional staff remarks"
            />
          </div>
        </div>
      )}

      {lifecycleStatus === 'active' && (
        <Button type="button" variant="outline" disabled={isSaving || Boolean(product.userId)} onClick={() => void submit('mark_damaged')}>
          Mark damaged / unusable
        </Button>
      )}
      {lifecycleStatus === 'damaged' && (
        <Button type="button" variant="outline" disabled={isSaving || Boolean(product.userId)} onClick={() => void submit('request_disposal')}>
          Approve for disposal
        </Button>
      )}
      {lifecycleStatus === 'for_disposal' && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="w-full space-y-2 sm:max-w-40">
            <Label htmlFor={`lifecycle-quantity-${product.id}`}>Quantity to dispose</Label>
            <Input
              id={`lifecycle-quantity-${product.id}`}
              type="number"
              min="1"
              max={product.quantity ?? 1}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </div>
          <Button type="button" disabled={isSaving || Boolean(product.userId)} onClick={() => void submit('dispose')}>
            Record disposal
          </Button>
        </div>
      )}
      {isUniform && sanitationStatus === 'needs_cleaning' && (
        <Button
          type="button"
          variant="outline"
          disabled={isSaving || !['excellent', 'good'].includes(condition)}
          onClick={() => void submit('mark_clean')}
        >
          Mark clean / sanitized
        </Button>
      )}

      <details className="text-sm">
        <summary className="min-h-10 cursor-pointer py-2 font-medium text-slate-700">Lifecycle audit ({history.length})</summary>
        {history.length === 0 ? (
          <p className="py-2 text-slate-500">No lifecycle events recorded.</p>
        ) : (
          <ul className="space-y-2 border-l border-slate-200 pl-3">
            {history.map((event) => (
              <li key={event.id} className="text-slate-700">
                <p className="font-medium">{String(event.event_type).replace(/_/g, ' ')}</p>
                <p className="text-xs text-slate-500">
                  {event.actor?.name ?? 'Staff'} · {event.created_at ? new Date(event.created_at).toLocaleString() : 'Date unavailable'}
                </p>
                {event.remarks && <p className="text-xs">{event.remarks}</p>}
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}