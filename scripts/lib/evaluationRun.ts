// The evaluation jobs: rank, select, settle and notice (spec 003, plan.md Rollout, research R1).
//
// All outside effects come in through `RunIo` so the whole flow can be tested without a network, and a
// dry run can print the records it would store instead of storing them. Failures that the owner must
// hear about throw; the CLI turns a throw into a non-zero exit, which GitHub also reports by email.

import { indexKeys } from '../../src/data/indexKeys'
import { nifty50Keys } from '../../src/data/nifty50Keys'
import { canSelect, selectStock, TOP_CANDIDATES } from '../../src/engine/evaluation/select'
import {
  istDateOf,
  istMinutesOf,
  isBeforeOpen,
  nextTradingWeekday,
  prevTradingWeekday,
} from '../../src/engine/evaluation/calendar'
import { policyInForce } from '../../src/engine/evaluation/policy'
import { buildRanking } from '../../src/engine/evaluation/rank'
import { settleDay } from '../../src/engine/evaluation/settle'
import {
  DayRecordSchema,
  PolicyEntrySchema,
  RankingSchema,
  SelectionSchema,
  type DayRecord,
  type LedgerResponse,
  type PolicyEntry,
  type Ranking,
  type RecordKind,
  type Selection,
} from '../../src/lib/evaluationSchemas'
import type { Candle, NewsArticle } from '../../src/types'
import type { EvaluationAttributes, EvaluationEvent } from './evaluationLog'
import { jobFailedMessage, noSelectionMessage, type NoticeMessage } from './evaluationNotice'
import { RecordExistsError } from './evaluationStore'

export interface RunIo {
  /** The day's stored Upstox access token, or null when none is stored. */
  fetchToken(): Promise<string | null>
  fetchCandles(instrumentKey: string, accessToken: string): Promise<Candle[]>
  fetchNews(instrumentKeys: string[], accessToken: string): Promise<Record<string, NewsArticle[]>>
  loadLedger(): Promise<LedgerResponse>
  save(kind: RecordKind, date: string, record: unknown): Promise<void>
  sendNotice(message: NoticeMessage): Promise<void>
}

export interface RunDeps {
  io: RunIo
  nowMs: number
  /** Print what would be stored or sent instead of doing it. */
  dryRun: boolean
  print: (line: string) => void
  emit: (event: EvaluationEvent, attributes?: EvaluationAttributes) => void
}

export interface RunResult {
  date: string
  outcome: string
}

const FETCH_CONCURRENCY = 5
/** 15:30 IST, in minutes since midnight: the session is over from here. */
const SESSION_CLOSED_MINUTES = 15 * 60 + 30

// ---------------------------------------------------------------------------------------- helpers

const nifty50 = () =>
  Object.entries(nifty50Keys)
    .filter(([, v]) => v.upstoxInstrumentKey !== null)
    .map(([symbol, v]) => ({ symbol, key: v.upstoxInstrumentKey as string }))

const NIFTY_INDEX_KEY = indexKeys['NIFTY 50'].upstoxInstrumentKey as string

interface ParsedLedger {
  ranks: Map<string, Ranking>
  selections: Map<string, Selection>
  days: Map<string, DayRecord>
  policy: PolicyEntry[]
}

/** Reads the ledger, keeping only records that pass their schema (the audit reports the rest). */
function parseLedger(ledger: LedgerResponse): ParsedLedger {
  const out: ParsedLedger = { ranks: new Map(), selections: new Map(), days: new Map(), policy: [] }
  for (const entry of ledger.records) {
    if (entry.kind === 'rank') {
      const r = RankingSchema.safeParse(entry.record)
      if (r.success) out.ranks.set(entry.date, r.data)
    } else if (entry.kind === 'selection') {
      const r = SelectionSchema.safeParse(entry.record)
      if (r.success) out.selections.set(entry.date, r.data)
    } else {
      const r = DayRecordSchema.safeParse(entry.record)
      if (r.success) out.days.set(entry.date, r.data)
    }
  }
  for (const entry of ledger.policy) {
    const r = PolicyEntrySchema.safeParse(entry.record)
    if (r.success) out.policy.push(r.data)
  }
  return out
}

