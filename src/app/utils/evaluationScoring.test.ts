import { describe, expect, it } from 'vitest';
import {
  calculateEvaluationScores,
  calculateSectionAverage,
  calculateSectionScore,
  getScholarshipPercentage,
  getOverallTalentScholarRating,
} from './evaluationScoring';

describe('evaluationScoring', () => {
  it('calculates section average and weighted score using a 4-point scale', () => {
    const section = { criterion1: 4, criterion2: 3, criterion3: 2, criterion4: 1 };
    expect(calculateSectionAverage(section)).toBe(2.5);
    expect(calculateSectionScore(section, 60)).toBe(37.5);
  });

  it('calculates total score out of 100 and overall rating out of 4', () => {
    const scores = calculateEvaluationScores({
      sectionA: { c1: 4, c2: 4, c3: 3, c4: 3, c5: 4 },
      sectionB: { c1: 3, c2: 3, c3: 4, c4: 3, c5: 3, c6: 4, c7: 3 },
      sectionC: { c1: 4, c2: 3, c3: 3, c4: 4, c5: 3 },
    });

    expect(scores.totalScore).toBeGreaterThan(0);
    expect(scores.totalScore).toBeLessThanOrEqual(100);
    expect(scores.overallRating4).toBeCloseTo(scores.totalScore / 25, 6);
  });

  it('maps overall talent scholar tiers from total score', () => {
    expect(getOverallTalentScholarRating(95)).toBe('Outstanding Talent Scholar');
    expect(getOverallTalentScholarRating(87)).toBe('Highly Commendable Talent Scholar');
    expect(getOverallTalentScholarRating(80)).toBe('Qualified Talent Scholar');
    expect(getOverallTalentScholarRating(60)).toBe('Needs Improvement');
  });

  it('assigns no scholarship below 75, half from 75, and full from 85', () => {
    expect(getScholarshipPercentage(0)).toBe(0);
    expect(getScholarshipPercentage(74)).toBe(0);
    expect(getScholarshipPercentage(75)).toBe(50);
    expect(getScholarshipPercentage(84)).toBe(50);
    expect(getScholarshipPercentage(85)).toBe(100);
    expect(getScholarshipPercentage(100)).toBe(100);
    expect(getScholarshipPercentage(Number.NaN)).toBe(0);
  });
});
