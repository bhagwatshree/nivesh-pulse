import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TimeoutError, fetchWithTimeout } from './http'

/** A fetch that never answers on its own but rejects when its signal aborts. */
function hangingFetch() {
  return vi.fn((_input: unknown, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal
      if (signal?.aborted) return reject(signal.reason ?? new Error('aborted'))
      signal?.addEventListener('abort', () => reject(signal.reason ?? new Error('aborted')))
    })
  })
}

describe('fetchWithTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('returns the response when the upstream answers in time', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('ok')),
    )
    const res = await fetchWithTimeout('https://x.test/a', undefined, { timeoutMs: 1000, target: 'test' })
    expect(await res.text()).toBe('ok')
  })

  it('rejects with TimeoutError within the limit when the upstream never replies', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const p = fetchWithTimeout('https://x.test/a', undefined, { timeoutMs: 8000, target: 'upstox' })
    const assertion = expect(p).rejects.toBeInstanceOf(TimeoutError)
    await vi.advanceTimersByTimeAsync(8000)
    await assertion
  })

  it('does not time out early', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    let settled = false
    const p = fetchWithTimeout('https://x.test/a', undefined, { timeoutMs: 8000, target: 'upstox' })
    p.catch(() => {}).finally(() => (settled = true))
    await vi.advanceTimersByTimeAsync(7999)
    expect(settled).toBe(false)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await vi.advanceTimersByTimeAsync(1)
    await p.catch(() => {})
    expect(settled).toBe(true)
  })

  it('aborts the in-flight call when the caller cancels, and that is not a TimeoutError', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const caller = new AbortController()
    const p = fetchWithTimeout('https://x.test/a', undefined, {
      timeoutMs: 8000,
      target: 'groww',
      signal: caller.signal,
    })
    const reason = new Error('user navigated away')
    const assertion = expect(p).rejects.toBe(reason)
    caller.abort(reason)
    await assertion
    expect(warn).not.toHaveBeenCalled()
  })

  it('rejects immediately when the caller signal is already aborted', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const caller = new AbortController()
    caller.abort(new Error('already'))
    await expect(
      fetchWithTimeout('https://x.test/a', undefined, { timeoutMs: 8000, target: 'groww', signal: caller.signal }),
    ).rejects.toThrow('already')
  })

  it('logs only the bounded target and limit on timeout — never the URL, query, headers or body', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const p = fetchWithTimeout(
      'https://x.test/secret-path?access_token=SUPERSECRET',
      { method: 'POST', headers: { Authorization: 'Bearer SUPERSECRET' }, body: 'SUPERSECRET' },
      { timeoutMs: 500, target: 'email' },
    )
    const assertion = expect(p).rejects.toBeInstanceOf(TimeoutError)
    await vi.advanceTimersByTimeAsync(500)
    await assertion
    expect(warn).toHaveBeenCalledTimes(1)
    const line = String(warn.mock.calls[0]?.[0])
    expect(JSON.parse(line)).toEqual({ event: 'outbound.timeout', target: 'email', limit_ms: 500 })
    expect(line).not.toContain('SUPERSECRET')
  })

  it('passes init through and supplies its own signal', async () => {
    const f = vi.fn(async (...args: [unknown, RequestInit?]) => (void args, new Response('ok')))
    vi.stubGlobal('fetch', f)
    await fetchWithTimeout('https://x.test/a', { method: 'POST', body: 'b' }, { timeoutMs: 1000, target: 't' })
    const init = f.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })
})
