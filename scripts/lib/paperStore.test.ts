import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadPaper } from './paperStore'

// Boundary: the ledger read back from the proxy. Absent (null) is normal on day one;
// an invalid ledger must fail visibly — treating it as absent would make the next
// save overwrite the real history with an empty one.

function stubProxy(body: string, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status })),
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('loadPaper', () => {
  it('returns null when nothing is stored yet', async () => {
    stubProxy('null')
    expect(await loadPaper('state', 's')).toBeNull()
  })

  it('returns a valid ledger unchanged, including unknown extra fields', async () => {
    const state = {
      date: '2026-01-02',
      books: { a: { capital: 1, open: [], closed: [], traded: [] } },
      ticks: 2,
      futureField: 1,
    }
    stubProxy(JSON.stringify(state))
    expect(await loadPaper('state', 's')).toEqual(state)
    stubProxy(JSON.stringify([{ date: '2026-01-02', summaries: [] }]))
    expect(await loadPaper('history', 's')).toHaveLength(1)
  })

  it('throws (does not treat as absent) when the ledger fails validation, without echoing values', async () => {
    stubProxy(JSON.stringify({ date: 'SENTINEL-LEAK', books: 'nope' }))
    const err = await loadPaper('state', 's').catch((e: Error) => e)
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toContain('failed validation')
    expect((err as Error).message).not.toContain('SENTINEL-LEAK')

    stubProxy(JSON.stringify({ not: 'an array' }))
    await expect(loadPaper('history', 's')).rejects.toThrow('failed validation')
  })

  it('still throws on an HTTP error', async () => {
    stubProxy('x', 500)
    await expect(loadPaper('state', 's')).rejects.toThrow('HTTP 500')
  })
})
