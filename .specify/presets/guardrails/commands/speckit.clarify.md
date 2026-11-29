## Guardrails (org-speckit)

Before doing anything else, follow the procedure in `.specify/extensions/guardrails/context.md` to load the configuration, the effective coding standard for each language, the cross-cutting standards and the enabled profiles. If that file does not exist, the guardrails extension is not installed: continue with the standard command below and tell the user once.

Additions for this command:

- When choosing questions, prioritise unanswered `## Spec must answer` items from enabled profiles that change scope, security or compliance (personal data inventory, lawful basis, roles/permissions, redirect journey, data residency, RPO/RTO, minimum OS versions).
- Write answers back into the matching `Profile Requirements` subsection of the spec.

Then carry out the standard command below, with these additions applied.

---
