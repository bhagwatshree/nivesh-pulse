// Synthetic 5-minute candles for tests. Same shape as the JSON files under scripts/fixtures/evaluation.

import type { Candle } from '../../../types'

/** HH:MM of the i-th five-minute bar of the session (0 = 09:15). */
export function timeOf(i: number): string {
  const minutes = 9 * 60 + 15 + 5 * i
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** `count` bars drifting from `start` to `end`; the first bar opens at `start`, the last closes at `end`. */
export function walkCandles(count: number, start: number, end: number, wobble = 2, volumeBase = 100000): Candle[] {
  const out: Candle[] = []
  let prev = start
  for (let i = 0; i < count; i++) {
    const target = start + ((end - start) * (i + 1)) / count
    const close = round2(i === count - 1 ? end : target + wobble * Math.sin(i / 3))
    out.push({
      time: timeOf(i),
      open: prev,
      high: round2(Math.max(prev, close) + 1),
      low: round2(Math.min(prev, close) - 1),
      close,
      volume: volumeBase + 1000 * (i % 7),
    })
    prev = close
  }
  return out
}

/** A copy of `candles` with the bar at `index` replaced (time is kept). */
export function withBar(candles: Candle[], index: number, bar: Partial<Candle>): Candle[] {
  return candles.map((c, i) => (i === index ? { ...c, ...bar } : c))
}
