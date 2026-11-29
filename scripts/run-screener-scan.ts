// Runs the Nifty 50 technical screener: fetches intraday candles for all
// 50 constituents from whichever provider has a session token stored in
// the Worker's KV (see server/upstox-proxy/src/index.ts /internal/*
// routes), scores each with the real technical-indicator engine
// (src/engine/technicals.ts), and publishes the top 10 back to KV for the
// frontend to display via /screener/latest.
//
// Invoked on a schedule by .github/workflows/screener-scan.yml. Exits
// cleanly (not an error) when the market is closed or no session token is
// available today — both are expected, ordinary conditions, not failures.

import {
  computeATR,
  computeTechnicalScore,
  TECHNICAL_BUY_THRESHOLD,
  TECHNICAL_WATCH_THRESHOLD,
} from '../src/engine/technicals'
import { isNseMarketOpen } from '../src/lib/marketHours'
import { mapCandleResponse, mapQuoteResponse } from '../src/data/upstox/mappers'
import { mapGrowwCandleResponse } from '../src/data/groww/mappers'
import { formatIstDateTime } from '../src/data/groww/istTime'
import { nifty50Keys } from '../src/data/nifty50Keys'
import type { Candle, CorporateAction, NewsArticle } from '../src/types'
import {
  DEFAULT_PAPER_POLICY,
  assessMacro,
  standAsideReason,
  buildCandidate,
  istDate,
  istHHMM,
  newDayState,
  newBook,
  tickBook,
  type Candidate,
  type PaperDayState,
  type PaperPolicy,
} from '../src/engine/paperTrader'
import type { KeyRatio } from '../src/engine/paperTrader'
import { fetchMacroHeadlines } from './lib/macroNews'
import { loadPaper, savePaper, type DayRecord } from './lib/paperStore'
import { limitedFetch } from '../src/lib/http'
import { parseUpstream } from '../src/lib/validate'
import { UpstoxCorporateActionsSchema, UpstoxKeyRatiosSchema, UpstoxNewsSchema } from '../src/data/upstox/schemas'
import { InternalTokenResponseSchema } from './lib/schemas'

// Every outbound call has a hard limit (spec 002, contracts/outbound-call-policy.md).
const proxyFetch = limitedFetch('proxy', 10000)
const upstoxFetch = limitedFetch('upstox', 8000)
const growwFetch = limitedFetch('groww', 8000)

const PROXY_URL = process.env.PROXY_URL ?? 'https://nivesh-pulse-upstox-proxy.bhagwatshree.workers.dev'
const SCAN_SHARED_SECRET = process.env.SCAN_SHARED_SECRET

if (!SCAN_SHARED_SECRET) {
  console.error('SCAN_SHARED_SECRET is not set — refusing to run.')
  process.exit(1)
}

if (!process.env.FORCE_SCREENER_RUN && !isNseMarketOpen(new Date())) {
  console.log('Market is closed — skipping this run. (Set FORCE_SCREENER_RUN=1 to override for testing.)')
  process.exit(0)
}

interface TokenResponse {
  provider: 'upstox' | 'groww' | null
  accessToken: string | null
}

async function getToken(): Promise<TokenResponse> {
  const response = await proxyFetch(`${PROXY_URL}/internal/token`, {
    headers: { Authorization: `Bearer ${SCAN_SHARED_SECRET}` },
  })
  if (!response.ok) throw new Error(`Failed to fetch token: HTTP ${response.status}`)
  return parseUpstream(InternalTokenResponseSchema, await response.json(), 'proxy.internal.token')
}

