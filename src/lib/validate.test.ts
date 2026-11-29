import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { UpstreamShapeError, parseBody, parseUpstream, readStored, summarizeIssues } from './validate'

const Schema = z.looseObject({ token: z.string().min(1), n: z.number() })
const SENTINEL = 'SENTINEL-MUST-NOT-LEAK'

describe('parseBody', () => {
  it('returns data for a valid payload and tolerates extra fields', () => {
    const r = parseBody(Schema, { token: 't', n: 1, extra: true })
    expect(r).toMatchObject({ ok: true, data: { token: 't', n: 1 } })
  })

  it('reports paths and codes only, never values', () => {
    const r = parseBody(Schema, { token: SENTINEL, n: 'not-a-number' })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.issues).toEqual([{ path: 'n', code: 'invalid_type' }])
    expect(JSON.stringify(r.issues)).not.toContain(SENTINEL)
  })

  it('reports nested paths with dots', () => {
    const nested = z.object({ a: z.array(z.object({ b: z.number() })) })
    const r = parseBody(nested, { a: [{ b: 1 }, { b: 'x' }] })
    expect(r).toEqual({ ok: false, issues: [{ path: 'a.1.b', code: 'invalid_type' }] })
  })
})

describe('summarizeIssues', () => {
  it('maps the root path to an empty string', () => {
    const r = Schema.safeParse(5)
    expect(r.success).toBe(false)
    if (!r.success) expect(summarizeIssues(r.error)[0]?.path).toBe('')
  })
})

describe('parseUpstream / readStored logging', () => {
  let warn: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('parseUpstream returns valid data', () => {
    expect(parseUpstream(Schema, { token: 't', n: 2 }, 'upstream.test')).toMatchObject({ n: 2 })
    expect(warn).not.toHaveBeenCalled()
  })

  it('parseUpstream throws UpstreamShapeError and logs boundary + paths, no values', () => {
    expect(() => parseUpstream(Schema, { token: SENTINEL }, 'upstream.test')).toThrow(UpstreamShapeError)
    const line = String(warn.mock.calls[0]?.[0])
    expect(JSON.parse(line)).toEqual({ event: 'boundary.invalid', boundary: 'upstream.test', issue_paths: ['n'] })
    expect(line).not.toContain(SENTINEL)
  })

  it('readStored returns undefined for absent without logging', () => {
    expect(readStored(Schema, null, 'x:')).toBeUndefined()
    expect(readStored(Schema, undefined, 'x:')).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })

  it('readStored returns the value when valid', () => {
    expect(readStored(Schema, JSON.stringify({ token: 't', n: 1 }), 'x:')).toMatchObject({ token: 't' })
  })

  it('readStored treats unparseable and schema-invalid values as absent and logs only the key prefix', () => {
    expect(readStored(Schema, '{oops', 'token:')).toBeUndefined()
    expect(readStored(Schema, JSON.stringify({ token: SENTINEL, n: 'bad' }), 'token:')).toBeUndefined()
    const lines = warn.mock.calls.map((c: unknown[]) => String(c[0]))
    expect(lines.map((l: string) => JSON.parse(l))).toEqual([
      { event: 'kv.invalid_value', key_prefix: 'token:', reason: 'unparseable' },
      { event: 'kv.invalid_value', key_prefix: 'token:', reason: 'schema' },
    ])
    expect(lines.join('')).not.toContain(SENTINEL)
  })
})
