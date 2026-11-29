# Contract: Outbound call policy

## Helper

```ts
fetchWithTimeout(input: RequestInfo | URL, init: RequestInit | undefined, opts: {
  timeoutMs: number            // required; no default
  signal?: AbortSignal         // caller cancellation, combined with the timeout
  target: string               // bounded label for logs
}): Promise<Response>
```

- Rejects with `TimeoutError` (name `TimeoutError`) when the limit elapses; with the caller's abort reason when the caller cancels. The two are distinguishable.
- Logs `outbound.timeout` `{target, limit_ms}` on timeout; never logs URL query strings, headers or bodies.
- Does not retry (retry policy is unchanged and stays with callers).
- Lint rule forbids bare `fetch(` outside the helper module (`no-restricted-globals`), making "no unbounded call" mechanically checkable.

## Default limits (tunable; one row per target)

| Target | Call sites (files) | timeoutMs | On timeout |
|---|---|---|---|
| upstox market data (quotes, candles, instruments) | proxy `index.ts`, `src/data/upstox/client.ts`, scripts | 8000 | existing "unavailable"/cached fallback |
| groww market data | proxy, `src/data/groww/client.ts`, `useGrowwSession.ts` | 8000 | existing fallback |
| token exchange / register | proxy `/auth/exchange`, `/groww/register-token` | 10000 | 504-style error to client |
| proxy-from-browser calls | `useScreener.ts`, `usePaperReport.ts` | 10000 | existing error state in UI |
| news / macro headlines | `scripts/lib/macroNews.ts` | 10000 | treat as "no macro signal" (current behaviour) |
| email send | `send-daily-report.ts`, `check-token.ts` | 15000 | job fails visibly (non-zero exit) |
| KV-backed store via proxy | `scripts/lib/paperStore.ts` | 10000 | job fails visibly |
| instrument list downloads | `scripts/fetch-*.mjs` | 60000 | script exits non-zero |

Verification: for each row a test points the call at a never-resolving stub and asserts rejection ≤ limit + 250 ms (fake timers) and that existing fallback is taken.
