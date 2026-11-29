export interface ChapterEvaluationResult {
  rating?: number | string | null;
  status?: string | null;
  recommendation?: string | null;
  notes?: string | null;
  evaluation_type?: string | null;
  evaluationType?: string | null;
  chapter_number?: number | string | null;
  chapterNumber?: number | string | null;
}

export interface FinalEvaluationResult {
  evaluation_type?: string | null;
  evaluationType?: string | null;
  rating?: number | string | null;
  overall_rating?: number | string | null;
  overallRating?: number | string | null;
  recommendation?: string | null;
  status?: string | null;
  evaluation_date?: string | Date | null;
  evaluationDate?: string | Date | null;
  date?: string | Date | null;
  created_at?: string | Date | null;
}

export const isChapterEvaluationPassed = (evaluation: ChapterEvaluationResult): boolean =>
  String(evaluation.status ?? 'submitted').toLowerCase() !== 'draft'
  && Number(evaluation.rating ?? 0) >= 75;

export type FinalEvaluationProgressStatus =
  | 'Passed'
  | 'Needs Improvement'
  | 'Pending'
  | 'Ready'
  | 'Not Ready';

export const getFinalEvaluationProgressStatus = (
  evaluations: FinalEvaluationResult[],
  isScheduled: boolean,
  hasCompletedTraining: boolean,
  meetsAttendanceRequirement: boolean,
): FinalEvaluationProgressStatus => {
  const submittedFinalEvaluations = evaluations
    .filter((evaluation) => {
      const type = String(evaluation.evaluation_type ?? evaluation.evaluationType ?? '').toLowerCase();
      return type === 'trainee_final'
        && String(evaluation.status ?? 'submitted').toLowerCase() !== 'draft';
    })
    .sort((left, right) => {
      const leftDate = new Date(
        left.evaluation_date ?? left.evaluationDate ?? left.date ?? left.created_at ?? 0,
      ).getTime();
      const rightDate = new Date(
        right.evaluation_date ?? right.evaluationDate ?? right.date ?? right.created_at ?? 0,
      ).getTime();
      return (Number.isFinite(rightDate) ? rightDate : 0) - (Number.isFinite(leftDate) ? leftDate : 0);
    });

  const latestEvaluation = submittedFinalEvaluations[0];
  if (latestEvaluation) {
    const storedRating = Number(latestEvaluation.rating ?? 0);
    const overallRating = Number(latestEvaluation.overall_rating ?? latestEvaluation.overallRating ?? 0);
    const rating = storedRating > 0 ? storedRating : overallRating * 25;
    return rating >= 75 && String(latestEvaluation.recommendation ?? '').toLowerCase() === 'continue'
      ? 'Passed'
      : 'Needs Improvement';
  }

  if (!hasCompletedTraining || !meetsAttendanceRequirement) return 'Not Ready';
  return isScheduled ? 'Pending' : 'Ready';
};

export const getChapterNumberFromEvaluation = (evaluation: ChapterEvaluationResult): number | null => {
  const type = String(evaluation.evaluation_type ?? evaluation.evaluationType ?? '').toLowerCase();
  if (type && type !== 'chapter') return null;

  const directChapterNumber = Number(evaluation.chapter_number ?? evaluation.chapterNumber);
  if (Number.isInteger(directChapterNumber) && directChapterNumber > 0) return directChapterNumber;

  const match = String(evaluation.notes ?? '').match(/\bchapter\s+(\d+)\b/i);
  const parsedChapterNumber = Number(match?.[1]);
  return Number.isInteger(parsedChapterNumber) && parsedChapterNumber > 0
    ? parsedChapterNumber
    : null;
};

export interface TraineeRecordIdentity {
  id: number | string;
  user_id?: number | string | null;
}

export const resolveBackendTraineeId = (
  trainees: TraineeRecordIdentity[],
  userOrTraineeId: string | number,
): number | null => {
  const key = String(userOrTraineeId);
  const matched = trainees.find((trainee) => String(trainee.user_id ?? '') === key)
    ?? trainees.find((trainee) => String(trainee.id) === key);
  const id = Number(matched?.id);

  return Number.isFinite(id) && id > 0 ? id : null;
};

// Use for scholar/user ids only: never falls back to matching trainee ids,
// because a user id can equal another trainee's id.
export const resolveTraineeIdFromUserId = (
  trainees: TraineeRecordIdentity[],
  userId: string | number,
): number | null => {
  const key = String(userId);
  const matched = trainees.find((trainee) => String(trainee.user_id ?? '') === key);
  const id = Number(matched?.id);

  return Number.isFinite(id) && id > 0 ? id : null;
};