async function persist(
  deps: RunDeps,
  kind: RecordKind,
  date: string,
  record: unknown,
): Promise<'saved' | 'exists' | 'dry-run'> {
  if (deps.dryRun) {
    deps.print(JSON.stringify({ kind, date, record }, null, 2))
    return 'dry-run'
  }
  try {
    await deps.io.save(kind, date, record)
    return 'saved'
  } catch (error) {
    if (error instanceof RecordExistsError) return 'exists'
    throw error
  }
}

async function notify(deps: RunDeps, message: NoticeMessage): Promise<void> {
  if (deps.dryRun) deps.print(`[dry run] notice: ${message.subject}`)
  else await deps.io.sendNotice(message)
}

/** The basis day's candles for every Nifty 50 stock, a few at a time. A failed read counts as no data. */
async function fetchUniverseCandles(deps: RunDeps, token: string): Promise<Record<string, Candle[] | undefined>> {
  const result: Record<string, Candle[] | undefined> = {}
  const stocks = nifty50()
  for (let i = 0; i < stocks.length; i += FETCH_CONCURRENCY) {
    await Promise.all(
      stocks.slice(i, i + FETCH_CONCURRENCY).map(async ({ symbol, key }) => {
        try {
          result[symbol] = await deps.io.fetchCandles(key, token)
        } catch {
          result[symbol] = undefined
        }
      }),
    )
  }
  return result
}

function buildMarketRanking(
  deps: RunDeps,
  candles: Record<string, Candle[] | undefined>,
  date: string,
  basedOnDate: string,
): Ranking {
  return buildRanking({
    date,
    basedOnDate,
    generatedAt: new Date(deps.nowMs).toISOString(),
    universe: nifty50().map((s) => s.symbol),
    candlesBySymbol: candles,
  })
}

const eligibleCount = (ranking: Ranking) => ranking.entries.filter((e) => e.ineligibleReason === undefined).length

// ------------------------------------------------------------------------------------------ rank

/**
 * After the close: rank the Nifty 50 from the day that just ended, for the next trading day.
 * `basisDate` defaults to today (IST). With no data at all (a holiday), the latest earlier ranking is
 * carried forward so the next trading day is not lost.
 */
export async function runRank(deps: RunDeps, basisDate: string = istDateOf(deps.nowMs)): Promise<RunResult> {
  // The data source only serves the session of the current day, so the ranking can only be built from
  // today's completed session. Anything else would rank on the wrong day's data and be stored for good.
  if (basisDate !== istDateOf(deps.nowMs))
    throw new Error(`Rank uses the session that just ended, so the basis day must be today (${istDateOf(deps.nowMs)}).`)
  if (istMinutesOf(deps.nowMs) < SESSION_CLOSED_MINUTES)
    throw new Error('Too early to rank: the session closes at 15:30 IST.')
  const date = nextTradingWeekday(basisDate)
  if (!isBeforeOpen(date, new Date(deps.nowMs).toISOString()))
    throw new Error(`Too late to rank for ${date}: the market has opened.`)
  const token = await deps.io.fetchToken()
  if (!token) throw new Error('No Upstox session token is stored, so the ranking cannot be built.')

  let ranking = buildMarketRanking(deps, await fetchUniverseCandles(deps, token), date, basisDate)
  let outcome = 'ranked'

  if (eligibleCount(ranking) === 0) {
    const earlier = [...parseLedger(await deps.io.loadLedger()).ranks.values()]
      .filter((r) => r.date < date)
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0]
    if (!earlier) {
      deps.emit('evaluation.ranked', { date, count: 0 })
      return { date, outcome: 'no_data' }
    }
    // Information from an earlier day is still information from before the open.
    ranking = { ...earlier, date, generatedAt: new Date(deps.nowMs).toISOString(), carriedFrom: earlier.date }
    outcome = 'carried_forward'
  }

  const saved = await persist(deps, 'rank', date, ranking)
  deps.emit('evaluation.ranked', { date, count: eligibleCount(ranking) })
  return { date, outcome: saved === 'exists' ? 'exists' : outcome }
}

// ----------------------------------------------------------------------------------------- select

