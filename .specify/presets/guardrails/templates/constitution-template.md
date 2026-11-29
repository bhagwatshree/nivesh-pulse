# [PROJECT_NAME] Constitution

<!--
  Generated from the org-speckit guardrails preset.
  /speckit.constitution fills the placeholders, adds the rules of each enabled
  profile (.specify/extensions/guardrails/profiles/*.md → "Constitution rules"),
  and records which coding standard applies to each language.
  Edit freely: this file belongs to the project. Keep principles testable.
-->

## Core Principles

### I. Specification First
Every change of meaningful size starts from a specification (`spec.md`) that states the user value, acceptance scenarios and non-functional requirements, and is approved at the product gate before planning. Small fixes may use the bug workflow or an ordinary ticket.

### II. Standards-Compliant Code
Code follows the effective coding standard for its language, resolved as: project tweaks → company standard → built-in default baseline (see `.specify/extensions/guardrails/standards/README.md`). Linters and formatters that encode the standard run in CI and must pass.

[LANGUAGE_STANDARDS_TABLE]
<!-- Example:
| Language | Standard in effect | Source |
|---|---|---|
| Java | Google Java Style + SEI CERT + company/java.md | company (extend) |
| TypeScript | typescript-eslint strict + Prettier | default |
-->

### III. Secure by Design (NON-NEGOTIABLE)
Security follows OWASP ASVS at the level stated in Governance. Authorization is enforced on the server and denies by default. No secrets in code, config, images or logs. Dependencies, code, containers and IaC are scanned in CI; high and critical findings block release unless formally risk-accepted.

### IV. Tested and Traceable
Every acceptance scenario maps to an automated test (or a documented manual test). New and changed code meets the coverage floor of [COVERAGE]% and tests are deterministic. A bug fix starts with a failing test.

### V. Observable and Operable
Services are instrumented with OpenTelemetry, emit structured logs without personal data, and have SLOs with alerts that link to runbooks. Every release can be rolled back or forward-fixed, and the plan says how.

### VI. Simplicity and Reversibility
Prefer the simplest design that meets the spec. New dependencies, services and abstractions are justified in the plan. Any deviation from a MUST rule is recorded in Complexity Tracking with a reason and owner.

[PROFILE_PRINCIPLES]
<!-- One principle block per enabled profile, condensed from its "Constitution rules".
Example:
### VII. Personal Data Protection (pii-gdpr)
Collect only what a story needs; every personal field has a purpose, lawful basis and retention; no personal data in logs, URLs or analytics; export and erasure work across all stores.
-->

## Delivery Process and Quality Gates

Work types and their flow:

| Work type | Flow |
|---|---|
| Feature | specify → **product gate** → clarify → plan → **design/security/privacy gate** → tasks → analyze → implement → converge → review → **QA gate** → runbook → **ops gate** |
| Automation (CI/CD, test, infra automation) | specify → plan → **design gate** → tasks → implement → review → **ops gate** |
| POC / tool evaluation | assess (intake → research → define → shape) → POC plan → **decision gate** → (go) feature or migration |
| Migration (e.g. tool A → tool B) | migration inventory and parity → **migration gate** → specify → plan → tasks → implement → parallel run → **cutover gate** → decommission |
| Bug fix | bug assess → **assessment gate** → fix → test |

Gate owners: [GATE_OWNERS]
Gate mode: [GATE_MODES] (block = must be approved to proceed; checklist = recorded, not blocking)

Definition of Done: all acceptance scenarios pass in CI; lint, format, SAST, SCA, secret and IaC scans green; coverage floor met; NFR tests in the plan executed; docs, CHANGELOG and runbook updated; required gates approved.

## Governance

- This constitution supersedes conflicting team habits. Plans run a Constitution Check against it before design and again after.
- Enforcement mode: [ENFORCEMENT] (strict = MUST violations block; advisory = recorded as warnings).
- OWASP ASVS level: [ASVS_LEVEL]
- Amendments: proposed in a PR that changes this file, approved by the tech lead (and security/privacy for principles III and profile principles), with the version bumped (MAJOR for removed/redefined principles, MINOR for added principles, PATCH for wording).
- Company standards referenced here are owned by their publishing teams; projects record deviations rather than editing them.

**Version**: [CONSTITUTION_VERSION] | **Ratified**: [RATIFICATION_DATE] | **Last Amended**: [LAST_AMENDED_DATE]
