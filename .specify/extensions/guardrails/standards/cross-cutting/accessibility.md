# Accessibility: applies to any user interface (web, mobile, desktop)

**Baseline**: WCAG 2.2 Level AA (target level set by `quality.accessibility`) · EN 301 549 for EU public-sector and European Accessibility Act scope · platform guidelines (Apple HIG accessibility, Android accessibility).

## Rules

- MUST meet the configured WCAG level for all new and changed UI.
- MUST include accessibility acceptance criteria in user stories that change UI (keyboard/switch access, screen reader labels, focus order, contrast, text scaling, motion).
- MUST run automated checks (axe-core, Lighthouse, Android Accessibility Scanner, Xcode Accessibility Inspector) in CI or before release.
- SHOULD do a manual screen-reader pass (NVDA/JAWS/VoiceOver/TalkBack) on critical journeys each release.
- MUST NOT ship known critical accessibility defects without a dated remediation plan.
