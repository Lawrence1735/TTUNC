import { DEFAULT_TALENT_KEY, SECTION_A_CRITERIA, SECTION_B_CRITERIA, SECTION_C_CRITERIA, normalizeTalentKey } from '../constants/evaluationCriteria';

export type RenewalCriteriaRow = { label: string; score: number | null };

export type RenewalCriteriaSection = {
  key: 'A' | 'B' | 'C';
  title: string;
  rows: RenewalCriteriaRow[];
  average: number | null;
};

export const buildRenewalCriteria = (
  evaluation: { section_a?: unknown; section_b?: unknown; section_c?: unknown } | null | undefined,
  talentSlug: string | null | undefined,
): RenewalCriteriaSection[] => {
  if (!evaluation) return [];
  const talentKey = normalizeTalentKey(talentSlug ?? '');
  const sectionBTitle = talentKey === 'marching-band'
    ? 'Section II: Musical Performance'
    : talentKey === 'glee-club'
      ? 'Section II: Vocal Performance'
      : talentKey === 'dance-club'
        ? 'Section II: Dance Performance'
        : 'Section II: Majorette Performance';
  const readScore = (scores: unknown, idx: number): number | null => {
    const raw = Array.isArray(scores) ? scores[idx] : (scores as Record<string, unknown> | null)?.[`criterion${idx + 1}`];
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  };
  const definitions = [
    { key: 'A' as const, title: 'Section I: Training Performance', labels: SECTION_A_CRITERIA[talentKey] || SECTION_A_CRITERIA[DEFAULT_TALENT_KEY], scores: evaluation.section_a },
    { key: 'B' as const, title: sectionBTitle, labels: SECTION_B_CRITERIA[talentKey] || SECTION_B_CRITERIA[DEFAULT_TALENT_KEY], scores: evaluation.section_b },
    { key: 'C' as const, title: 'Section III: Character and Commitment', labels: SECTION_C_CRITERIA[talentKey] || SECTION_C_CRITERIA[DEFAULT_TALENT_KEY], scores: evaluation.section_c },
  ];
  return definitions.map((section) => {
    const rows = section.labels.map((label, idx) => ({ label, score: readScore(section.scores, idx) }));
    const scored = rows.filter((row) => row.score !== null).map((row) => row.score as number);
    const average = scored.length > 0 ? scored.reduce((sum, score) => sum + score, 0) / scored.length : null;
    return { key: section.key, title: section.title, rows, average };
  });
};
