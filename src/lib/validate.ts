// Runtime validation helpers for the three trust boundaries (spec 002):
// request bodies, upstream responses, and values read back from storage.
// Types alone do not validate external data (typescript-javascript standard).
//
// Hard rule: nothing here returns or logs a *value* from the rejected payload —
// only schema paths and issue codes — because those payloads can hold tokens.

import type { ZodType } from 'zod'

export interface IssueSummary {
  /** Dotted path of the offending field, e.g. "books.0.capital" ("" = the root). */
  path: string
  /** zod issue code, e.g. "invalid_type", "too_small". */
  code: string
}

interface IssueLike {
  path: readonly PropertyKey[]
  code: string
}

export function summarizeIssues(error: { issues: readonly IssueLike[] }): IssueSummary[] {
  return error.issues.map((i) => ({ path: i.path.map(String).join('.'), code: i.code }))
}

/** Result of validating something received from a caller. */
export type BodyResult<T> = { ok: true; data: T } | { ok: false; issues: IssueSummary[] }

export function parseBody<T>(schema: ZodType<T>, body: unknown): BodyResult<T> {
  const r = schema.safeParse(body)
  return r.success ? { ok: true, data: r.data } : { ok: false, issues: summarizeIssues(r.error) }
}

/** An upstream service answered with a shape we do not understand. */
export class UpstreamShapeError extends Error {
  constructor(
    readonly boundary: string,
    readonly issues: IssueSummary[],
  ) {
    super(`Unexpected response shape from ${boundary}`)
    this.name = 'UpstreamShapeError'
  }
}

/** Validates an upstream response; throws UpstreamShapeError (callers apply their existing fallback). */
export function parseUpstream<T>(schema: ZodType<T>, data: unknown, boundary: string): T {
  const r = schema.safeParse(data)
  if (r.success) return r.data
  const issues = summarizeIssues(r.error)
  console.warn(JSON.stringify({ event: 'boundary.invalid', boundary, issue_paths: issues.map((i) => i.path) }))
  throw new UpstreamShapeError(boundary, issues)
}

/**
 * Validates a JSON string read from storage. Invalid or unparseable data is
 * treated as absent (`undefined`); the event is logged with the key *prefix*
 * only (never the key suffix, which can be an ISIN/user-specific, nor content).
 */
export function readStored<T>(schema: ZodType<T>, raw: string | null | undefined, keyPrefix: string): T | undefined {
  if (raw === null || raw === undefined) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    console.warn(JSON.stringify({ event: 'kv.invalid_value', key_prefix: keyPrefix, reason: 'unparseable' }))
    return undefined
  }
  const r = schema.safeParse(parsed)
  if (r.success) return r.data
  console.warn(JSON.stringify({ event: 'kv.invalid_value', key_prefix: keyPrefix, reason: 'schema' }))
  return undefined
}
