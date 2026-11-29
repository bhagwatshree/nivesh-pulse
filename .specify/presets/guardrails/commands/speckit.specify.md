## Guardrails (org-speckit)

Before doing anything else, follow the procedure in `.specify/extensions/guardrails/context.md` to load the configuration, the effective coding standard for each language, the cross-cutting standards and the enabled profiles. If that file does not exist, the guardrails extension is not installed: continue with the standard command below and tell the user once.

Additions for this command:

- Decide the **Work Type** (feature, automation, poc, migration, bugfix) from the request and record it. If it is a bugfix, suggest the bug workflow instead.
- Fill the `Work Type & Guardrails`, `Non-Functional Requirements` and `Profile Requirements` sections of the spec template. For each enabled profile answer its `## Spec must answer` questions; delete sections for profiles that are off and for work types that do not apply.
- Unanswerable profile questions become `[NEEDS CLARIFICATION: ...]` markers. They count toward the usual clarification limit only if they block scope; otherwise list them as open questions for `/speckit.clarify`.
- Keep the spec technology-agnostic as usual; profile answers describe *what* must be true (e.g. "personal data stays in the EU"), not how.

Then carry out the standard command below, with these additions applied.

---
