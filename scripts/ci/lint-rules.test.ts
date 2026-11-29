import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

// Proves the guardrail lint rules actually fire (spec 002 US4 acceptance 2-3, SC-003)
// by linting snippets against the repo's real ESLint config.

const eslint = new ESLint()

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map((m) => m.ruleId ?? 'parse-error')
}

describe('guardrail lint rules', () => {
  it('flags a UI image without alternative text (jsx-a11y)', async () => {
    const ids = await ruleIds('export const X = () => <img src="a.png" />\n', 'src/components/Fixture.tsx')
    expect(ids).toContain('jsx-a11y/alt-text')
  })

  it('accepts an image with alt text', async () => {
    const ids = await ruleIds('export const X = () => <img src="a.png" alt="chart" />\n', 'src/components/Fixture.tsx')
    expect(ids).not.toContain('jsx-a11y/alt-text')
  })

  it('flags a bare fetch outside the http helper (every call needs a timeout)', async () => {
    const ids = await ruleIds("export const f = () => fetch('https://x.test')\n", 'src/data/fixture.ts')
    expect(ids).toContain('no-restricted-globals')
  })

  it('allows fetch inside the helper module itself', async () => {
    const ids = await ruleIds("export const f = () => fetch('https://x.test')\n", 'src/lib/http.ts')
    expect(ids).not.toContain('no-restricted-globals')
  })

  it('flags eval and an unsafe regular expression (security plugin)', async () => {
    const ids = await ruleIds(
      'export const a = (s: string) => eval(s)\nexport const b = (s: string) => /(a+)+$/.test(s)\n',
      'src/lib/fixture.ts',
    )
    expect(ids).toContain('security/detect-eval-with-expression')
    expect(ids).toContain('security/detect-unsafe-regex')
  })
})
