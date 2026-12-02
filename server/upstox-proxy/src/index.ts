// Thin, stateless proxy in front of Upstox's and Groww's REST APIs.
// (Named upstox-proxy from when it only did one — the Groww routes were
// added later as a same-shape passthrough; a rename is cosmetic cleanup,
// not urgent.)
//
// For Upstox: exists because the OAuth authorization-code exchange
// requires UPSTOX_CLIENT_SECRET, which must never reach the browser. The
// candle/quote routes don't need the secret — they just forward the
// caller's own bearer token to Upstox and relay the response, which also
// sidesteps whatever CORS policy Upstox's API applies to direct browser
// calls (unverified either way, and irrelevant once this proxy is in the
// path).
//
// For Groww: no secret is involved at all in this pathway — the caller
// pastes a token they generated themselves from Groww's dashboard. This
// proxy exists purely because Groww's API doesn't send
// Access-Control-Allow-Origin headers (confirmed by direct request — see
// commit history), so a browser can't call it directly regardless of the
// token being valid.
//
// The candle/quote/token-exchange routes above hold no state — each sees
// only a single request/response. The /internal/* and /screener/* routes
// below are the one exception: they persist the day's session token and
// the latest Nifty 50 screener results in KV, purely so a GitHub Actions
// cron job (which has no browser session) can read a token and publish
// results without the client secret or any user credential ever leaving
// this Worker. See server/upstox-proxy/README.md.

import { TimeoutError, limitedFetch } from '../../../src/lib/http'
import { handleEvaluationInternal, handleEvaluationReport } from './evaluation'
import { PAPER_SCHEMAS } from '../../../src/lib/paperSchemas'
import { isAuthorizedBearer } from './auth'
import { runScheduled } from './scheduler'
import { UpstreamShapeError, parseBody, parseUpstream, readStored, type IssueSummary } from '../../../src/lib/validate'
import {
  AuthExchangeBody,
  PortfolioResearchBody,
  RegisterTokenBody,
  ResearchCacheSchema,
  ScreenerPublishBody,
  StoredScreenerSchema,
  StoredTokenSchema,
  UpstoxTokenResponse,
} from './schemas'

export interface Env {
  UPSTOX_CLIENT_ID: string
  UPSTOX_CLIENT_SECRET: string
  ALLOWED_ORIGINS: string
  SCAN_SHARED_SECRET: string
  /** GitHub token (Actions: read and write on this repo) used only to start workflows on time. */
  GITHUB_DISPATCH_TOKEN?: string
  NIVESH_KV: KVNamespace
}

const UPSTOX_API = 'https://api.upstox.com'
const GROWW_API = 'https://api.groww.in'

// Every outbound call has a hard limit (spec 002, contracts/outbound-call-policy.md).
const upstoxFetch = limitedFetch('upstox', 8000)
const upstoxTokenFetch = limitedFetch('upstox', 10000)
const growwFetch = limitedFetch('groww', 8000)

function corsHeaders(origin: string | null, env: Env): HeadersInit {
  const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  const allowOrigin = origin && allowed.includes(origin) ? origin : allowed[0]
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  }
}

function json(body: unknown, status: number, extraHeaders: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  })
}

/** 400 naming the offending fields only — never echoes values (they can be tokens). */
function invalidRequest(issues: IssueSummary[], cors: HeadersInit): Response {
  return json({ error: 'invalid_request', issues }, 400, cors)
}

async function handleExchange(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return json({ error: 'invalid_json' }, 400, cors)
  }
  const parsedBody = parseBody(AuthExchangeBody, raw)
  if (!parsedBody.ok) return invalidRequest(parsedBody.issues, cors)
  const body = parsedBody.data

  const form = new URLSearchParams({
    code: body.code,
    client_id: env.UPSTOX_CLIENT_ID,
    client_secret: env.UPSTOX_CLIENT_SECRET,
    redirect_uri: body.redirect_uri,
    grant_type: 'authorization_code',
  })

  const upstream = await upstoxTokenFetch(`${UPSTOX_API}/v2/login/authorization/token`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  })

  const data: unknown = await upstream.json().catch(() => null)
  // Not logged anywhere (a prior version did — never log this response
  // body; it includes the live access_token. See git history if a
  // status-only diagnostic is ever needed again). It IS persisted to KV,
  // deliberately — that's what lets the screener's scheduled scan run
  // later today using this same session, without ever handling the
  // client secret or asking for credentials of its own.
  if (upstream.ok) {
    let token: { access_token: string }
    try {
      token = parseUpstream(UpstoxTokenResponse, data, 'upstream.upstox.token')
    } catch (error) {
      if (error instanceof UpstreamShapeError) return json({ error: 'upstream_invalid_response' }, 502, cors)
      throw error
    }
    await env.NIVESH_KV.put(
      'token:upstox',
      JSON.stringify({ accessToken: token.access_token, obtainedAt: Date.now() }),
      { expirationTtl: 60 * 60 * 20 }, // ~20h — comfortably covers same-day reuse; Upstox's own token expires sooner anyway
    )
    return json(data, upstream.status, cors)
  }
  // Error bodies are relayed as-is; a non-JSON error body becomes a clean 502.
  if (data === null) return json({ error: 'upstream_invalid_response' }, 502, cors)
  return json(data, upstream.status, cors)
}

