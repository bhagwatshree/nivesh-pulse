# TypeScript / JavaScript: Default Standard

**Baseline**: TypeScript handbook + `strict` compiler mode · typescript-eslint `recommended-type-checked` (or `strict-type-checked`) · Prettier formatting · MDN for platform APIs. Applies to browser, Node and React Native code; framework files add to this.

## Tooling (enforce in CI)

| Purpose | Tool |
|---|---|
| Type check | `tsc --noEmit` with `strict: true` |
| Lint | ESLint (flat config) + typescript-eslint; `eslint-plugin-import` or equivalent for import hygiene |
| Format | Prettier (no style debates in review) |
| Security | `npm audit` / `pnpm audit` or Snyk/Dependabot; `eslint-plugin-security` for Node code |
| Tests | Vitest or Jest; coverage bar from config |

## Language rules

- MUST write new code in TypeScript. JavaScript is allowed only for config files and legacy code being migrated.
- MUST enable `strict`, `noUncheckedIndexedAccess` and `noImplicitOverride`; SHOULD enable `exactOptionalPropertyTypes`.
- MUST NOT use `any`. Use `unknown` and narrow it. Exceptions need an inline comment with the reason.
- MUST NOT use non-null assertions (`!`) to silence the compiler at trust boundaries; validate instead.
- MUST validate all external data (HTTP bodies, env vars, storage, deep links) at runtime with a schema library (zod, valibot, io-ts or similar). Types alone do not validate.
- SHOULD prefer `const`, pure functions and immutable updates; MUST NOT use `var`.
- MUST use `===`/`!==`. MUST NOT use `eval`, `new Function`, or `with`.
- SHOULD use discriminated unions over boolean flags and enums for state; prefer string literal unions or `as const` objects over `enum`.

## Async and errors

- MUST handle every promise: `await` it, return it, or explicitly `void` it with a comment. Lint rule `no-floating-promises` on.
- MUST NOT throw strings; throw `Error` subclasses with a `cause`.
- MUST set timeouts / `AbortSignal` on network calls.

## Naming and structure

- `camelCase` variables/functions, `PascalCase` types/classes/components, `UPPER_SNAKE_CASE` for true constants.
- File names: kebab-case or the framework convention, consistently.
- SHOULD use named exports (easier refactoring, better tree-shaking); default exports only where a framework requires them.
- SHOULD keep modules cohesive; no "utils" dumping ground over ~300 lines.

## Dependencies

- MUST commit the lockfile and install with `npm ci` / `pnpm install --frozen-lockfile` in CI.
- SHOULD justify each new runtime dependency in the plan (size, maintenance, licence, security).
- MUST NOT pull packages from unofficial registries or Git URLs without approval.

## Security

- MUST NOT put secrets in client-side bundles. Anything shipped to a browser or device is public.
- MUST sanitise any HTML you inject (`DOMPurify`); avoid `innerHTML`/`dangerouslySetInnerHTML`.
- MUST NOT log tokens or personal data.

## Review checklist

- [ ] `tsc`, ESLint and Prettier pass; no new `any` or `@ts-ignore` without reason
- [ ] External input validated at runtime
- [ ] No floating promises; network calls have timeouts
- [ ] Lockfile updated intentionally; new deps justified
