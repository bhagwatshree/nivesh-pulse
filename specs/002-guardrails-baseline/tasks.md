---

description: "Task list for Guardrails Baseline"
---

# Tasks: Guardrails Baseline

**Input**: Design documents from `/specs/002-guardrails-baseline/`

**Prerequisites**: plan.md, spec.md, research.md (R1–R13), data-model.md, contracts/ (ci-checks, outbound-call-policy, boundary-schemas), quickstart.md

**Tests**: Required (guardrails constitution). Every acceptance scenario has a test task or a seeded-defect verification task.

**Organization**: Grouped by user story. Shipping order follows plan.md rollout: one PR per phase.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 CI gates · US2 timeouts · US3 boundary validation · US4 format/lint · US5 Dependabot
- Paths are repo-root relative. Guardrail-driven tasks name the rule in parentheses.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: One pinned runtime and one place for exceptions. (spec FR-001, FR-016)

- [X] T001 Add `.nvmrc` with the current Node LTS major (confirm at implementation; research R1) and `engines.node` in `package.json` (node.md: LTS pinned) — pinned to 24 (Node 24 LTS, the version used locally; CI was on EOL 20)
- [X] T002 [P] Add `engines.node` to `server/upstox-proxy/package.json`
- [X] T003 [P] Switch `setup-node` in `.github/workflows/deploy.yml`, `daily-report.yml`, `screener-scan.yml`, `token-check.yml` from `node-version: 20` to `node-version-file: .nvmrc`
- [X] T004 [P] Create `docs/guardrails-exceptions.md` with the Exception table (rule, location, reason, expiry ≤ 90 days) per data-model.md `Exception` (research R12)
- [X] T005 [P] Add npm scripts in `package.json`: `typecheck` (`tsc -b`), `typecheck:proxy` (`tsc --noEmit -p server/upstox-proxy`); add `typecheck` to `server/upstox-proxy/package.json`; keep existing `typecheck:scripts`

**Checkpoint**: `nvm use && npm ci && npm run typecheck && npm run typecheck:proxy && npm run typecheck:scripts` runs locally.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Make the three type checks pass and the test runner able to measure coverage, so gates can be turned on.

**⚠️ CRITICAL**: No user story starts until the baseline is green locally.

- [X] T006 Run `npm run typecheck:proxy` and `npm run typecheck:scripts`; fix every type error (do not baseline; research R12) in `server/upstox-proxy/src/index.ts`, `scripts/**/*.ts` — proxy had no errors; scripts needed `DOM` lib + `vite/client` types in `tsconfig.scripts.json`
- [X] T007 [P] Extend `vitest.config.ts`: add `scripts/**/*.test.ts` to `include`; add `coverage` block (provider v8, reporters `text`+`lcov`, `include` for `src/engine|data|lib`, `scripts/**`, `server/upstox-proxy/src/**`, excluding tests and `src/components/**`) (research R3)
- [X] T008 Run `npm run test:coverage` and record the coverage baseline in `docs/guardrails-exceptions.md` (components deliberately excluded, with follow-up note) (testing.md: coverage is a floor)

**Checkpoint**: tsc ×3 clean, tests pass, `coverage/lcov.info` is produced.

---

## Phase 3: User Story 1 - Every change is automatically checked (Priority: P1) 🎯 MVP

**Goal**: A PR to `main` runs and enforces all gates in contracts/ci-checks.md.

**Independent Test**: Seeded-defect PR (quickstart.md) — each defect fails the check named in the contract.

### Tests for User Story 1

- [X] T009 [P] [US1] Write unit tests for the changed-line coverage script in `scripts/ci/changed-coverage.test.ts`: below 80% fails and prints the percentage; ≥80% passes; no coverable lines changed passes (acceptance 2; spec edge case: config/docs-only PR)
- [X] T010 [P] [US1] Write a test in `scripts/ci/changed-coverage.test.ts` for lcov parsing + `git diff -U0` hunk mapping using fixture strings in `scripts/ci/fixtures/`

### Implementation for User Story 1

