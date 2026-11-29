import { describe, expect, it } from 'vitest';
import {
  getFinalEvaluationProgressStatus,
  getChapterNumberFromEvaluation,
  isChapterEvaluationPassed,
  resolveBackendTraineeId,
} from './trainingEvaluation';

describe('training evaluation helpers', () => {
  it('requires a submitted chapter evaluation score of at least 75 to pass', () => {
    expect(isChapterEvaluationPassed({ rating: 60, recommendation: 'continue' })).toBe(false);
    expect(isChapterEvaluationPassed({ rating: 60, notes: 'Chapter result | PASSED' })).toBe(false);
    expect(isChapterEvaluationPassed({ rating: 60, status: 'submitted' })).toBe(false);
    expect(isChapterEvaluationPassed({ rating: 75, status: 'submitted' })).toBe(true);
    expect(isChapterEvaluationPassed({ rating: 100, status: 'draft' })).toBe(false);
  });

  it('prefers the trainee record matched by user id when numeric ids collide', () => {
    expect(resolveBackendTraineeId([
      { id: 78, user_id: 85 },
      { id: 2, user_id: 78 },
    ], '78')).toBe(2);
  });

  it('falls back to an exact trainee record id when no user id matches', () => {
    expect(resolveBackendTraineeId([
      { id: 12, user_id: 90 },
    ], 12)).toBe(12);
    expect(resolveBackendTraineeId([], 12)).toBeNull();
  });

  it('reads the chapter number from persisted fields or legacy notes', () => {
    expect(getChapterNumberFromEvaluation({ evaluation_type: 'chapter', chapter_number: 8 })).toBe(8);
    expect(getChapterNumberFromEvaluation({ notes: 'Chapter 4 | Avg: 3.2/4' })).toBe(4);
    expect(getChapterNumberFromEvaluation({ evaluation_type: 'trainee_final', chapter_number: 4 })).toBeNull();
    expect(getChapterNumberFromEvaluation({ notes: 'No chapter recorded' })).toBeNull();
  });

  it('shows final evaluation progress based on readiness, schedule, and result', () => {
    expect(getFinalEvaluationProgressStatus([], true, true, true)).toBe('Pending');
    expect(getFinalEvaluationProgressStatus([], true, false, true)).toBe('Not Ready');
    expect(getFinalEvaluationProgressStatus([], false, true, false)).toBe('Not Ready');
    expect(getFinalEvaluationProgressStatus([], false, true, true)).toBe('Ready');
    expect(getFinalEvaluationProgressStatus([
      { evaluation_type: 'trainee_final', rating: 85, recommendation: 'continue' },
    ], true, true, true)).toBe('Passed');
    expect(getFinalEvaluationProgressStatus([
      { evaluation_type: 'trainee_final', rating: 60, recommendation: 'continue' },
    ], true, true, true)).toBe('Needs Improvement');
    expect(getFinalEvaluationProgressStatus([
      { evaluation_type: 'trainee_final', rating: 100, recommendation: 'continue', status: 'draft' },
    ], true, true, true)).toBe('Pending');
    expect(getFinalEvaluationProgressStatus([
      { evaluation_type: 'trainee_final', rating: 85, recommendation: 'continue', evaluation_date: '2026-11-10' },
      { evaluation_type: 'trainee_final', rating: 60, recommendation: 'continue', evaluation_date: '2026-11-11' },
    ], true, true, true)).toBe('Needs Improvement');
  });
});
