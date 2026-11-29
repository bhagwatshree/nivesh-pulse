# Data Model: Guardrails Baseline

This feature adds no persistent business data. The entities below are configuration/contract artifacts that live in the repo.

## Check
| Field | Description |
|---|---|
| name | Stable status-check id (see contracts/ci-checks.md) |
| scope | app / proxy / scripts / repo |
| trigger | pull_request, push to main, schedule |
| failure rule | exact condition that fails it |
| required | boolean (branch protection) |

## Exception
| Field | Description |
|---|---|
| rule | Lint rule id / advisory id / gitleaks rule / CodeQL query |
| location | File and line or package |
| reason | One-line justification |
| expires | Date, ≤ 90 days out; expired exceptions fail review |
| where recorded | `docs/guardrails-exceptions.md` + the inline disable/allowlist comment |

State: `open → fixed` or `open → expired → (renewed with reason | fixed)`.

## Boundary schema
| Field | Description |
|---|---|
| id | e.g. `proxy.body.authExchange`, `kv.token.upstox`, `upstream.upstox.quotes` |
| direction | request / upstream / kv |
| required fields | what must be present and typed |
| tolerance | unknown extra fields allowed (default) |
| on failure | 400 / treat-as-upstream-failure / treat-as-absent |
| fixture | sample valid payload used in tests |

## Outbound call policy
| Field | Description |
|---|---|
| target | bounded enum (upstox, groww, news, email, instruments…) |
| timeoutMs | per-call limit |
| cancellable | caller signal honoured (yes for all) |
| on timeout | existing fallback / error surfaced |

Relationships: every outbound call has exactly one policy; every Boundary schema of direction `upstream` is tied to one target; Exceptions reference Checks by rule.
