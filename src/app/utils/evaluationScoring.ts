export const EVALUATION_SCALE_MAX = 4;

export const SECTION_WEIGHTS = {
  A: 25,
  B: 60,
  C: 15,
} as const;

export const getScholarshipPercentage = (score: number): number => {
  if (!Number.isFinite(score) || score < 75) return 0;
  return score >= 85 ? 100 : 50;
};

export type EvaluationSectionScores = Record<string, number>;

export interface EvaluationScoreBreakdown {
  sectionAAverage: number;
  sectionBAverage: number;
  sectionCAverage: number;
  sectionAScore: number;
  sectionBScore: number;
  sectionCScore: number;
  totalScore: number;
  overallRating4: number;
}

const toScores = (section?: EvaluationSectionScores): number[] => {
  if (!section || typeof section !== 'object') return [];
  return Object.values(section)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));
};

export const calculateSectionTotal = (section?: EvaluationSectionScores): number =>
  toScores(section).reduce((sum, score) => sum + score, 0);

export const calculateSectionAverage = (section?: EvaluationSectionScores): number => {
  const scores = toScores(section);
  if (scores.length === 0) return 0;
  return calculateSectionTotal(section) / scores.length;
};

export const calculateSectionScore = (section: EvaluationSectionScores | undefined, weight: number): number => {
  const sectionAverage = calculateSectionAverage(section);
  return (sectionAverage / EVALUATION_SCALE_MAX) * weight;
};

export const calculateEvaluationScores = (sections: {
  sectionA?: EvaluationSectionScores;
  sectionB?: EvaluationSectionScores;
  sectionC?: EvaluationSectionScores;
}): EvaluationScoreBreakdown => {
  const sectionAAverage = calculateSectionAverage(sections.sectionA);
  const sectionBAverage = calculateSectionAverage(sections.sectionB);
  const sectionCAverage = calculateSectionAverage(sections.sectionC);

  const sectionAScore = calculateSectionScore(sections.sectionA, SECTION_WEIGHTS.A);
  const sectionBScore = calculateSectionScore(sections.sectionB, SECTION_WEIGHTS.B);
  const sectionCScore = calculateSectionScore(sections.sectionC, SECTION_WEIGHTS.C);

  const totalScore = sectionAScore + sectionBScore + sectionCScore;
  const overallRating4 = totalScore / 25;

  return {
    sectionAAverage,
    sectionBAverage,
    sectionCAverage,
    sectionAScore,
    sectionBScore,
    sectionCScore,
    totalScore,
    overallRating4,
  };
};

export const getOverallTalentScholarRating = (totalScore: number): string => {
  if (totalScore >= 90) return 'Outstanding Talent Scholar';
  if (totalScore >= 85) return 'Highly Commendable Talent Scholar';
  if (totalScore >= 75) return 'Qualified Talent Scholar';
  return 'Needs Improvement';
};