/** Before the open: apply the overnight news skip to the day's ranking and store the selection. */
export async function runSelect(deps: RunDeps, date: string = istDateOf(deps.nowMs)): Promise<RunResult> {
  if (!canSelect(date, deps.nowMs)) {
    // A selection stamped at or after the open would be refused, and would be hindsight anyway.
    deps.emit('evaluation.no_selection', { date, reason: 'late_run' })
    await notify(deps, noSelectionMessage(date, 'late_run'))
    return { date, outcome: 'late' }
  }

  const ledger = parseLedger(await deps.io.loadLedger())
  if (ledger.selections.has(date)) return { date, outcome: 'exists' }

  const token = await deps.io.fetchToken()
  let ranking = ledger.ranks.get(date) ?? null
  if (!ranking && token) {
    // No evening ranking: build one from the latest session the data source has.
    const built = buildMarketRanking(deps, await fetchUniverseCandles(deps, token), date, prevTradingWeekday(date))
    ranking = eligibleCount(built) > 0 ? built : null
  }

  let newsBySymbol: Record<string, NewsArticle[]> | null = null
  if (token && ranking) {
    const top = ranking.entries.filter((e) => e.ineligibleReason === undefined).slice(0, TOP_CANDIDATES)
    const keyOf = (symbol: string) => nifty50Keys[symbol]?.upstoxInstrumentKey ?? null
    const keys = top.map((e) => keyOf(e.symbol)).filter((k): k is string => k !== null)
    try {
      const byKey = await deps.io.fetchNews(keys, token)
      newsBySymbol = Object.fromEntries(top.map((e) => [e.symbol, byKey[keyOf(e.symbol) ?? ''] ?? []]))
    } catch {
      newsBySymbol = null
    }
  }
  if (newsBySymbol === null) deps.emit('evaluation.news_unavailable', { date })

  const selection = selectStock({ date, ranking, newsBySymbol, nowMs: deps.nowMs })
  const saved = await persist(deps, 'selection', date, selection)
  if (selection.status === 'selected') {
    deps.emit('evaluation.selected', { date, rank: selection.rank, newsUnavailable: selection.newsUnavailable })
  } else {
    deps.emit('evaluation.no_selection', { date, reason: selection.reason })
    await notify(deps, noSelectionMessage(date, selection.reason ?? 'unknown'))
  }
  return { date, outcome: saved === 'exists' ? 'exists' : selection.status }
}

// ----------------------------------------------------------------------------------------- settle

/** After the close: build the day's record from the day's candles and store it. */
export async function runSettle(deps: RunDeps, date: string = istDateOf(deps.nowMs)): Promise<RunResult> {
  const today = istDateOf(deps.nowMs)
  if (date > today) throw new Error(`Cannot settle ${date}: it is in the future.`)
  // A record is stored once and for good, so never settle on a session that is still running.
  if (date === today && istMinutesOf(deps.nowMs) < SESSION_CLOSED_MINUTES)
    throw new Error(`Too early to settle ${date}: the session closes at 15:30 IST.`)

  const ledger = parseLedger(await deps.io.loadLedger())
  if (ledger.days.has(date)) return { date, outcome: 'exists' }

  const selection = ledger.selections.get(date) ?? null
  const policy = policyInForce(ledger.policy, date)
  // The data source serves only the current day's session. For an earlier day no candles are read, so a
  // missed day is recorded honestly as "data unavailable" instead of being valued from another day's prices.
  const token = date === today ? await deps.io.fetchToken() : null

  let indexCandles: Candle[] | null = null
  let stockCandles: Candle[] | null = null
  if (token) {
    indexCandles = await deps.io.fetchCandles(NIFTY_INDEX_KEY, token).catch(() => null)
    const key =
      selection?.status === 'selected' && selection.symbol
        ? (nifty50Keys[selection.symbol]?.upstoxInstrumentKey ?? null)
        : null
    if (key) stockCandles = await deps.io.fetchCandles(key, token).catch(() => null)
  }

  const record = settleDay({ date, policy, selection, stockCandles, indexCandles, nowMs: deps.nowMs })
  const saved = await persist(deps, 'trade', date, record)

  const outcome = record.kind === 'trade' ? (record.trade?.endedBy ?? 'trade') : record.kind
  if (record.kind === 'closed') deps.emit('evaluation.closed_day', { date })
  else
    deps.emit('evaluation.settled', {
      date,
      outcome: record.kind === 'trade' ? outcome : (record.reason ?? 'no_trade'),
    })
  return { date, outcome: saved === 'exists' ? 'exists' : outcome }
}

// ----------------------------------------------------------------------------------------- notice

/** Run when the select job failed: tell the owner before the open. Needs only the email settings. */
export async function runNotice(deps: RunDeps, date: string = istDateOf(deps.nowMs)): Promise<RunResult> {
  await notify(deps, jobFailedMessage(date))
  return { date, outcome: 'notified' }
}
