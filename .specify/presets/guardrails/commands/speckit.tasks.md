## Guardrails (org-speckit)

Before doing anything else, follow the procedure in `.specify/extensions/guardrails/context.md` to load the configuration, the effective coding standard for each language, the cross-cutting standards and the enabled profiles. If that file does not exist, the guardrails extension is not installed: continue with the standard command below and tell the user once.

Additions for this command:

- Follow the `Guardrail Tasks (generated rules)` block in the tasks template: add linter/formatter setup tasks per language, every `## Required tasks` item of each enabled profile, a test task for every acceptance scenario, and the final `Guardrail verification` phase. Remove the rules block from the output once applied.
- Under the guardrails constitution, tests are required, not optional.
- Each task names the standard or profile rule it satisfies when it exists because of a guardrail, e.g. `(pii-gdpr: log scrubbing)`.

Then carry out the standard command below, with these additions applied.

---
