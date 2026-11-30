import { describe, expect, it, vi } from 'vitest'
import { createDryRunIo } from './lib/evaluationDryRun'
import {
  runEntry,
  runExit,
  runNotice,
  runRank,
  runSelect,
  runSettle,
  type RunDeps,
  type RunIo,
} from './lib/evaluationRun'
import { RecordExistsError } from './lib/evaluationStore'
import { indexKeys } from '../src/data/indexKeys'
import { nifty50Keys } from '../src/data/nifty50Keys'
import {
  DayRecordSchema,
  EntryRecordSchema,
  ExitRecordSchema,
  RankingSchema,
  SelectionSchema,
  type LedgerResponse,
  type RecordKind,
} from '../src/lib/evaluationSchemas'
import { walkCandles, withBar } from '../src/engine/evaluation/__fixtures__/candles'
import { makePolicy, makeRanking, makeSelection } from '../src/engine/evaluation/__fixtures__/ledger'
import type { Candle, NewsArticle } from '../src/types'

// Wednesday 2026-12-02 evening, Thursday 2026-12-03 morning and evening (IST).
const RANK_TIME = Date.parse('2026-12-02T10:40:00Z') // 16:10 IST Wed
const SELECT_TIME = Date.parse('2026-12-03T02:50:00Z') // 08:20 IST Thu
const SETTLE_TIME = Date.parse('2026-12-03T10:17:00Z') // 15:47 IST Thu

const TCS = nifty50Keys.TCS.upstoxInstrumentKey as string
const INFY = nifty50Keys.INFY.upstoxInstrumentKey as string
const INDEX = indexKeys['NIFTY 50'].upstoxInstrumentKey as string

const UP = walkCandles(75, 3000, 3090)
const FLAT = walkCandles(75, 3000, 3000)
const DAY = walkCandles(75, 3000, 3060)
const INDEX_DAY = walkCandles(75, 25000, 25100, 5)

function article(heading: string, nowMs: number): NewsArticle {
  return { heading, summary: 's', articleLink: 'https://example.test', publishedAtMs: nowMs - 3 * 3600 * 1000 }
}

interface Setup {
  token?: string | null
  candles?: Record<string, Candle[]>
  failCandlesFor?: string[]
  news?: Record<string, NewsArticle[]> | 'fail'
  ledger?: LedgerResponse
}

function setup(options: Setup = {}) {
  const ledger: LedgerResponse = options.ledger ?? { policy: [], records: [] }
  const io = {
    fetchToken: vi.fn(async () => (options.token === undefined ? 'access-token' : options.token)),
    fetchCandles: vi.fn(async (key: string) => {
      if (options.failCandlesFor?.includes(key)) throw new Error('boom')
      return options.candles?.[key] ?? []
    }),
    fetchNews: vi.fn(async () => {
      if (options.news === 'fail') throw new Error('news down')
      return options.news ?? {}
    }),
    loadLedger: vi.fn(async () => ledger),
    save: vi.fn(async (kind: RecordKind, date: string, record: unknown) => {
      if (ledger.records.some((r) => r.kind === kind && r.date === date)) throw new RecordExistsError(`${kind} ${date}`)
      ledger.records.push({ kind, date, record, sha256: 'stored' })
    }),
    sendNotice: vi.fn(async () => {}),
  } satisfies RunIo
  const printed: string[] = []
  const emitted: { event: string; attrs?: unknown }[] = []
  const deps = (nowMs: number, dryRun = false): RunDeps => ({
    io,
    nowMs,
    dryRun,
    print: (line) => void printed.push(line),
    emit: (event, attrs) => void emitted.push({ event, attrs }),
  })
  return { io, ledger, printed, emitted, deps }
}

const saved = (s: ReturnType<typeof setup>, kind: string) => s.ledger.records.filter((r) => r.kind === kind)

