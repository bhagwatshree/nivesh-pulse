import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import security from 'eslint-plugin-security'
import prettier from 'eslint-config-prettier'

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // Scripts run on Node and the proxy on Workers, not in a browser.
    files: ['scripts/**/*.ts', 'server/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Every outbound call must go through src/lib/http.ts so it has a time limit
    // and is cancellable (spec 002 FR-010, SC-003). Only the helper may touch fetch.
    files: ['**/*.{ts,tsx}'],
    ignores: ['src/lib/http.ts', '**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Use fetchWithTimeout/limitedFetch from src/lib/http.ts so the call has a timeout.' },
      ],
    },
  },
  {
    // Every promise must be awaited, returned or explicitly voided
    // (typescript-javascript.md). Needs type information, so point the parser at the
    // three TypeScript projects. Test files are not in those projects and are skipped.
    files: ['src/**/*.{ts,tsx}', 'scripts/**/*.ts', 'server/upstox-proxy/src/**/*.ts'],
    ignores: ['**/*.test.ts', 'scripts/ci/**'],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.app.json', './tsconfig.scripts.json', './server/upstox-proxy/tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  {
    // Accessibility (WCAG 2.2 AA target, cross-cutting/accessibility.md): lint the UI.
    files: ['**/*.tsx'],
    ...jsxA11y.flatConfigs.recommended,
  },
  {
    // Common insecure patterns in all source (security.md / SAST in CI).
    files: ['**/*.{ts,tsx,js,mjs}'],
    ...security.configs.recommended,
    rules: {
      ...security.configs.recommended.rules,
      // Flags every obj[key] access — overwhelmingly false positives in typed code;
      // prototype-pollution is covered by CodeQL and boundary schemas instead.
      'security/detect-object-injection': 'off',
    },
  },
  {
    // Build/CI scripts and tests read and write fixed, repo-local paths chosen by the
    // maintainer, never user input, so the non-literal-path rule is noise there.
    files: ['scripts/**', '**/*.test.ts'],
    rules: { 'security/detect-non-literal-fs-filename': 'off' },
  },
  {
    // The decision engine must stay pure and UI-framework-free so it can be
    // tested without a DOM and reused by any future frontend.
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['react', 'react-dom', 'react/*', 'react-dom/*'] }],
    },
  },
  prettier,
)
