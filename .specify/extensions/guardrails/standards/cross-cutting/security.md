# Secure Development: applies to every project

**Baseline**: OWASP ASVS (Level 2 by default for anything internet-facing or handling personal data; Level 1 for internal tools) · OWASP Top 10 · OWASP API Security Top 10 · CWE Top 25 · OWASP MASVS for mobile · SLSA and OpenSSF guidance for supply chain.

## Secure design

- MUST record a lightweight threat model in the plan for any feature that adds an entry point, handles credentials or personal data, or crosses a trust boundary (STRIDE per data flow is enough).
- MUST validate input at every trust boundary using allowlists; MUST encode output for its context.
- MUST enforce authorization on the server for every request, deny by default; client checks are only UX.
- MUST fail closed: errors in security checks deny access.

## Secrets

- MUST keep secrets in a secret manager (AWS Secrets Manager / SSM, Azure Key Vault, GCP Secret Manager, Vault); never in code, config files, container images, CI logs or tickets.
- MUST run secret scanning (gitleaks, GitHub secret scanning, or equivalent) on every push; a leaked secret is rotated, not just deleted.
- SHOULD prefer short-lived credentials (OIDC federation from CI to cloud, IAM roles) over long-lived keys.

## Cryptography

- MUST use TLS 1.2+ (prefer 1.3) for all network traffic, including internal.
- MUST use vetted libraries and platform KMS; MUST NOT invent algorithms or modes.
- MUST hash passwords with Argon2id, scrypt or bcrypt (if you store passwords at all; prefer an identity provider).

## Supply chain

- MUST pin dependencies via lockfiles and scan them in CI (SCA). Block at `quality.dependency_max_severity`.
- MUST generate an SBOM (CycloneDX or SPDX) for each release artifact.
- SHOULD sign release artifacts and produce build provenance (SLSA level 2+).
- MUST review licences of new dependencies against company policy.

## Static and dynamic testing

- MUST run SAST (CodeQL, Semgrep, SonarQube or equivalent) on every PR.
- SHOULD run DAST or API fuzzing against a test environment for internet-facing services before major releases.
- MUST fix or formally risk-accept high/critical findings before release.

## Logging and errors

- MUST log security events (logins, failures, permission denials, admin actions) with who/what/when, without secrets or unnecessary personal data.
- MUST NOT leak stack traces, internal hostnames or SQL errors to clients.

## Review checklist

- [ ] Threat model present when required
- [ ] Server-side authorization on every new endpoint
- [ ] No secrets in diff; secret scan, SAST and SCA green
- [ ] SBOM produced for release artifacts
