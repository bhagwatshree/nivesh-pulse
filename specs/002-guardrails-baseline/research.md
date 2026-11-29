# Research: Guardrails Baseline

No unresolved NEEDS CLARIFICATION remain; the four open questions from the spec checklist are decided here (defaults, revisable in `/speckit-clarify`).

## R1 — Node LTS pin
- **Decision**: `.nvmrc` with the current LTS major (22 at writing; confirm at implementation) plus `engines.node` in root `package.json`; all workflows use `actions/setup-node` with `node-version-file: .nvmrc`.
- **Rationale**: Single source of truth (FR-001); standards require pinning in `.nvmrc`/engines. Workflows currently hard-code `20`.
- **Alternatives**: Keep 20 (nearing end of life); `.tool-versions` (extra tool).

## R2 — Type checking in CI
- **Decision**: Three named jobs/steps: app `tsc -b` (already in `build`, but add explicit `typecheck` script), proxy `tsc --noEmit -p server/upstox-proxy` (new script; proxy has its own install), scripts `npm run typecheck:scripts` (exists).
- **Rationale**: Today only the app is checked in deploy; proxy and scripts are unchecked in CI (FR-002).
- **Alternatives**: One composite tsconfig (loses per-area failure naming).

## R3 — Coverage bar on changed code (80%)
- **Decision**: Run `vitest run --coverage` with v8 lcov; compute coverage of lines changed vs base using a small diff-cover step (e.g. a script reading `lcov.info` + `git diff -U0`, or `diff-cover`). Fail if <80%; skip if no coverable files changed. Extend vitest `include` to `scripts/**/*.test.ts` and coverage `include` to code areas actually tested.
- **Rationale**: Vitest thresholds are global, not per-diff; the standard demands changed-code coverage. Config-only PRs must not fail (spec edge case).
- **Alternatives**: Global threshold (would fail immediately on existing untested UI code; wrong metric); Codecov (external service/account).
- **Risk**: React components currently untested (vitest env is node, include has no components). Components are excluded from the changed-code gate initially and listed as a follow-up; the gate applies to `src/engine|data|lib`, `scripts/`, and the proxy.

## R4 — Dependency audit
- **Decision**: `npm audit --omit=dev --audit-level=high` for root and `server/upstox-proxy` (matches `quality.dependency_max_severity: high`); run on PR and weekly. Dev-only advisories reported as a separate non-blocking `npm audit --audit-level=high` step.
- **Rationale**: Blocks on what ships; avoids noise from build tooling.
- **Alternatives**: OSV-scanner (broader but extra tool).

## R5 — Secret scanning
- **Decision**: `gitleaks/gitleaks-action` on PR and push, scanning the PR's commit range (not full history on every run); one-off full-history scan at rollout. `.gitleaks.toml` allowlist for test fixtures only, each entry commented.
- **Rationale**: Resolves open question on diff vs history. Repo handles broker tokens, so one full scan is warranted. If a real secret is found it is rotated, not just removed.
- **Alternatives**: GitHub native secret scanning only (not guaranteed on private free repos).

## R6 — CodeQL
- **Decision**: `github/codeql-action` for `javascript-typescript`, on PR to main and weekly schedule, `security-extended` queries.
- **Rationale**: Meets SAST-on-every-PR; free for public repos (assumption in spec: hosted services available — verify repo visibility; if private without Advanced Security, fall back to Semgrep).

## R7 — Dependabot
- **Decision**: `.github/dependabot.yml` with three ecosystems: npm `/`, npm `/server/upstox-proxy`, github-actions `/`; weekly, grouped minor+patch, limit 5 open PRs.
- **Rationale**: Covers FR-007 with low noise.

## R8 — Prettier
- **Decision**: Prettier with `.prettierrc.json` matching the dominant existing style (check for no-semicolon/single-quote in current files before choosing); `eslint-config-prettier` to avoid rule conflicts; `format` and `format:check` scripts. Rollout as one mechanical formatting commit, listed in `.git-blame-ignore-revs`.
- **Rationale**: Single shared config (FR-008) without noisy blame.
- **Alternatives**: Biome (would replace ESLint; larger change); formatting via ESLint (slow, discouraged).

## R9 — Lint plugins
- **Decision**: Add `eslint-plugin-jsx-a11y` (recommended) to `**/*.tsx`; `eslint-plugin-security` (recommended) to all TS/JS. Existing violations: first run in `warn`, fix cheap ones, then promote to `error` with narrow, reasoned `eslint-disable` comments for the rest.
- **Rationale**: FR-009; security plugin has known false positives (e.g. `detect-object-injection`) — disable that single rule repo-wide with a documented reason rather than littering inline disables.
- **Note**: ESLint config currently applies browser globals to all TS, including proxy/scripts; add node/worker globals overrides per area while here.

## R10 — Timeouts and abort
- **Decision**: One helper `fetchWithTimeout(input, init, {timeoutMs, signal?})` combining caller signal with `AbortSignal.timeout(timeoutMs)` via `AbortSignal.any` (available in Node 22 and Workers; fall back to manual controller for browsers lacking it). Throws a typed `TimeoutError`/`AbortError` distinguishable by callers. Enforce via ESLint `no-restricted-globals`/`no-restricted-properties` on bare `fetch` outside the helper file (makes SC-003 a lint check).
- **Default limits** (resolves open question): market/quote/candles 8 s; token exchange/registration 10 s; news/macro 10 s; email send 15 s; instrument-list downloads in `scripts/fetch-*.mjs` 60 s. Tunable per call via the table in `contracts/outbound-call-policy.md`.
- **Alternatives**: Wrap global fetch (hidden magic, harder to test); axios (new dep, bundle weight).
- **Gap**: the `scripts/*.mjs` helpers are plain JS outside tsc; they import the helper from a `.ts` file only if run via tsx — decide at task time between converting to `.ts` or inlining a 6-line wrapper.

## R11 — zod at boundaries
- **Decision**: zod (v4 if compatible with Worker bundle; otherwise v3) in root and proxy. Pattern: `parseBody(schema, request)` → 400 `{error:'invalid_request', issues:[{path,code}]}` (no values). `parseUpstream(schema, json, label)` → throws `UpstreamShapeError` mapped to existing fallback. `readKv(schema, raw, key)` → value or `undefined` (invalid ⇒ absent, `kv.invalid_value` log). Schemas use `.passthrough()`/default-strip for extra fields (tolerance requirement) and strict on required fields.
- **Rationale**: Matches the standard ("validate external data at runtime with a schema library"); small API surface keeps call-site edits mechanical.
- **Alternatives**: valibot (smaller bundle; viable if Worker size becomes an issue — revisit only then); hand-rolled guards (error-prone, no inference).
- **Risk**: Over-strict upstream schemas cause outages. Mitigation: model only fields actually consumed; fixtures captured from real responses; fail-open to fallback.

## R12 — Handling pre-existing findings (open question)
- **Decision**: Fix cheap findings in the slice's own PR; for the rest, record in `docs/guardrails-exceptions.md` (rule, location, reason, expiry date ≤ 90 days). Type errors in proxy/scripts must be fixed (no baselining) because they are few and block the gate's meaning.

## R13 — Required status checks (open question)
- **Decision**: After the baseline is green, enable branch protection requiring: `typecheck-app`, `typecheck-proxy`, `typecheck-scripts`, `lint`, `format-check`, `test-coverage`, `audit`, `gitleaks`, `codeql`. Manual GitHub setting; documented in quickstart. Not automatable from the repo with current permissions.
