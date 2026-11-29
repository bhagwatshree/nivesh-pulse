// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makePolicy, makeRanking, makeSelection, makeTradeDay } from '../../engine/evaluation/__fixtures__/ledger'

const config = vi.hoisted(() => ({ proxyUrl: 'https://proxy.test' as string | null }))
vi.mock('../../config/upstox', () => ({
  get upstoxConfig() {
    return config.proxyUrl ? { clientId: 'c', redirectUri: 'r', proxyUrl: config.proxyUrl } : null
  },
}))
vi.mock('../../config/groww', () => ({ growwConfig: null }))

import { useEvaluation } from '../useEvaluation'

const VALID = {
  policy: [makePolicy('2026-12-01')],
  days: [makeTradeDay('2026-12-02')],
  selections: [makeSelection('2026-12-02')],
  rankings: [makeRanking('2026-12-02', '2026-12-01')],
}

beforeEach(() => {
  config.proxyUrl = 'https://proxy.test'
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useEvaluation', () => {
  it('loads the public report and returns it validated', async () => {
    const fetchMock = vi.fn(async () => Response.json(VALID))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useEvaluation())
    await waitFor(() => expect(result.current.report).not.toBeNull())
    expect(result.current.error).toBeNull()
    expect(result.current.report?.days).toHaveLength(1)
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://proxy.test/evaluation/report')
  })

  it('treats a response in the wrong shape as unavailable, without showing it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ ...VALID, days: [{ date: 'not-a-date', kind: 'trade' }] })),
    )
    const { result } = renderHook(() => useEvaluation())
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.report).toBeNull()
    expect(result.current.error).toContain('expected shape')
  })

  it('reports an HTTP error and a network failure as unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('x', { status: 500 })),
    )
    const http = renderHook(() => useEvaluation())
    await waitFor(() => expect(http.result.current.error).toBe('HTTP 500'))

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )
    const net = renderHook(() => useEvaluation())
    await waitFor(() => expect(net.result.current.error).toBe('offline'))
  })

  it('says so when the build has no data service configured, and makes no request', () => {
    config.proxyUrl = null
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useEvaluation())
    expect(result.current.error).toContain('no data service')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('aborts the request when the component goes away', async () => {
    let signal: AbortSignal | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        signal = init?.signal ?? undefined
        return new Promise<Response>(() => {})
      }),
    )
    const { unmount } = renderHook(() => useEvaluation())
    await waitFor(() => expect(signal).toBeDefined())
    expect(signal?.aborted).toBe(false)
    unmount()
    expect(signal?.aborted).toBe(true)
  })
})