describe('runRank', () => {
  it('ranks the Nifty 50 from the day that just ended, for the next trading weekday, and stores it', async () => {
    const s = setup({ candles: { [TCS]: UP, [INFY]: FLAT } })
    const result = await runRank(s.deps(RANK_TIME))
    expect(result).toEqual({ date: '2026-12-03', outcome: 'ranked' })
    const [record] = saved(s, 'rank')
    const ranking = RankingSchema.parse(record.record)
    expect(ranking).toMatchObject({ date: '2026-12-03', basedOnDate: '2026-12-02' })
    expect(ranking.entries.slice(0, 2).map((e) => e.symbol)).toEqual(['TCS', 'INFY'])
    expect(ranking.universe).toHaveLength(50)
    expect(Date.parse(ranking.generatedAt)).toBe(RANK_TIME)
    expect(s.emitted).toContainEqual({ event: 'evaluation.ranked', attrs: { date: '2026-12-03', count: 2 } })
  })

  it('ranks a Friday for the following Monday', async () => {
    const s = setup({ candles: { [TCS]: UP } })
    const result = await runRank(s.deps(Date.parse('2026-12-04T10:40:00Z')))
    expect(result.date).toBe('2026-12-07')
  })

  it('treats a stock whose candles cannot be read as having no data and carries on', async () => {
    const s = setup({ candles: { [TCS]: UP, [INFY]: FLAT }, failCandlesFor: [INFY] })
    await runRank(s.deps(RANK_TIME))
    const ranking = RankingSchema.parse(saved(s, 'rank')[0].record)
    expect(ranking.entries.find((e) => e.symbol === 'INFY')?.ineligibleReason).toBe('insufficient_data')
  })

  it('is safe to run twice: the second run reports the ranking already exists', async () => {
    const s = setup({ candles: { [TCS]: UP } })
    await runRank(s.deps(RANK_TIME))
    expect((await runRank(s.deps(RANK_TIME))).outcome).toBe('exists')
    expect(saved(s, 'rank')).toHaveLength(1)
  })

  it('stores nothing when there is no data at all and no earlier ranking to carry forward', async () => {
    const s = setup()
    expect((await runRank(s.deps(RANK_TIME))).outcome).toBe('no_data')
    expect(s.io.save).not.toHaveBeenCalled()
  })

  it('carries the latest earlier ranking forward over a closed day, keeping its older basis date', async () => {
    const earlier = makeRanking('2026-12-02', '2026-12-01')
    const s = setup({
      ledger: { policy: [], records: [{ kind: 'rank', date: '2026-12-02', record: earlier, sha256: 'x' }] },
    })
    const result = await runRank(s.deps(Date.parse('2026-12-02T10:40:00Z'), false))
    expect(result.outcome).toBe('carried_forward')
    const carried = saved(s, 'rank').find((r) => r.date === '2026-12-03')!.record as Record<string, unknown>
    expect(RankingSchema.safeParse(carried).success).toBe(true)
    expect(carried).toMatchObject({ date: '2026-12-03', basedOnDate: '2026-12-01', carriedFrom: '2026-12-02' })
  })

  it('fails loudly when no session token is stored', async () => {
    await expect(runRank(setup({ token: null }).deps(RANK_TIME))).rejects.toThrow('token')
  })

  it('prints instead of storing in a dry run', async () => {
    const s = setup({ candles: { [TCS]: UP } })
    expect((await runRank(s.deps(RANK_TIME, true))).outcome).toBe('ranked')
    expect(s.io.save).not.toHaveBeenCalled()
    expect(s.printed.join('')).toContain('"kind": "rank"')
  })
})

