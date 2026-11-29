# Testing and Quality: applies to every project

**Baseline**: Test pyramid / testing trophy practice · ISO/IEC 25010 quality characteristics for non-functional requirements · ISTQB terminology · consumer-driven contract testing (Pact or schema-based) for service boundaries.

## Traceability

- MUST trace every acceptance scenario in `spec.md` to at least one automated test (or a documented manual test when automation is impossible). The test plan records the mapping.
- MUST trace every functional requirement (FR-xxx) to tasks and tests; `/speckit.analyze` reports gaps.

## Levels

| Level | What | Expectation |
|---|---|---|
| Unit | Pure logic, no I/O | Fast, many, run on every commit |
| Integration | Real DB/queue/cloud emulators (Testcontainers, LocalStack) | Run on every PR |
| Contract | API/SDK/event schemas between components | Run on every PR for both provider and consumer |
| End-to-end | Critical user journeys only | Run before release; on mobile, on real devices or the device farm |
| Non-functional | Performance, security, accessibility, resilience | As defined in the plan's NFR section |

## Rules

- MUST meet `quality.coverage_changed_code` line coverage on new/changed code; coverage is a floor, not a goal.
- MUST write a failing test that reproduces a bug before fixing it.
- MUST keep tests deterministic: no real clocks, random seeds or network unless the test is about them; flaky tests are quarantined and ticketed within one day.
- MUST NOT use production personal data in tests; use synthetic or properly anonymised data.
- SHOULD include negative and abuse cases (invalid input, expired tokens, permission denied) for every security-relevant story.
- SHOULD define performance budgets (latency p95/p99, throughput, app start time, bundle size) in the plan and test them for user-facing changes.

## Definition of Done (feature)

- [ ] All acceptance scenarios pass in CI
- [ ] Coverage, lint, SAST, SCA gates green
- [ ] NFR tests in the plan executed and recorded
- [ ] Test plan updated with results and known gaps