async function fetchUpstoxCandles(instrumentKey: string, accessToken: string): Promise<Candle[]> {
  // Called directly against Upstox, not through the Worker proxy — this
  // script runs server-side (GitHub Actions), so the CORS restriction the
  // proxy exists to work around for browsers doesn't apply here.
  const url = `https://api.upstox.com/v3/historical-candle/intraday/${encodeURIComponent(instrumentKey)}/minutes/5`
  const response = await upstoxFetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Upstox candles HTTP ${response.status}`)
  return mapCandleResponse(await response.json())
}

/**
 * Real day-over-day change % (previous close vs last price), batched.
 * Candles alone can't give this — they only cover today's session, not
 * yesterday's close — so this is a separate call, same as the browser's
 * own useLiveQuotes hook makes, just from the server for every scanned
 * symbol instead of per-visitor.
 */
async function fetchQuotesBatch(instrumentKeys: string[], accessToken: string) {
  const url = `https://api.upstox.com/v2/market-quote/quotes?instrument_key=${encodeURIComponent(instrumentKeys.join(','))}`
  const response = await upstoxFetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Upstox quotes HTTP ${response.status}`)
  return mapQuoteResponse(await response.json())
}

/**
 * Real corporate actions (dividends, bonuses, splits, rights) from
 * Upstox's official, documented Corporate Actions API — not a scrape.
 * See docs/DATA_AND_DECISION_SPEC.md's "Official announcements" row.
 */
async function fetchCorporateActions(isin: string, accessToken: string): Promise<CorporateAction[]> {
  const url = `https://api.upstox.com/v2/fundamentals/${encodeURIComponent(isin)}/corporate-actions`
  const response = await upstoxFetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Upstox corporate-actions HTTP ${response.status}`)
  const body = parseUpstream(UpstoxCorporateActionsSchema, await response.json(), 'upstream.upstox.corporateActions')
  return (body.data ?? []).map((event) => ({
    name: event.name,
    expiryDate: event.expiry_date,
    amount: event.amount,
    ratio: event.ratio,
  }))
}

/** Upstox Key Ratios API: P/E, P/B, ROA, ROE, ROCE, EV/EBITDA vs sector. */
async function fetchKeyRatios(isin: string, accessToken: string): Promise<KeyRatio[]> {
  const url = `https://api.upstox.com/v2/fundamentals/${encodeURIComponent(isin)}/key-ratios`
  const response = await upstoxFetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Upstox key-ratios HTTP ${response.status}`)
  const body = parseUpstream(UpstoxKeyRatiosSchema, await response.json(), 'upstream.upstox.keyRatios')
  return (body.data ?? []).map((r) => ({ name: r.name, companyValue: r.company_value, sectorValue: r.sector_value }))
}

/**
 * Real per-stock news (headline, summary, link, published time) from
 * Upstox's official News API — covers the spec's "India-focused news"
 * row, for which no adequate free source otherwise exists. Past 7 days
 * only, up to 30 instrument keys per call.
 */
async function fetchNewsBatch(instrumentKeys: string[], accessToken: string): Promise<Record<string, NewsArticle[]>> {
  const params = new URLSearchParams({ category: 'instrument_keys', instrument_keys: instrumentKeys.join(',') })
  const response = await upstoxFetch(`https://api.upstox.com/v2/news?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Upstox news HTTP ${response.status}`)
  const body = parseUpstream(UpstoxNewsSchema, await response.json(), 'upstream.upstox.news')
  const out: Record<string, NewsArticle[]> = {}
  for (const [instrumentKey, articles] of Object.entries(body.data ?? {})) {
    out[instrumentKey] = articles.map((article) => ({
      heading: article.heading,
      summary: article.summary,
      articleLink: article.article_link,
      publishedAtMs: article.published_time,
    }))
  }
  return out
}

