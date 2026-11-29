# Feature Specification: Guardrails Baseline

**Feature Branch**: `try-speckit` (spec directory independent of branch)

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: "Work type: automation. Bring the InvestMentApp repo up to the guardrails baseline: pin Node LTS; add Dependabot, npm audit, gitleaks and CodeQL to CI; run tsc for app, server/upstox-proxy and scripts in CI; add coverage with an 80% bar on changed code; add Prettier, eslint-plugin-jsx-a11y and eslint-plugin-security; add timeouts/AbortSignal to all outbound fetch calls; introduce zod validation for request bodies, upstream responses and KV reads. Strict tsconfig flags are phase 2."

## User Scenarios & Testing *(mandatory)*

The "users" here are the maintainer opening pull requests and the people relying on the app and its trading proxy. Tools the maintainer named are recorded only in the Input line; the stories and requirements describe outcomes.

### User Story 1 - Every change is automatically checked for breakage and risk (Priority: P1)

When the maintainer opens a pull request, automated checks run on a fixed, pinned runtime and block the merge if the web app, the proxy service or the scripts fail type checking, if new or changed code is under-tested, if a dependency has a serious known vulnerability, if a secret is committed, or if static security analysis finds an issue.

**Why this priority**: This is the safety net that protects the other stories and every future change; the app handles broker credentials and trading decisions.

**Independent Test**: Open a pull request that deliberately introduces (a) a type error in each of the three code areas, (b) a fake secret, (c) a high-severity vulnerable dependency, (d) a new function with no tests. Each must produce a failing check naming the cause.

**Acceptance Scenarios**:

1. **Given** a pull request with a type error in the app, the proxy or the scripts, **When** checks run, **Then** the check fails and identifies the area and error.
2. **Given** a pull request whose changed lines have under 80% test coverage, **When** checks run, **Then** the coverage check fails and reports the actual percentage.
3. **Given** a pull request that commits something resembling a credential, **When** checks run, **Then** the secret scan fails and the merge is blocked.
4. **Given** a dependency with a high or critical advisory, **When** checks run, **Then** the audit check fails; **Given** only low/moderate advisories, **Then** it passes with a warning.
5. **Given** any pull request, **When** checks run, **Then** they use the single pinned runtime version that local development also uses.

---

### User Story 2 - Outbound calls can never hang the service (Priority: P1)

Every call the app, proxy or scripts make to an outside service (broker, market data, email, news, etc.) has a bounded wait and can be cancelled, so a slow or silent upstream causes a clean, reported failure instead of a stuck request or job.

**Why this priority**: A hung call in the proxy or scheduled trading jobs can silently stall quotes, paper trades or the morning login check.

**Independent Test**: Point each outbound call at a simulated upstream that never responds; each must give up within its limit and surface a clear error.

**Acceptance Scenarios**:

1. **Given** an upstream that never replies, **When** any outbound call is made, **Then** it fails with a timeout error within the configured limit.
2. **Given** a caller cancels its request, **When** the outbound call is in flight, **Then** the call is aborted.
3. **Given** a timeout occurs, **When** the failure is handled, **Then** existing fallback behaviour (e.g. cached data, "unavailable" state) still works and no secret is logged.

---

### User Story 3 - Untrusted data is validated at every boundary (Priority: P2)

Incoming request bodies, responses from upstream services and values read back from persistent key-value storage are checked against an explicit shape before use. Malformed data is rejected or treated as missing with a clear error, rather than flowing into trading or display logic.

**Why this priority**: Upstream APIs change without notice and stored values can be stale or corrupt; silent bad data is the main correctness risk once the safety net (Story 1) exists.

**Independent Test**: Feed each boundary a well-formed payload, a payload missing a field, and a payload with a wrong type; only the well-formed one is accepted.

**Acceptance Scenarios**:

1. **Given** a request body with a missing or wrongly-typed field, **When** it reaches the proxy, **Then** it is rejected with a client-error response that names the offending field and does not echo secrets.
2. **Given** an upstream response that does not match the expected shape, **When** it is processed, **Then** it is treated as an upstream failure and the existing fallback applies.
3. **Given** a stored value that fails validation, **When** it is read, **Then** it is treated as absent (and the event is logged without sensitive content) instead of crashing.
4. **Given** valid data at every boundary, **When** the app runs, **Then** behaviour is unchanged from today.

