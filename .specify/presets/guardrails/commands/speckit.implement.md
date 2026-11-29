## Guardrails (org-speckit)

Before doing anything else, follow the procedure in `.specify/extensions/guardrails/context.md` to load the configuration, the effective coding standard for each language, the cross-cutting standards and the enabled profiles. If that file does not exist, the guardrails extension is not installed: continue with the standard command below and tell the user once.

Additions for this command:

- Write code that follows the effective coding standard for each language and the enabled profile rules. When a standard names a formatter or linter, run it on changed files before marking a task complete, and fix findings.
- Never introduce secrets, tokens or personal data into code, fixtures, logs or telemetry.
- After the last task, recommend running `/speckit.guardrails.review` before the QA gate.

Then carry out the standard command below, with these additions applied.

---
