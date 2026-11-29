# Implementation Plan: Guardrails Baseline

**Branch**: `try-speckit` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-guardrails-baseline/spec.md`

## Summary

Raise the repo to the guardrails baseline in five independent slices, ordered so the safety net lands first and later slices are checked by it: (1) pinned Node LTS + CI gates (tsc ×3, coverage-on-changed, npm audit, gitleaks, CodeQL, Dependabot); (2) timeouts/AbortSignal on all 37 outbound `fetch` sites via one shared helper; (3) zod validation at the three trust boundaries (proxy request bodies, upstream responses, KV reads); (4) Prettier + jsx-a11y + security lint; (5) docs. Existing findings are baselined with expiry, not fixed in one flag-day. Strict tsconfig flags are phase 2. Research: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript ~5.6 (strict already on); Node pinned to current LTS (22.x at time of writing; CI currently uses 20 — decide in research R1)

**Primary Dependencies**: React 18, Vite 6, Vitest 5, ESLint 9 flat config (existing); adding zod, prettier, eslint-config-prettier, eslint-plugin-jsx-a11y, eslint-plugin-security; Cloudflare Worker (wrangler 4) for the proxy

**Storage**: Cloudflare KV (`NIVESH_KV`): `token:upstox`, `token:groww`, `screener:latest`, `paper:state`, `paper:history`, research cache, rate-limit counters

**Testing**: Vitest (node env); `@vitest/coverage-v8` already installed. Current `include` covers `src/engine|data|lib` and proxy only — not `scripts/`

**Target Platform**: Browser PWA (GitHub Pages), Cloudflare Worker, GitHub Actions scripts on Node

**Project Type**: web-app + edge proxy + scheduled scripts (three TS projects: `tsconfig.app.json`, `server/upstox-proxy/tsconfig.json`, `tsconfig.scripts.json`)

**Performance Goals**: PR check run < 10 min; no user-visible latency added by validation (small payloads)

**Constraints**: Worker bundle size/CPU limits (zod must be tree-shake friendly); scheduled jobs must not break; no live credentials in CI

**Scale/Scope**: single maintainer; ~37 fetch call sites in 15 files; 4 existing workflows; ~10 KV read sites and ~8 proxy routes

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` is still the unfilled template, so there are no project principles to violate. The check therefore runs against the MUST rules of the effective standards (all **default** source; no company/project overrides exist) and the observability profile, under `enforcement: strict`.

| Rule (file) | Status |
|---|---|
| security.md: secret scanning on every push; SAST on every PR; SCA blocking at `high`; validate input at every trust boundary | Delivered by this feature |
| testing.md: ≥80% on changed code; FR→task→test traceability | Delivered (FR-003); traceability via tasks/analyze |
| typescript-javascript.md: timeouts/AbortSignal; runtime validation of external data; no floating promises | Delivered (FR-010..013); `no-floating-promises` added in lint slice if cheap, else baselined |
| node.md: LTS pinned in `.nvmrc`/`engines` | Delivered (FR-001) |
| typescript-javascript.md: `noUncheckedIndexedAccess`, `noImplicitOverride` | **Deviation** — deferred to phase 2 per spec FR-015 (see Complexity Tracking) |
| security.md: SBOM per release artifact; licence review | **Deviation** — out of scope here; follow-up |
| source-control-and-review.md: 2 reviewers on CODEOWNERS paths; Conventional Commits check | **Deviation** — single maintainer; commit-lint not in scope |
| observability profile: OTel, trace context, SLO alerts | **Deviation** — scoped down by spec to counted/logged failures; full OTel out of scope |
| node.md: config validated at startup | Partially: env validation noted as follow-up (not requested) |

**Gate result**: PASS with 4 recorded deviations (below). Post-design re-check: unchanged.

## Project Structure

### Documentation (this feature)

```text
specs/002-guardrails-baseline/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── ci-checks.md             # required-check names, triggers, pass/fail rules
│   ├── outbound-call-policy.md  # helper contract + per-call timeout table
│   └── boundary-schemas.md      # every boundary → schema → failure behaviour
├── checklists/requirements.md
└── tasks.md                     # /speckit-tasks
```

### Source Code (repository root)

```text
.nvmrc                                   # NEW pinned LTS
.prettierrc.json, .prettierignore        # NEW
.gitleaks.toml                           # NEW allowlist (fixtures)
.github/
├── dependabot.yml                       # NEW (root, server/upstox-proxy, github-actions)
└── workflows/
    ├── ci.yml                           # NEW PR gate: typecheck ×3, lint, format, test+coverage, audit
    ├── security.yml                     # NEW gitleaks + CodeQL (PR + weekly schedule)
    └── deploy|daily-report|screener-scan|token-check.yml   # EDIT: node-version-file: .nvmrc
eslint.config.js                         # EDIT: jsx-a11y, security, prettier-compat, no-restricted-globals(fetch)
vitest.config.ts                         # EDIT: coverage config + include scripts/**/*.test.ts
package.json                             # EDIT: engines, scripts (typecheck, typecheck:proxy, format, format:check)
server/upstox-proxy/
├── package.json, tsconfig.json          # EDIT: add typecheck script, zod dep
└── src/
    ├── index.ts                         # EDIT: use fetchWithTimeout + parse helpers
    ├── http.ts                          # NEW fetchWithTimeout, safe error mapping
    └── schemas.ts (+ schemas.test.ts)   # NEW proxy schemas
src/lib/http.ts (+ test)                 # NEW browser/scripts-shared fetchWithTimeout (no node/worker deps)
src/data/{upstox,groww}/schemas.ts       # NEW upstream response schemas used by clients
src/data/{upstox,groww}/client.ts, src/hooks/*.ts, scripts/**   # EDIT: replace raw fetch
```

