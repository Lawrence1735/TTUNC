import { describe, expect, it } from 'vitest';
import {
  calculateAgeFromBirthdate,
  formatProfileDate,
  toProfileDateInputValue,
} from './profileDates';

describe('profile date helpers', () => {
  it('calculates age based on whether the birthday has passed this year', () => {
    expect(calculateAgeFromBirthdate('2000-11-12', new Date(2026, 10, 11))).toBe(25);
    expect(calculateAgeFromBirthdate('2000-11-11', new Date(2026, 10, 11))).toBe(26);
  });

  it('uses local calendar dates for date-only values', () => {
    expect(toProfileDateInputValue('2000-02-03')).toBe('2000-02-03');
    expect(formatProfileDate('2000-02-03')).toBe(
      new Date(2000, 1, 3).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    );
  });

  it('does not calculate an age for invalid or future birthdates', () => {
    expect(calculateAgeFromBirthdate('2027-01-01', new Date(2026, 0, 1))).toBeNull();
    expect(calculateAgeFromBirthdate('not-a-date', new Date(2026, 0, 1))).toBeNull();
  });
});
