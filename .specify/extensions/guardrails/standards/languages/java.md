# Java: Default Standard

**Baseline**: Google Java Style Guide · SEI CERT Oracle Coding Standard for Java · *Effective Java* (Bloch) as design reference · OWASP ASVS for security-relevant code.

## Tooling (enforce in CI)

| Purpose | Tool |
|---|---|
| Formatting | google-java-format via Spotless (`spotlessCheck` fails the build) |
| Style | Checkstyle with `google_checks.xml` (or company config) |
| Bugs | Error Prone and/or SpotBugs |
| Security | SpotBugs + Find Security Bugs; dependency scan (OWASP Dependency-Check, Snyk, or GitHub Dependabot) |
| Tests/coverage | JUnit 5, Mockito, AssertJ; JaCoCo with the coverage bar from config |

## Language level

- MUST target a supported LTS JDK (currently 21 or 25) and declare it in the build (`release`/`toolchain`).
- SHOULD use modern features where they simplify: records for value types, sealed types for closed hierarchies, pattern matching, text blocks, `var` only when the type is obvious from the right-hand side.

## Naming and structure

- MUST follow Google style naming: `UpperCamelCase` types, `lowerCamelCase` members, `UPPER_SNAKE_CASE` constants, lowercase packages without underscores.
- MUST keep one top-level type per file. SHOULD keep methods short and single-purpose (guide: `quality.max_function_lines`).
- SHOULD organise by feature/domain (`com.acme.orders.api`, `...domain`, `...infra`) over technical layers alone.

## Correctness

- MUST NOT return `null` from public APIs for "no value"; use `Optional` for return types (not fields or parameters) or empty collections.
- MUST make classes immutable by default; MUST make defensive copies of mutable inputs/outputs at trust boundaries.
- MUST override `equals` and `hashCode` together; prefer records.
- MUST use try-with-resources for every `AutoCloseable`.
- MUST NOT swallow exceptions. Catch the narrowest type, add context, rethrow or handle. No `catch (Exception e) {}`.
- SHOULD use unchecked domain exceptions; checked exceptions only where the caller can genuinely recover.
- MUST use `java.time` (never `Date`/`Calendar`); store and transmit instants in UTC.
- MUST use `BigDecimal` (with explicit scale and rounding) for money.

## Concurrency

- MUST NOT share mutable state without synchronisation; prefer `java.util.concurrent` types and immutability.
- SHOULD use virtual threads (JDK 21+) for blocking I/O workloads instead of large platform thread pools; MUST NOT pin virtual threads with long `synchronized` blocks around I/O.
- MUST always set timeouts on network calls (HTTP clients, JDBC, SDK clients).

## Security (CERT + OWASP)

- MUST use parameterised queries / JPA criteria; never concatenate SQL or JPQL.
- MUST validate and canonicalise input at trust boundaries; MUST encode output for its context.
- MUST NOT use Java native serialization for untrusted data; configure Jackson without default typing.
- MUST disable XML external entities (XXE) in all XML parsers.
- MUST use `SecureRandom` for tokens and keys; MUST NOT implement your own crypto.
- MUST NOT log secrets, tokens or personal data (see pii-gdpr profile).

## Frameworks (Spring Boot and similar)

- SHOULD use constructor injection; no field injection.
- MUST externalise configuration (environment / config service); no secrets in `application.yml`.
- MUST expose health/readiness endpoints and keep actuator endpoints off the public network.

## Testing

- MUST unit-test domain logic; SHOULD use Testcontainers for integration tests against real dependencies.
- Test names SHOULD describe behaviour (`shouldRejectExpiredToken`).

## Review checklist

- [ ] Formatter, Checkstyle and static analysis pass with zero new warnings
- [ ] No nulls across public APIs, resources closed, exceptions not swallowed
- [ ] Timeouts on all remote calls; no secrets or PII in logs
- [ ] Coverage on changed code meets the configured bar
