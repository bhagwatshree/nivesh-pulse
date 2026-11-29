import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handlePortfolioResearch, type Env } from './index'

const SECRET = 'scan-secret'
const ISIN = 'INE002A01018'

function makeKv(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial))
  return {
    store,
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    put: vi.fn(async (key: string, value: string) => void store.set(key, value)),
  }
}

function makeEnv(kv: ReturnType<typeof makeKv>): Env {
  return { SCAN_SHARED_SECRET: SECRET, ALLOWED_ORIGINS: 'http://x', NIVESH_KV: kv } as unknown as Env
}

function req(body: unknown, auth: string | null = `Bearer ${SECRET}`, raw?: string): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (auth) headers.Authorization = auth
  return new Request('https://w/api/portfolio-research', {
    method: 'POST',
    headers,
    body: raw ?? JSON.stringify(body),
  })
}

const token = JSON.stringify({ accessToken: 'tok-123', obtainedAt: 1 })
const ok = () => new Response(JSON.stringify({ data: 1 }), { status: 200 })

describe('handlePortfolioResearch', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  beforeEach(() => {
    fetchMock = vi.fn(async () => ok())
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('rejects missing or wrong bearer', async () => {
    const env = makeEnv(makeKv({ 'token:upstox': token }))
    expect((await handlePortfolioResearch(req({ isins: [ISIN] }, null), env, {})).status).toBe(401)
    expect((await handlePortfolioResearch(req({ isins: [ISIN] }, 'Bearer nope'), env, {})).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns research for a valid request and caches it', async () => {
    const kv = makeKv({ 'token:upstox': token })
    const res = await handlePortfolioResearch(req({ isins: [ISIN] }), makeEnv(kv), {})
    expect(res.status).toBe(200)
    const body = (await res.json()) as { research: Record<string, { errors: number }>; news: unknown }
    expect(body.research[ISIN].errors).toBe(0)
    expect(body.news).toEqual({ data: 1 })
    expect(kv.store.has(`research:${ISIN}`)).toBe(true)
  })

  it('serves from cache without calling Upstox fundamentals', async () => {
    const kv = makeKv({
      'token:upstox': token,
      [`research:${ISIN}`]: JSON.stringify({ ratios: 'cached', errors: 0 }),
    })
    const res = await handlePortfolioResearch(req({ isins: [ISIN] }), makeEnv(kv), {})
    const body = (await res.json()) as { research: Record<string, { ratios: string }> }
    expect(body.research[ISIN].ratios).toBe('cached')
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/fundamentals/'))).toBe(false)
  })

  it('returns 401 when no Upstox session is stored', async () => {
    const res = await handlePortfolioResearch(req({ isins: [ISIN] }), makeEnv(makeKv()), {})
    expect(res.status).toBe(401)
    expect(((await res.json()) as { error: string }).error).toBe('upstox_session_required')
  })

  it('returns 500 for a corrupt stored token', async () => {
    const res = await handlePortfolioResearch(req({ isins: [ISIN] }), makeEnv(makeKv({ 'token:upstox': '{bad' })), {})
    expect(res.status).toBe(500)
  })

  it.each([
    ['invalid json', undefined, '{nope'],
    ['null body', null, undefined],
    ['string isins', { isins: ISIN }, undefined],
    ['no valid isins', { isins: ['bad', 5] }, undefined],
  ])('returns 400 for bad input: %s', async (_name, body, raw) => {
    const env = makeEnv(makeKv({ 'token:upstox': token }))
    const res = await handlePortfolioResearch(req(body, `Bearer ${SECRET}`, raw), env, {})
    expect(res.status).toBe(400)
  })

  it('does not cache and logs without the token on partial failure', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes('/profile') ? new Response('{}', { status: 500 }) : ok(),
    )
    const kv = makeKv({ 'token:upstox': token })
    const res = await handlePortfolioResearch(req({ isins: [ISIN] }), makeEnv(kv), {})
    const body = (await res.json()) as { research: Record<string, { errors: number; profile: unknown }> }
    expect(body.research[ISIN].errors).toBe(1)
    expect(body.research[ISIN].profile).toBeNull()
    expect(kv.store.has(`research:${ISIN}`)).toBe(false)
    const logged = (console.error as ReturnType<typeof vi.fn>).mock.calls.map((c) => c.join(' ')).join('\n')
    expect(logged).toContain(ISIN)
    expect(logged).toContain('status=500')
    expect(logged).not.toContain('tok-123')
  })

  it('rate limits after the window quota is used', async () => {
    const env = makeEnv(makeKv({ 'token:upstox': token }))
    let last = 200
    for (let i = 0; i < 11; i++) last = (await handlePortfolioResearch(req({ isins: [ISIN] }), env, {})).status
    expect(last).toBe(429)
  })
})
