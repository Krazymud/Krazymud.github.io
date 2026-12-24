export function isPerfEnabled(search: string): boolean {
  return new URLSearchParams(search).has('perf')
}

export const perfEnabled = typeof window !== 'undefined' && isPerfEnabled(window.location.search)