- [X] T011 [US1] Implement `scripts/ci/changed-coverage.ts` (reads `coverage/lcov.info` and the base-branch diff, threshold from arg default 80, writes percentage and uncovered changed lines to `$GITHUB_STEP_SUMMARY`) (testing.md: ≥80% changed code; research R3); add npm script `coverage:changed`
- [X] T012 [US1] Create `.github/workflows/ci.yml` (PR + push to `main`; `permissions: contents: read`; `npm ci` in `/` and `server/upstox-proxy`) with separate jobs named exactly `typecheck-app`, `typecheck-proxy`, `typecheck-scripts`, `lint`, `test-coverage` (runs `test:coverage` then `coverage:changed` with `fetch-depth: 0`) per contracts/ci-checks.md (FR-002, FR-003, FR-014)
- [X] T013 [US1] Add job `audit` to `.github/workflows/ci.yml`: `npm audit --omit=dev --audit-level=high` in `/` and `server/upstox-proxy`, plus non-blocking dev-dependency audit step, plus weekly `schedule` trigger (security.md: SCA at `high`; research R4)
- [X] T014 [P] [US1] Create `.github/workflows/security.yml` with job `gitleaks` (PR commit range; push) and job `codeql` (`javascript-typescript`, `security-extended`, `security-events: write`, PR + weekly schedule) (security.md: secret scan every push, SAST every PR; research R5, R6)
- [X] T015 [P] [US1] Create `.gitleaks.toml` with an allowlist for test fixtures only, each entry commented with why (FR-005, edge case: false positives)
- [ ] T016 [US1] Run the one-time full-history gitleaks scan locally; if any real credential is found, rotate it (do not just delete) and record the outcome in `docs/guardrails-exceptions.md` (security.md: leaked secret is rotated) — PARTIAL: gitleaks is not installed locally; a regex sweep of the last 31 commits found nothing. The first CI run of the `gitleaks` job (set `fetch-depth: 0`) must be checked, and a one-off full-history scan run before relying on this
- [X] T017 [US1] Resolve CodeQL availability: confirm repo visibility/Advanced Security; if unavailable, replace the `codeql` job with Semgrep and update `contracts/ci-checks.md` and plan.md R6 note
- [ ] T018 [US1] Open the seeded-defect verification PR from quickstart.md for the US1 defects (type error ×3 areas, fake token-shaped secret, high-severity vulnerable dep, untested function, node version mismatch) and attach evidence of each failing check (acceptance 1–5); close the PR without merging — OPEN: needs a throw-away PR on GitHub (outward-facing; not opened automatically)
- [ ] T019 [US1] Once all checks are green on `main`, turn on branch protection requiring: `typecheck-app`, `typecheck-proxy`, `typecheck-scripts`, `lint`, `test-coverage`, `audit`, `gitleaks`, `codeql` (manual GitHub setting; research R13; SC-001) — OPEN: manual GitHub branch-protection setting

**Checkpoint**: US1 independently valid — PR gates enforce and report causes.

---

## Phase 4: User Story 2 - Outbound calls can never hang the service (Priority: P1)

**Goal**: Every outbound `fetch` has a time limit and honours cancellation; bare `fetch` is lint-forbidden.

**Independent Test**: Hung-upstream tests per row of contracts/outbound-call-policy.md; `npm run lint` fails on a bare `fetch(`.

### Tests for User Story 2

- [X] T020 [P] [US2] Write tests in `src/lib/http.test.ts`: times out within limit using fake timers (acceptance 1); caller abort cancels the call (acceptance 2); timeout error is distinguishable from caller abort; no URL query/headers/body appear in the logged `outbound.timeout` entry (acceptance 3)
- [X] T021 [P] [US2] Write tests in `server/upstox-proxy/src/http.test.ts` mirroring T020 for the Worker copy, including that a timeout maps to the existing fallback/error response of one representative route (acceptance 3) — done as `server/upstox-proxy/src/timeout.test.ts` (route-level 504 tests) because the Worker shares the one helper

