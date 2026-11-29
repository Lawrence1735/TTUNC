import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import productService, { type UniformPiece, type UniformPieceCondition } from '../services/productService';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

const CONDITIONS: Array<{ value: UniformPieceCondition; label: string }> = [
  { value: 'excellent', label: 'Excellent' },
  { value: 'good', label: 'Good' },
  { value: 'fair', label: 'Fair' },
  { value: 'needs_repair', label: 'Needs repair' },
];

const LIFECYCLE_LABELS: Record<UniformPiece['lifecycle_status'], string> = {
  active: 'Active',
  damaged: 'Damaged / unusable',
  for_disposal: 'Approved for disposal',
  disposed: 'Disposed',
};

const LIFECYCLE_STYLES: Record<UniformPiece['lifecycle_status'], string> = {
  active: 'bg-green-50 text-green-700',
  damaged: 'bg-red-50 text-red-700',
  for_disposal: 'bg-amber-50 text-amber-700',
  disposed: 'bg-slate-100 text-slate-600',
};

type TextPieceAction = 'damage' | 'request_disposal' | 'dispose';
type PieceAction = TextPieceAction | 'move';

const TEXT_ACTIONS: Record<TextPieceAction, { apiAction: 'mark_damaged' | 'request_disposal' | 'dispose'; label: string; placeholder: string; confirm: string; success: string }> = {
  damage: {
    apiAction: 'mark_damaged',
    label: 'Reason',
    placeholder: 'Why is this piece damaged or unusable?',
    confirm: 'Confirm damaged',
    success: 'marked damaged or unusable',
  },
  request_disposal: {
    apiAction: 'request_disposal',
    label: 'Disposal reason',
    placeholder: 'Why should this piece be disposed?',
    confirm: 'Approve for disposal',
    success: 'approved for disposal',
  },
  dispose: {
    apiAction: 'dispose',
    label: 'Disposal remarks',
    placeholder: 'Remarks for the disposal record',
    confirm: 'Confirm disposed',
    success: 'recorded as disposed',
  },
};

const MOVE_LOCKED_TOOLTIP = 'Complete or cancel the active assignment before moving pieces.';

interface UniformPieceListProps {
  product: any;
  legacyContent?: ReactNode;
  onSetStatusChange?: (status: string) => void;
}

// A piece stays with the scholar until it is returned, even while the rest of the set is still assigned.
const isWithScholar = (piece: UniformPiece, isAssigned: boolean) => isAssigned && !piece.returned_at;
const isInReturn = (piece: UniformPiece, isAssigned: boolean) =>
  isWithScholar(piece, isAssigned) && Boolean(piece.return_requested_at);

