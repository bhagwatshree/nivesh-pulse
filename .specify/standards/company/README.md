# Company standards

Put your company's coding standards here, one file per language, named exactly
like the built-in ones: `java.md`, `typescript-javascript.md`, `node.md`,
`react.md`, `react-native.md`, `kotlin.md`, `swift.md`, `python.md`, `go.md`,
`csharp.md`, `sql.md`, `terraform-iac.md`, `shell.md`, `dockerfile.md`.
Cross-cutting overrides use the same names as the built-ins (`security.md`,
`testing.md`, ...). Profile overrides go in `profiles/<profile>.md`.

Instead of copying files into every repo, you can point all repos at one shared
folder or URL with `company.standards_dir` in
`.specify/extensions/guardrails/guardrails-config.yml`.

With `company.mode: extend` (the default) **write only what differs** from the
built-in default; everything else is inherited. Use the same MUST / SHOULD / MAY
keywords. See `java.md` in the org-speckit `examples/company/` folder for a sample.

If a language has no file here, the built-in default (a widely used public
standard such as Google Java Style or typescript-eslint) applies automatically.
