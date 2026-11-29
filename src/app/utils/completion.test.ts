import { describe, expect, it } from 'vitest'
import { resolveCompletionRate } from './completion'

describe('resolveCompletionRate', () => {
  it('prefers resolved completion over completion rate', () => {
    expect(resolveCompletionRate({ resolvedCompletionRate: 88, completionRate: 42, fallback: 10 })).toBe(88)
  })

  it('falls back to completion rate when resolved is missing', () => {
    expect(resolveCompletionRate({ completionRate: 64, fallback: 10 })).toBe(64)
  })

  it('falls back to fallback value when direct values are missing', () => {
    expect(resolveCompletionRate({ fallback: 35 })).toBe(35)
  })

  it('accepts numeric string values from API payloads', () => {
    expect(resolveCompletionRate({ resolvedCompletionRate: '91' })).toBe(91)
  })

  it('returns zero for non-numeric values', () => {
    expect(resolveCompletionRate({ resolvedCompletionRate: 'not-a-number' })).toBe(0)
  })
})