describe('runEntry and runExit', () => {
  const ENTRY_TIME = Date.parse('2026-12-03T03:52:00Z') // 09:22 IST Thu
  const EXIT_TIME = Date.parse('2026-12-03T09:47:00Z') // 15:17 IST Thu
  const selected = (): LedgerResponse => ({
    policy: [],
    records: [{ kind: 'selection', date: '2026-12-03', record: makeSelection('2026-12-03', 'TCS'), sha256: 'x' }],
  })

  it('records the entry once, from the first bar, after the bar is complete', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY } })
    expect(await runEntry(s.deps(ENTRY_TIME))).toEqual({ date: '2026-12-03', outcome: 'entered' })
    const entry = EntryRecordSchema.parse(saved(s, 'entry')[0].record)
    expect(entry).toMatchObject({ symbol: 'TCS', entryBar: '09:15', entryPriceRaw: 3000 })
    expect(Date.parse(entry.recordedAt)).toBe(ENTRY_TIME)
    expect((await runEntry(s.deps(ENTRY_TIME))).outcome).toBe('exists')
    expect(saved(s, 'entry')).toHaveLength(1)
  })

  it('refuses to record the entry before 09:20 IST or for another day', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY } })
    await expect(runEntry(s.deps(Date.parse('2026-12-03T03:45:00Z')))).rejects.toThrow('Too early')
    await expect(runEntry(s.deps(ENTRY_TIME), '2026-12-02')).rejects.toThrow('own day')
    expect(s.io.save).not.toHaveBeenCalled()
  })

  it('stores nothing when there is no selection or the stock cannot be priced', async () => {
    const none = setup({ candles: { [TCS]: DAY } })
    expect((await runEntry(none.deps(ENTRY_TIME))).outcome).toBe('no_selection')
    const noData = setup({ ledger: selected() })
    expect((await runEntry(noData.deps(ENTRY_TIME))).outcome).toBe('data_unavailable')
    expect(none.io.save).not.toHaveBeenCalled()
    expect(noData.io.save).not.toHaveBeenCalled()
  })

  it('fails loudly when a stock was selected but no session token is stored', async () => {
    const s = setup({ ledger: selected(), token: null })
    await expect(runEntry(s.deps(ENTRY_TIME))).rejects.toThrow('token')
  })

  it('records the exit at the 15:10 close, ignoring later bars, using the stored entry', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY } })
    await runEntry(s.deps(ENTRY_TIME))
    expect(await runExit(s.deps(EXIT_TIME))).toEqual({ date: '2026-12-03', outcome: 'close' })
    const exit = ExitRecordSchema.parse(saved(s, 'exit')[0].record)
    expect(exit).toMatchObject({ symbol: 'TCS', exitBar: '15:10', endedBy: 'close' })
    expect((await runExit(s.deps(EXIT_TIME))).outcome).toBe('exists')
  })

  it('records a stop when the price reached it, and works without a stored entry', async () => {
    const s = setup({
      ledger: selected(),
      candles: { [TCS]: withBar(DAY, 30, { open: 2955, high: 2956, low: 2938, close: 2940 }) },
    })
    expect((await runExit(s.deps(EXIT_TIME))).outcome).toBe('stop')
    expect(ExitRecordSchema.parse(saved(s, 'exit')[0].record)).toMatchObject({ endedBy: 'stop', exitBar: '11:45' })
  })

  it('refuses to record the exit before 15:15 IST', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY } })
    await expect(runExit(s.deps(Date.parse('2026-12-03T09:40:00Z')))).rejects.toThrow('Too early')
  })

  it('settlement then uses the live records and says so', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY, [INDEX]: INDEX_DAY } })
    await runEntry(s.deps(ENTRY_TIME))
    await runExit(s.deps(EXIT_TIME))
    await runSettle(s.deps(SETTLE_TIME))
    const day = DayRecordSchema.parse(saved(s, 'trade')[0].record)
    expect(day.trade).toMatchObject({ entrySource: 'live', exitSource: 'live', exitBar: '15:10' })
  })

  it('prints instead of storing in a dry run', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY } })
    expect((await runEntry(s.deps(ENTRY_TIME, true))).outcome).toBe('entered')
    expect(s.io.save).not.toHaveBeenCalled()
    expect(s.printed.join('')).toContain('"kind": "entry"')
  })
})

