# Profile: sdk (libraries and SDKs consumed by others)

**Baseline**: Semantic Versioning 2.0.0 · Keep a Changelog · Azure SDK and AWS SDK design guidelines as reference for idiomatic, consistent SDKs · language library guidelines (.NET Framework Design Guidelines, Swift API Design Guidelines, etc.).

## Constitution rules

- The public API is a contract: SemVer is strict; breaking changes only in a major release with a migration guide and a deprecation period (default: at least one minor release with deprecation warnings).
- The SDK is idiomatic for each language it ships in, and consistent across languages (same concepts, names and error model).
- Supported runtime/platform versions are published and tested in CI (compatibility matrix).
- Minimal dependencies; no transitive dependency that forces versions on consumers without need.
- The SDK never logs secrets or personal data, and never sends telemetry without explicit opt-in.
- Network calls have sensible default timeouts and retries, all overridable by the consumer.
- Errors are typed and actionable; no swallowing, no generic "Error occurred".

## Spec must answer

- Who consumes it (internal teams, customers, third parties) and on which platforms/versions.
- Public API surface added/changed; is any change breaking?
- Backward compatibility expectations and deprecation timeline.

## Plan must include

- Public API sketch (signatures) and usage example for each new capability.
- Compatibility matrix (language/runtime/OS versions) and how CI covers it.
- API diff tool (japicmp/revapi for Java, API Extractor for TypeScript, `apidiff` for Go, etc.) and how it gates the build.
- Release process: versioning, CHANGELOG, signing, registry (Maven Central, npm, CocoaPods/SPM), provenance.

## Required tasks

- Public API docs (Javadoc/TSDoc/DocC) and README/sample updates.
- API compatibility check in CI.
- Tests across the compatibility matrix.
- CHANGELOG entry and migration notes for any deprecation or breaking change.

## Review checks

- No unintended public surface (internal types not exported).
- API diff reviewed; SemVer bump matches the change.
- No PII/secret logging; defaults overridable; errors typed.
