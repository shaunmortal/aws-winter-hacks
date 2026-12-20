// Small helpers that all benchmarks share.

/** The value that `share` (0 to 1) of the numbers do not exceed. */
export const percentile = (numbers, share) => {
  const sorted = numbers.toSorted((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)]
}
export const median = (numbers) => percentile(numbers, 0.5)
export const mean = (numbers) => numbers.reduce((sum, n) => sum + n, 0) / numbers.length
export const percent = (part, all) => Math.round((part / all) * 1000) / 10

/** Random numbers that are the same on every run (mulberry32). */
export const randomFrom = (seed) => {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Normally distributed around 0. */
export const noiseFrom = (random) => (spread) =>
  spread * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