describe('runSelect', () => {
  const ranking = makeRanking('2026-12-03', '2026-12-02')
  const withRanking = (): LedgerResponse => ({
    policy: [],
    records: [{ kind: 'rank', date: '2026-12-03', record: ranking, sha256: 'x' }],
  })

  it('stores a selection stamped before the open, from the stored ranking', async () => {
    const s = setup({ ledger: withRanking() })
    const result = await runSelect(s.deps(SELECT_TIME))
    expect(result).toEqual({ date: '2026-12-03', outcome: 'selected' })
    const selection = SelectionSchema.parse(saved(s, 'selection')[0].record)
    expect(selection).toMatchObject({ symbol: 'TCS', rank: 1, newsUnavailable: false })
    expect(Date.parse(selection.generatedAt)).toBeLessThan(Date.parse('2026-12-03T03:45:00Z'))
    expect(s.io.sendNotice).not.toHaveBeenCalled()
  })

  it('skips a stock with a current negative headline and records the skip', async () => {
    const s = setup({ ledger: withRanking(), news: { [TCS]: [article('TCS faces SEBI probe', SELECT_TIME)] } })
    await runSelect(s.deps(SELECT_TIME))
    const selection = SelectionSchema.parse(saved(s, 'selection')[0].record)
    expect(selection).toMatchObject({ symbol: 'INFY', rank: 2 })
    expect(selection.skipped?.[0]).toMatchObject({ symbol: 'TCS' })
  })

  it('selects the top stock and flags it when the news cannot be read', async () => {
    const s = setup({ ledger: withRanking(), news: 'fail' })
    await runSelect(s.deps(SELECT_TIME))
    expect(SelectionSchema.parse(saved(s, 'selection')[0].record)).toMatchObject({
      symbol: 'TCS',
      newsUnavailable: true,
    })
    expect(s.emitted.map((e) => e.event)).toContain('evaluation.news_unavailable')
  })

  it('also selects, with the news flagged, when no session token is stored but a ranking is', async () => {
    const s = setup({ ledger: withRanking(), token: null })
    await runSelect(s.deps(SELECT_TIME))
    expect(SelectionSchema.parse(saved(s, 'selection')[0].record)).toMatchObject({
      symbol: 'TCS',
      newsUnavailable: true,
    })
  })

  it('builds a ranking itself when none is stored and a token is available', async () => {
    const s = setup({ candles: { [TCS]: UP, [INFY]: FLAT } })
    await runSelect(s.deps(SELECT_TIME))
    expect(SelectionSchema.parse(saved(s, 'selection')[0].record)).toMatchObject({ status: 'selected', symbol: 'TCS' })
  })

  it('records none and tells the owner when there is no ranking and no token', async () => {
    const s = setup({ token: null })
    const result = await runSelect(s.deps(SELECT_TIME))
    expect(result.outcome).toBe('none')
    expect(SelectionSchema.parse(saved(s, 'selection')[0].record)).toMatchObject({
      status: 'none',
      reason: 'no_ranking',
    })
    expect(s.io.sendNotice).toHaveBeenCalledTimes(1)
    const [message] = s.io.sendNotice.mock.calls[0] as unknown as [{ subject: string; html: string }]
    expect(message.subject).toContain('2026-12-03')
    expect(JSON.stringify(message)).not.toContain('access-token')
  })

  it('stores nothing and tells the owner when it runs at or after the open', async () => {
    const s = setup({ ledger: withRanking() })
    const result = await runSelect(s.deps(Date.parse('2026-12-03T03:45:00Z')))
    expect(result.outcome).toBe('late')
    expect(s.io.save).not.toHaveBeenCalled()
    expect(s.io.sendNotice).toHaveBeenCalledTimes(1)
  })

  it('does nothing when a selection for the day already exists', async () => {
    const ledger = withRanking()
    ledger.records.push({ kind: 'selection', date: '2026-12-03', record: makeSelection('2026-12-03'), sha256: 'x' })
    const s = setup({ ledger })
    expect((await runSelect(s.deps(SELECT_TIME))).outcome).toBe('exists')
    expect(s.io.fetchNews).not.toHaveBeenCalled()
    expect(s.io.save).not.toHaveBeenCalled()
  })

  it('prints instead of storing or emailing in a dry run', async () => {
    const s = setup({ token: null })
    await runSelect(s.deps(SELECT_TIME, true))
    expect(s.io.save).not.toHaveBeenCalled()
    expect(s.io.sendNotice).not.toHaveBeenCalled()
    expect(s.printed.join('\n')).toContain('[dry run] notice')
  })
})

