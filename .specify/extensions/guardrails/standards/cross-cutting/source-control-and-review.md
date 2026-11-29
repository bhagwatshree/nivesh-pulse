# Source Control, Review and Release: applies to every project

**Baseline**: Conventional Commits · Semantic Versioning 2.0.0 · Keep a Changelog · trunk-based development with short-lived branches · DORA metrics for delivery health.

## Branches and commits

- SHOULD work on short-lived feature branches (Spec Kit creates `###-feature-name` branches when the git extension is enabled) merged within days.
- MUST write commits in Conventional Commits format (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `ci:`; `!` or `BREAKING CHANGE:` for breaking changes).
- MUST reference the spec folder or ticket in the PR description.

## Pull requests

- MUST be reviewed by at least one person other than the author (two for security-sensitive paths defined in CODEOWNERS).
- MUST pass all CI gates: build, tests, coverage, lint/format, SAST, SCA, secret scan, IaC scan.
- SHOULD stay small (guide: under ~400 changed lines excluding generated files).
- AI-assisted changes are reviewed to the same bar; the author owns the code.
- PR description MUST state: what and why, link to `spec.md`/`plan.md`, test evidence, rollout/rollback notes.

## Releases

- MUST version artifacts with SemVer and keep a CHANGELOG for anything consumed by others (SDKs, APIs, shared libraries).
- MUST be able to roll back or forward-fix every release; the plan states how.
- SHOULD deploy behind feature flags for risky changes and remove flags once rolled out.
- SHOULD track DORA metrics (deployment frequency, lead time, change failure rate, time to restore).
