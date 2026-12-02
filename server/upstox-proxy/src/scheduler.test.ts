import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from './index'
import { runScheduled, workflowsDue } from './scheduler'

// Wednesday 2026-12-02 in IST; times given in IST.
const ist = (date: string, time: string) => Date.parse(`${date}T${time}:00+05:30`)
const WED = '2026-12-02'

describe('workflowsDue', () => {
  it('starts each job in its own slot', () => {
    expect(workflowsDue(ist(WED, '08:20'))).toEqual(['evaluation-select.yml'])
    expect(workflowsDue(ist(WED, '09:25'))).toEqual(['evaluation-entry.yml', 'screener-scan.yml'])
    expect(workflowsDue(ist(WED, '15:20'))).toEqual(['evaluation-exit.yml', 'screener-scan.yml'])
    expect(workflowsDue(ist(WED, '15:45'))).toEqual(['daily-report.yml'])
    expect(workflowsDue(ist(WED, '16:10'))).toEqual(['evaluation-rank.yml'])
  })

  it('runs the screener scan every slot while the market is open, and only then', () => {
    expect(workflowsDue(ist(WED, '09:15'))).toEqual(['screener-scan.yml'])
    expect(workflowsDue(ist(WED, '12:00'))).toEqual(['screener-scan.yml'])
    expect(workflowsDue(ist(WED, '15:30'))).toEqual(['screener-scan.yml'])
    expect(workflowsDue(ist(WED, '09:10'))).toEqual([])
    expect(workflowsDue(ist(WED, '15:35'))).toEqual([])
  })

  it('rounds a slightly late firing down to its slot', () => {
    expect(workflowsDue(ist(WED, '08:20') + 90_000)).toEqual(['evaluation-select.yml'])
  })

  it('does nothing at the weekend', () => {
    expect(workflowsDue(ist('2026-12-05', '08:20'))).toEqual([])
    expect(workflowsDue(ist('2026-12-06', '16:10'))).toEqual([])
  })

  it('does nothing in the slots between jobs', () => {
    expect(workflowsDue(ist(WED, '07:30'))).toEqual([])
    expect(workflowsDue(ist(WED, '16:25'))).toEqual([])
  })
})

describe('runScheduled', () => {
  const TOKEN = 'ghp_SECRET-TOKEN-VALUE'
  let logs: string[]
  beforeEach(() => {
    logs = []
    vi.spyOn(console, 'log').mockImplementation((line: string) => void logs.push(String(line)))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const env = (token?: string) => ({ GITHUB_DISPATCH_TOKEN: token }) as unknown as Env

  it('starts the due workflow on main with the token, and logs without the token', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await runScheduled(ist(WED, '08:20'), env(TOKEN))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(
      'https://api.github.com/repos/bhagwatshree/nivesh-pulse/actions/workflows/evaluation-select.yml/dispatches',
    )
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({ ref: 'main' })
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`)
    expect(logs.join('\n')).toContain('"ok":true')
    expect(logs.join('\n')).not.toContain(TOKEN)
  })

  it('starts several workflows in one slot', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await runScheduled(ist(WED, '09:25'), env(TOKEN))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not call GitHub when nothing is due', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await runScheduled(ist(WED, '07:30'), env(TOKEN))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('logs and does nothing when the token is not set', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await runScheduled(ist(WED, '08:20'), env(undefined))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(logs.join('\n')).toContain('scheduler.no_token')
  })

  it('records a refusal or a network failure without throwing or leaking the response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(`bad credentials ${TOKEN}`, { status: 401 })),
    )
    await expect(runScheduled(ist(WED, '08:20'), env(TOKEN))).resolves.toBeUndefined()
    expect(logs.join('\n')).toContain('"ok":false')
    expect(logs.join('\n')).not.toContain('bad credentials')

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )
    await expect(runScheduled(ist(WED, '08:20'), env(TOKEN))).resolves.toBeUndefined()
  })

  it('is wired to the Worker scheduled handler', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await worker.scheduled({ scheduledTime: ist(WED, '16:10') } as ScheduledController, env(TOKEN))
    expect(String((fetchMock.mock.calls[0] as unknown as [string])[0])).toContain('evaluation-rank.yml')
  })
})