describe('runSettle', () => {
  const selected = (): LedgerResponse => ({
    policy: [{ record: makePolicy('2026-12-01'), sha256: 'x' }],
    records: [{ kind: 'selection', date: '2026-12-03', record: makeSelection('2026-12-03', 'TCS'), sha256: 'x' }],
  })

  it("stores the day's trade, using the policy in force, and reports how it ended", async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY, [INDEX]: INDEX_DAY } })
    const result = await runSettle(s.deps(SETTLE_TIME))
    expect(result).toEqual({ date: '2026-12-03', outcome: 'close' })
    const record = DayRecordSchema.parse(saved(s, 'trade')[0].record)
    expect(record).toMatchObject({ kind: 'trade' })
    expect(record.trade).toMatchObject({ symbol: 'TCS', endedBy: 'close', rateSetId: 'provisional-2026-11' })
    expect(s.emitted).toContainEqual({ event: 'evaluation.settled', attrs: { date: '2026-12-03', outcome: 'close' } })
  })

  it('reports a stop exit', async () => {
    const stopped = withBar(DAY, 30, { open: 2955, high: 2956, low: 2938, close: 2940 })
    const s = setup({ ledger: selected(), candles: { [TCS]: stopped, [INDEX]: INDEX_DAY } })
    expect((await runSettle(s.deps(SETTLE_TIME))).outcome).toBe('stop')
  })

  it('records a closed day when the index and the stock have no candles', async () => {
    const s = setup({ ledger: selected() })
    expect((await runSettle(s.deps(SETTLE_TIME))).outcome).toBe('closed')
    expect(DayRecordSchema.parse(saved(s, 'trade')[0].record).kind).toBe('closed')
    expect(s.emitted.map((e) => e.event)).toContain('evaluation.closed_day')
  })

  it('records a no-trade day when nothing was selected', async () => {
    const s = setup({ candles: { [INDEX]: INDEX_DAY } })
    await runSettle(s.deps(SETTLE_TIME))
    expect(DayRecordSchema.parse(saved(s, 'trade')[0].record)).toMatchObject({
      kind: 'no_trade',
      reason: 'no_selection',
    })
  })

  it('records data_unavailable, never a guessed trade, when no session token is stored', async () => {
    const s = setup({ ledger: selected(), token: null })
    await runSettle(s.deps(SETTLE_TIME))
    expect(DayRecordSchema.parse(saved(s, 'trade')[0].record)).toMatchObject({
      kind: 'no_trade',
      reason: 'data_unavailable',
    })
  })

  it('does nothing when the day is already recorded', async () => {
    const ledger = selected()
    ledger.records.push({
      kind: 'trade',
      date: '2026-12-03',
      record: { date: '2026-12-03', kind: 'closed', settledAt: '2026-12-03T10:20:00Z' },
      sha256: 'x',
    })
    const s = setup({ ledger, candles: { [TCS]: DAY, [INDEX]: INDEX_DAY } })
    expect((await runSettle(s.deps(SETTLE_TIME))).outcome).toBe('exists')
    expect(s.io.save).not.toHaveBeenCalled()
  })

  it('prints instead of storing in a dry run', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY, [INDEX]: INDEX_DAY } })
    await runSettle(s.deps(SETTLE_TIME, true))
    expect(s.io.save).not.toHaveBeenCalled()
    expect(s.printed.join('')).toContain('"kind": "trade"')
  })
})

describe('write-once safety: wrong day or wrong time', () => {
  const selected = (): LedgerResponse => ({
    policy: [{ record: makePolicy('2026-12-01'), sha256: 'x' }],
    records: [{ kind: 'selection', date: '2026-12-03', record: makeSelection('2026-12-03', 'TCS'), sha256: 'x' }],
  })

  it('refuses to settle while the session is still running, and stores nothing', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY, [INDEX]: INDEX_DAY } })
    const noon = Date.parse('2026-12-03T12:00:00+05:30')
    await expect(runSettle(s.deps(noon), '2026-12-03')).rejects.toThrow('Too early to settle')
    expect(s.io.save).not.toHaveBeenCalled()
    expect(s.io.fetchCandles).not.toHaveBeenCalled()
  })

  it('settles from 15:30 IST', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY, [INDEX]: INDEX_DAY } })
    const result = await runSettle(s.deps(Date.parse('2026-12-03T15:30:00+05:30')), '2026-12-03')
    expect(result.outcome).toBe('close')
  })

  it('refuses a date in the future', async () => {
    const s = setup({ ledger: selected() })
    await expect(runSettle(s.deps(SETTLE_TIME), '2026-12-04')).rejects.toThrow('in the future')
    expect(s.io.save).not.toHaveBeenCalled()
  })

  it('records an earlier missed day as data unavailable without reading any prices, never from another day', async () => {
    const s = setup({ ledger: selected(), candles: { [TCS]: DAY, [INDEX]: INDEX_DAY } })
    const nextDay = Date.parse('2026-12-04T15:47:00+05:30')
    const result = await runSettle(s.deps(nextDay), '2026-12-03')
    expect(result.outcome).toBe('no_trade')
    expect(s.io.fetchCandles).not.toHaveBeenCalled()
    expect(DayRecordSchema.parse(saved(s, 'trade')[0].record)).toMatchObject({
      date: '2026-12-03',
      kind: 'no_trade',
      reason: 'data_unavailable',
    })
  })

  it('ranks only from today, not from an earlier day', async () => {
    const s = setup({ candles: { [TCS]: UP } })
    await expect(runRank(s.deps(RANK_TIME), '2026-11-30')).rejects.toThrow('basis day must be today')
    expect(s.io.save).not.toHaveBeenCalled()
  })

  it('refuses to rank before the session has closed', async () => {
    const s = setup({ candles: { [TCS]: UP } })
    const midday = Date.parse('2026-12-02T12:00:00+05:30')
    await expect(runRank(s.deps(midday))).rejects.toThrow('Too early to rank')
    expect(s.io.save).not.toHaveBeenCalled()
  })
})

