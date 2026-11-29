// Pure date helpers for the evaluation (spec 003). No clock access: callers pass the time in.
// All dates are IST calendar dates, "YYYY-MM-DD". India has no daylight saving, so a fixed offset is exact.

const IST_OFFSET_MS = 5.5 * 3600 * 1000
const DAY_MS = 24 * 3600 * 1000

/** Settlement and the daily report are expected to have run by this IST time (17:00). */
export const SETTLEMENT_DUE_MINUTES = 17 * 60

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const ms = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value
}

/** IST calendar date of an instant. */
export function istDateOf(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10)
}

/** Minutes since midnight IST of an instant. */
export function istMinutesOf(ms: number): number {
  const shifted = new Date(ms + IST_OFFSET_MS)
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes()
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

/** Monday to Friday. Exchange holidays are not known here (they are detected from missing market data). */
export function isWeekday(date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay()
  return day >= 1 && day <= 5
}

/** The next weekday strictly after `date`. */
export function nextTradingWeekday(date: string): string {
  let next = addDays(date, 1)
  while (!isWeekday(next)) next = addDays(next, 1)
  return next
}

/** Every weekday from `from` to `to`, both inclusive. Empty when `from` is after `to`. */
export function weekdaysBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWeekday(d)) out.push(d)
  return out
}

/** The instant the cash market opens on `date` (09:15 IST). */
export function marketOpenMs(date: string): number {
  return Date.parse(`${date}T09:15:00+05:30`)
}

/** True when `isoTimestamp` is a real instant strictly before the open of `date`. */
export function isBeforeOpen(date: string, isoTimestamp: string): boolean {
  const ms = Date.parse(isoTimestamp)
  return !Number.isNaN(ms) && ms < marketOpenMs(date)
}

/**
 * The latest weekday whose records should exist by `nowMs`: today if it is a weekday and
 * settlement is due (17:00 IST or later), otherwise the previous weekday.
 */
export function lastDueDay(nowMs: number): string {
  const today = istDateOf(nowMs)
  if (isWeekday(today) && istMinutesOf(nowMs) >= SETTLEMENT_DUE_MINUTES) return today
  let d = addDays(today, -1)
  while (!isWeekday(d)) d = addDays(d, -1)
  return d
}

/** The weekday strictly before `date` (skipping Saturday and Sunday). */
export function prevTradingWeekday(date: string): string {
  let prev = addDays(date, -1)
  while (!isWeekday(prev)) prev = addDays(prev, -1)
  return prev
}
