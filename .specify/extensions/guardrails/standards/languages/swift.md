# Swift (iOS): Default Standard

**Baseline**: Swift API Design Guidelines (swift.org) · Apple Human Interface Guidelines · Google Swift Style Guide for formatting details · OWASP MASVS for iOS.

## Tooling (enforce in CI)

- SwiftLint and swift-format (or SwiftFormat), configs in the repo.
- XCTest / Swift Testing; XCUITest for UI; code coverage via Xcode.

## Rules

- MUST name for clarity at the point of use (API Design Guidelines): methods read as phrases, no unclear abbreviations.
- MUST prefer `let`, value types (`struct`, `enum`) and protocol-oriented design.
- MUST NOT force-unwrap (`!`) or force-try outside tests and truly impossible cases with a comment.
- MUST adopt Swift Concurrency (`async/await`, actors); mark UI code `@MainActor`; enable strict concurrency checking for new modules.
- MUST avoid retain cycles: `[weak self]` in escaping closures that capture `self`.
- SHOULD use SwiftUI for new UI; keep views small and state in observable models.

## iOS security

- MUST store secrets in the Keychain with an appropriate accessibility class (e.g. `AfterFirstUnlockThisDeviceOnly`).
- MUST keep App Transport Security on; no arbitrary loads.
- MUST ship an accurate Privacy Manifest (`PrivacyInfo.xcprivacy`) and required-reason API declarations.
- MUST use `ASWebAuthenticationSession` for OAuth flows.

## Review checklist

- [ ] SwiftLint/format clean; no force unwraps
- [ ] UI on main actor; no retain cycles in escaping closures
- [ ] Keychain for secrets; privacy manifest updated
