import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeChangedCoverage, parseAddedLines, parseLcov } from './changed-coverage'

const lcov = readFileSync(new URL('./fixtures/sample.lcov', import.meta.url), 'utf8')
const diff = readFileSync(new URL('./fixtures/sample.diff', import.meta.url), 'utf8')

describe('parseLcov', () => {
  it('maps each source file to its instrumented lines and hit counts', () => {
    const map = parseLcov(lcov)
    expect([...map.keys()]).toEqual(['src/lib/a.ts', 'src/lib/b.ts'])
    expect(map.get('src/lib/a.ts')?.get(3)).toBe(0)
    expect(map.get('src/lib/b.ts')?.get(10)).toBe(2)
  })

  it('normalises absolute and backslash paths to repo-relative', () => {
    const cwd = process.cwd().replace(/\\/g, '/')
    const map = parseLcov(`SF:${cwd}/src/lib/c.ts\nDA:1,1\nend_of_record\n`)
    expect([...map.keys()]).toEqual(['src/lib/c.ts'])
    const win = parseLcov('SF:src\\lib\\d.ts\nDA:1,1\nend_of_record\n')
    expect([...win.keys()]).toEqual(['src/lib/d.ts'])
  })
})

describe('parseAddedLines', () => {
  it('collects added/changed line numbers per file and ignores deletions', () => {
    const added = parseAddedLines(diff)
    expect([...(added.get('src/lib/a.ts') ?? [])].sort((x, y) => x - y)).toEqual([3, 4, 12])
    expect(added.get('README.md')).toEqual(new Set([1, 2]))
    expect(added.has('src/lib/gone.ts')).toBe(false)
  })
})

describe('computeChangedCoverage', () => {
  it('reports the percentage and the uncovered changed lines', () => {
    const r = computeChangedCoverage(parseLcov(lcov), parseAddedLines(diff))
    // a.ts lines 3,4 are instrumented and unhit; line 12 and README are not instrumented.
    expect(r.total).toBe(2)
    expect(r.covered).toBe(0)
    expect(r.pct).toBe(0)
    expect(r.uncovered).toEqual([
      { file: 'src/lib/a.ts', line: 3 },
      { file: 'src/lib/a.ts', line: 4 },
    ])
  })

  it('passes with 100% when every changed instrumented line is hit', () => {
    const added = new Map([['src/lib/a.ts', new Set([1, 2])]])
    const r = computeChangedCoverage(parseLcov(lcov), added)
    expect(r).toMatchObject({ total: 2, covered: 2, pct: 100, uncovered: [] })
  })

  it('treats a change with no coverable lines as not applicable (null pct)', () => {
    const added = new Map([
      ['README.md', new Set([1])],
      ['src/lib/a.ts', new Set([99])],
    ])
    const r = computeChangedCoverage(parseLcov(lcov), added)
    expect(r).toMatchObject({ total: 0, covered: 0, pct: null })
  })
})
