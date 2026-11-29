# Profiles

A profile is a set of rules for one concern (cloud, mobile, personal data,
identity, SDKs, observability). Turn profiles on in
`.specify/extensions/guardrails/guardrails-config.yml → profiles`.

Every profile file has the same five sections, which the Spec Kit commands read:

| Section | Used by |
|---|---|
| `## Constitution rules` | `/speckit.constitution` and the Constitution Check in `/speckit.plan` |
| `## Spec must answer` | `/speckit.specify` and `/speckit.clarify` |
| `## Plan must include` | `/speckit.plan` |
| `## Required tasks` | `/speckit.tasks` |
| `## Review checks` | `/speckit.analyze`, `/speckit.guardrails.review`, `/speckit.converge` |

To adjust a profile for your company or project, put a file with the same name
in `.specify/standards/company/profiles/` or `.specify/standards/project/profiles/`.
It extends the built-in profile (company/project wins on conflicts), unless its
first line is `mode: replace`.

To add a new profile, add the file there and a key under `profiles:` in the config.
