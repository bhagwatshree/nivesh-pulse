---
name: speckit-guardrails-standards
description: Show which coding standard and profiles apply to this project, where each comes from, and which CI tools enforce them
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: org-speckit
  source: guardrails:commands/standards.md
  version: 1.0.0
user-invocable: true
disable-model-invocation: false
---

# Guardrails standards report

Read-only. Explains the effective guardrails for this repository.

## User Input

$ARGUMENTS

Optional: a language or profile name to show in detail (e.g. `java`, `identity`).

## Steps

1. Run the procedure in `.specify/extensions/guardrails/context.md` (steps 1–4).
2. Output a table: language → effective standard (baseline names) → source (project / company extend / company replace / default) → file path(s) → enforcing tools, and whether each tool is configured in the repo and run in CI (check build files and CI workflow files).
3. Output enabled profiles with their source files, and profiles that look needed but are off (with evidence).
4. If a language or profile was named in the input, print its effective rules (merged, company wins), grouped MUST / SHOULD / MAY.
5. List gaps: missing linters/formatters, standards referenced by URL that could not be read, company files that override a MUST from the security standard (flag for security review).