**Structure Decision**: Keep the existing three-project layout. One tiny dependency-free `fetchWithTimeout` lives in `src/lib/http.ts` and is imported by app and scripts (already in `tsconfig.scripts.json` include); the Worker has its own copy-sized `http.ts` because its tsconfig only includes `server/upstox-proxy/src`. Schemas live next to the code that consumes them, so each project stays independently type-checkable.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| `noUncheckedIndexedAccess` / `noImplicitOverride` not enabled | Spec explicitly makes strict flags phase 2; enabling now would force a repo-wide fix pass and delay the safety net | Enabling now blocks all other slices. **Owner**: maintainer; **revisit**: phase-2 spec |
| No SBOM / licence review | Not requested; no release artifacts consumed by others | Adds a pipeline with no current consumer. **Owner**: maintainer; follow-up |
| Single reviewer, no commit-lint | One-person repo | CODEOWNERS second reviewer impossible. **Owner**: maintainer |
| Observability limited to counted/logged failures | Spec scope; no telemetry backend configured (`observability.backend` empty) | Full OTel needs a backend decision first. **Owner**: maintainer |

## Guardrails Applied

| Language | Standard in effect | Source (project / company / default) | Enforced by (tool in CI) |
|---|---|---|---|
| typescript-javascript | `standards/languages/typescript-javascript.md` | default | tsc ×3, ESLint (+security), Prettier, vitest coverage |
| node | `standards/languages/node.md` | default | `.nvmrc`/engines, `npm ci`, npm audit |
| react | `standards/languages/react.md` + `cross-cutting/accessibility.md` | default | eslint-plugin-jsx-a11y |
| (cross-cutting) | security.md, testing.md | default | gitleaks, CodeQL, npm audit, coverage gate |

**Profiles enabled**: observability · **Enforcement**: strict

## Standards & Profile Design

### Threat Model

| Data flow / component | Threat (STRIDE) | Mitigation | Test |
|---|---|---|---|
| Proxy request bodies (`/auth/exchange`, `/groww/register-token`, `/internal/screener`, `/api/portfolio-research`) | Tampering / DoS via malformed or oversized input | zod schema at edge; 400 with field path only; size cap retained | `schemas.test.ts` bad/missing/wrong-type per route |
| Upstream responses (Upstox, Groww, news, email) | Tampering / spoofing of shape; hang (DoS) | Response schemas; timeout+abort; failure → existing fallback | contract tests with fixtures; hung-upstream test |
| KV reads (`token:*`, `paper:*`, `screener:latest`, cache) | Tampering / stale-corrupt data | Parse+validate; invalid → treated absent, logged w/o content | per-key invalid-value test |
| Validation error responses and logs | Information disclosure | Only field paths/codes returned; never echo values; no tokens in logs | test asserts secret string absent from response and log |
| CI supply chain (actions, deps) | Tampering | Dependabot for actions+npm; audit gate; CodeQL; least-privilege `permissions:` per workflow | workflow review + seeded-defect PR |
| Committed secrets | Information disclosure | gitleaks on PR + push; allowlist reviewed | seeded fake secret PR |

### Observability Design *(observability)*

| Signal | Name | Attributes | Purpose |
|---|---|---|---|
| log (structured) | `outbound.timeout` | `target` (bounded enum: upstox, groww, news, email…), `limit_ms` | count upstream timeouts |
| log | `boundary.invalid` | `boundary` (route/key name), `issue_paths` (no values) | count validation rejections |
| log | `kv.invalid_value` | `key_prefix` only | count discarded stored values |
| CI metric | coverage % on changed code | PR number | trend (job summary) |

SLO: ≥99% conclusive CI runs (job-summary based; no alerting backend). Labels are bounded (no URLs/user ids). Logs are Worker `console` JSON lines viewable via `wrangler tail`/Cloudflare logs; dashboards/alerts-as-code deferred (Complexity Tracking).

## Delivery Gates

| Gate | Owner | Mode | Status |
|---|---|---|---|
| Product (spec) | Product Owner | block | pending |
| Design / Security / Privacy (plan) | Tech Lead + Security/Privacy | block | pending |
| QA | QA Lead | block | pending |
| Ops / Release | SRE / DevOps | block | pending |

## Rollout & Rollback

- **Rollout (ordered, one PR each)**: (1) `.nvmrc` + `ci.yml` in *report-only* mode (non-required) to learn the baseline; (2) fix/baseline findings, then mark checks required in branch protection; (3) fetch helper + call-site migration, proxy first; (4) schemas, proxy request bodies → KV reads → upstream responses; (5) lint plugins with existing findings baselined (warn → error); (6) docs.
- **Deploy risk**: proxy changes deploy via `wrangler deploy`; scripts run on schedule. Deploy proxy slices off-hours (outside the 03:30–10:30 UTC market-hours cron window); watch the next scheduled scan and the morning token check.
- **Rollback / forward-fix**: CI/config slices — revert the PR or untick the required check. Proxy — `wrangler rollback` to the previous version. Validation is "fail-open to existing fallback" for upstream/KV, so a too-strict schema degrades to today's fallback rather than outage; loosen the schema and redeploy.
- **Runbook**: `runbook.md` (not yet created; `/speckit.guardrails.runbook`).