async function handleGrowwRegisterToken(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return json({ error: 'invalid_json' }, 400, cors)
  }
  const parsedBody = parseBody(RegisterTokenBody, raw)
  if (!parsedBody.ok) return invalidRequest(parsedBody.issues, cors)
  const body = parsedBody.data

  // Stored purely so the screener's scan can reuse it later today, same
  // as the Upstox token above — nothing here is a secret this Worker
  // didn't already have (the user generated and pasted this themselves).
  await env.NIVESH_KV.put('token:groww', JSON.stringify({ accessToken: body.token, obtainedAt: Date.now() }), {
    expirationTtl: 60 * 60 * 20,
  })
  return json({ status: 'ok' }, 200, cors)
}

function isAuthorizedForInternal(request: Request, env: Env): boolean {
  return isAuthorizedBearer(request.headers.get('Authorization'), env.SCAN_SHARED_SECRET)
}

async function handleInternalToken(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  if (!isAuthorizedForInternal(request, env)) return json({ error: 'unauthorized' }, 401, cors)

  // A stored value that fails validation is treated as absent (logged without content).
  const upstoxToken = readStored(StoredTokenSchema, await env.NIVESH_KV.get('token:upstox'), 'token:')
  if (upstoxToken) {
    return json(
      { provider: 'upstox', accessToken: upstoxToken.accessToken, obtainedAt: upstoxToken.obtainedAt },
      200,
      cors,
    )
  }
  const growwToken = readStored(StoredTokenSchema, await env.NIVESH_KV.get('token:groww'), 'token:')
  if (growwToken) {
    return json(
      { provider: 'groww', accessToken: growwToken.accessToken, obtainedAt: growwToken.obtainedAt },
      200,
      cors,
    )
  }
  return json({ provider: null, accessToken: null }, 200, cors)
}

async function handleInternalPublishScreener(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  if (!isAuthorizedForInternal(request, env)) return json({ error: 'unauthorized' }, 401, cors)

  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return json({ error: 'invalid_json' }, 400, cors)
  }
  const parsedBody = parseBody(ScreenerPublishBody, raw)
  if (!parsedBody.ok) return invalidRequest(parsedBody.issues, cors)
  await env.NIVESH_KV.put('screener:latest', JSON.stringify(parsedBody.data))
  return json({ status: 'ok' }, 200, cors)
}

// Paper-trading ledger: today's state and the multi-month day history,
// stored as opaque JSON. Only the two named keys are allowed.
const PAPER_KEYS = new Set(['state', 'history'])

async function handleInternalPaper(request: Request, url: URL, env: Env, cors: HeadersInit): Promise<Response> {
  if (!isAuthorizedForInternal(request, env)) return json({ error: 'unauthorized' }, 401, cors)
  const name = url.pathname.slice('/internal/paper/'.length)
  if (!PAPER_KEYS.has(name)) return json({ error: 'unknown_key' }, 404, cors)
  const key = 'paper:' + name
  if (request.method === 'GET') {
    const raw = await env.NIVESH_KV.get(key)
    return new Response(raw ?? 'null', { status: 200, headers: { 'Content-Type': 'application/json', ...cors } })
  }
  if (request.method === 'POST') {
    const text = await request.text()
    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(text)
    } catch {
      return json({ error: 'invalid_json' }, 400, cors)
    }
    // Loose schema: rejects garbage, never a legitimate ledger (see paperSchemas.ts).
    // Reads stay raw pass-through; the script validates what it loads.
    const parsedBody = parseBody<unknown>(PAPER_SCHEMAS[name as 'state' | 'history'], parsedJson)
    if (!parsedBody.ok) return invalidRequest(parsedBody.issues, cors)
    await env.NIVESH_KV.put(key, text)
    return json({ status: 'ok' }, 200, cors)
  }
  return json({ error: 'method_not_allowed' }, 405, cors)
}