---

### User Story 4 - Code style and security/accessibility lint are enforced consistently (Priority: P3)

Formatting is automatic and uniform, and lint rules flag common insecure patterns and accessibility mistakes in the user interface, both locally and in the pull-request checks.

**Why this priority**: Reduces review noise and catches classes of defects early, but is lower risk than Stories 1–3.

**Independent Test**: Introduce a mis-formatted file, an image without alternative text, and an unsafe pattern flagged by the security rules; each is reported by the checks.

**Acceptance Scenarios**:

1. **Given** unformatted code, **When** the format check runs, **Then** it fails and the fix is a single documented command.
2. **Given** a UI element that violates an accessibility rule, **When** lint runs, **Then** it fails.
3. **Given** a flagged insecure pattern, **When** lint runs, **Then** it fails unless explicitly suppressed with a written reason.

---

### User Story 5 - Dependencies stay current without manual hunting (Priority: P3)

Dependency update proposals arrive automatically on a schedule for every package area in the repo and for the CI workflows themselves, grouped to limit noise.

**Why this priority**: Keeps the audit from failing later, but is not urgent on day one.

**Independent Test**: After enabling, confirm update proposals appear for the app, the proxy, the scripts and the workflows within one scheduled cycle.

**Acceptance Scenarios**:

1. **Given** an outdated dependency in any package area, **When** the schedule runs, **Then** an update pull request is opened and passes through the same checks as any other.

---

### Edge Cases

- Existing code already violates the new rules (type errors, lint findings, unformatted files, missing validation): the baseline must be reachable without a flag-day rewrite; pre-existing findings are either fixed or recorded as explicit, time-boxed exceptions.
- Coverage on changed code when a pull request touches only configuration or docs: the bar must not block it.
- Long-running legitimate calls (e.g. large data fetches) need per-call limits rather than one global value.
- Validation of upstream responses must tolerate harmless extra fields so benign upstream additions do not cause outages.
- Scanner or update-service outages or rate limits must not make unrelated pull requests permanently unmergeable (there is a clear way to re-run).
- Secret scan false positives (test fixtures, sample tokens) need a documented allowlist.
- Scheduled trading/paper-trading jobs must keep running during rollout; no check should require live credentials.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The repo MUST declare one long-term-support runtime version that local development and all CI jobs use.
- **FR-002**: CI MUST run a type check, as a separate named check, for each of the web app, the proxy service and the scripts, and fail the pull request on any error.
- **FR-003**: CI MUST measure test coverage on new and changed code and fail when it is below 80%.
- **FR-004**: CI MUST audit dependencies for known vulnerabilities and fail at high severity or above.
- **FR-005**: CI MUST scan the repository, including commits added by the pull request, for committed secrets and fail on findings, with a documented allowlist for false positives.
- **FR-006**: CI MUST run static security analysis of the source code on pull requests and on a regular schedule, and surface findings to the maintainer.
- **FR-007**: Automated dependency-update proposals MUST be configured for the app, proxy, scripts and CI workflows.
- **FR-008**: Code formatting MUST be defined by a single shared configuration, checkable in CI and fixable with one command.
- **FR-009**: Lint MUST include accessibility rules for the UI and security-pattern rules for all code, and fail CI on violations.
- **FR-010**: Every outbound network call in the app, proxy and scripts MUST have an explicit time limit and MUST be cancellable.
- **FR-011**: Request bodies received by the proxy MUST be validated against an explicit schema; invalid input MUST yield a client-error response with a safe message.
- **FR-012**: Responses from every upstream service MUST be validated before use; mismatches MUST be handled as upstream failures using existing fallbacks.
- **FR-013**: Values read from persistent key-value storage MUST be validated; invalid values MUST be treated as absent and logged without sensitive content.
- **FR-014**: Enabling these checks MUST NOT change user-visible behaviour for valid inputs.
- **FR-015**: Stricter type-checking compiler options are explicitly OUT of scope (phase 2).
- **FR-016**: Developer documentation MUST describe how to run each check locally and how to request a justified exception.

