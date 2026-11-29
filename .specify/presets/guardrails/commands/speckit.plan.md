## Guardrails (org-speckit)

Before doing anything else, follow the procedure in `.specify/extensions/guardrails/context.md` to load the configuration, the effective coding standard for each language, the cross-cutting standards and the enabled profiles. If that file does not exist, the guardrails extension is not installed: continue with the standard command below and tell the user once.

Additions for this command:

- Fill the `Guardrails Applied` table: language → standard in effect → source → CI tool that enforces it.
- Run the Constitution Check against the constitution **and** the MUST rules of the effective standards and enabled profiles. Under `enforcement: strict` a MUST violation fails the check unless recorded in Complexity Tracking with justification and an owner.
- For each enabled profile, complete its `## Plan must include` items in the `Standards & Profile Design` section. Add the threat model when its trigger applies.
- Put API/event contracts in `contracts/` (see `cross-cutting/api-design.md`).
- Fill `Delivery Gates` from the config (`gates`, `owners`) and `Rollout & Rollback`.

Then carry out the standard command below, with these additions applied.

---
