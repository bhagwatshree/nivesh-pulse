# Quickstart: validating the Guardrails Baseline

Prerequisite: Node from `.nvmrc` (`nvm use` / `fnm use`), `npm ci` in `/` and in `server/upstox-proxy`.

## Local checks (SC-008)

```text
npm run typecheck && npm run typecheck:proxy && npm run typecheck:scripts
npm run lint
npm run format:check        # fix: npm run format
npm run test:coverage
npm audit --omit=dev --audit-level=high
```
Expected: all exit 0 on a clean tree. gitleaks: `gitleaks detect --redact` (optional locally).

## Seeded-defect verification PR (SC-001/002)

Open a throw-away PR containing, one per commit: a type error in each of app/proxy/scripts; a fake secret string shaped like a token; an unformatted file; an `<img>` without `alt`; an `eval`-style pattern; a new untested function; (optionally) a dev-only vulnerable pin. Expected: each corresponding check fails with a message naming the cause; remove the commits and all pass.

## Outbound timeouts (SC-003)

`npm test` includes hung-upstream tests per row of `contracts/outbound-call-policy.md`. Repo check: `npm run lint` fails if a bare `fetch(` appears outside the helper.

## Boundary validation (SC-004)

`npm test` includes schemas tests: valid fixture accepted; missing field and wrong type rejected; error output contains no values. Manual smoke against `wrangler dev`: POST a body missing a required field to each POST route → HTTP 400 with `issues` paths only; valid body behaves as before.

## Regression watch (SC-007)

After deploying each slice: confirm the next scheduled screener scan, the morning token check and the daily email complete successfully.

## One-time repo setting

After baseline is green: GitHub → Settings → Branches → require the check ids in `contracts/ci-checks.md`.