### Key Entities

- **Check**: a named automated gate on a pull request (type check, coverage, audit, secret scan, code analysis, lint, format) with pass/fail and a reason.
- **Exception**: a recorded, justified, time-boxed waiver of a finding (suppression, allowlist entry or baseline).
- **Boundary schema**: the declared shape for one request body, upstream response or stored value.
- **Outbound call policy**: the time limit and cancellation rule for one external call.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of pull requests to the main branch run every required check (type check for each of 3 code areas, coverage, audit, secret scan, code analysis, lint/format), and merging is blocked while any required check fails.
- **SC-002**: Seeded defects (one per check category) are caught 100% of the time in a verification pull request.
- **SC-003**: 0 outbound calls without a time limit remain (verified by a repo-wide rule), and simulated hung upstreams fail within their limit in 100% of tested calls.
- **SC-004**: 100% of proxy request bodies, upstream responses and stored-value reads are covered by a boundary schema, with a malformed-input test for each.
- **SC-005**: Coverage on changed code is at least 80% on every merged pull request after rollout.
- **SC-006**: A full pull-request check run completes in under 10 minutes for a typical change.
- **SC-007**: Existing scheduled jobs (quotes, paper trading, morning login check, daily email) show no increase in failures during the two weeks after rollout.
- **SC-008**: A new contributor can run every check locally from the documentation in under 15 minutes.

## Assumptions

- Single maintainer; the repo is hosted on a platform that provides hosted CI, code analysis, secret scanning and dependency-update services at no extra cost for this repo.
- "Changed code" is measured relative to the pull request's base branch.
- The current LTS line at implementation time is the pin target; later LTS bumps arrive through the update proposals.
- Validation tolerates unknown extra fields but rejects missing or mistyped required ones.
- Per-call time limits start at sensible defaults (seconds for quote/market calls, longer for email/bulk calls) and are tuned during planning.
- Pre-existing lint/format/type findings are fixed or baselined as part of rollout; the exact split is a planning decision.
- Stricter compiler options are deferred to a follow-up spec (phase 2).
- No new personal data is collected or stored by this work.

## Work Type & Guardrails *(mandatory)*

**Work Type**: automation

**Guardrails Applied**: typescript-javascript, node, react → built-in default baseline (no project or company overrides present); profiles: observability (enabled in config); pii-gdpr, identity, cloud, mobile, sdk off (none newly required); enforcement: strict.

## Non-Functional Requirements *(mandatory; mark N/A with a reason)*

- **NFR-001 Performance**: Added checks keep pull-request feedback under 10 minutes; validation and time limits add no user-noticeable latency to quote or trading flows.
- **NFR-002 Availability/Reliability**: No outbound call can block longer than its limit; upstream or storage failures degrade to existing fallbacks rather than errors.
- **NFR-003 Security**: Secrets are never committed or logged; no high/critical known-vulnerable dependencies; static analysis is clean or excepted; validation errors never echo secrets or tokens.
- **NFR-004 Accessibility**: WCAG 2.2 AA is the target; this work enforces it via lint on the UI and does not itself change visible UI.
- **NFR-005 Compatibility**: One pinned LTS runtime across local, CI and the proxy's deployment target; existing API contracts for valid requests are unchanged.
- **NFR-006 Observability**: At least 99% of pull-request check runs produce a conclusive pass/fail (not an infrastructure failure); validation and timeout failures are logged and countable (see profile section).

## Profile Requirements *(conditional: include only sections for enabled profiles)*

### Observability *(observability)*

- **What "working" means (SLI/SLO)**: (1) Checks give a conclusive pass/fail on at least 99% of pull-request runs; (2) outbound-call timeouts and boundary-validation rejections are visible in service logs with the call or boundary name, so a rise can be spotted. Alerting beyond logs is deferred to planning.
- **Business events worth measuring**: count of upstream timeouts per service; count of schema-validation failures per boundary; count of invalid stored values discarded; coverage percentage on merged changes.
