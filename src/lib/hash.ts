// Tamper evidence for the evaluation ledger (spec 003 FR-002, SC-002).
//
// A stored record is hashed as canonical JSON (keys sorted, no whitespace) so the
// same content always gives the same hash regardless of key order. The hash is
// stored beside the record when it is written; the audit recomputes it later.

/** JSON with object keys sorted at every level. `undefined` members are dropped, as JSON.stringify does. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value))
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return Object.fromEntries(entries.map(([k, v]) => [k, sortKeys(v)]))
  }
  return value
}

/** Lowercase hex SHA-256 of a string (Web Crypto: available in browsers, Node and Workers). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Hash of a record's canonical JSON. */
export function hashRecord(value: unknown): Promise<string> {
  return sha256Hex(canonicalJson(value))
}