describe('runNotice', () => {
  it('sends the "did not finish" message, or prints it in a dry run', async () => {
    const s = setup()
    expect((await runNotice(s.deps(SELECT_TIME))).outcome).toBe('notified')
    expect(s.io.sendNotice).toHaveBeenCalledTimes(1)
    await runNotice(s.deps(SELECT_TIME, true))
    expect(s.io.sendNotice).toHaveBeenCalledTimes(1)
  })
})

describe('dry run against the fixtures (quickstart step 3), with no network', () => {
  // The demo news is dated 2026-12-02 08:00 IST, so the demo day is 2026-12-02.
  const RANK = Date.parse('2026-12-01T10:40:00Z') // 16:10 IST Tue, ranks for Wed 2026-12-02
  const SELECT = Date.parse('2026-12-02T02:50:00Z') // 08:20 IST Wed
  const SETTLE = Date.parse('2026-12-02T10:17:00Z') // 15:47 IST Wed

  const run = async (mode: 'rank' | 'select' | 'settle', date: string, nowMs: number) => {
    const printed: string[] = []
    const deps: RunDeps = {
      io: createDryRunIo({ mode, date }),
      nowMs,
      dryRun: true,
      print: (line) => void printed.push(line),
      emit: () => {},
    }
    const result =
      mode === 'rank'
        ? await runRank(deps, date)
        : mode === 'select'
          ? await runSelect(deps, date)
          : await runSettle(deps, date)
    const records = printed
      .filter((l) => l.startsWith('{'))
      .map((l) => JSON.parse(l) as { kind: string; record: unknown })
    return { result, records }
  }

  it('rank, select and settle each print one record that passes its schema', async () => {
    const ranked = await run('rank', '2026-12-01', RANK)
    expect(RankingSchema.safeParse(ranked.records[0].record).success).toBe(true)

    const selected = await run('select', '2026-12-02', SELECT)
    expect(SelectionSchema.safeParse(selected.records[0].record).success).toBe(true)

    const settled = await run('settle', '2026-12-02', SETTLE)
    const day = DayRecordSchema.parse(settled.records[0].record)
    expect(day.kind).toBe('trade')
    expect(Math.abs(day.trade!.gross - day.trade!.costs.total - day.trade!.net)).toBeLessThan(0.005)
  })

  it('the demo news skips TCS (a current negative headline) and selects another stock', async () => {
    const selected = await run('select', '2026-12-02', SELECT)
    const record = SelectionSchema.parse(selected.records[0].record)
    expect(record.status).toBe('selected')
    expect(record.symbol).not.toBe('TCS')
    expect(record.skipped?.[0]).toMatchObject({ symbol: 'TCS' })
  })

  it('refuses to store or send anything', async () => {
    const io = createDryRunIo({ mode: 'select', date: '2026-12-02' })
    await expect(io.save('rank', '2026-12-02', {})).rejects.toThrow('dry run')
    await expect(io.sendNotice({ subject: 's', html: 'h' })).rejects.toThrow('dry run')
  })
})