async function fetchGrowwCandlesDirect(growwSymbol: string, accessToken: string): Promise<Candle[]> {
  const end = new Date()
  const start = new Date(end.getTime() - 7 * 60 * 60 * 1000)
  const params = new URLSearchParams({
    exchange: 'NSE',
    segment: 'CASH',
    groww_symbol: growwSymbol,
    start_time: formatIstDateTime(start),
    end_time: formatIstDateTime(end),
    candle_interval: '5minute',
  })
  const response = await growwFetch(`https://api.groww.in/v1/historical/candles?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json', 'X-API-VERSION': '1.0' },
  })
  if (!response.ok) throw new Error(`Groww candles HTTP ${response.status}`)
  return mapGrowwCandleResponse(await response.json())
}

interface ScreenerPick {
  symbol: string
  name: string
  lastClose: number
  technicalScore: number
  technicalScoreMax: number
  rsi: number
  volumeZScore: number
  lean: 'BUY' | 'WATCH' | 'AVOID'
  // Full technical breakdown + a real ATR, published so the app's actual
  // gated decision engine (src/engine/decide.ts, via
  // src/engine/liveSignal.ts's resolveTechnical/resolveAtr) can evaluate a
  // real BUY/WAIT/EXIT for any visitor from this scan alone — not only for
  // someone with their own connected broker session. `atr` is null when
  // there wasn't enough candle history this run to size one.
  trendVwap: number
  momentum: number
  volume: number
  emaFast: number
  emaSlow: number
  vwap: number
  atr: number | null
  /**
   * Real day-over-day change % (previous close vs last price, from
   * Upstox's quote endpoint — candles alone don't carry yesterday's
   * close). Null when the quote batch failed or didn't cover this symbol.
   */
  changePercent: number | null
}

// Thresholds against the 60-point partial (technical-only) score — NOT
// the spec's real 70/100 gated threshold, which needs the market/sector,
// news, fundamentals and risk-quality evidence this scan doesn't have.
// "lean" is a plain ranking cutoff for this file's own top-10 sort; the
// app applies the real gated decision engine on top of the fields above,
// which is a stricter, independent judgment than this label.
function leanFor(score: number): ScreenerPick['lean'] {
  if (score >= TECHNICAL_BUY_THRESHOLD) return 'BUY'
  if (score >= TECHNICAL_WATCH_THRESHOLD) return 'WATCH'
  return 'AVOID'
}

const PAPER_CAPITALS = (process.env.PAPER_CAPITALS ?? '10000,20000,50000')
  .split(',')
  .map(Number)
  .filter((n) => n > 0)

const paperPolicy: PaperPolicy = {
  ...DEFAULT_PAPER_POLICY,
  netTargetPct: process.env.NET_TARGET_PCT
    ? Number(process.env.NET_TARGET_PCT) / 100
    : DEFAULT_PAPER_POLICY.netTargetPct,
}

async function runPaperTrader(
  candlesBySymbol: Record<string, Candle[]>,
  newsBySymbol: Record<string, NewsArticle[]>,
  changePercentBySymbol: Map<string, number>,
  entries: [string, { name: string; isin?: string | null }][],
  provider: string,
  accessToken: string,
) {
  const secret = SCAN_SHARED_SECRET!
  const now = new Date()
  const today = istDate(now)
  const nowHHMM = istHHMM(now)

  let state = await loadPaper<PaperDayState>('state', secret)
  if (state && state.date !== today) {
    // The previous day was never reported (report job missed). Archive it
    // so history is not lost; open positions there are marked NO_DATA by
    // the report script's fallback, so here we only keep what exists.
    const history = (await loadPaper<DayRecord[]>('history', secret)) ?? []
    if (!history.some((d) => d.date === state!.date)) {
      history.push({
        date: state.date,
        ticks: state.ticks,
        firstTickAt: state.firstTickAt,
        lastTickAt: state.lastTickAt,
        macroLevel: state.macro?.level ?? null,
        summaries: [],
        books: state.books,
        reported: false,
      })
      await savePaper('history', history, secret)
    }
    state = null
  }
  if (!state) state = newDayState(today, PAPER_CAPITALS)
  for (const capital of PAPER_CAPITALS) {
    if (!state.books[String(capital)]) state.books[String(capital)] = newBook(capital)
  }

  if (!state.macro || state.ticks % 12 === 0) {
    const headlines = await fetchMacroHeadlines(now.getTime())
    state.macro = assessMacro(headlines)
  }

  // Key ratios barely move intraday: fetch once per day (first scan),
  // reuse for every later tick.
  if (!state.ratios) {
    state.ratios = {}
    if (provider === 'upstox') {
      for (const [symbol, info] of entries) {
        if (!info.isin) continue
        try {
          state.ratios[symbol] = await fetchKeyRatios(info.isin, accessToken)
        } catch (err) {
          console.warn(`Key ratios unavailable for ${symbol}: ${err instanceof Error ? err.message : err}`)
        }
      }
    }
  }

  const candidates: Candidate[] = []
  const skipped: string[] = []
  for (const [symbol, info] of entries) {
    const candles = candlesBySymbol[symbol]
    if (!candles) continue
    const { candidate, reason } = buildCandidate(
      symbol,
      info.name,
      candles,
      nowHHMM,
      newsBySymbol[symbol],
      now.getTime(),
      state.ratios[symbol],
    )
    if (candidate) candidates.push(candidate)
    else if (reason?.startsWith('negative news') || reason?.startsWith('weak fundamentals'))
      skipped.push(`${symbol}: ${reason}`)
  }

  const standAside = standAsideReason(state.macro, [...changePercentBySymbol.values()])

  const notes: string[] = [...skipped]
  if (standAside) notes.push(`Standing aside on new entries: ${standAside}`)
  for (const book of Object.values(state.books)) {
    tickBook(book, { nowHHMM, nowMs: now.getTime(), candlesBySymbol, candidates, standAside }, paperPolicy, notes)
  }

  state.netTargetPct = paperPolicy.netTargetPct
  state.ticks += 1
  state.firstTickAt ??= now.toISOString()
  state.lastTickAt = now.toISOString()
  // Keep each distinct note once, newest first, bounded.
  state.notes = [...new Set([...notes, ...state.notes])].slice(0, 60)
  await savePaper('state', state, secret)
  const open = Object.values(state.books).reduce((n, b) => n + b.open.length, 0)
  const closed = Object.values(state.books).reduce((n, b) => n + b.closed.length, 0)
  console.log(
    `Paper trader: ${candidates.length} candidates, ${open} open, ${closed} closed across ${PAPER_CAPITALS.length} books.`,
  )
}

async function main() {
  const { provider, accessToken } = await getToken()
  if (!provider || !accessToken) {
    console.log('No session token stored today — skipping this run. Connect via the app to enable scanning.')
    process.exit(0)
  }

  console.log(`Scanning Nifty 50 via ${provider}...`)
  const picks: ScreenerPick[] = []
  const candlesBySymbol: Record<string, Candle[]> = {}
  const entries = Object.entries(nifty50Keys)
  const instrumentKeyToSymbol = new Map(
    entries.filter(([, info]) => info.upstoxInstrumentKey).map(([symbol, info]) => [info.upstoxInstrumentKey!, symbol]),
  )
  // Real corporate actions (Upstox only — Groww has no equivalent
  // endpoint) for every symbol scanned, not just the published top 10, so
  // a held position outside the top 10 still gets real data instead of
  // "not available" whenever it honestly can.
  const corporateActionsBySymbol: Record<string, CorporateAction[]> = {}

  // Real day-over-day change %, fetched once up front so it's available
  // while building each pick below, rather than overlaid client-side —
  // candles alone don't carry yesterday's close.
  const changePercentBySymbol = new Map<string, number>()
  if (provider === 'upstox') {
    try {
      const quotes = await fetchQuotesBatch([...instrumentKeyToSymbol.keys()], accessToken)
      for (const symbol of instrumentKeyToSymbol.values()) {
        // Confirmed against a real response: Upstox's v2 quote endpoint
        // keys/labels each entry by trading symbol (e.g. "NSE_EQ:WIPRO"),
        // not by the ISIN-based instrument key sent in the request — so
        // matching must go through `quote.symbol`, not the request key.
        const match = quotes.find((quote) => quote.symbol === symbol)
        if (match && typeof match.close === 'number' && match.close > 0) {
          changePercentBySymbol.set(symbol, ((match.lastPrice - match.close) / match.close) * 100)
        }
      }
    } catch (err) {
      console.warn(
        `Quotes batch failed (day change % will be unavailable): ${err instanceof Error ? err.message : err}`,
      )
    }
  }

  for (const [symbol, info] of entries) {
    try {
      const upstoxKey = info.upstoxInstrumentKey
      const growwSymbol = info.growwSymbol
      let candles: Candle[] | null = null
      if (provider === 'upstox' && upstoxKey) {
        candles = await fetchUpstoxCandles(upstoxKey, accessToken)
      } else if (provider === 'groww' && growwSymbol) {
        candles = await fetchGrowwCandlesDirect(growwSymbol, accessToken)
      }
      if (!candles) continue
      candlesBySymbol[symbol] = candles

      const score = computeTechnicalScore(candles)
      if (!score) continue
      const atr = computeATR(candles, 14)

      picks.push({
        symbol,
        name: info.name,
        lastClose: score.lastClose,
        technicalScore: Math.round(score.total * 10) / 10,
        technicalScoreMax: score.maxTotal,
        rsi: Math.round(score.rsi * 10) / 10,
        volumeZScore: Math.round(score.volumeZScore * 100) / 100,
        lean: leanFor(score.total),
        trendVwap: Math.round(score.trendVwap * 10) / 10,
        momentum: Math.round(score.momentum * 10) / 10,
        volume: Math.round(score.volume * 10) / 10,
        emaFast: Math.round(score.emaFast * 100) / 100,
        emaSlow: Math.round(score.emaSlow * 100) / 100,
        vwap: Math.round(score.vwap * 100) / 100,
        atr: atr !== null ? Math.round(atr * 100) / 100 : null,
        changePercent: changePercentBySymbol.has(symbol)
          ? Math.round(changePercentBySymbol.get(symbol)! * 100) / 100
          : null,
      })

      if (provider === 'upstox' && info.isin) {
        try {
          corporateActionsBySymbol[symbol] = await fetchCorporateActions(info.isin, accessToken)
        } catch (err) {
          console.warn(`Corporate actions unavailable for ${symbol}: ${err instanceof Error ? err.message : err}`)
        }
      }
    } catch (err) {
      console.warn(`Skipping ${symbol}: ${err instanceof Error ? err.message : err}`)
    }
  }

  picks.sort((a, b) => b.technicalScore - a.technicalScore)
  const top10 = picks.slice(0, 10)

  // Real per-stock news (Upstox only), batched at up to 30 instrument
  // keys per call, then re-keyed from instrument key back to symbol.
  const newsBySymbol: Record<string, NewsArticle[]> = {}
  if (provider === 'upstox') {
    const allKeys = [...instrumentKeyToSymbol.keys()]
    const chunkSize = 30
    for (let i = 0; i < allKeys.length; i += chunkSize) {
      const chunk = allKeys.slice(i, i + chunkSize)
      try {
        const byInstrumentKey = await fetchNewsBatch(chunk, accessToken)
        for (const [instrumentKey, articles] of Object.entries(byInstrumentKey)) {
          const symbol = instrumentKeyToSymbol.get(instrumentKey)
          if (symbol) newsBySymbol[symbol] = articles
        }
      } catch (err) {
        console.warn(`News batch failed: ${err instanceof Error ? err.message : err}`)
      }
    }
  }

  try {
    await runPaperTrader(candlesBySymbol, newsBySymbol, changePercentBySymbol, entries, provider, accessToken)
  } catch (err) {
    // Never let a ledger problem stop the screener from publishing.
    console.error(`Paper trader failed: ${err instanceof Error ? err.message : err}`)
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    provider,
    universeSize: entries.length,
    scannedCount: picks.length,
    picks: top10,
    corporateActionsBySymbol,
    newsBySymbol,
  }

  const publishResponse = await proxyFetch(`${PROXY_URL}/internal/screener`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SCAN_SHARED_SECRET}` },
    body: JSON.stringify(payload),
  })
  if (!publishResponse.ok) throw new Error(`Failed to publish results: HTTP ${publishResponse.status}`)

  console.log(`Published top ${top10.length} of ${picks.length} scanned (of ${entries.length} total).`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
