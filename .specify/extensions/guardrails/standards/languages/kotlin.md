# Kotlin (Android and JVM): Default Standard

**Baseline**: Kotlin coding conventions (kotlinlang.org) · Android Kotlin style guide · Android app architecture guide · OWASP MASVS for Android apps.

## Tooling (enforce in CI)

- ktlint (formatting) and detekt (static analysis); Android Lint with warnings-as-errors for new issues.
- JUnit 5 / kotlin.test, MockK, Turbine for Flows, Espresso or Compose UI tests; Kover or JaCoCo for coverage.

## Rules

- MUST follow official naming/formatting; let ktlint decide.
- MUST prefer `val` over `var`, immutable collections in public APIs, and data classes for values.
- MUST NOT use `!!` except in tests; handle nullability explicitly.
- MUST use structured concurrency: coroutines launched in a lifecycle-bound scope (`viewModelScope`, `lifecycleScope`), never `GlobalScope`.
- MUST inject dispatchers for testability; no hard-coded `Dispatchers.IO` in business logic.
- SHOULD model UI state as immutable state + events (UDF); use `sealed interface` for state/results.
- SHOULD use Jetpack Compose for new UI.

## Android security

- MUST store secrets with Android Keystore (EncryptedSharedPreferences / DataStore with Tink or equivalent).
- MUST NOT export components unless required; set `android:exported` explicitly and protect with permissions.
- MUST set `usesCleartextTraffic=false` and a network security config.
- MUST keep `targetSdk` at the level Google Play currently requires.
- SHOULD enable R8/ProGuard for release builds.

## Review checklist

- [ ] ktlint, detekt and Android Lint clean
- [ ] No `!!`, no `GlobalScope`; dispatchers injected
- [ ] Components not exported unintentionally; secrets in Keystore
