# API and Event Design: applies when the project exposes or consumes APIs

**Baseline**: OpenAPI 3.1 for HTTP APIs · AsyncAPI for events · RFC 9457 (Problem Details) for errors · RFC 9110 HTTP semantics · Google API Improvement Proposals / Microsoft REST API Guidelines for naming and evolution · OWASP API Security Top 10.

## Contract first

- MUST define the contract (OpenAPI/AsyncAPI/GraphQL schema/protobuf) in `contracts/` during `/speckit.plan` before implementation.
- MUST version contracts and run contract tests for providers and consumers.
- MUST NOT make breaking changes to a published contract without a new major version and a deprecation period stated in the plan.

## HTTP conventions

- Resource-oriented URLs with plural nouns (`/users/{id}`), standard methods and status codes.
- MUST return errors as `application/problem+json` with a stable `type`, no internal details.
- MUST paginate list endpoints (cursor-based preferred) and cap page size.
- MUST support idempotency for retries on unsafe operations that create or charge (`Idempotency-Key` header or natural keys).
- MUST use ISO 8601 UTC timestamps and explicit units in field names (`timeoutMs`).
- SHOULD support ETags / conditional requests for concurrency-sensitive updates.
- MUST authenticate every endpoint except explicitly public ones listed in the spec; MUST authorise per object (prevent BOLA/IDOR).
- MUST rate-limit and set request size limits.

## Events

- MUST include event ID, type, version, timestamp, and correlation/trace ID; consumers MUST be idempotent.
- MUST NOT put personal data in event payloads unless required; prefer IDs and let consumers fetch with authorization.

## Review checklist

- [ ] Contract updated and validated; contract tests pass
- [ ] Errors use Problem Details; pagination and idempotency where needed
- [ ] Object-level authorization tested
