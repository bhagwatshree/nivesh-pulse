# Contract: CI checks

All run on `pull_request` to `main`; those marked * also run on push to main and weekly. Runtime from `.nvmrc`. Workflows use least-privilege `permissions:` (`contents: read`; `security-events: write` only for CodeQL).

| Check id | Workflow | Command / action | Fails when |
|---|---|---|---|
| `typecheck-app` | ci.yml | `npm run typecheck` (`tsc -b`) | any TS error |
| `typecheck-proxy` | ci.yml | `npm run typecheck:proxy` | any TS error in `server/upstox-proxy` |
| `typecheck-scripts` | ci.yml | `npm run typecheck:scripts` | any TS error |
| `lint` | ci.yml | `npm run lint` | any ESLint error (incl. a11y, security, bare-fetch rule) |
| `format-check` | ci.yml | `npm run format:check` | any unformatted file |
| `test-coverage` | ci.yml | `vitest run --coverage` + changed-line coverage step | test failure, or changed-line coverage < 80% (skipped as pass when no coverable lines changed) |
| `audit` * | ci.yml | `npm audit --omit=dev --audit-level=high` in `/` and `/server/upstox-proxy` | high/critical advisory in prod deps |
| `gitleaks` * | security.yml | gitleaks over PR commit range | any non-allowlisted finding |
| `codeql` * | security.yml | CodeQL `javascript-typescript`, `security-extended` | new high/critical alert |

Output requirements: each failure names area and cause; coverage job writes the percentage and uncovered changed lines to the job summary. Existing deploy workflow keeps `lint`, `test`, `build` and additionally depends on nothing new (a failed PR gate never blocks a hotfix revert).

Dependabot: `.github/dependabot.yml` — ecosystems `npm` (`/`), `npm` (`/server/upstox-proxy`), `github-actions` (`/`); weekly; minor+patch grouped.
