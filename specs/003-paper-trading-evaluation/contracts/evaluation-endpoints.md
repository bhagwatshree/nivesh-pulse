# Contract: Evaluation endpoints (proxy)

Added to the existing Cloudflare Worker. Existing routes are unchanged. Error bodies carry a code and field paths, never values or secrets. Every body is validated with the schema named in `data-model.md`; every outbound call from the scripts uses the shared time-limited fetch.

## Write (owner secret required)

`POST /internal/evaluation/{kind}/{date}` where `kind` is `rank`, `selection` or `trade`, and `date` is `YYYY-MM-DD`.

- **Auth**: `Authorization: Bearer <shared secret>`, same as `/internal/paper/*`. Missing or wrong → `401 {"error":"unauthorized"}`.
- **Body**: the record for that kind (see data-model.md). Invalid → `400 {"error":"invalid_request","issues":[{"path","code"}]}`.
- **Write once**: if a record for that kind and date already exists → `409 {"error":"already_exists"}` and nothing is changed. Success → `200 {"status":"ok","sha256":"<hex>"}`, where the hash is of the stored record's canonical JSON and is stored under `eval:hash:<kind>:<date>` (data-model.md, Integrity).
- **Date rules**: `date` must be a real calendar date; a `rank` or `selection` record's `generatedAt` must be earlier than the open of its `date` (else `400`, path `generatedAt`); a `trade` record's `date` must not be in the future.

`POST /internal/evaluation/policy`

- **Auth**: same. **Body**: one policy entry. Stored once under `eval:policy:<effectiveFrom>` with its hash. Appends only if `effectiveFrom` is strictly later than the latest entry and a `reason` is given; otherwise `400` (path `effectiveFrom`, code `not_later`). Existing entries are never changed.

## Read

`GET /internal/evaluation/ledger` (secret required). Returns `{"policy":[{"record","sha256"}],"records":[{"kind","date","record","sha256"}]}` for every stored policy entry and record, with the stored hash (`null` if none). A value that cannot be parsed is returned as `record: null` so the audit can report it. Used by `eval:audit`. `Cache-Control: no-store`.

`GET /internal/evaluation/{kind}/{date}` (secret required). Returns the record or `null`.

`GET /evaluation/report` (public, read-only, CORS-restricted to the allowed origins)

- **Response**: `{"policy":[...],"days":[<day record>...],"selections":[...],"rankings":[]|[latest]}` ordered by date, all simulated data and public market data, no secrets. The ranking list is limited to the most recent record to keep the response small.
- **Failure**: an unreadable or invalid stored record is skipped and logged (`kv.invalid_value`), never returned.
- **Caching**: `Cache-Control: no-store` (financial data must not be cached by the service worker, as already required for the existing proxy routes).

## Limits

- Workers KV has no compare-and-set and replicates with a short delay, so "write once" is a read-then-write check. The jobs write one record per kind per day, so a race is not expected, and the stored hash makes a later change visible to the audit.
- The report reads two records per evaluated day (day record and selection) plus the policy entries and the latest ranking; the ledger endpoint reads every record and hash. Reads are batched. If the account's per-request operation limit is ever reached, add a derived summary key.

## Compatibility

- Additive only. No existing request or response changes; `/paper/report` and `/internal/paper/*` are untouched (FR-015, SC-007).
- Versioning: the record schemas tolerate unknown fields, so later additions need no new route.
