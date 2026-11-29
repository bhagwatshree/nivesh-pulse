# React Native: Default Standard

**Extends**: `typescript-javascript.md` and the component rules of `react.md` (except web-only items such as CSP and DOM).
**Baseline**: React Native docs (New Architecture) · Expo docs where Expo is used · `@react-native/eslint-config` · OWASP MASVS / MASTG · Apple Human Interface Guidelines · Android/Material Design guidelines. Turn on the `mobile` profile as well.

## Project setup

- MUST pin the React Native (and Expo SDK) version and upgrade at least twice a year; stale RN versions block store policy updates.
- SHOULD use the New Architecture and Hermes; native modules MUST support it before adoption.
- MUST keep iOS and Android build configuration in source control and reproducible in CI (EAS Build, Fastlane or equivalent).

## Code

- MUST keep platform-specific code in `*.ios.tsx` / `*.android.tsx` or `Platform.select`, not scattered `if` checks.
- MUST use `FlatList`/`FlashList` for long lists; no `ScrollView` with large `map`.
- SHOULD keep the JS thread free: animations via Reanimated/native driver, heavy work off the JS thread.
- MUST handle app lifecycle (background/foreground), offline state and slow networks explicitly.

## Security (MASVS)

- MUST store tokens and secrets only in Keychain/Keystore (`react-native-keychain`, `expo-secure-store`). Never in AsyncStorage, MMKV unencrypted, or Redux persist.
- MUST NOT embed API secrets in the app bundle. The bundle can be extracted.
- MUST use HTTPS only (ATS on iOS; `cleartextTrafficPermitted=false` on Android).
- MUST validate deep links / universal links / app links and treat their parameters as untrusted input; use verified links (Associated Domains, Digital Asset Links) for auth callbacks.
- MUST use the system browser (ASWebAuthenticationSession / Custom Tabs) for OAuth, never an embedded WebView (RFC 8252).
- SHOULD disable WebView JavaScript and file access unless required; MUST restrict WebView navigation to allowlisted origins.
- SHOULD strip `console.*` in release builds; MUST NOT log tokens or personal data.

## Accessibility

- MUST set `accessibilityLabel`, `accessibilityRole` and state on interactive elements; support dynamic type/font scaling; minimum touch target 44×44pt (iOS) / 48×48dp (Android).

## Testing

- Unit/component: Jest + React Native Testing Library.
- E2E: Detox or Maestro on both platforms in CI for critical journeys.
- MUST test on the device matrix defined in the plan (oldest supported OS, latest OS, small and large screens).

## Review checklist

- [ ] No secrets in bundle; tokens only in secure storage
- [ ] Deep links validated; OAuth through the system browser
- [ ] Lists virtualised; no JS-thread-blocking work
- [ ] Accessibility props on interactive elements
