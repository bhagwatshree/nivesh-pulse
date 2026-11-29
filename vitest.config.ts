import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/engine/**/*.test.ts',
      'src/data/**/*.test.ts',
      'src/lib/**/*.test.ts',
      'scripts/**/*.test.ts',
      'server/upstox-proxy/src/**/*.test.ts',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      // React components/hooks are not unit-tested yet (follow-up: see
      // docs/guardrails-exceptions.md); the changed-code gate applies to the
      // logic layers below.
      include: ['src/engine/**', 'src/data/**', 'src/lib/**', 'scripts/**', 'server/upstox-proxy/src/**'],
      exclude: [
        '**/*.test.ts',
        '**/__fixtures__/**',
        'scripts/**/fixtures/**',
        'scripts/**/*.mjs',
        'scripts/gen-icons.mjs',
      ],
    },
  },
})
