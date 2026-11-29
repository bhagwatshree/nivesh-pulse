---
name: speckit-guardrails-migration
description: 'Start a migration from one tool or system to another (e.g. Dynatrace to Grafana): inventory what exists, define parity, plan parallel run, cutover and rollback, then hand off to specify'
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: org-speckit
  source: guardrails:commands/migration.md
  version: 1.0.0
user-invocable: true
disable-model-invocation: false
---

# Migration intake

Create `specs/migrations/<slug>/migration.md`, the source document for a migration. It feeds `/speckit.specify` with work type `migration`.

## User Input

$ARGUMENTS

Expect: from → to, scope, and optionally a slug, deadline and constraints.

## Steps

1. Run `.specify/extensions/guardrails/context.md`.
2. **Inventory** what exists in the source system. Use what the repo contains (dashboards/alerts as code, agent config, SDK/agent dependencies, IaC) and anything the user supplies (exports, lists). Do not guess counts; mark unknowns `[NEEDS INVENTORY]`.

   | Asset type | Item | Owner | Used by | Criticality | Target equivalent | Effort | Notes |
   |---|---|---|---|---|---|---|---|

   Typical asset types for observability migrations: agents/instrumentation, dashboards, alerts/notification routes, SLOs, synthetic monitors, log pipelines and retention, integrations (PagerDuty, Slack, ticketing), API consumers, user access/SSO, historical data.
3. **Parity matrix**: capability in source → equivalent in target → gap → decision (build, accept gap, replace process). Flag capabilities with no equivalent.
4. **Approach**:
   - Prefer vendor-neutral foundations so the next migration is cheaper (for observability: OpenTelemetry instrumentation and collectors exporting to the target, dashboards/alerts as code).
   - Waves: order services/assets by risk; pilot first.
   - **Parallel run**: both systems live; define comparison method and duration.
   - **Cutover criteria**: measurable (e.g. all P1 alerts firing in target for N days with matching incidents; dashboards signed off by owners).
   - **Rollback**: how to revert during and after cutover; what keeps the source alive until decommission.
   - **Decommission**: licence end dates, data export/retention obligations, access removal.
5. **Risks**: data loss/history, alert gaps during cutover, cost overlap, skills/training, contractual dates.
6. Write `migration.md` with sections: Summary, Scope, Inventory, Parity Matrix, Approach & Waves, Parallel Run, Cutover Criteria, Rollback, Decommission, Risks, Open Questions.
7. Recommend next step: `/speckit.specify Migration: <from> → <to>, see specs/migrations/<slug>/migration.md` (one spec per wave, or one for the whole migration if small).