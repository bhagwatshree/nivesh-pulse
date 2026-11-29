# Profile: mobile (React Native, iOS, Android)

**Baseline**: OWASP MASVS (storage, crypto, auth, network, platform, code, resilience, privacy) and MASTG test cases · Apple App Store Review Guidelines and Human Interface Guidelines · Google Play policies and Android core app quality guidelines.

## Constitution rules

- Secrets and tokens are stored only in Keychain / Android Keystore. Nothing sensitive in plain storage, logs, screenshots or the app bundle.
- All traffic is HTTPS; cleartext is disabled on both platforms.
- Authentication uses the system browser (RFC 8252) and verified universal links / app links for callbacks.
- The app works acceptably offline or on poor networks for its critical journeys, and says so when it cannot.
- Store compliance is a release criterion: privacy manifest / data safety form, required API levels, permissions justified.
- Releases are staged (phased rollout / staged rollout) with crash-free-sessions monitoring and a kill switch or forced-update path.

## Spec must answer

- Supported platforms and minimum OS versions; phone/tablet; orientation.
- Offline behaviour for each user story.
- Permissions needed (camera, location, contacts, notifications) and why the user benefits.
- Deep link / push notification entry points.
- Analytics and crash reporting events, and what personal data they carry (with pii-gdpr profile).

## Plan must include

- **Device test matrix**: oldest supported OS, latest OS, at least one low-end Android device, small and large screens.
- **Storage map**: what is stored on device, where, encrypted or not, cleared on logout?
- **Network**: endpoints, timeouts, retry/backoff, certificate pinning decision (pinning adds rotation risk; record the decision).
- **Release plan**: build pipeline, signing, store metadata, phased rollout %, rollback/forced-update approach, minimum supported app version policy.
- **Performance budgets**: cold start time, JS bundle size (RN), memory, frame drops on low-end devices.

## Required tasks

- Secure storage implementation and logout cleanup.
- Store compliance updates (iOS privacy manifest, Android data safety, permission strings).
- E2E tests (Detox/Maestro/XCUITest/Espresso) for critical journeys on the device matrix.
- Crash/ANR monitoring with PII scrubbing; release health alert.
- MASVS-based security test for new auth, storage or network code.

## Review checks

- No secrets in bundle or plain storage; logs scrubbed in release builds.
- Deep links validated; WebViews restricted.
- Permission prompts justified and requested in context.
- Store compliance artifacts updated.
