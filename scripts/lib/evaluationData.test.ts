import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NEWS_BATCH_LIMIT, fetchIntradayCandles, fetchNews, fetchNewsBatch, fetchUpstoxToken } from './evaluationData'
import { UpstreamShapeError } from '../../src/lib/validate'
import { UpstoxResponseShapeError } from '../../src/data/upstox/mappers'
import normal from '../fixtures/evaluation/candles-normal.json'
import empty from '../fixtures/evaluation/candles-empty.json'
import news from '../fixtures/evaluation/news.json'

const TOKEN = 'TOKEN-MUST-NOT-LEAK'
const KEY = 'NSE_EQ|INE467B01029'

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn(async (input: unknown, init?: RequestInit) => handler(String(input), init))
  vi.stubGlobal('fetch', fn)
  return fn
}

let warn: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fetchIntradayCandles', () => {
  it('asks for the 5-minute intraday series of the instrument with the bearer token and returns ordered bars', async () => {
    const fn = stubFetch(() => Response.json(normal))
    const candles = await fetchIntradayCandles(KEY, TOKEN)
    expect(String(fn.mock.calls[0][0])).toBe(
      `https://api.upstox.com/v3/historical-candle/intraday/${encodeURIComponent(KEY)}/minutes/5`,
    )
    expect((fn.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`)
    expect(candles).toHaveLength(75)
    expect(candles[0]).toMatchObject({ time: '09:15', open: 3000 })
    expect(candles.at(-1)).toMatchObject({ time: '15:25', close: 3060 })
  })

  it('returns an empty list for a holiday (no candles)', async () => {
    stubFetch(() => Response.json(empty))
    expect(await fetchIntradayCandles(KEY, TOKEN)).toEqual([])
  })

  it('fails with the status only on a non-OK answer, never the body or the token', async () => {
    stubFetch(() => new Response(`denied for ${TOKEN}`, { status: 401 }))
    let message = ''
    try {
      await fetchIntradayCandles(KEY, TOKEN)
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('HTTP 401')
    expect(message).not.toContain(TOKEN)
  })

  it('rejects a wrong shape as a shape error (the caller records "data unavailable")', async () => {
    stubFetch(() => Response.json({ status: 'success', data: { candles: [['2026-12-02T09:15:00+05:30', 'x']] } }))
    await expect(fetchIntradayCandles(KEY, TOKEN)).rejects.toBeInstanceOf(UpstoxResponseShapeError)
  })

  it('gives up within 8 seconds on an upstream that never answers', async () => {
    vi.useFakeTimers()
    stubFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        }),
    )
    const pending = fetchIntradayCandles(KEY, TOKEN).catch((e: unknown) => e as Error)
    await vi.advanceTimersByTimeAsync(8000)
    expect(((await pending) as Error).name).toBe('TimeoutError')
  })
})

describe('fetchNewsBatch', () => {
  it('requests by instrument key and maps each article, tolerating extra fields', async () => {
    const fn = stubFetch(() => Response.json(news))
    const result = await fetchNewsBatch([KEY, 'NSE_EQ|INE009A01021'], TOKEN)
    const url = new URL(String(fn.mock.calls[0][0]))
    expect(url.pathname).toBe('/v2/news')
    expect(url.searchParams.get('category')).toBe('instrument_keys')
    expect(url.searchParams.get('instrument_keys')).toBe(`${KEY},NSE_EQ|INE009A01021`)
    expect(result[KEY][0]).toMatchObject({ heading: 'TCS faces SEBI probe over disclosures' })
    expect(result[KEY][0].publishedAtMs).toBeGreaterThan(0)
    expect(result['NSE_EQ|INE009A01021'][0].articleLink).toBe('https://example.test/b')
  })

  it('treats a response with no data as no headlines', async () => {
    stubFetch(() => Response.json({ status: 'success' }))
    expect(await fetchNewsBatch([KEY], TOKEN)).toEqual({})
  })

  it('refuses more keys than one call allows', async () => {
    const keys = Array.from({ length: NEWS_BATCH_LIMIT + 1 }, (_, i) => `NSE_EQ|K${i}`)
    await expect(fetchNewsBatch(keys, TOKEN)).rejects.toThrow('at most')
  })

  it('rejects a wrong shape and logs paths only', async () => {
    stubFetch(() => Response.json({ status: 'success', data: { [KEY]: [{ heading: 5 }] } }))
    await expect(fetchNewsBatch([KEY], TOKEN)).rejects.toBeInstanceOf(UpstreamShapeError)
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN)
  })

  it('fails with the status only on a non-OK answer', async () => {
    stubFetch(() => new Response('nope', { status: 429 }))
    await expect(fetchNewsBatch([KEY], TOKEN)).rejects.toThrow('HTTP 429')
  })
})

describe('fetchNews (chunked)', () => {
  it('splits a long key list into calls of at most the batch limit and merges the answers', async () => {
    const keys = Array.from({ length: NEWS_BATCH_LIMIT + 5 }, (_, i) => `NSE_EQ|K${i}`)
    const fn = stubFetch((url) => {
      const asked = new URL(url).searchParams.get('instrument_keys')!.split(',')
      return Response.json({
        status: 'success',
        data: Object.fromEntries(
          asked.map((k) => [
            k,
            [{ heading: `h-${k}`, summary: 's', article_link: 'https://example.test', published_time: 1 }],
          ]),
        ),
      })
    })
    const result = await fetchNews(keys, TOKEN)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(Object.keys(result)).toHaveLength(keys.length)
  })

  it('makes no call for an empty list', async () => {
    const fn = stubFetch(() => Response.json({}))
    expect(await fetchNews([], TOKEN)).toEqual({})
    expect(fn).not.toHaveBeenCalled()
  })
})

describe('fetchUpstoxToken', () => {
  const SECRET = 'shared-secret-for-tests'

  it('returns the stored Upstox token', async () => {
    const fn = stubFetch(() => Response.json({ provider: 'upstox', accessToken: TOKEN, obtainedAt: 1 }))
    expect(await fetchUpstoxToken(SECRET)).toEqual({ accessToken: TOKEN, obtainedAt: 1 })
    expect(String(fn.mock.calls[0][0])).toContain('/internal/token')
    expect((fn.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRET}`)
  })

  it('returns null when there is no token, or when only a Groww token is stored (the evaluation reads Upstox only)', async () => {
    stubFetch(() => Response.json({ provider: null, accessToken: null }))
    expect(await fetchUpstoxToken(SECRET)).toBeNull()
    stubFetch(() => Response.json({ provider: 'groww', accessToken: TOKEN }))
    expect(await fetchUpstoxToken(SECRET)).toBeNull()
  })

  it('fails on a non-OK answer and on a wrong shape', async () => {
    stubFetch(() => new Response('x', { status: 500 }))
    await expect(fetchUpstoxToken(SECRET)).rejects.toThrow('HTTP 500')
    stubFetch(() => Response.json({ provider: 'upstox' }))
    await expect(fetchUpstoxToken(SECRET)).rejects.toBeInstanceOf(UpstreamShapeError)
  })
})
