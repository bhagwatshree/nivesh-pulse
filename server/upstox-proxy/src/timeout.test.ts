import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from './index'

// A hung upstream must become a clean 504 (not a hung request or a Worker crash).

function hangingFetch() {
  return vi.fn((_input: unknown, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal
      if (signal?.aborted) return reject(signal.reason)
      signal?.addEventListener('abort', () => reject(signal.reason))
    })
  })
}

const env = {
  UPSTOX_CLIENT_ID: 'id',
  UPSTOX_CLIENT_SECRET: 'not-a-real-secret',
  ALLOWED_ORIGINS: 'https://app.test',
} as unknown as Env

describe('proxy upstream timeouts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    ['upstox quotes', '/api/quotes?instrument_key=NSE_EQ|X', 8000],
    ['upstox candles', '/api/candles?instrument_key=NSE_EQ|X', 8000],
    ['groww quote', '/groww/quote?trading_symbol=X', 8000],
    ['groww candles', '/groww/candles?groww_symbol=X&start_time=a&end_time=b', 8000],
  ])('%s: a never-answering upstream yields 504 upstream_timeout within the limit', async (_name, path, limit) => {
    vi.stubGlobal('fetch', hangingFetch())
    const request = new Request(`https://proxy.test${path}`, {
      headers: { Authorization: 'Bearer abc', Origin: 'https://app.test' },
    })
    const p = worker.fetch(request, env)
    await vi.advanceTimersByTimeAsync(limit)
    const res = await p
    expect(res.status).toBe(504)
    expect(await res.json()).toEqual({ error: 'upstream_timeout' })
  })

  it('token exchange: hung Upstox yields 504 within 10 s and the secret is never logged', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const request = new Request('https://proxy.test/auth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://app.test' },
      body: JSON.stringify({ code: 'c', redirect_uri: 'https://app.test/cb' }),
    })
    const p = worker.fetch(request, env)
    await vi.advanceTimersByTimeAsync(10000)
    const res = await p
    expect(res.status).toBe(504)
    const logged = JSON.stringify((console.warn as unknown as { mock: { calls: unknown[] } }).mock.calls)
    expect(logged).not.toContain('not-a-real-secret')
  })
})
