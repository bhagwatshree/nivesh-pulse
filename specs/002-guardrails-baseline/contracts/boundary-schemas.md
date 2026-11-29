# Contract: Boundary schemas

Common rules: required fields typed strictly; unknown extra fields tolerated; schemas model only fields actually consumed; each has a valid fixture plus missing-field and wrong-type tests; failure details expose paths/codes only, never values.

## A. Proxy request bodies (client error 400 `{error:"invalid_request", issues:[{path, code}]}`)

| Id | Route | Required (from current handler) |
|---|---|---|
| `proxy.body.authExchange` | POST `/auth/exchange` | authorization code and redirect info as used by handler (derive from `index.ts` ~line 61) |
| `proxy.body.registerToken` | POST `/groww/register-token` | token fields (~line 106) |
| `proxy.body.internalScreener` | POST `/internal/screener` | screener result body persisted to `screener:latest` (~line 154) |
| `proxy.body.portfolioResearch` | POST `/api/portfolio-research` | `ResearchRequest` (~line 246); existing `portfolioResearch.test.ts` stays green |

Query-string params on GET routes (`instrument_key`, `trading_symbol`, `start_time`…) are validated with small schemas using the same helper; missing → 400 as today.

## B. Upstream responses (invalid ⇒ upstream failure ⇒ existing fallback)

| Id | Source | Consumed fields |
|---|---|---|
| `upstream.upstox.token` | token endpoint (`index.ts` ~86) | `access_token` |
| `upstream.upstox.quotes` / `candles` | `/api/quotes`, `/api/candles` | data map / candle arrays as consumed by client |
| `upstream.groww.quote` / `candles` | `/groww/*` | fields used by `groww/client.ts` |
| `upstream.news.macro` | `macroNews.ts` | headline list fields used |
| `upstream.llm.research` | portfolio research upstream (~221) | fields used by `portfolioResearch` |

## C. KV reads (invalid ⇒ treated as absent + `kv.invalid_value {key_prefix}` log)

| Key | Shape |
|---|---|
| `token:upstox`, `token:groww` | JSON with token + metadata used by `/internal/token` (~136–141) |
| `screener:latest` | same schema as `proxy.body.internalScreener` + stored timestamp |
| `paper:state`, `paper:history` | shapes owned by `scripts/lib/paperStore.ts` — **single shared schema module** imported by both Worker and scripts (relocate under `src/lib/` so both tsconfigs can include it; Worker tsconfig include must be extended) |
| research cache `<cacheKey>` | cached research result |
| rate-limit counter | numeric string; non-numeric ⇒ 0 (already behaves so) |

Note: Worker tsconfig `include` is `["src"]` only; sharing paper schemas requires either extending it or duplicating — decision at task time (prefer extending include to the shared file).
