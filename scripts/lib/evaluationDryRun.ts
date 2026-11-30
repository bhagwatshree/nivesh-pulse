// A network-free data source for `--dry-run`: serves the synthetic fixtures under
// scripts/fixtures/evaluation and stores nothing. Lets the three jobs be tried locally (quickstart step 3).

import { readFileSync } from 'node:fs'
import { indexKeys } from '../../src/data/indexKeys'
import { nifty50Keys } from '../../src/data/nifty50Keys'
import { mapCandleResponse } from '../../src/data/upstox/mappers'
import type { LedgerResponse } from '../../src/lib/evaluationSchemas'
import type { Candle } from '../../src/types'
import { mapNewsResponse } from './evaluationData'
import type { RunIo } from './evaluationRun'

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`../fixtures/evaluation/${name}`, import.meta.url), 'utf8')) as unknown
}

/** Which fixture each demo stock uses; every other Nifty 50 stock has no data. */
const DEMO_STOCKS: Record<string, string> = {
  TCS: 'candles-normal.json',
  INFY: 'candles-stop.json',
  RELIANCE: 'candles-gap.json',
  HDFCBANK: 'candles-short.json',
}

export interface DryRunOptions {
  /** `settle` starts with a stored selection of TCS so there is something to settle. */
  mode: 'rank' | 'select' | 'entry' | 'exit' | 'settle' | 'notice'
  date: string
}

export function createDryRunIo(options: DryRunOptions): RunIo {
  const indexKey = indexKeys['NIFTY 50'].upstoxInstrumentKey as string
  const byKey = new Map<string, Candle[]>()
  for (const [symbol, file] of Object.entries(DEMO_STOCKS)) {
    const key = nifty50Keys[symbol]?.upstoxInstrumentKey
    if (key) byKey.set(key, mapCandleResponse(fixture(file)))
  }
  byKey.set(indexKey, mapCandleResponse(fixture('candles-index.json')))

  const ledger: LedgerResponse = { policy: [], records: [] }
  if (options.mode === 'settle' || options.mode === 'entry' || options.mode === 'exit') {
    ledger.records.push({
      kind: 'selection',
      date: options.date,
      sha256: null,
      record: {
        date: options.date,
        status: 'selected',
        symbol: 'TCS',
        rank: 1,
        newsUnavailable: true,
        generatedAt: `${options.date}T02:50:00Z`,
        rankRef: `eval:rank:${options.date}`,
      },
    })
  }

  const never = (what: string) => async (): Promise<never> => {
    throw new Error(`${what} is not available in a dry run`)
  }
  return {
    fetchToken: async () => 'dry-run',
    fetchCandles: async (key) => byKey.get(key) ?? [],
    fetchNews: async () => mapNewsResponse(fixture('news.json')),
    loadLedger: async () => ledger,
    save: never('Saving'),
    sendNotice: never('Sending a notice'),
  }
}
