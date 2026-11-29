import { describe, expect, it } from 'vitest'
import {
  addDays,
  isBeforeOpen,
  isValidDate,
  isWeekday,
  istDateOf,
  istMinutesOf,
  lastDueDay,
  marketOpenMs,
  nextTradingWeekday,
  prevTradingWeekday,
  weekdaysBetween,
} from '../calendar'

// 2026-12-04 is a Friday; 2026-12-07 is a Monday.
describe('calendar', () => {
  it('validates real calendar dates only', () => {
    expect(isValidDate('2026-12-04')).toBe(true)
    expect(isValidDate('2026-02-30')).toBe(false)
    expect(isValidDate('2026-1-4')).toBe(false)
  })

  it('knows weekdays and skips the weekend to the next trading weekday', () => {
    expect(isWeekday('2026-12-04')).toBe(true)
    expect(isWeekday('2026-12-05')).toBe(false)
    expect(nextTradingWeekday('2026-12-04')).toBe('2026-12-07')
    expect(nextTradingWeekday('2026-12-03')).toBe('2026-12-04')
  })

  it('finds the previous weekday, skipping the weekend', () => {
    expect(prevTradingWeekday('2026-12-07')).toBe('2026-12-04')
    expect(prevTradingWeekday('2026-12-03')).toBe('2026-12-02')
  })

  it('lists the weekdays in a range, inclusive, and nothing for a reversed range', () => {
    expect(weekdaysBetween('2026-12-03', '2026-12-08')).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-07',
      '2026-12-08',
    ])
    expect(weekdaysBetween('2026-12-08', '2026-12-03')).toEqual([])
  })

  it('converts instants to IST dates and minutes', () => {
    // 2026-12-04 22:00 UTC is 03:30 IST on 2026-12-05.
    const ms = Date.parse('2026-12-04T22:00:00Z')
    expect(istDateOf(ms)).toBe('2026-12-05')
    expect(istMinutesOf(ms)).toBe(3 * 60 + 30)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('treats 09:15 IST as the open: strictly earlier is before, the open itself is not', () => {
    expect(marketOpenMs('2026-12-04')).toBe(Date.parse('2026-12-04T03:45:00Z'))
    expect(isBeforeOpen('2026-12-04', '2026-12-04T03:44:59Z')).toBe(true)
    expect(isBeforeOpen('2026-12-04', '2026-12-04T03:45:00Z')).toBe(false)
    expect(isBeforeOpen('2026-12-04', 'not a date')).toBe(false)
  })

  it('lastDueDay is today after 17:00 IST on a weekday, otherwise the previous weekday', () => {
    expect(lastDueDay(Date.parse('2026-12-04T11:31:00Z'))).toBe('2026-12-04') // 17:01 IST Friday
    expect(lastDueDay(Date.parse('2026-12-04T11:29:00Z'))).toBe('2026-12-03') // 16:59 IST Friday
    expect(lastDueDay(Date.parse('2026-12-05T08:00:00Z'))).toBe('2026-12-04') // Saturday
    expect(lastDueDay(Date.parse('2026-12-07T02:00:00Z'))).toBe('2026-12-04') // Monday before settlement
  })
})
