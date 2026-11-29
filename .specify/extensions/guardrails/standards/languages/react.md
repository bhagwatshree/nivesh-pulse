# React (Web): Default Standard

**Extends**: `typescript-javascript.md`.
**Baseline**: React docs, "Rules of React" and Rules of Hooks · `eslint-plugin-react-hooks` · `eslint-plugin-jsx-a11y` · WCAG 2.2 AA · React Testing Library guiding principles.

## Tooling (enforce in CI)

- ESLint with `react-hooks` (both `rules-of-hooks` and `exhaustive-deps` as errors) and `jsx-a11y`.
- Testing Library + Vitest/Jest for components; Playwright or Cypress for end-to-end; axe-core checks in component or E2E tests.

## Components

- MUST use function components and hooks. Class components only in legacy code.
- MUST keep components pure during render: no side effects, no mutation of props/state.
- MUST NOT call hooks conditionally or in loops.
- SHOULD keep components small and focused; extract hooks for reusable logic (`useXxx`).
- MUST give list items stable keys (IDs, not array indexes, when items can reorder).
- SHOULD colocate component, styles and tests.

## State and data

- SHOULD keep state as local as possible; lift only when shared.
- SHOULD use a server-state library (TanStack Query, SWR, RTK Query, or framework loaders) for remote data rather than hand-written effect + state.
- MUST NOT use `useEffect` to derive state that can be computed during render.
- MUST NOT store tokens in `localStorage`/`sessionStorage` (see identity profile); prefer httpOnly secure cookies or an in-memory token with a backend-for-frontend.

## Accessibility (WCAG 2.2 AA)

- MUST use semantic HTML first (`button`, `a`, `label`, landmarks); ARIA only to fill gaps.
- MUST make everything operable by keyboard with a visible focus indicator.
- MUST provide text alternatives for meaningful images and accessible names for controls.
- MUST meet colour contrast (4.5:1 body text) and not rely on colour alone.
- MUST announce async status changes and form errors (live regions, `aria-describedby`).

## Performance

- SHOULD code-split routes and heavy components; lazy-load below-the-fold assets.
- SHOULD measure Core Web Vitals (LCP, INP, CLS) and set budgets in the plan for user-facing pages.
- MUST NOT add memoisation everywhere by default; add it where profiling shows a need, or rely on the React Compiler if adopted.

## Security

- MUST NOT use `dangerouslySetInnerHTML` with unsanitised content.
- MUST set a Content Security Policy for production builds; avoid inline scripts.
- MUST NOT expose secrets via `VITE_`/`NEXT_PUBLIC_`/`REACT_APP_` env variables. Those are public.

## Review checklist

- [ ] Hooks rules and a11y lint pass; axe shows no serious/critical issues
- [ ] No tokens in web storage; no unsanitised HTML
- [ ] Tests query by role/label, not implementation details
