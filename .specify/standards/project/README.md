# Project standards and tweaks

Files here adjust guardrails for **this repository only**. They sit on top of
the company standard and the built-in default.

- `<language>.md`: extra or changed rules for a language (e.g. `react-native.md` saying "MUST support Android API 26+").
- `<cross-cutting>.md`: e.g. `testing.md` with a different coverage rule for a legacy module.
- `profiles/<profile>.md`: e.g. `profiles/identity.md` adding your IdP specifics.

Start a file with the line `mode: replace` to replace instead of extend.

Record *why* a project deviates from a company MUST rule; reviewers will ask.
For one-off changes to the spec/plan/tasks **templates** themselves, use
`.specify/templates/overrides/` (Spec Kit's own override mechanism).
