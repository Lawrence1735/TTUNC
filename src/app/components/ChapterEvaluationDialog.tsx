import { useState } from 'react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { Button } from './ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { Badge } from './ui/badge';
import { AlertCircle, CheckCircle } from './ui/icons';
import { getChapterRubric } from './chapterRubrics';

interface ChapterEvaluationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chapterNum: number;
  traineeName: string;
  onComplete: (chapterNum: number, scores: Record<string, number>, notes: string) => void;
  attemptsUsed?: number;
  maxAttempts?: number;
  highestScore?: number | null;
}

const RATING_VALUES = [1, 2, 3, 4];
const RATING_LABELS: Record<number, string> = {
  1: 'Needs Improvement',
  2: 'Fair',
  3: 'Satisfactory',
  4: 'Outstanding',
};

export function ChapterEvaluationDialog({
  open,
  onOpenChange,
  chapterNum,
  traineeName,
  onComplete,
  attemptsUsed = 0,
  maxAttempts = 3,
  highestScore = null,
}: ChapterEvaluationDialogProps) {
  const chapterDialogDescriptionId = `chapter-eval-description-${chapterNum}`;
  const confirmDialogDescriptionId = `chapter-eval-confirm-description-${chapterNum}`;
  const rubric = getChapterRubric(chapterNum);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  if (!rubric) return null;

  const allRated = rubric.criteria.every(c => scores[c.key] !== undefined);
  const attemptsRemaining = Math.max(0, maxAttempts - attemptsUsed);
  const hasReachedAttemptLimit = attemptsUsed >= maxAttempts;
  const avgScore = allRated
    ? (Object.values(scores).reduce((a, b) => a + b, 0) / rubric.criteria.length).toFixed(2)
    : null;

  const handleSubmit = () => {
    if (!allRated) return;
    setShowConfirm(true);
  };

  const handleConfirm = () => {
    onComplete(chapterNum, scores, notes);
    setShowConfirm(false);
    setScores({});
    setNotes('');
  };

  const RatingButton = ({ value, criterion }: { value: number; criterion: string }) => {
    const isSelected = scores[criterion] === value;
    return (
      <button
        type="button"
        onClick={() => setScores(prev => ({ ...prev, [criterion]: value }))}
        title={RATING_LABELS[value]}
        className={`w-9 h-9 rounded-lg border-2 transition-all text-sm font-medium ${
          isSelected
            ? 'bg-[#7A1E1E] border-[#7A1E1E] text-white shadow-sm'
            : 'border-gray-200 text-[#6c757d] hover:border-[#7A1E1E]/50 hover:text-[#7A1E1E]'
        }`}
      >
        {value}
      </button>
    );
  };

  return (
    <>
      <Dialog open={open && !showConfirm} onOpenChange={(v) => { if (!v) { setScores({}); setNotes(''); } onOpenChange(v); }}>
        <DialogContent aria-describedby={chapterDialogDescriptionId} className="max-w-[98vw] sm:max-w-5xl max-h-[92vh] flex flex-col p-0">
          <DialogHeader className="px-6 pt-5 pb-4 border-b shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge className="bg-[#7A1E1E] text-white text-xs">Chapter {chapterNum}</Badge>
              <DialogTitle className="text-lg">{rubric.title}</DialogTitle>
            </div>
            <DialogDescription id={chapterDialogDescriptionId} className="text-sm text-[#6c757d] mt-1">
              <span className="font-medium text-[#1a1a1a]">Trainee:</span> {traineeName} &nbsp;·&nbsp;
              <span className="italic">{rubric.objective}</span>
            </DialogDescription>
            <div className="mt-2 text-xs text-[#475569]">
              Attempt {Math.min(attemptsUsed + 1, maxAttempts)} of {maxAttempts}
              {highestScore !== null ? ` · Highest score: ${highestScore}/100` : ''}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4">
            <div className="mb-3 flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-700">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p>Rate each criterion using 1 (lowest) to 4 (highest). All criteria must be rated before submitting.</p>
                <p>
                  1 = Needs Improvement (does not yet meet the standard), 2 = Fair (partially meets the standard),
                  3 = Satisfactory (meets the standard), 4 = Outstanding (exceeds the standard).
                  The chapter passes with an average score of 3.00 or higher.
                </p>
              </div>
            </div>
            {hasReachedAttemptLimit && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                Maximum of {maxAttempts} attempts reached for this chapter evaluation.
              </div>
            )}

            <div className="overflow-x-auto">
              <Table className="table-fixed min-w-[860px]">
                <TableHeader>
                  <TableRow className="bg-gray-50">
                    <TableHead className="w-[56%] align-top">Criterion</TableHead>
                    {RATING_VALUES.map(v => (
                      <TableHead key={v} className="text-center w-[8%] text-xs align-top">
                        <div>{v}</div>
                        <div className="h-7 flex items-start justify-center text-center text-[10px] text-[#6c757d] font-normal leading-tight">{RATING_LABELS[v]}</div>
                      </TableHead>
                    ))}
                    <TableHead className="text-center w-[12%] text-xs align-top">Score</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rubric.criteria.map((criterion, idx) => (
                    <TableRow key={criterion.key} className={idx % 2 === 1 ? 'bg-gray-50/50' : ''}>
                      <TableCell className="py-3 text-sm whitespace-normal break-words">
                        {criterion.label}
                      </TableCell>
                      {RATING_VALUES.map(v => (
                        <TableCell key={v} className="text-center py-2">
                          <div className="flex justify-center">
                            <RatingButton value={v} criterion={criterion.key} />
                          </div>
                        </TableCell>
                      ))}
                      <TableCell className="text-center py-2">
                        {scores[criterion.key] !== undefined ? (
                          <span className={`font-semibold ${
                            scores[criterion.key] >= 3 ? 'text-green-600' :
                            scores[criterion.key] >= 2 ? 'text-amber-600' :
                            'text-red-500'
                          }`}>{scores[criterion.key]}</span>
                        ) : (
                          <span className="text-gray-300 text-xs">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {avgScore && (
                    <TableRow className="bg-gray-100 font-medium">
                      <TableCell className="py-2">Chapter Average</TableCell>
                      <TableCell colSpan={4} className="text-center py-2">
                        <span className={`text-lg font-bold ${
                          parseFloat(avgScore) >= 3 ? 'text-green-600' :
                          parseFloat(avgScore) >= 2 ? 'text-amber-600' :
                          'text-red-500'
                        }`}>{avgScore} / 4.00</span>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="mt-4">
              <Label className="text-sm text-[#6c757d]">Chapter Notes (optional)</Label>
              <Textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Add any observations or feedback specific to this chapter..."
                rows={2}
                className="mt-1"
              />
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t shrink-0 gap-2 flex-row justify-between items-center">
            <p className="text-xs text-[#6c757d]">
              {hasReachedAttemptLimit
                ? `No attempts remaining (${attemptsUsed}/${maxAttempts} used)`
                : allRated
                ? <span className="text-green-600 flex items-center gap-1"><CheckCircle className="w-3 h-3" />All criteria rated</span>
                : `${rubric.criteria.length - Object.keys(scores).length} criteria left to rate · ${attemptsRemaining} evaluation attempt(s) left`
              }
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => { setScores({}); setNotes(''); onOpenChange(false); }}>Cancel</Button>
              <Button
                onClick={handleSubmit}
                disabled={!allRated || hasReachedAttemptLimit}
                className="bg-[#7A1E1E] hover:bg-[#6A1919] disabled:opacity-40"
              >
                Submit & Complete Chapter
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Dialog */}
      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent aria-describedby={confirmDialogDescriptionId} className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#7A1E1E]">
              <AlertCircle className="w-5 h-5" />
              Confirm Chapter Completion
            </DialogTitle>
            <DialogDescription id={confirmDialogDescriptionId}>
              Submit Chapter {chapterNum} evaluation for <strong>{traineeName}</strong>? This will mark the chapter as complete. <strong>This cannot be undone.</strong>
            </DialogDescription>
          </DialogHeader>
          {avgScore && (
            <div className="bg-[#7A1E1E]/5 border border-[#7A1E1E]/20 rounded-lg p-3 text-sm text-center">
              <p className="text-[#6c757d] text-xs mb-1">Chapter Average Score</p>
              <p className="text-2xl font-bold text-[#7A1E1E]">{avgScore} / 4.00</p>
            </div>
          )}
          <DialogFooter className="gap-2 flex-row justify-end">
            <Button variant="outline" onClick={() => setShowConfirm(false)}>Go Back</Button>
            <Button onClick={handleConfirm} className="bg-[#7A1E1E] hover:bg-[#6A1919]">
              Confirm & Mark Complete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
