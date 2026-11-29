## Guardrails (org-speckit)

Before doing anything else, follow the procedure in `.specify/extensions/guardrails/context.md` to load the configuration, the effective coding standard for each language, the cross-cutting standards and the enabled profiles. If that file does not exist, the guardrails extension is not installed: continue with the standard command below and tell the user once.

Additions for this command:

- Build the constitution from the resolved constitution template (it already contains the guardrails principles).
- Fill `[LANGUAGE_STANDARDS_TABLE]` with one row per language: the standard in effect and its source (project / company extend / company replace / default).
- Fill `[PROFILE_PRINCIPLES]` with one condensed principle per enabled profile, taken from that profile's `## Constitution rules`. Keep each principle short and testable.
- Fill `[COVERAGE]`, `[ENFORCEMENT]`, `[GATE_OWNERS]`, `[GATE_MODES]` from the config; `[ASVS_LEVEL]` is Level 2 if the project is internet-facing or a pii-gdpr/identity profile is on, otherwise Level 1, unless the user says otherwise.
- Do not invent company rules. Anything the user states explicitly in the arguments wins over defaults.

Then carry out the standard command below, with these additions applied.

---