// Public, read-only view of the mock-trading ledger for the app's Track
// record screen. Paper trades only - no tokens or account data in it.
async function handlePaperReport(env: Env, cors: HeadersInit): Promise<Response> {
  const [state, history] = await Promise.all([env.NIVESH_KV.get('paper:state'), env.NIVESH_KV.get('paper:history')])
  return new Response('{"state":' + (state ?? 'null') + ',"history":' + (history ?? '[]') + '}', {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...cors },
  })
}

async function handleScreenerLatest(env: Env, cors: HeadersInit): Promise<Response> {
  const latest = readStored(StoredScreenerSchema, await env.NIVESH_KV.get('screener:latest'), 'screener:')
  if (!latest) return json({ generatedAt: null, picks: [] }, 200, cors)
  return json(latest, 200, cors)
}

const RESEARCH_RATE_LIMIT = 10
const RESEARCH_RATE_WINDOW_SECONDS = 60

async function fetchUpstoxJson(url: string, accessToken: string, isin: string, source: string): Promise<unknown> {
  let response: Response
  try {
    response = await upstoxFetch(url, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    })
  } catch (error) {
    console.error(`upstox research failure isin=${isin} source=${source} status=network`)
    throw error
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    console.error(`upstox research failure isin=${isin} source=${source} status=${response.status}`)
    throw new Error(`Upstox HTTP ${response.status}`)
  }
  return body
}

/** Approximate fixed-window limiter in KV (not atomic; adequate to blunt abuse). */
async function overResearchRateLimit(env: Env): Promise<boolean> {
  const window = Math.floor(Date.now() / (RESEARCH_RATE_WINDOW_SECONDS * 1000))
  const key = `ratelimit:research:${window}`
  const count = Number((await env.NIVESH_KV.get(key)) ?? '0') || 0
  if (count >= RESEARCH_RATE_LIMIT) return true
  await env.NIVESH_KV.put(key, String(count + 1), { expirationTtl: RESEARCH_RATE_WINDOW_SECONDS * 2 })
  return false
}

/** Uses the stored daily session for public company research without exposing the token. */
export async function handlePortfolioResearch(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  if (!isAuthorizedForInternal(request, env)) return json({ error: 'unauthorized' }, 401, cors)
  if (await overResearchRateLimit(env)) return json({ error: 'rate_limited' }, 429, cors)

  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return json({ error: 'invalid_json' }, 400, cors)
  }
  const parsedBody = parseBody(PortfolioResearchBody, raw)
  // Error code kept for existing callers.
  if (!parsedBody.ok) return json({ error: 'isins_must_be_array' }, 400, cors)
  const body = parsedBody.data
  const isins = [...new Set(body.isins.filter((isin): isin is string => typeof isin === 'string'))]
    .filter((isin) => /^IN[A-Z0-9]{10}$/.test(isin))
    .slice(0, 30)
  if (!isins.length) return json({ error: 'missing_valid_isins' }, 400, cors)

  const tokenRaw = await env.NIVESH_KV.get('token:upstox')
  if (!tokenRaw) {
    return json(
      { error: 'upstox_session_required', message: 'Connect Upstox in InvestMentApp for today, then retry.' },
      401,
      cors,
    )
  }
  const storedToken = readStored(StoredTokenSchema, tokenRaw, 'token:')
  if (!storedToken) return json({ error: 'stored_token_invalid' }, 500, cors)
  const accessToken = storedToken.accessToken
  const research: Record<string, unknown> = {}

  await Promise.all(
    isins.map(async (isin) => {
      const cacheKey = `research:${isin}`
      const cached = await env.NIVESH_KV.get(cacheKey)
      const cachedResult = readStored(ResearchCacheSchema, cached, 'research:')
      if (cachedResult) {
        research[isin] = cachedResult
        return
      }
      const base = `${UPSTOX_API}/v2/fundamentals/${encodeURIComponent(isin)}`
      const [ratios, balanceSheet, profile] = await Promise.allSettled([
        fetchUpstoxJson(`${base}/key-ratios`, accessToken, isin, 'key-ratios'),
        fetchUpstoxJson(`${base}/balance-sheet?type=consolidated&fs=true`, accessToken, isin, 'balance-sheet'),
        fetchUpstoxJson(`${base}/profile`, accessToken, isin, 'profile'),
      ])
      const errors = [ratios, balanceSheet, profile].filter((entry) => entry.status === 'rejected').length
      const result = {
        ratios: ratios.status === 'fulfilled' ? ratios.value : null,
        balanceSheet: balanceSheet.status === 'fulfilled' ? balanceSheet.value : null,
        profile: profile.status === 'fulfilled' ? profile.value : null,
        errors,
      }
      research[isin] = result
      if (errors === 0) {
        await env.NIVESH_KV.put(cacheKey, JSON.stringify(result), { expirationTtl: 60 * 60 * 6 })
      }
    }),
  )

  let news: unknown = null
  try {
    const instrumentKeys = isins.map((isin) => `NSE_EQ|${isin}`).join(',')
    const params = new URLSearchParams({
      category: 'instrument_keys',
      instrument_keys: instrumentKeys,
      page_size: '100',
    })
    news = await fetchUpstoxJson(`${UPSTOX_API}/v2/news?${params.toString()}`, accessToken, isins.join(','), 'news')
  } catch {
    // Already logged; fundamentals remain useful if news is unavailable.
  }
  return json({ generatedAt: new Date().toISOString(), research, news }, 200, cors)
}