export function UniformPieceList({ product, legacyContent, onSetStatusChange }: UniformPieceListProps) {
  const productId = Number(product.id);
  const isAssigned = Boolean(product.userId);
  const moveLocked = isAssigned || product.status === 'assigned' || product.status === 'return_pending';
  const [pieces, setPieces] = useState<UniformPiece[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ pieceId: number; kind: PieceAction } | null>(null);
  const [reason, setReason] = useState('');
  const [targetProductId, setTargetProductId] = useState('');
  const [targetSets, setTargetSets] = useState<Array<{ id: number; name: string }>>([]);
  const [savingPieceId, setSavingPieceId] = useState<number | null>(null);

  useEffect(() => {
    if (!Number.isFinite(productId)) return;
    setLoaded(false);
    setPendingAction(null);
    setReason('');
    productService.getUniformPieces(productId)
      .then(setPieces)
      .catch(() => setPieces([]))
      .finally(() => setLoaded(true));
  }, [productId, product.status]);

  const reloadPieces = () =>
    productService.getUniformPieces(productId)
      .then(setPieces)
      .catch(() => setPieces([]));

  const applyUpdate = async (piece: UniformPiece, payload: Parameters<typeof productService.updateUniformPiece>[2]) => {
    try {
      setSavingPieceId(piece.id);
      const updated = await productService.updateUniformPiece(productId, piece.id, payload);
      setPieces((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      return true;
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Piece update failed.');
      return false;
    } finally {
      setSavingPieceId(null);
    }
  };

  const closePendingAction = () => {
    setPendingAction(null);
    setReason('');
  };

  const openPendingAction = (piece: UniformPiece, kind: PieceAction) => {
    setPendingAction({ pieceId: piece.id, kind });
    setReason('');
    if (kind !== 'move') return;

    setTargetProductId('');
    productService.getProducts({ type: 'uniform' })
      .then((items) => setTargetSets(
        items
          .filter((item) => item.id !== productId)
          .map((item) => ({ id: item.id, name: item.uniform_set || item.name })),
      ))
      .catch(() => toast.error('Could not load uniform sets.'));
  };

  const changeCondition = (piece: UniformPiece, value: UniformPieceCondition) => {
    void applyUpdate(piece, { action: 'set_condition', condition: value });
  };

  const cancelPieceReturn = async (piece: UniformPiece) => {
    try {
      setSavingPieceId(piece.id);
      const updated = await productService.cancelPieceReturn(productId, piece.id);
      toast.success(`${piece.label || piece.piece_key} return cancelled.`);
      onSetStatusChange?.(updated.status);
      await reloadPieces();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Could not cancel this piece return.');
    } finally {
      setSavingPieceId(null);
    }
  };

  const markPieceReturnPending = async (piece: UniformPiece) => {
    try {
      setSavingPieceId(piece.id);
      await productService.requestPieceReturn(productId, piece.id);
      toast.success(`${piece.label || piece.piece_key} marked for return.`);
      onSetStatusChange?.('return_pending');
      await reloadPieces();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Could not mark this piece for return.');
    } finally {
      setSavingPieceId(null);
    }
  };

  const submitTextAction = async (piece: UniformPiece, kind: TextPieceAction) => {
    const copy = TEXT_ACTIONS[kind];
    if (!reason.trim()) {
      toast.error(`Enter a ${copy.label.toLowerCase()} first.`);
      return;
    }
    if (await applyUpdate(piece, { action: copy.apiAction, reason: reason.trim() })) {
      toast.success(`${piece.label || piece.piece_key} ${copy.success}.`);
      closePendingAction();
    }
  };

  const submitMove = async (piece: UniformPiece) => {
    if (!targetProductId) {
      toast.error('Choose the uniform set to move this piece to.');
      return;
    }
    try {
      setSavingPieceId(piece.id);
      const result = await productService.moveUniformPiece(productId, piece.id, { target_product_id: Number(targetProductId) });
      const targetName = targetSets.find((set) => String(set.id) === targetProductId)?.name ?? 'the selected set';
      const swapped = result.swapped_piece;
      toast.success(
        swapped
          ? `${piece.label || piece.piece_key} moved to ${targetName}. ${swapped.label || swapped.piece_key} came back in exchange.`
          : `${piece.label || piece.piece_key} moved to ${targetName}.`,
      );
      closePendingAction();
      await reloadPieces();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Piece move failed.');
    } finally {
      setSavingPieceId(null);
    }
  };

  const piecesInReturnCount = pieces.filter((piece) => isInReturn(piece, isAssigned)).length;

  if (!loaded) {
    return <p className="text-sm text-slate-500">Loading pieces…</p>;
  }

  if (pieces.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-slate-500">
          This set was created before per-piece tracking, so its pieces cannot be checked individually.
        </p>
        {legacyContent}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {piecesInReturnCount > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {piecesInReturnCount} piece{piecesInReturnCount === 1 ? '' : 's'} marked for return. Grade each one in Complete Return. Pieces marked damaged or unusable go to MTS. Pieces not marked stay with the scholar.
        </p>
      )}
      {isAssigned && piecesInReturnCount === 0 && (
        <p className="text-xs text-slate-500">
          Mark a piece for return to grade it when it comes back. Pieces that are not marked stay with the scholar.
        </p>
      )}

      <ul className="space-y-3">
        {pieces.map((piece) => {
          const isSaving = savingPieceId === piece.id;
          const withScholar = isWithScholar(piece, isAssigned);
          const inReturn = isInReturn(piece, isAssigned);
          const isReturned = isAssigned && Boolean(piece.returned_at);
          const locked = withScholar && !inReturn;
          const conditionDisabled = isSaving || withScholar;
          const pendingKind = pendingAction?.pieceId === piece.id ? pendingAction.kind : null;
          const pieceName = piece.label || piece.piece_key;

          return (
            <li key={piece.id} className="rounded-lg border border-slate-200 p-3 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {pieceName}{piece.size ? ` · Size ${piece.size}` : ''}
                  </p>
                  <p className="break-all text-sm text-slate-600">S/N {piece.serial_number}</p>
                </div>
                <div className="flex flex-wrap justify-end gap-1">
                  {inReturn && (
                    <span className="text-xs font-medium rounded-full px-2 py-1 bg-amber-50 text-amber-700">Return pending</span>
                  )}
                  {isReturned && (
                    <span className="text-xs font-medium rounded-full px-2 py-1 bg-blue-50 text-blue-700">Returned</span>
                  )}
                  <span className={`text-xs font-medium rounded-full px-2 py-1 ${LIFECYCLE_STYLES[piece.lifecycle_status]}`}>
                    {LIFECYCLE_LABELS[piece.lifecycle_status]}
                  </span>
                </div>
              </div>

              <div className="max-w-xs space-y-2">
                <Label>Condition</Label>
                <Select
                  value={piece.condition}
                  disabled={conditionDisabled}
                  onValueChange={(value) => changeCondition(piece, value as UniformPieceCondition)}
                >
                  <SelectTrigger aria-label={`${pieceName} condition`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONDITIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap gap-2">
                {(piece.lifecycle_status === 'active' || piece.lifecycle_status === 'damaged') && withScholar && !inReturn && (
                  <Button type="button" className="bg-amber-600 hover:bg-amber-700 text-white" disabled={isSaving} onClick={() => void markPieceReturnPending(piece)}>
                    Mark return pending
                  </Button>
                )}
                {inReturn && (
                  <Button type="button" variant="outline" disabled={isSaving} onClick={() => void cancelPieceReturn(piece)}>
                    Cancel return
                  </Button>
                )}
                {piece.lifecycle_status === 'active' && (
                  <>
                    <Button type="button" variant="outline" disabled={isSaving || locked} onClick={() => openPendingAction(piece, 'damage')}>
                      Mark damaged / unusable
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSaving || moveLocked}
                      title={moveLocked ? MOVE_LOCKED_TOOLTIP : undefined}
                      onClick={() => openPendingAction(piece, 'move')}
                    >
                      Move to another set
                    </Button>
                  </>
                )}
                {piece.lifecycle_status === 'damaged' && (
                  <>
                    <Button type="button" variant="outline" disabled={isSaving || locked} onClick={() => void applyUpdate(piece, { action: 'restore' })}>
                      Restore piece
                    </Button>
                    <Button type="button" variant="outline" className="border-amber-500 text-amber-700 hover:bg-amber-50" disabled={isSaving || withScholar} onClick={() => openPendingAction(piece, 'request_disposal')}>
                      Approve for disposal
                    </Button>
                  </>
                )}
                {piece.lifecycle_status === 'for_disposal' && (
                  <Button type="button" disabled={isSaving || withScholar} onClick={() => openPendingAction(piece, 'dispose')}>
                    Record as disposed
                  </Button>
                )}
              </div>

              {pendingKind && (
                <div className="space-y-2 rounded-md bg-slate-50 p-3">
                  {pendingKind === 'move' ? (
                    <>
                      <Label>Move to uniform set</Label>
                      <Select value={targetProductId} onValueChange={setTargetProductId}>
                        <SelectTrigger aria-label={`${pieceName} target set`}>
                          <SelectValue placeholder="Select a uniform set" />
                        </SelectTrigger>
                        <SelectContent>
                          {targetSets.map((set) => (
                            <SelectItem key={set.id} value={String(set.id)}>{set.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-slate-500">
                        The piece keeps its serial number. If the target set already has a piece of the same type, that piece moves back to this set in exchange.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" disabled={isSaving} onClick={() => void submitMove(piece)}>Confirm move</Button>
                        <Button type="button" variant="outline" onClick={closePendingAction}>Cancel</Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <Label htmlFor={`piece-reason-${piece.id}`}>{TEXT_ACTIONS[pendingKind].label}</Label>
                      <Input
                        id={`piece-reason-${piece.id}`}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder={TEXT_ACTIONS[pendingKind].placeholder}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" disabled={isSaving} onClick={() => void submitTextAction(piece, pendingKind)}>
                          {TEXT_ACTIONS[pendingKind].confirm}
                        </Button>
                        <Button type="button" variant="outline" onClick={closePendingAction}>Cancel</Button>
                      </div>
                    </>
                  )}
                </div>
              )}

              <PieceAudit productId={productId} pieceId={piece.id} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PieceAudit({ productId, pieceId }: { productId: number; pieceId: number }) {
  const [events, setEvents] = useState<Array<Record<string, any>> | null>(null);

  const load = () => {
    if (events !== null) return;
    productService.getLifecycleEvents(productId, pieceId)
      .then(setEvents)
      .catch(() => setEvents([]));
  };

  return (
    <details className="text-sm" onToggle={(event) => { if ((event.target as HTMLDetailsElement).open) load(); }}>
      <summary className="min-h-9 cursor-pointer py-1 font-medium text-slate-700">
        Piece audit{events ? ` (${events.length})` : ''}
      </summary>
      {events === null ? null : events.length === 0 ? (
        <p className="py-2 text-slate-500">No audit entries for this piece.</p>
      ) : (
        <ul className="space-y-2 border-l border-slate-200 pl-3 py-1">
          {events.map((event) => (
            <li key={String(event.id)} className="text-slate-700">
              <p className="font-medium capitalize">{String(event.event_type).replace(/^piece_/, '').replace(/_/g, ' ')}</p>
              <p className="text-xs text-slate-500">
                {event.actor?.name ?? 'Staff'} · {event.created_at ? new Date(String(event.created_at)).toLocaleString() : 'Date unavailable'}
                {event.condition ? ` · ${String(event.condition).replace(/_/g, ' ')}` : ''}
              </p>
              {event.remarks && <p className="text-xs">{String(event.remarks)}</p>}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
