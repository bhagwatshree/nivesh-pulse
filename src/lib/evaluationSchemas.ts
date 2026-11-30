// Boundary schemas for the paper-trading evaluation ledger (spec 003, data-model.md).
// Required fields are strict; unknown extra fields are tolerated (z.looseObject) so a
// later addition never makes an older or newer record unreadable.

import { z } from 'zod'
import { isValidDate } from '../engine/evaluation/calendar'

const DateStr = z.string().refine(isValidDate, 'not a calendar date (YYYY-MM-DD)')
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const Timestamp = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'not a timestamp')
const Money = z.number().finite()
const Price = z.number().finite().positive()
const Fraction = z.number().gt(0).lt(1)

export const KINDS = ['rank', 'selection', 'entry', 'exit', 'trade'] as const
export type RecordKind = (typeof KINDS)[number]

// --- Policy (one entry per effectiveFrom date) ---------------------------------------

export const PolicyEntrySchema = z.looseObject({
  effectiveFrom: DateStr,
  reason: z.string().min(1).max(300),
  capital: z.number().finite().positive(),
  positionFraction: z.number().gt(0).lte(1),
  stopFraction: Fraction,
  slippageBps: z.number().finite().min(0),
  minTrades: z.number().int().min(1),
  maxDayLossFraction: Fraction,
  maxDrawdownFraction: Fraction,
  rateSetId: z.string().min(1),
})
export type PolicyEntry = z.infer<typeof PolicyEntrySchema>

// --- Ranking -------------------------------------------------------------------------

const RankingEntrySchema = z.looseObject({
  symbol: z.string().min(1),
  score: z.number().finite(),
  scoreMax: z.number().finite().positive(),
  volumeZScore: z.number().finite(),
  rank: z.number().int().min(1),
  ineligibleReason: z.string().optional(),
})

export const RankingSchema = z
  .looseObject({
    date: DateStr,
    basedOnDate: DateStr,
    generatedAt: Timestamp,
    universe: z.array(z.string().min(1)).min(1).max(60),
    entries: z.array(RankingEntrySchema),
    tiebreak: z.string().min(1),
  })
  .refine((r) => r.basedOnDate < r.date, { path: ['basedOnDate'], message: 'must be earlier than date' })
export type Ranking = z.infer<typeof RankingSchema>

// --- Selection -----------------------------------------------------------------------

export const SELECTION_NONE_REASONS = ['no_ranking', 'all_candidates_skipped', 'data_unavailable'] as const

const SkippedSchema = z.looseObject({
  symbol: z.string().min(1),
  headline: z.string(),
  rule: z.string().min(1),
})

export const SelectionSchema = z
  .looseObject({
    date: DateStr,
    status: z.enum(['selected', 'none']),
    symbol: z.string().min(1).optional(),
    rank: z.number().int().min(1).optional(),
    skipped: z.array(SkippedSchema).optional(),
    newsUnavailable: z.boolean(),
    reason: z.string().min(1).optional(),
    generatedAt: Timestamp,
    rankRef: z.string().min(1).optional(),
  })
  .superRefine((s, ctx) => {
    if (s.status === 'selected') {
      for (const key of ['symbol', 'rank', 'rankRef'] as const)
        if (s[key] === undefined) ctx.addIssue({ code: 'custom', path: [key], message: 'required when selected' })
    } else if (s.reason === undefined) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'required when none' })
    }
  })
export type Selection = z.infer<typeof SelectionSchema>

// --- Day record ----------------------------------------------------------------------

const CostsSchema = z.looseObject({
  brokerage: Money,
  stt: Money,
  exchangeTxn: Money,
  sebiFees: Money,
  gst: Money,
  stampDuty: Money,
  slippage: Money,
  total: Money,
})

