export function resolveCompletionRate(input: {
  resolvedCompletionRate?: unknown;
  completionRate?: unknown;
  fallback?: unknown;
}): number {
  const candidate = Number(
    input.resolvedCompletionRate
    ?? input.completionRate
    ?? input.fallback
    ?? 0
  )

  return Number.isFinite(candidate) ? candidate : 0
}