async function handleCandles(request: Request, url: URL, cors: HeadersInit): Promise<Response> {
  const auth = request.headers.get('Authorization')
  if (!auth) return json({ error: 'missing_authorization_header' }, 401, cors)

  const instrumentKey = url.searchParams.get('instrument_key')
  const unit = url.searchParams.get('unit') ?? 'minutes'
  const interval = url.searchParams.get('interval') ?? '5'
  if (!instrumentKey) return json({ error: 'missing_instrument_key' }, 400, cors)

  const upstreamUrl =
    `${UPSTOX_API}/v3/historical-candle/intraday/` +
    `${encodeURIComponent(instrumentKey)}/${encodeURIComponent(unit)}/${encodeURIComponent(interval)}`

  const upstream = await upstoxFetch(upstreamUrl, {
    headers: { Authorization: auth, Accept: 'application/json' },
  })
  const data = await upstream.json()
  return json(data, upstream.status, cors)
}

async function handleQuotes(request: Request, url: URL, cors: HeadersInit): Promise<Response> {
  const auth = request.headers.get('Authorization')
  if (!auth) return json({ error: 'missing_authorization_header' }, 401, cors)

  const instrumentKey = url.searchParams.get('instrument_key')
  if (!instrumentKey) return json({ error: 'missing_instrument_key' }, 400, cors)

  const upstreamUrl = `${UPSTOX_API}/v2/market-quote/quotes?instrument_key=${encodeURIComponent(instrumentKey)}`
  const upstream = await upstoxFetch(upstreamUrl, {
    headers: { Authorization: auth, Accept: 'application/json' },
  })
  const data = await upstream.json()
  return json(data, upstream.status, cors)
}

async function handleGrowwQuote(request: Request, url: URL, cors: HeadersInit): Promise<Response> {
  const auth = request.headers.get('Authorization')
  if (!auth) return json({ error: 'missing_authorization_header' }, 401, cors)

  const exchange = url.searchParams.get('exchange') ?? 'NSE'
  const segment = url.searchParams.get('segment') ?? 'CASH'
  const tradingSymbol = url.searchParams.get('trading_symbol')
  if (!tradingSymbol) return json({ error: 'missing_trading_symbol' }, 400, cors)

  const upstreamUrl =
    `${GROWW_API}/v1/live-data/quote?exchange=${encodeURIComponent(exchange)}` +
    `&segment=${encodeURIComponent(segment)}&trading_symbol=${encodeURIComponent(tradingSymbol)}`

  const upstream = await growwFetch(upstreamUrl, {
    headers: { Authorization: auth, Accept: 'application/json', 'X-API-VERSION': '1.0' },
  })
  const data = await upstream.json()
  return json(data, upstream.status, cors)
}

