---
name: speckit-guardrails-review
description: Review the feature's code changes against coding standards, cross-cutting standards and enabled profiles; write review.md with blocking and non-blocking findings
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: org-speckit
  source: guardrails:commands/review.md
  version: 1.0.0
user-invocable: true
disable-model-invocation: false
---

# Guardrails review

Review the implementation of the current feature before the QA gate.

## User Input

$ARGUMENTS

Optional: a base branch/commit to diff against (default: the merge base with the default branch), or a path filter.

## Steps

1. Run `.specify/extensions/guardrails/context.md` to load standards and profiles.
2. Locate the current feature directory (`specs/<###-feature>/`, or `SPECIFY_FEATURE_DIRECTORY` if set) and read `spec.md`, `plan.md`, `tasks.md`.
3. Collect the change set: `git diff <base>...HEAD` plus untracked files relevant to the feature. If git is unavailable, review files listed in `tasks.md`.
4. **Run the tools** named by each effective standard that exist in the repo (formatter check, linter, type check, tests with coverage, security scanners). Record command and result. Do not install new tools; list missing ones as findings.
5. **Review by reading** the diff against:
   - each language's MUST/SHOULD rules and review checklist
   - cross-cutting `security.md`, `testing.md`, `api-design.md`, `source-control-and-review.md`, `accessibility.md` as relevant
   - each enabled profile's `## Review checks`
   - the plan's threat model mitigations, and the spec's acceptance scenarios (is each covered by a test?)
6. **Write** `specs/<feature>/review.md`:

   ```markdown
   # Guardrails Review: <feature>
   **Date**: <date> · **Base**: <ref> · **Enforcement**: <strict|advisory>
   ## Tool results
   | Tool | Command | Result |
   ## Findings
   | ID | Severity | Rule (file → rule) | Location | Finding | Fix |
   ## Acceptance scenario coverage
   | Scenario | Test(s) | Status |
   ## Verdict
   PASS / PASS WITH WARNINGS / FAIL (blocking findings: n)
   ```

   Severity: `BLOCKER` = MUST violation (strict mode) or failing tool; `MAJOR` = MUST violation in advisory mode or missing test for a scenario; `MINOR` = SHOULD; `INFO` = suggestion.
7. Summarise the verdict in chat with the top blocking findings. Offer to fix them. Do not change code unless the user agrees.