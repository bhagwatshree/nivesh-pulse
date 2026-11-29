---
name: speckit-guardrails-poc
description: 'Plan and score a proof of concept or tool evaluation: question, timebox, weighted criteria including security/privacy/cost, candidates, experiment plan and go/no-go scorecard'
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: org-speckit
  source: guardrails:commands/poc.md
  version: 1.0.0
user-invocable: true
disable-model-invocation: false
---

# POC / tool evaluation plan

Creates or updates `.specify/assessments/<slug>/poc.md`. Works on its own, or after the `assess` extension's `shape` step (it reads that assessment if it exists).

## User Input

$ARGUMENTS

Expect: what to evaluate (e.g. "evaluate Grafana Cloud vs self-hosted LGTM vs staying on Dynatrace"), slug, timebox.

## Steps

1. Run `.specify/extensions/guardrails/context.md`. If `.specify/assessments/<slug>/` exists, read the intake, research, define and shape notes.
2. Write `poc.md`:

   ```markdown
   # POC: <title>
   **Question to answer**: <one sentence> · **Timebox**: <dates> · **Owner**: <name>
   ## Candidates
   ## Evaluation criteria
   | Criterion | Weight (1-5) | How measured | Must-have? |
   (always include: functional fit, security, privacy/data residency, identity/SSO integration,
    operability, vendor lock-in/portability, total cost (licence + run + migration),
    skills/support, compliance with company standards)
   ## Experiments
   | # | Hypothesis | Steps | Success signal | Candidate(s) |
   ## Constraints
   POC code is disposable unless stated; no production personal data; sandbox accounts only
   ## Scorecard
   | Criterion | Weight | Candidate A | Candidate B | ... |
   ## Recommendation
   go (with which candidate) / no-go / extend (why), and the next work type: feature or migration
   ```

3. Fill the scorecard only from evidence gathered (experiment results, docs with links). Mark unscored items.
4. If the result is go, recommend the next step: `/speckit.guardrails.migration` for a tool replacement, or `/speckit.specify` for new capability.