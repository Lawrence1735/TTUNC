import { describe, expect, it } from 'vitest';
import { formatTrainingDate, generateTrainingDateKeys, getLocalDateKey } from './trainingDates';

describe('training date helpers', () => {
  it('formats a local date key without shifting its calendar day', () => {
    expect(formatTrainingDate('2026-11-10', { month: 'short', day: 'numeric', year: 'numeric' }))
      .toBe('Nov 10, 2026');
  });

  it('generates selected weekdays inclusively without including earlier dates', () => {
    expect(generateTrainingDateKeys(
      '2026-11-11',
      '2026-11-16',
      ['Wednesday', 'Saturday', 'Monday'],
    )).toEqual(['2026-11-11', '2026-11-14', '2026-11-16']);
  });

  it('generates past training dates so directors can record historical sessions', () => {
    expect(generateTrainingDateKeys(
      '2026-11-10',
      '2026-11-16',
      ['Tuesday', 'Wednesday'],
    )).toEqual(['2026-11-10', '2026-11-11']);
  });

  it('builds the current date key from local date components', () => {
    expect(getLocalDateKey(new Date(2026, 10, 11, 0, 15))).toBe('2026-11-11');
  });
});