export const TradeSchema = z
  .looseObject({
    symbol: z.string().min(1),
    quantity: z.number().int().min(1),
    entryBar: HHMM,
    exitBar: HHMM,
    entryPriceRaw: Price,
    entryPrice: Price,
    exitPriceRaw: Price,
    exitPrice: Price,
    stopPrice: Price,
    endedBy: z.enum(['stop', 'close']),
    rateSetId: z.string().min(1),
    slippageBps: z.number().finite().min(0),
    // Whether the entry and the exit were recorded live by their own jobs, or worked out at settlement.
    entrySource: z.enum(['live', 'settle']).optional(),
    exitSource: z.enum(['live', 'settle']).optional(),
    costs: CostsSchema,
    gross: Money,
    net: Money,
  })
  // Every trade must reconcile (SC-003): gross minus total costs equals net, to the paisa.
  .refine((t) => Math.abs(t.gross - t.costs.total - t.net) < 0.005, {
    path: ['net'],
    message: 'gross minus costs must equal net',
  })
export type Trade = z.infer<typeof TradeSchema>

// --- Entry and exit (recorded live, once each, by their own jobs) ---------------------------

/** The simulated buy, recorded about 09:20 IST from the first 5-minute bar. */
export const EntryRecordSchema = z.looseObject({
  date: DateStr,
  symbol: z.string().min(1),
  quantity: z.number().int().min(1),
  entryBar: HHMM,
  entryPriceRaw: Price,
  entryPrice: Price,
  stopPrice: Price,
  rateSetId: z.string().min(1),
  slippageBps: z.number().finite().min(0),
  recordedAt: Timestamp,
})
export type EntryRecord = z.infer<typeof EntryRecordSchema>

/** The simulated sell, recorded about 15:17 IST: the stop if it was reached, else the close of the 15:10 bar. */
export const ExitRecordSchema = z.looseObject({
  date: DateStr,
  symbol: z.string().min(1),
  exitBar: HHMM,
  exitPriceRaw: Price,
  exitPrice: Price,
  endedBy: z.enum(['stop', 'close']),
  recordedAt: Timestamp,
})
export type ExitRecord = z.infer<typeof ExitRecordSchema>

const IndexDaySchema = z.looseObject({
  open: Price,
  close: Price,
  openBar: HHMM,
  closeBar: HHMM,
})

export const DayRecordSchema = z
  .looseObject({
    date: DateStr,
    kind: z.enum(['trade', 'no_trade', 'closed']),
    reason: z.string().min(1).optional(),
    trade: TradeSchema.optional(),
    index: IndexDaySchema.optional(),
    settledAt: Timestamp,
  })
  .superRefine((d, ctx) => {
    if (d.kind === 'trade') {
      if (!d.trade) ctx.addIssue({ code: 'custom', path: ['trade'], message: 'required for a trade day' })
      if (!d.index) ctx.addIssue({ code: 'custom', path: ['index'], message: 'required for a trade day' })
    }
    if (d.kind === 'no_trade' && d.reason === undefined)
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'required for a no-trade day' })
  })
export type DayRecord = z.infer<typeof DayRecordSchema>

export const RECORD_SCHEMAS = {
  rank: RankingSchema,
  selection: SelectionSchema,
  entry: EntryRecordSchema,
  exit: ExitRecordSchema,
  trade: DayRecordSchema,
} as const

// --- Response of the public report endpoint (GET /evaluation/report) ------------------

export const EvaluationReportSchema = z.looseObject({
  policy: z.array(PolicyEntrySchema),
  days: z.array(DayRecordSchema),
  selections: z.array(SelectionSchema),
  rankings: z.array(RankingSchema),
})
export type EvaluationReport = z.infer<typeof EvaluationReportSchema>

// --- Responses of the ledger endpoint (read by the audit; records are validated there) ---

export const LedgerResponseSchema = z.looseObject({
  policy: z.array(z.looseObject({ record: z.unknown(), sha256: z.string().nullable() })),
  records: z.array(
    z.looseObject({
      kind: z.enum(KINDS),
      date: DateStr,
      record: z.unknown(),
      sha256: z.string().nullable(),
    }),
  ),
})
export type LedgerResponse = z.infer<typeof LedgerResponseSchema>
