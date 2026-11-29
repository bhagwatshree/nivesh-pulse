# Profile: pii-gdpr (personal data and privacy)

**Baseline**: EU GDPR (Art. 5 principles, Art. 6 lawful basis, Art. 9 special categories, Arts. 12–22 data-subject rights, Art. 25 data protection by design and default, Art. 28 processors, Art. 30 records of processing, Art. 32 security, Arts. 33–34 breach notification, Art. 35 DPIA, Chapter V international transfers) · ISO/IEC 27701 · OWASP Top 10 Privacy Risks. Other regimes in `privacy.regimes` (UK GDPR, CCPA/CPRA, India DPDP, LGPD, PIPEDA) add their own duties; the agent lists the differences when they apply.

> This profile makes engineering ask the right questions and build the controls. It is not legal advice. Your DPO / privacy counsel decides lawful basis, DPIA outcomes and transfer mechanisms.

## Constitution rules

- **Minimisation**: collect only the personal data a user story needs, and keep it only as long as the stated retention period.
- **Purpose limitation**: every personal data field has a documented purpose and lawful basis; new purposes need privacy review.
- **By design and by default**: privacy-protective defaults (opt-in for non-essential processing, least visible, least shared).
- **No personal data in logs, metrics labels, traces, URLs, analytics events, error messages or crash reports** unless explicitly approved and masked/pseudonymised.
- **Security**: personal data encrypted in transit and at rest; access restricted by role and audited.
- **Rights**: the system can find, export, correct and erase a person's data across all stores (including backups' expiry, caches, search indexes, analytics, third parties).
- **Transfers**: personal data stays in approved regions (`privacy.data_residency`); any transfer outside needs an approved mechanism.
- **Breach readiness**: incidents involving personal data are escalated so the 72-hour notification clock can be met.
- **No production personal data in non-production environments** unless anonymised.

## Spec must answer

- **Data inventory** for this feature, as a table:

  | Field | Category (identifier, contact, location, device/online ID, financial, special category) | Purpose | Lawful basis | Source | Stored where | Retention | Shared with |
  |---|---|---|---|---|---|---|---|

- Does it involve special-category data, children's data, large-scale monitoring, or new technology? If yes, a **DPIA** is required before build.
- Consent: what needs consent, how it is captured, stored, withdrawn and evidenced.
- Which data-subject rights flows are affected (access, rectification, erasure, portability, objection, restriction).
- Third parties/processors receiving the data, and whether a DPA is in place.

## Plan must include

- Data-flow diagram showing every store and transfer of personal data (including logs, caches, analytics, backups, vendors).
- Controls per data element: encryption, masking/tokenisation/pseudonymisation, access roles, retention/deletion job.
- How DSAR export and erasure reach this feature's data.
- Record of processing (RoPA) update needed: yes/no.
- Region and transfer analysis.

## Required tasks

- Log/trace/analytics scrubbing (central redaction config) with a test proving PII does not appear in logs.
- Retention/deletion job or TTL, with a test.
- DSAR export and erasure handlers updated, with tests.
- Consent capture/withdrawal (if applicable), with audit trail.
- Privacy review sign-off recorded in the plan gate.

## Review checks

- No personal data in logs, URLs, metric labels, analytics or error messages.
- Every new personal field appears in the data inventory with purpose, basis and retention.
- Deletion and export paths cover the new data.
- No production personal data in test fixtures.
