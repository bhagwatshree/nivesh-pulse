# Coding Standards: how they are chosen

Every language listed in `guardrails-config.yml → languages` gets exactly one
**effective standard**, resolved in this order (first match wins):

| Order | Source | Path |
|---|---|---|
| 1 | Project tweaks | `.specify/standards/project/<language>.md` |
| 2 | Company standard | `company.overrides.<language>.source`, else `<company.standards_dir>/<language>.md`, else `.specify/standards/company/<language>.md` |
| 3 | Built-in default | `.specify/extensions/guardrails/standards/languages/<language>.md` |

`company.mode` decides how a company file combines with the default:

- `extend` (default): apply the built-in default, then the company file. Where they conflict, **the company file wins**.
- `replace`: use only the company file.

Project tweaks (order 1) always extend whatever was resolved below them. A
project file can say `mode: replace` in its first line to replace instead.

Cross-cutting standards in `standards/cross-cutting/` apply to **every**
project regardless of language (security, testing, API design, accessibility,
source control). They can be extended the same way by placing
`<name>.md` in the company or project folder.

## Rule keywords

- **MUST**: required. A violation fails the Constitution Check in `enforcement: strict`.
- **SHOULD**: expected. Deviations are allowed with a one-line reason in the plan's Complexity Tracking.
- **MAY**: optional good practice.

## Markdown guides the agent; tools enforce it

Each language file lists the linters/formatters that encode the standard.
`/speckit.tasks` adds a setup task for any that are missing, and CI must run
them. A standard that is only written down is a suggestion.

## Writing a company standard

Copy `examples/company/<language>.md` from the org-speckit package into
`.specify/standards/company/` (or your shared folder) and edit it. Only
write what **differs** from or **adds to** the default; with `mode: extend`
everything else is inherited.
