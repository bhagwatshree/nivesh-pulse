## Work Type & Guardrails *(mandatory)*

**Work Type**: [feature | automation | poc | migration | bugfix]

**Guardrails Applied**: [languages → standard source; enabled profiles; enforcement mode. Filled by the specify command]

## Non-Functional Requirements *(mandatory; mark N/A with a reason)*

<!-- Framed by ISO/IEC 25010. Make each requirement measurable. -->

- **NFR-001 Performance**: [e.g. p95 API latency < 300 ms at 200 req/s; app cold start < 2 s on reference low-end device]
- **NFR-002 Availability/Reliability**: [e.g. 99.9% monthly; RPO 15 min, RTO 1 h]
- **NFR-003 Security**: [ASVS level; specific controls this feature needs]
- **NFR-004 Accessibility**: [target level, e.g. WCAG 2.2 AA, or N/A for no UI]
- **NFR-005 Compatibility**: [browsers, OS versions, runtimes, API/SDK backward compatibility]
- **NFR-006 Observability**: [SLI/SLO for this feature]

## Profile Requirements *(conditional: include only sections for enabled profiles)*

<!--
  For each enabled profile, answer that profile's "Spec must answer" questions
  (.specify/extensions/guardrails/profiles/<profile>.md). Delete sections for
  profiles that are off. Unknowns become [NEEDS CLARIFICATION: ...].
-->

### Personal Data & Privacy *(pii-gdpr)*

| Field | Category | Purpose | Lawful basis | Source | Stored where | Retention | Shared with |
|---|---|---|---|---|---|---|---|
| [field] | [identifier/contact/…] | [why] | [contract/consent/…] | [user/system] | [store, region] | [period] | [none/vendor] |

- **DPIA needed?** [yes/no + reason]
- **Consent**: [what, how captured, how withdrawn, or N/A]
- **Data-subject rights affected**: [access/erasure/portability/…]

### Identity & Access *(identity)*

- **Actors and roles**: [list]
- **Permissions matrix**: [role × action × resource]
- **Authentication and assurance**: [methods; step-up for sensitive actions]
- **Session rules**: [lifetime, idle timeout, logout behaviour]
- **Redirect journey**: [every hop and what it adds/removes; failure and abandonment behaviour]
- **Header enrichment** *(only if enabled)*: [networks, header names, trusted-hop detection, fallback when absent]

### Cloud *(cloud-aws / cloud-generic)*

- **Data location / residency**: [regions]
- **Expected load and growth**: [numbers]
- **RPO / RTO**: [targets]

### Mobile *(mobile)*

- **Platforms and minimum OS**: [iOS x+, Android API y+]
- **Offline behaviour per story**: [what works offline]
- **Permissions and why**: [list]
- **Entry points**: [deep links, push]

### SDK / Public API *(sdk)*

- **Consumers and platforms**: [who, which versions]
- **Public surface changed**: [added/changed/removed; breaking?]
- **Deprecation timeline**: [if any]

### Migration *(work type: migration only)*

- **From → To**: [current tool/system → target]
- **Scope**: [what moves: e.g. dashboards, alerts, SLOs, integrations, data/history]
- **Parity criteria**: [what "equivalent" means; link to migration inventory]
- **Parallel-run period and cutover criteria**: [duration; measurable exit criteria]
- **Rollback**: [how to go back during and after cutover]

### POC *(work type: poc only)*

- **Question the POC must answer**: [one sentence]
- **Timebox**: [e.g. 2 weeks]
- **Evaluation criteria and weights**: [link to assessment / POC plan]
- **Exit**: [go / no-go criteria; POC code is disposable unless stated]
