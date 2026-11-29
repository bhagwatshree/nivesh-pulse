import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/engine/**/*.test.ts',
      'src/data/**/*.test.ts',
      'src/lib/**/*.test.ts',
      // Component and hook tests opt in to a DOM with a `// @vitest-environment jsdom` first line.
      'src/components/**/*.test.tsx',
      'src/hooks/**/*.test.{ts,tsx}',
      'scripts/**/*.test.ts',
      'server/upstox-proxy/src/**/*.test.ts',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      // Most React components/hooks are not unit-tested yet (follow-up: see
      // docs/guardrails-exceptions.md); the changed-code gate applies to the
      // logic layers below plus the evaluation screen, which has component tests.
      include: [
        'src/engine/**',
        'src/data/**',
        'src/lib/**',
        'src/components/Evaluation*.tsx',
        'src/hooks/useEvaluation.ts',
        'scripts/**',
        'server/upstox-proxy/src/**',
      ],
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