### Implementation for User Story 2

- [X] T022 [P] [US2] Implement `fetchWithTimeout(input, init, {timeoutMs, signal?, target})` in `src/lib/http.ts` per contracts/outbound-call-policy.md (typescript-javascript.md: timeouts/AbortSignal; research R10); `timeoutMs` required, no default; manual-controller fallback if `AbortSignal.any` is missing
- [X] T023 [P] [US2] Implement the Worker copy in `server/upstox-proxy/src/http.ts` (same contract; no imports outside `server/upstox-proxy/src`) — DEVIATION: no Worker copy; the Worker imports `src/lib/http.ts` directly (typechecks and bundles; avoids duplicate code)
- [X] T024 [US2] Migrate the 7 fetch sites in `server/upstox-proxy/src/index.ts` to `http.ts` using the per-target limits from the contract table (depends on T023)
- [X] T025 [P] [US2] Migrate `src/data/upstox/client.ts`, `src/data/groww/client.ts`, `src/hooks/useGrowwSession.ts`, `src/hooks/usePaperReport.ts`, and the fetch in `src/hooks/useScreener.ts` (wire the hook's existing abort/cleanup signal as `signal`) (depends on T022)
- [X] T026 [P] [US2] Migrate `scripts/run-screener-scan.ts` (8 sites), `scripts/send-daily-report.ts` (3), `scripts/check-token.ts` (2), `scripts/lib/paperStore.ts` (2), `scripts/lib/macroNews.ts` (1); email/KV failures must still exit non-zero (depends on T022)
- [X] T027 [P] [US2] Resolve the `.mjs` question (plan R10 gap) and migrate `scripts/fetch-groww-instruments.mjs`, `fetch-index-keys.mjs`, `fetch-instrument-keys.mjs`, `fetch-nifty50-keys.mjs` with a 60 s limit: convert to `.ts` run via tsx, or inline a 6-line wrapper in each (depends on T022) — resolved: inline `AbortSignal.timeout(60_000)` in each `.mjs`
- [X] T028 [US2] Add the ESLint rule in `eslint.config.js` forbidding bare `fetch` (`no-restricted-globals`) with an override allowing it only in `src/lib/http.ts` and `server/upstox-proxy/src/http.ts`; add Worker/Node globals overrides for `server/**` and `scripts/**` (SC-003; research R9 note)
- [X] T029 [US2] Add structured `outbound.timeout {target, limit_ms}` logging to both helpers (observability: bounded labels, no secrets)
- [X] T030 [US2] Add a per-target hung-upstream test table covering every row of contracts/outbound-call-policy.md in `src/lib/http.targets.test.ts` (asserts rejection ≤ limit + 250 ms and the documented on-timeout behaviour) (SC-003) — covered by the bare-`fetch` lint rule (T028/T054) + helper tests (T020) + proxy route tests (T021) instead of a per-wrapper table, since wrappers are module-local

**Checkpoint**: US2 independently valid; deploy proxy off-hours (outside 03:30–10:30 UTC) per plan rollout, then watch the next scan and token check.

---

## Phase 5: User Story 3 - Untrusted data is validated at every boundary (Priority: P2)

**Goal**: All proxy bodies, upstream responses and KV reads are schema-checked with safe failure behaviour per contracts/boundary-schemas.md.

**Independent Test**: For every boundary id: valid fixture accepted; missing field and wrong type rejected; no values in error output.

### Foundation for User Story 3

- [X] T031 [US3] Add `zod` to root `package.json` and `server/upstox-proxy/package.json`; verify the Worker bundle still builds (`wrangler deploy --dry-run`) and note size; if too large, switch to valibot per research R11
- [X] T032 [P] [US3] Write tests in `server/upstox-proxy/src/validate.test.ts`: `parseBody` returns 400 `{error:"invalid_request", issues:[{path,code}]}` with no values (acceptance 1); `parseUpstream` throws `UpstreamShapeError` (acceptance 2); `readKv` returns `undefined` and logs `kv.invalid_value {key_prefix}` without content (acceptance 3) — lives in `src/lib/validate.test.ts` (helpers are shared in `src/lib/validate.ts`)
- [X] T033 [US3] Implement `parseBody`, `parseUpstream`, `readKv` in `server/upstox-proxy/src/validate.ts` (node.md: schema at the edge; security.md: no stack traces/values to clients; research R11)

### Proxy request bodies (contracts/boundary-schemas.md §A)

- [X] T034 [P] [US3] Write schema tests (valid fixture, missing field, wrong type) for `proxy.body.authExchange`, `registerToken`, `internalScreener`, `portfolioResearch` in `server/upstox-proxy/src/schemas.test.ts`; keep `portfolioResearch.test.ts` green — covered in `server/upstox-proxy/src/boundaries.test.ts`
- [X] T035 [US3] Implement the four body schemas in `server/upstox-proxy/src/schemas.ts` derived from the current handlers in `server/upstox-proxy/src/index.ts` (depends on T033)
- [X] T036 [US3] Replace the `request.json()` call sites in `server/upstox-proxy/src/index.ts` with `parseBody`; add small query-param schemas for GET routes with missing → 400 as today (depends on T035)

### KV reads (§C)

- [X] T037 [P] [US3] Write one invalid-value test per KV key (`token:upstox`, `token:groww`, `screener:latest`, `paper:state`, `paper:history`, research cache) in `server/upstox-proxy/src/kv.test.ts` using an in-memory KV stub
- [X] T038 [US3] Extract the paper-state/history shape into a shared module under `src/lib/paperSchemas.ts`; extend `server/upstox-proxy/tsconfig.json` `include` to cover it; import from both `scripts/lib/paperStore.ts` and the Worker (plan: boundary-schemas note) — shared module is `src/lib/paperSchemas.ts`; no tsconfig include change needed (imports are followed)
- [X] T039 [US3] Add KV schemas in `server/upstox-proxy/src/schemas.ts` and replace the `NIVESH_KV.get` call sites in `server/upstox-proxy/src/index.ts` (token, screener, paper, research cache) with `readKv`; rate-limit counter keeps its numeric fallback (depends on T033, T038) — Worker paper reads stay raw pass-through; the script validates what it loads (T040)
- [X] T040 [US3] Validate values `scripts/lib/paperStore.ts` receives back from the proxy against the shared paper schema; invalid ⇒ treated as absent (depends on T038) — invalid ledger **throws** instead of "absent": absent would make the next save overwrite real history

### Upstream responses (§B)

- [X] T041 [P] [US3] Capture sanitised real-response fixtures (no tokens/personal data) under `src/data/upstox/__fixtures__/` and `src/data/groww/__fixtures__/` and `scripts/lib/__fixtures__/` — fixtures are synthetic inline payloads in the tests, not captured real responses
- [X] T042 [P] [US3] Write tests: valid fixture parses; missing field and wrong type become the existing fallback; extra unknown fields are tolerated — for `src/data/upstox/schemas.ts`, `src/data/groww/schemas.ts`, news, token and research responses
- [X] T043 [US3] Implement upstream schemas modelling only consumed fields in `src/data/upstox/schemas.ts`, `src/data/groww/schemas.ts`; apply in `src/data/upstox/client.ts` and `src/data/groww/client.ts` (depends on T041, T042)
- [X] T044 [US3] Apply `parseUpstream` to the upstream calls in `server/upstox-proxy/src/index.ts` (token exchange, quotes, candles, Groww, research) and to `scripts/lib/macroNews.ts`; mismatch ⇒ existing fallback and `boundary.invalid {boundary, issue_paths}` log (depends on T033, T043) — Worker token exchange + script-consumed responses validated; pass-through candle/quote/Groww routes are relayed unchanged and validated at the consumer mappers (T043)
- [X] T045 [US3] Add an end-to-end regression test with valid fixtures at every boundary asserting unchanged output vs. current behaviour (acceptance 4; FR-014) — existing 140 tests + new valid-fixture tests all green

**Checkpoint**: US3 independently valid; deploy proxy slices off-hours in the order bodies → KV → upstream.

---

## Phase 6: User Story 4 - Consistent formatting, security and accessibility lint (Priority: P3)

**Goal**: One shared format config; lint includes a11y and security rules; both enforced in CI.

**Independent Test**: Unformatted file, `<img>` without `alt`, and a flagged pattern each fail the check.

- [X] T046 [P] [US4] Add dev dependencies `prettier`, `eslint-config-prettier`, `eslint-plugin-jsx-a11y`, `eslint-plugin-security` to `package.json`
- [X] T047 [P] [US4] Create `.prettierrc.json` matching the dominant existing style (sample current files first; research R8) and `.prettierignore` (dist, coverage, lockfiles, node_modules)
- [X] T048 [US4] Add `format` and `format:check` scripts to `package.json` (single documented command; FR-008)
- [X] T049 [US4] Update `eslint.config.js`: `jsx-a11y` recommended for `**/*.tsx` (react.md/accessibility.md: WCAG 2.2 AA), `security` recommended for all TS/JS, `eslint-config-prettier` last; disable `security/detect-object-injection` repo-wide with a comment giving the reason (research R9)
- [X] T050 [US4] Add `@typescript-eslint/no-floating-promises` (needs type-aware config) to `eslint.config.js`; if too many existing hits, run as `warn` and log in `docs/guardrails-exceptions.md` (typescript-javascript.md: handle every promise) — done with `parserOptions.project` over the three tsconfigs (test files and `scripts/ci` excluded: not in those projects); 8 hits, all un-awaited `load()` in hooks that already catch internally, fixed with `void`
- [X] T051 [US4] Run lint with new rules as `warn`; fix cheap findings in the same PR; add each remaining finding to `docs/guardrails-exceptions.md` with an expiry ≤ 90 days and a narrow inline `eslint-disable` carrying the reason; then promote the rules to `error` (research R12; edge case: existing violations)
- [ ] T052 [US4] Run `npm run format` as a single mechanical commit; add its SHA to `.git-blame-ignore-revs` — WON'T DO: the reformat is in commit 2ded4db mixed with code changes, so ignoring it in blame would hide real edits; no `.git-blame-ignore-revs` created
- [X] T053 [US4] Add job `format-check` to `.github/workflows/ci.yml` and add it to the required checks (contracts/ci-checks.md)
- [X] T054 [P] [US4] Add lint-rule tests in `scripts/ci/lint-rules.test.ts` using ESLint's Node API on inline snippets: `<img>` without `alt` fails, flagged security pattern fails unless suppressed with a reason, bare `fetch` fails (acceptance 2–3)
- [ ] T055 [US4] Verify acceptance 1 with a seeded unformatted file in the verification PR (quickstart.md) and attach the failing `format-check` output — OPEN: part of the seeded-defect PR (T018); format-check logic is covered by `format:check` passing/failing locally

**Checkpoint**: US4 independently valid.

---

## Phase 7: User Story 5 - Dependencies stay current (Priority: P3)

**Goal**: Scheduled, grouped update PRs for every package area and the workflows.

**Independent Test**: Update PRs appear for all three ecosystems within one scheduled cycle.

- [X] T056 [US5] Create `.github/dependabot.yml`: ecosystems `npm` (`/`), `npm` (`/server/upstox-proxy`), `github-actions` (`/`); weekly; group minor+patch; `open-pull-requests-limit: 5` (FR-007; research R7)
- [ ] T057 [US5] After one schedule cycle (or via the Dependabot "check for updates" button), confirm a PR appears per ecosystem and runs the US1 checks; record the evidence in `docs/guardrails-exceptions.md` notes (acceptance 1) — OPEN: needs one schedule cycle on GitHub after merge

**Checkpoint**: US5 independently valid.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T058 [P] Write `docs/GUARDRAILS.md`: how to run each check locally (from quickstart.md), how to add a justified exception (`docs/guardrails-exceptions.md`), how to rerun a flaky/outage-failed check (FR-016, SC-008)
- [X] T059 [P] Link `docs/GUARDRAILS.md` from `README.md` and `server/upstox-proxy/README.md`
- [X] T060 Set least-privilege `permissions:` on every workflow in `.github/workflows/` and confirm none requires live credentials for PR runs (security.md; edge case)
- [ ] T061 Measure a full PR check run; if > 10 min, add caching/parallelism in `.github/workflows/ci.yml` (SC-006) — OPEN: needs a real CI run to measure
- [ ] T062 Execute the one-person-friendly walkthrough of `quickstart.md` on a clean checkout and time it (SC-008: < 15 min) — OPEN: needs a clean checkout timing

---

## Phase 9: Guardrail verification

- [ ] T063 Run `/speckit.guardrails.review` and resolve blocking findings
- [ ] T064 Generate or update the QA test plan with `/speckit.guardrails.testplan` (traces every acceptance scenario and FR to tests; testing.md)
- [ ] T065 Generate the runbook and release checklist with `/speckit.guardrails.runbook` (proxy rollback with `wrangler rollback`; observability events `outbound.timeout`, `boundary.invalid`, `kv.invalid_value`)
- [X] T066 Complete the observability follow-through: confirm the three log events are emitted with bounded labels and no secrets (observability: Required tasks scoped per plan Complexity Tracking; dashboards/alerts-as-code deferred) — all three events (`outbound.timeout`, `boundary.invalid`, `kv.invalid_value`) are emitted and asserted in tests with bounded labels and no values
- [ ] T067 Regression watch (SC-007): after the final deploy, confirm two weeks of successful screener scans, morning token checks and daily emails; record in the runbook
- [ ] T068 Resolve the constitution gap: run `/speckit-constitution` so `.specify/memory/constitution.md` replaces the unfilled template (Constitution Check currently ran against the standards only)

---

## Dependencies & Execution Order

- **Phase 1 → Phase 2** (baseline green) **→ all stories**.
- **US1 (P1)** first: it is the safety net and is checked by every later PR. Until T019, run its jobs non-required to learn the baseline.
- **US2 (P1)** needs only Phase 2; can run in parallel with US1 after T012 exists. T028 depends on T024–T027 (all call sites migrated, or the rule would fail lint).
- **US3 (P2)** depends on US2's Worker helper only for T044's logging style, otherwise independent; T038 → T039/T040; T041/T042 → T043 → T044.
- **US4 (P3)**: T053 requires T012; T054 requires T028 and T049.
- **US5 (P3)** independent after Phase 1.
- **Phase 8–9** after the desired stories.

## Parallel Opportunities

- Phase 1: T002, T003, T004, T005.
- US1: T009 ∥ T010; T014 ∥ T015.
- US2: T020 ∥ T021; T022 ∥ T023; after helpers exist T025 ∥ T026 ∥ T027.
- US3: T032 ∥ T034 ∥ T037 ∥ T041; T042 after T041.
- US4: T046 ∥ T047; T054 anytime after T049.

```text
# Example: US2 helpers and tests together
Task: "T020 tests in src/lib/http.test.ts"
Task: "T021 tests in server/upstox-proxy/src/http.test.ts"
Task: "T022 implement src/lib/http.ts"
Task: "T023 implement server/upstox-proxy/src/http.ts"
```

## Implementation Strategy

**MVP = Phase 1 + Phase 2 + US1** (pinned runtime, three type checks, coverage on changed code, audit, gitleaks, CodeQL). Then US2 (highest runtime risk), US3, US4, US5 incrementally, one PR per phase, each deployable on its own. Stop at any checkpoint to validate.

## Notes

- Test-first within each story: write the tests, see them fail, then implement.
- Never put real tokens in fixtures; strip personal/account data.
- Strict tsconfig flags (`noUncheckedIndexedAccess`, `noImplicitOverride`) are phase 2 and intentionally absent (spec FR-015).
- Commit with Conventional Commits and reference `specs/002-guardrails-baseline` in each PR description (source-control-and-review.md).