async function handleGrowwCandles(request: Request, url: URL, cors: HeadersInit): Promise<Response> {
  const auth = request.headers.get('Authorization')
  if (!auth) return json({ error: 'missing_authorization_header' }, 401, cors)

  const exchange = url.searchParams.get('exchange') ?? 'NSE'
  const segment = url.searchParams.get('segment') ?? 'CASH'
  const growwSymbol = url.searchParams.get('groww_symbol')
  const startTime = url.searchParams.get('start_time')
  const endTime = url.searchParams.get('end_time')
  const candleInterval = url.searchParams.get('candle_interval') ?? '5minute'
  if (!growwSymbol || !startTime || !endTime) {
    return json({ error: 'missing_groww_symbol_or_time_range' }, 400, cors)
  }

  const params = new URLSearchParams({
    exchange,
    segment,
    groww_symbol: growwSymbol,
    start_time: startTime,
    end_time: endTime,
    candle_interval: candleInterval,
  })
  const upstream = await growwFetch(`${GROWW_API}/v1/historical/candles?${params.toString()}`, {
    headers: { Authorization: auth, Accept: 'application/json', 'X-API-VERSION': '1.0' },
  })
  const data = await upstream.json()
  return json(data, upstream.status, cors)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin')
    const cors = corsHeaders(origin, env)
    try {
      return await route(request, env, cors)
    } catch (error) {
      // A hung upstream becomes a clean, countable failure (not a Worker crash).
      if (error instanceof TimeoutError) return json({ error: 'upstream_timeout' }, 504, cors)
      throw error
    }
  },

  // Cloudflare cron trigger (wrangler.toml): starts the scheduled GitHub workflows on time.
  async scheduled(event: ScheduledController, env: Env): Promise<void> {
    await runScheduled(event.scheduledTime, env)
  },
}

async function route(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors })
  }

  const url = new URL(request.url)

  if (url.pathname === '/auth/exchange' && request.method === 'POST') {
    return handleExchange(request, env, cors)
  }
  if (url.pathname === '/api/candles' && request.method === 'GET') {
    return handleCandles(request, url, cors)
  }
  if (url.pathname === '/api/quotes' && request.method === 'GET') {
    return handleQuotes(request, url, cors)
  }
  if (url.pathname === '/groww/quote' && request.method === 'GET') {
    return handleGrowwQuote(request, url, cors)
  }
  if (url.pathname === '/groww/candles' && request.method === 'GET') {
    return handleGrowwCandles(request, url, cors)
  }
  if (url.pathname === '/groww/register-token' && request.method === 'POST') {
    return handleGrowwRegisterToken(request, env, cors)
  }
  if (url.pathname === '/internal/token' && request.method === 'GET') {
    return handleInternalToken(request, env, cors)
  }
  if (url.pathname === '/internal/screener' && request.method === 'POST') {
    return handleInternalPublishScreener(request, env, cors)
  }
  if (url.pathname.startsWith('/internal/evaluation/')) {
    return handleEvaluationInternal(request, url, env, cors)
  }
  if (url.pathname === '/evaluation/report' && request.method === 'GET') {
    return handleEvaluationReport(env, cors)
  }
  if (url.pathname.startsWith('/internal/paper/')) {
    return handleInternalPaper(request, url, env, cors)
  }
  if (url.pathname === '/paper/report' && request.method === 'GET') {
    return handlePaperReport(env, cors)
  }
  if (url.pathname === '/screener/latest' && request.method === 'GET') {
    return handleScreenerLatest(env, cors)
  }
  if (url.pathname === '/api/portfolio-research' && request.method === 'POST') {
    return handlePortfolioResearch(request, env, cors)
  }
  if (url.pathname === '/health') {
    return json({ status: 'ok' }, 200, cors)
  }

  // Upstox's order-update Postback URL and Notifier Webhook Endpoint both
  // require: no auth, a 2xx response, open to POST (some setups also
  // GET-probe the URL first to check reachability, so both are accepted
  // here). This app doesn't place real orders through Upstox yet — paper
  // fills stay simulated client-side — so there's nothing to act on the
  // payload for right now. This exists so app registration has a real,
  // working URL to point at instead of a placeholder.
  if (url.pathname === '/webhook/postback' || url.pathname === '/webhook/notifier') {
    if (request.method === 'POST' || request.method === 'GET') {
      return json({ status: 'ok' }, 200, cors)
    }
  }

  return json({ error: 'not_found' }, 404, cors)
}
