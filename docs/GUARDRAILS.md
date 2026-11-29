# Guardrails: running the checks locally

Spec and design: `specs/002-guardrails-baseline/`. Every pull request to `main` runs
these checks in CI; run the same commands locally first. The paper evaluation
(spec 003) has its own guide: [EVALUATION.md](EVALUATION.md).

## Setup

```text
nvm use            # or fnm use — Node comes from .nvmrc
npm ci
npm ci --prefix server/upstox-proxy
```

On Windows Git Bash, run `vitest` from PowerShell (or a shell whose working
directory uses `D:\` casing). From `/d/...` vitest loads two copies of itself and
fails with "Cannot read properties of undefined (reading 'config')".

## Checks (CI check id → command)

| CI check | Command | Fix |
|---|---|---|
| `typecheck-app` | `npm run typecheck` | fix the type error |
| `typecheck-proxy` | `npm run typecheck:proxy` | fix the type error |
| `typecheck-scripts` | `npm run typecheck:scripts` | fix the type error |
| `lint` | `npm run lint` | fix the finding (see exceptions below) |
| `format-check` | `npm run format:check` | `npm run format` |
| `test-coverage` | `npm run test:coverage`, then `npm run coverage:changed -- --base origin/main` | add tests for the uncovered changed lines it lists |
| `audit` | `npm audit --omit=dev --audit-level=high` (also in `server/upstox-proxy`) | update or replace the dependency |
| `gitleaks` | `gitleaks detect --redact` (optional locally) | remove the secret **and rotate it** |
| `codeql` | runs in CI only | open the alert in the Security tab |

`coverage:changed` fails below 80% of the lines you added or changed. It only counts
lines the coverage tool instruments (engine, data, lib, scripts, proxy), so docs- and
config-only changes are not affected.

## Rules you will meet

- **Outbound calls**: never call `fetch` directly. Use `limitedFetch(target, timeoutMs)` or
  `fetchWithTimeout` from `src/lib/http.ts`; a bare `fetch` fails lint. Limits per target are in
  `specs/002-guardrails-baseline/contracts/outbound-call-policy.md`.
- **External data**: validate request bodies, upstream responses and stored values with a zod
  schema (`src/lib/validate.ts` helpers). Error output carries field paths and codes, never values.
- **Accessibility / security lint**: `eslint-plugin-jsx-a11y` (UI) and `eslint-plugin-security` (all code).

## Requesting an exception

1. Prefer fixing the finding.
2. Otherwise use the narrowest suppression, with a reason on the same line:
   `// eslint-disable-next-line <rule> -- <why this is safe/intended>`.
   For secret-scan false positives add a commented entry to `.gitleaks.toml`.
3. Add a row to `docs/guardrails-exceptions.md` (rule, location, reason, expiry within 90 days).
4. Expired rows must be fixed or renewed with a fresh reason at review.

## A check failed for reasons unrelated to your change

Outage or rate limit in a scanner: re-run the failed job from the Actions tab. If a required
check is stuck on a service outage, note it in the PR; do not merge around a real failure.

## One-time GitHub setting

After the baseline is green, require these checks on `main` (Settings → Branches):
`typecheck-app`, `typecheck-proxy`, `typecheck-scripts`, `lint`, `format-check`,
`test-coverage`, `audit`, `gitleaks`, `codeql`.
