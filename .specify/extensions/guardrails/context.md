# Guardrails context loading procedure

Every Spec Kit command that has guardrails enabled runs this procedure first.
Paths are relative to the repository root that contains `.specify/`.

## 1. Read the configuration

Read `.specify/extensions/guardrails/guardrails-config.yml`.
If it is missing or `languages` is empty, do **not** stop: infer the stack from
the repository (build files such as `pom.xml`, `build.gradle(.kts)`,
`package.json`, `app.json`/`metro.config.*`, `ios/`, `android/`, `*.tf`,
`Dockerfile`, `pyproject.toml`, `go.mod`, `*.csproj`) and from the user's input,
state the inferred languages and profiles in one line, and suggest running
`/speckit.guardrails.setup` to save them.

## 2. Resolve the coding standard for each language

For each entry in `languages`, choose the FIRST source that exists:

1. `.specify/standards/project/<language>.md`
2. `company.overrides.<language>.source` (path or URL), else
   `<company.standards_dir>/<language>.md`, else
   `.specify/standards/company/<language>.md`
3. `.specify/extensions/guardrails/standards/languages/<language>.md`

Combine them by mode:
- Company source with `mode: extend` (default): built-in default + company file; company wins on conflicts.
- Company source with `mode: replace`: company file only.
- Project file: extends the resolved result, unless its first line is `mode: replace`.

If a URL cannot be fetched, use the next source and record that in the output.
Files that declare `**Extends**: <file>` also load that file first (e.g. `node.md` loads `typescript-javascript.md`).

## 3. Load cross-cutting standards

Always load every file in `.specify/extensions/guardrails/standards/cross-cutting/`,
applying the same company/project override rules (looking for the same file
name under `.specify/standards/company/` and `.specify/standards/project/`).
Skip `accessibility.md` and `api-design.md` when the feature clearly has no UI
or no API respectively.

## 4. Load enabled profiles

For each `profiles.<name>: true`, load
`.specify/extensions/guardrails/profiles/<name>.md`, with overrides from
`.specify/standards/company/profiles/<name>.md` and
`.specify/standards/project/profiles/<name>.md`.
Also turn a profile on **for this feature** when the feature obviously needs it
even if the config says false (e.g. the feature stores email addresses →
`pii-gdpr`), and say so in the output so the team can update the config.

## 5. Apply

Use only the section of each profile that the current command needs (see the
table in `profiles/README.md`). Respect `enforcement`:
- `strict`: a MUST violation is a blocking finding.
- `advisory`: report it as a warning and record it in Complexity Tracking.

Keep the output concise: reference the standard by file and rule rather than
copying whole standards into generated documents.

## 6. Record what was applied

In the generated artifact, include a short **Guardrails Applied** list:
languages → resolved standard source (project / company / default), enabled
profiles, and enforcement mode.
