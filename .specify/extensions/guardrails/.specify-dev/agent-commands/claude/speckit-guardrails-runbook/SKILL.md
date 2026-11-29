---
name: speckit-guardrails-runbook
description: Generate the operations runbook and release readiness checklist for the current feature (deploy, rollback, alerts, SLOs, on-call, store release for mobile)
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: org-speckit
  source: guardrails:commands/runbook.md
  version: 1.0.0
user-invocable: true
disable-model-invocation: false
---

# Runbook and release readiness

Create or update `specs/<feature>/runbook.md` for Ops/SRE, and a release readiness checklist.

## User Input

$ARGUMENTS

Optional: target environment, release date, change ticket.

## Steps

1. Run `.specify/extensions/guardrails/context.md`; read `plan.md` (rollout & rollback, observability design, cloud/mobile design), `testplan.md`, `review.md`.
2. Write:

   ```markdown
   # Runbook: <feature / service>
   ## Overview
   What it does, owners, dependencies (upstream/downstream), data classification
   ## Deploy
   Pipeline, order of steps (infra → schema → app → flags), config/secrets required, verification after deploy
   ## Rollback / forward-fix
   Exact steps, data/migration caveats, time to execute, who decides
   ## Feature flags
   | Flag | Default | Owner | Removal date |
   ## SLOs and alerts
   | Alert | Condition | Severity | Meaning | First response steps |
   ## Dashboards
   Links/paths (dashboards as code)
   ## Common failures
   Symptom → likely cause → diagnosis → fix
   ## Security and privacy incidents
   Escalation path; personal-data incidents go to privacy/DPO immediately (72-hour notification clock under GDPR)
   ## Mobile release (mobile profile)
   Store submission, phased rollout %, crash-free threshold to halt, forced-update/kill-switch procedure
   ## On-call handover
   Who is on call, what they must know
   ```

3. Release readiness checklist (fail the gate if any MUST item is unchecked in strict mode):
   - [ ] Review verdict PASS (or warnings accepted)
   - [ ] QA sign-off recorded in testplan.md
   - [ ] Alerts created as code and linked to this runbook
   - [ ] Rollback tested in a non-production environment
   - [ ] Secrets/config present in target environment
   - [ ] Change ticket / CAB approval (if your process needs one)
   - [ ] CHANGELOG and docs updated
4. Summarise readiness and missing items.