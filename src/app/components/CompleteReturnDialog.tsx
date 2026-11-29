import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import productService, { type UniformPiece } from '../services/productService';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

export type ReturnCondition = 'excellent' | 'good' | 'fair' | 'needs_repair' | 'damaged';

export interface ReturnPieceSelection {
  id: number;
  condition: ReturnCondition;
}

const RETURN_CONDITIONS: Array<{ value: ReturnCondition; label: string }> = [
  { value: 'excellent', label: 'Excellent' },
  { value: 'good', label: 'Good' },
  { value: 'fair', label: 'Fair' },
  { value: 'needs_repair', label: 'Needs repair' },
  { value: 'damaged', label: 'Damaged / unusable (sends to MTS)' },
];

// Pieces still with the scholar that can be returned. Disposed and approved-for-disposal pieces are excluded.
const isReturnable = (piece: UniformPiece) =>
  !piece.returned_at && (piece.lifecycle_status === 'active' || piece.lifecycle_status === 'damaged');

interface CompleteReturnDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: number | null;
  productName: string;
  onConfirm: (pieces: ReturnPieceSelection[]) => Promise<void> | void;
}

export function CompleteReturnDialog({ open, onOpenChange, productId, productName, onConfirm }: CompleteReturnDialogProps) {
  const [pieces, setPieces] = useState<UniformPiece[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [conditions, setConditions] = useState<Record<number, ReturnCondition>>({});

  useEffect(() => {
    if (!open || productId === null) return;
    setLoading(true);
    productService.getUniformPieces(productId)
      .then((items) => {
        const candidates = items.filter(isReturnable);
        setPieces(candidates);
        setSelected(new Set(candidates.filter((piece) => piece.return_requested_at).map((piece) => piece.id)));
        setConditions(Object.fromEntries(candidates.map((piece) => [piece.id, piece.condition as ReturnCondition])));
      })
      .catch(() => {
        setPieces([]);
        toast.error('Could not load the pieces for this set.');
      })
      .finally(() => setLoading(false));
  }, [open, productId]);

  const togglePiece = (pieceId: number, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(pieceId);
      else next.delete(pieceId);
      return next;
    });
  };

  const selectedPieces = pieces.filter((piece) => selected.has(piece.id));
  const allSelected = pieces.length > 0 && selectedPieces.length === pieces.length;

  const handleSubmit = async () => {
    if (selectedPieces.length === 0) return;
    setSubmitting(true);
    try {
      await onConfirm(selectedPieces.map((piece) => ({
        id: piece.id,
        condition: conditions[piece.id] ?? (piece.condition as ReturnCondition),
      })));
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Complete return · {productName}</DialogTitle>
          <DialogDescription>
            Select the pieces that came back and grade each one. Unselected pieces stay with the scholar.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="text-sm text-slate-500">Loading pieces…</p>
        ) : pieces.length === 0 ? (
          <p className="text-sm text-slate-500">No pieces are left with the scholar for this set.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-slate-600">
                {selectedPieces.length} of {pieces.length} selected
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={allSelected || submitting}
                onClick={() => setSelected(new Set(pieces.map((piece) => piece.id)))}
              >
                Select All Remaining
              </Button>
            </div>

            <ul className="max-h-[50vh] space-y-2 overflow-y-auto">
              {pieces.map((piece) => {
                const checked = selected.has(piece.id);
                const name = piece.label || piece.piece_key;
                return (
                  <li key={piece.id} className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 p-3">
                    <Checkbox
                      id={`return-piece-${piece.id}`}
                      checked={checked}
                      disabled={submitting}
                      onCheckedChange={(value) => togglePiece(piece.id, value === true)}
                    />
                    <Label htmlFor={`return-piece-${piece.id}`} className="min-w-0 flex-1 cursor-pointer">
                      <span className="block font-medium text-slate-900">{name}{piece.size ? ` · Size ${piece.size}` : ''}</span>
                      <span className="block break-all text-xs text-slate-600">S/N {piece.serial_number}</span>
                    </Label>
                    <div className="w-full sm:w-56">
                      <Select
                        value={conditions[piece.id]}
                        disabled={!checked || submitting}
                        onValueChange={(value) => setConditions((current) => ({ ...current, [piece.id]: value as ReturnCondition }))}
                      >
                        <SelectTrigger aria-label={`${name} return condition`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {RETURN_CONDITIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="button"
            className="bg-green-700 hover:bg-green-800 text-white"
            disabled={loading || submitting || selectedPieces.length === 0}
            onClick={() => void handleSubmit()}
          >
            {submitting ? 'Completing…' : `Complete return (${selectedPieces.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
