---
name: speckit-guardrails-testplan
description: Generate or update the QA test plan for the current feature from its spec, plan, tasks and enabled profiles (traceability, test cases, NFR and security tests, device/browser matrix, results)
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: org-speckit
  source: guardrails:commands/testplan.md
  version: 1.0.0
user-invocable: true
disable-model-invocation: false
---

# QA test plan

Create `specs/<feature>/testplan.md`, owned by QA. Re-running updates it and keeps recorded results.

## User Input

$ARGUMENTS

Optional: environment name, release/version, or focus areas.

## Steps

1. Run `.specify/extensions/guardrails/context.md`; read `spec.md`, `plan.md`, `tasks.md`, `contracts/`, and `review.md` if present.
2. Build the plan:

   ```markdown
   # Test Plan: <feature>
   **Release**: <version> · **Environment(s)**: <envs> · **QA owner**: <from config owners.qa>
   ## Scope
   In scope / out of scope (from spec), risks (from plan threat model and NFRs)
   ## Traceability
   | Requirement / Scenario | Test case IDs | Level (unit/integration/contract/e2e/manual) | Automated? | Status |
   ## Test cases
   ### TC-001 <title>
   - Requirement: US1 / AS1 / FR-003
   - Preconditions, Steps, Expected result, Test data (synthetic only)
   ## Non-functional tests
   | NFR | Method/tool | Target | Result |
   ## Security & privacy tests
   (from security.md and enabled profiles' Required tasks; e.g. authz/IDOR, token tampering, open redirect, header spoofing, PII-in-logs check, erasure/export)
   ## Compatibility matrix
   (browsers / OS versions / devices / runtimes from spec NFRs and mobile/sdk profiles)
   ## Accessibility tests
   ## Entry and exit criteria
   ## Results and defects
   | Run date | Build | Passed | Failed | Blocked | Defects |
   ## QA sign-off
   Gate mode: <from config> · Approver: · Date: · Decision:
   ```

3. Every acceptance scenario MUST have at least one test case; mark gaps clearly.
4. Use only synthetic test data; never real personal data.
5. Summarise coverage (scenarios covered / total, automated %) and open gaps.