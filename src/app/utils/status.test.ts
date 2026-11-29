import { describe, expect, it } from 'vitest';
import { getScholarMemberStatus } from './status';

describe('getScholarMemberStatus', () => {
  it('uses scholar standing rather than trainee completion', () => {
    expect(getScholarMemberStatus('active')).toBe('active');
    expect(getScholarMemberStatus('completed')).toBe('active');
    expect(getScholarMemberStatus('graduated')).toBe('graduated');
  });

  it('treats inactive and dropped scholar accounts as inactive', () => {
    expect(getScholarMemberStatus('inactive')).toBe('inactive');
    expect(getScholarMemberStatus('dropped')).toBe('inactive');
  });

  it('falls back to the API access flag when standing is unavailable', () => {
    expect(getScholarMemberStatus(undefined, false)).toBe('inactive');
    expect(getScholarMemberStatus(undefined, true)).toBe('active');
  });
});
