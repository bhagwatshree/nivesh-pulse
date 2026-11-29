# Node.js Services: Default Standard

**Extends**: `typescript-javascript.md`.
**Baseline**: Node.js official docs and security best practices · Node.js Best Practices (goldbergyoni) · OWASP ASVS · 12-Factor App.

## Runtime

- MUST run on an Active or Maintenance LTS release of Node.js, pinned in `.nvmrc`/`engines` and the container base image.
- MUST use ES modules or CommonJS consistently across the service.

## Service structure

- SHOULD separate transport (HTTP/queue handlers) from domain logic so logic is testable without a server.
- MUST validate request bodies, params, headers and query strings with a schema at the edge.
- MUST read configuration from environment variables, validated at startup; fail fast on missing config.
- MUST NOT block the event loop: no sync file/crypto calls in request paths, offload CPU-heavy work to worker threads or another service.

## Errors and resilience

- MUST have a central error handler that returns safe errors (RFC 9457 problem details recommended) and never leaks stack traces to clients.
- MUST handle `unhandledRejection` and `uncaughtException` by logging and exiting; let the orchestrator restart the process.
- MUST implement graceful shutdown on `SIGTERM` (stop accepting, drain, close pools) within the platform's grace period.
- MUST set timeouts and retries with jitter on outbound calls; SHOULD use circuit breakers for unstable dependencies.

## Security

- MUST set security headers (helmet or equivalent), restrict CORS to known origins, and enforce body size limits.
- MUST rate-limit authentication and other abuse-prone endpoints.
- MUST run as a non-root user in containers.
- MUST NOT use `child_process` with user input; if unavoidable, use `execFile` with an argument array.
- MUST pin and scan dependencies; SHOULD enable `npm` provenance/`--ignore-scripts` in CI where possible.

## Logging

- MUST log structured JSON (pino or similar) with a correlation/trace ID; no `console.log` in production code.
- MUST redact tokens, passwords and personal data at the logger level (redaction paths configured centrally).

## Review checklist

- [ ] Inputs validated at the edge; config validated at startup
- [ ] No event-loop-blocking calls in request paths
- [ ] Graceful shutdown and central error handling present
- [ ] Logs structured, correlated, redacted
