---
name: speckit-guardrails-setup
description: Detect the project's languages and concerns, fill guardrails-config.yml, and prepare company/project standards folders
compatibility: Requires spec-kit project structure with .specify/ directory
metadata:
  author: org-speckit
  source: guardrails:commands/setup.md
  version: 1.0.0
user-invocable: true
disable-model-invocation: false
---

# Guardrails setup

Prepare this repository for guardrails. Safe to re-run; it updates rather than overwrites.

## User Input

$ARGUMENTS

Treat the input as hints or overrides (e.g. "java and react-native, aws, identity with header enrichment, company standards at \\\\fileserver\\standards").

## Steps

1. **Read** `.specify/extensions/guardrails/guardrails-config.yml` (create it from `.specify/extensions/guardrails/guardrails-config.template.yml` if missing).
2. **Detect the stack** from build and config files:
   - `pom.xml`, `build.gradle(.kts)` → `java` and/or `kotlin`
   - `package.json` → `typescript-javascript`; plus `node` if it has a server entry (express, fastify, nest, koa, lambda handlers); `react` if `react-dom`/Next/Vite React; `react-native` if `react-native` or `expo`
   - `ios/` with Swift sources → `swift`; `android/` with Kotlin → `kotlin`
   - `pyproject.toml`/`requirements*.txt` → `python`; `go.mod` → `go`; `*.csproj`/`*.sln` → `csharp`
   - `*.tf`, `cdk.json`, `template.y(a)ml` (SAM/CFN) → `terraform-iac`; `Dockerfile` → `dockerfile`; `*.sh`/`*.ps1` → `shell`; migration folders or `*.sql` → `sql`
3. **Suggest profiles** from evidence, and show the evidence:
   - AWS SDK dependencies, CDK/SAM/Terraform AWS provider → `cloud-aws`
   - Azure/GCP SDKs, Helm charts, k8s manifests → `cloud-generic`
   - React Native/iOS/Android → `mobile`
   - user/customer/profile/email/phone/address models, auth libraries → `pii-gdpr`
   - OAuth/OIDC/JWT/session libraries, IdP config → `identity`
   - package published to a registry (`publishConfig`, Maven `distributionManagement`, podspec) → `sdk`
   - any deployable service → `observability`
4. **Ask at most three questions**, only for things you cannot detect: company standards location, observability backend, privacy regimes/data residency. If the user is not available, keep defaults and say so.
5. **Write the config**: update `languages`, `profiles`, `project`, `company.standards_dir`, and any options given in the input. Preserve existing values the user set unless the input changes them. Show a short diff summary.
6. **Create folders** if missing, each with a short `README.md` explaining its purpose:
   - `.specify/standards/company/` (or verify `company.standards_dir` exists / is reachable)
   - `.specify/standards/project/`
7. **Report** a table: language → standard that will apply (project / company / default) after resolution, using the procedure in `.specify/extensions/guardrails/context.md`.
8. **Next step**: recommend `/speckit.constitution` to regenerate the constitution with these guardrails.