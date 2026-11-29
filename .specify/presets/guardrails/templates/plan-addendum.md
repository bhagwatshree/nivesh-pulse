## Guardrails Applied

| Language | Standard in effect | Source (project / company / default) | Enforced by (tool in CI) |
|---|---|---|---|
| [language] | [standard] | [source] | [linter/formatter] |

**Profiles enabled**: [list] · **Enforcement**: [strict | advisory]

## Standards & Profile Design *(include sections for enabled profiles; delete the rest)*

<!--
  Fill each section from the profile's "Plan must include" list.
  Reference rules by file and rule ID/heading instead of copying them.
-->

### Threat Model *(required when the feature adds an entry point, handles credentials or personal data, or crosses a trust boundary)*

| Data flow / component | Threat (STRIDE) | Mitigation | Test |
|---|---|---|---|
| [flow] | [threat] | [control] | [test ID] |

### Personal Data Flow *(pii-gdpr)*
[Data-flow diagram covering stores, logs, caches, analytics, backups, vendors; controls per element; DSAR export/erasure path; RoPA update yes/no; region/transfer analysis]

### Identity Flows *(identity)*
[Sequence diagram per flow including every redirect/header change and TLS termination; token design; authorization model and enforcement point; audit events]

### Cloud Design *(cloud-aws / cloud-generic)*
[Services table; IAM per role; network; resilience; quotas; cost estimate; environments]

### Mobile Design *(mobile)*
[Device matrix; storage map; network and pinning decision; release plan; performance budgets]

### SDK Design *(sdk)*
[API sketch and examples; compatibility matrix; API diff tool; release process]

### Observability Design *(observability)*
[Telemetry table; SLOs and burn-rate alerts; dashboards as code; sampling and retention]

## Delivery Gates

| Gate | Owner | Mode | Status |
|---|---|---|---|
| Product (spec) | [owner] | [block/checklist] | [pending/approved] |
| Design / Security / Privacy (plan) | [owner] | [mode] | [status] |
| QA | [owner] | [mode] | [status] |
| Ops / Release | [owner] | [mode] | [status] |

## Rollout & Rollback

- **Rollout**: [flags, phased %, regions, store phased release]
- **Rollback / forward-fix**: [steps, data/migration considerations]
- **Runbook**: [link to runbook.md, created by /speckit.guardrails.runbook]
