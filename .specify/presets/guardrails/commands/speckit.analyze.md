## Guardrails (org-speckit)

Before doing anything else, follow the procedure in `.specify/extensions/guardrails/context.md` to load the configuration, the effective coding standard for each language, the cross-cutting standards and the enabled profiles. If that file does not exist, the guardrails extension is not installed: continue with the standard command below and tell the user once.

Additions for this command:

- Add a **Guardrails** detection pass: check spec, plan and tasks against the MUST rules of the effective standards and enabled profiles, and each profile's `## Review checks`.
- Report missing profile sections, missing required tasks, acceptance scenarios without tests, and plan gaps (no threat model when required, no data inventory, no IAM/role design, no rollback).
- Severity: MUST violations are CRITICAL under `enforcement: strict` and HIGH under `advisory`; SHOULD gaps are MEDIUM.

Then carry out the standard command below, with these additions applied.

---
