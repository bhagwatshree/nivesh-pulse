// The only module allowed to call the global `fetch` (enforced by ESLint).
//
// Every outbound call gets a hard time limit and honours the caller's own
// AbortSignal (guardrails: typescript-javascript "set timeouts / AbortSignal on
// network calls"). Shared by the browser app, the scheduled scripts and the
// Cloudflare Worker, so it only uses APIs all three provide and imports nothing.
//
// Scope: the limit covers the wait for the response *headers*; once headers
// arrive the timer is cleared. A server that sends headers and then stalls the
// body is not covered — callers that stream large bodies should pass `signal`.

export class TimeoutError extends Error {
  constructor(
    readonly target: string,
    readonly timeoutMs: number,
  ) {
    super(`Request to ${target} timed out after ${timeoutMs} ms`)
    this.name = 'TimeoutError'
  }
}

export interface FetchLimits {
  /** Required, no default: every call site states its own limit. */
  timeoutMs: number
  /** Bounded label for logs (e.g. "upstox", "groww", "email"). Never a URL. */
  target: string
  /** Caller cancellation, combined with the timeout. */
  signal?: AbortSignal
}

type FetchInput = Parameters<typeof fetch>[0]
type FetchInit = Parameters<typeof fetch>[1]

export async function fetchWithTimeout(input: FetchInput, init: FetchInit, limits: FetchLimits): Promise<Response> {
  const { timeoutMs, target } = limits
  const signal = limits.signal ?? init?.signal ?? undefined
  const controller = new AbortController()
  let timedOut = false

  const onCallerAbort = () => controller.abort(signal?.reason)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', onCallerAbort, { once: true })
  }

  const timer = setTimeout(() => {
    timedOut = true
    controller.abort(new TimeoutError(target, timeoutMs))
  }, timeoutMs)

  try {
    return await globalThis.fetch(input, { ...init, signal: controller.signal })
  } catch (err) {
    if (timedOut) {
      // Bounded labels only: no URL, query string, headers or body.
      console.warn(JSON.stringify({ event: 'outbound.timeout', target, limit_ms: timeoutMs }))
      throw new TimeoutError(target, timeoutMs)
    }
    throw err
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onCallerAbort)
  }
}

/**
 * Binds a target and limit once, returning a drop-in `fetch` replacement.
 * A `signal` in the per-call init is honoured as caller cancellation.
 */
export function limitedFetch(target: string, timeoutMs: number) {
  return (input: FetchInput, init?: FetchInit): Promise<Response> =>
    fetchWithTimeout(input, init, { timeoutMs, target })
}
