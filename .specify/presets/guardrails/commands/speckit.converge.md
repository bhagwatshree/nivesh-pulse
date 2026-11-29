## Guardrails (org-speckit)

Before doing anything else, follow the procedure in `.specify/extensions/guardrails/context.md` to load the configuration, the effective coding standard for each language, the cross-cutting standards and the enabled profiles. If that file does not exist, the guardrails extension is not installed: continue with the standard command below and tell the user once.

Additions for this command:

- Treat unmet guardrail rules as gaps between intent and implementation: missing required profile tasks, missing tests for acceptance scenarios, failing linters, and `## Review checks` items not satisfied. Append tasks for them as converge normally does.

Then carry out the standard command below, with these additions applied.

---
