import { afterEach, describe, expect, it, vi } from 'vitest'
import { jobFailedMessage, noSelectionMessage, sendNotice } from './evaluationNotice'

const KEY = 'RESEND-KEY-MUST-NOT-LEAK'
const ENV = { RESEND_API_KEY: KEY, REPORT_TO: 'owner@example.test' }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('noSelectionMessage (FR-014, SC-008)', () => {
  it('names the date and the reason and says no trade will be recorded', () => {
    const m = noSelectionMessage('2026-12-02', 'no_ranking')
    expect(m.subject).toContain('2026-12-02')
    expect(m.html).toContain('no_ranking')
    expect(m.html.toLowerCase()).toContain('no trade')
  })

  it('shows an unrecognised reason as "unknown" rather than echoing it', () => {
    const m = noSelectionMessage('2026-12-02', '<script>TCS faces SEBI probe</script>')
    expect(m.html).not.toContain('<script>')
    expect(m.html).not.toContain('SEBI')
    expect(m.html).toContain('unknown')
  })

  it('contains no token, price list or headline text', () => {
    const m = noSelectionMessage('2026-12-02', 'all_candidates_skipped')
    expect(`${m.subject} ${m.html}`).not.toMatch(/token|Bearer|₹|\d{3,}\.\d{2}/i)
  })
})

describe('jobFailedMessage', () => {
  it('says the selection job did not finish and names the date', () => {
    const m = jobFailedMessage('2026-12-02')
    expect(m.subject).toContain('2026-12-02')
    expect(m.html.toLowerCase()).toContain('did not finish')
  })

  it('rejects a date that is not a calendar date instead of echoing it', () => {
    expect(jobFailedMessage('<b>x</b>').html).not.toContain('<b>')
  })
})

describe('sendNotice', () => {
  it('posts to the email provider with the key and the recipient, and not the key in the body', async () => {
    const fn = vi.fn(async () => Response.json({ id: 'x' }))
    vi.stubGlobal('fetch', fn)
    await sendNotice(noSelectionMessage('2026-12-02', 'no_ranking'), ENV)
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`)
    const body = JSON.parse(String(init.body))
    expect(body.to).toEqual(['owner@example.test'])
    expect(JSON.stringify(body)).not.toContain(KEY)
  })

  it('fails with the status only when the provider refuses, never the key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(`bad ${KEY}`, { status: 403 })),
    )
    const error = await sendNotice(jobFailedMessage('2026-12-02'), ENV).catch((e: unknown) => e as Error)
    expect((error as Error).message).toContain('HTTP 403')
    expect((error as Error).message).not.toContain(KEY)
  })

  it('refuses to run without the key or the recipient, and says which is missing', async () => {
    await expect(sendNotice(jobFailedMessage('2026-12-02'), { REPORT_TO: 'a@b.test' })).rejects.toThrow(
      'RESEND_API_KEY',
    )
    await expect(sendNotice(jobFailedMessage('2026-12-02'), { RESEND_API_KEY: KEY })).rejects.toThrow('REPORT_TO')
  })
})
