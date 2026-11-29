// Shape of the paper-trading ledger as stored in KV and exchanged between the
// Worker and the scheduled scripts. Deliberately loose: only the fields the
// code relies on to *find* the day/ledger are required, so a legitimate older
// or newer ledger is never rejected (a rejected save would lose a trading day).
// See specs/002-guardrails-baseline/contracts/boundary-schemas.md §C.

import { z } from 'zod'

const PaperBookSchema = z.looseObject({
  capital: z.number(),
  open: z.array(z.unknown()),
  closed: z.array(z.unknown()),
  traded: z.array(z.string()),
})

/** `paper:state` — today's ledger. */
export const PaperStateSchema = z.looseObject({
  date: z.string().min(1),
  books: z.record(z.string(), PaperBookSchema),
})

/** One entry of `paper:history`. */
export const PaperDayRecordSchema = z.looseObject({
  date: z.string().min(1),
})

/** `paper:history` — the multi-day record. */
export const PaperHistorySchema = z.array(PaperDayRecordSchema)

export const PAPER_SCHEMAS = {
  state: PaperStateSchema,
  history: PaperHistorySchema,
} as const
