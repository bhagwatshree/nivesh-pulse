// CI gate: line coverage of the lines a pull request added or changed.
//
// Vitest's own thresholds are global; the guardrails standard asks for a bar on
// *new/changed* code. We combine `coverage/lcov.info` with `git diff -U0`.
// A changed line only counts if the coverage provider instrumented it, so
// docs/config/comment-only changes (and files outside the coverage include
// list) never fail the gate.
//
// Usage: tsx scripts/ci/changed-coverage.ts [--base origin/main] [--threshold 80]

import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export type LineHits = Map<number, number>
export type CoverageMap = Map<string, LineHits>
export type AddedLines = Map<string, Set<number>>

function toRepoRelative(path: string): string {
  const posix = path.replace(/\\/g, '/')
  const cwd = process.cwd().replace(/\\/g, '/').replace(/\/$/, '') + '/'
  return posix.startsWith(cwd) ? posix.slice(cwd.length) : posix
}

export function parseLcov(text: string): CoverageMap {
  const out: CoverageMap = new Map()
  let current: LineHits | undefined
  for (const raw of text.split(/\r?\n/)) {
    if (raw.startsWith('SF:')) {
      current = new Map()
      out.set(toRepoRelative(raw.slice(3)), current)
    } else if (raw.startsWith('DA:') && current) {
      const [line, hits] = raw.slice(3).split(',')
      current.set(Number(line), Number(hits))
    } else if (raw === 'end_of_record') {
      current = undefined
    }
  }
  return out
}

/** Added/changed line numbers (new-file side) per file from a `-U0` unified diff. */
export function parseAddedLines(diff: string): AddedLines {
  const out: AddedLines = new Map()
  let file: string | undefined
  for (const raw of diff.split(/\r?\n/)) {
    if (raw.startsWith('+++ ')) {
      file = raw === '+++ /dev/null' ? undefined : raw.replace(/^\+\+\+ b\//, '')
    } else if (raw.startsWith('@@') && file) {
      // eslint-disable-next-line security/detect-unsafe-regex -- linear: two bounded digit runs, no nested quantifiers, on one hunk-header line
      const m = /\+(\d+)(?:,(\d+))?/.exec(raw)
      if (!m) continue
      const start = Number(m[1])
      const count = m[2] === undefined ? 1 : Number(m[2])
      let set = out.get(file)
      if (!set) out.set(file, (set = new Set()))
      for (let i = 0; i < count; i++) set.add(start + i)
    }
  }
  return out
}

export interface ChangedCoverage {
  covered: number
  total: number
  /** null when no changed line is coverable (gate not applicable). */
  pct: number | null
  uncovered: { file: string; line: number }[]
}

export function computeChangedCoverage(coverage: CoverageMap, added: AddedLines): ChangedCoverage {
  let covered = 0
  let total = 0
  const uncovered: { file: string; line: number }[] = []
  for (const [file, lines] of added) {
    const hits = coverage.get(file)
    if (!hits) continue
    for (const line of [...lines].sort((a, b) => a - b)) {
      const h = hits.get(line)
      if (h === undefined) continue
      total++
      if (h > 0) covered++
      else uncovered.push({ file, line })
    }
  }
  return { covered, total, pct: total === 0 ? null : Math.round((covered / total) * 1000) / 10, uncovered }
}

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : fallback
}

function main(): number {
  const base = arg('base', process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : 'origin/main')
  const threshold = Number(arg('threshold', '80'))
  const diff = execFileSync('git', ['diff', '-U0', '--no-color', `${base}...HEAD`], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  const result = computeChangedCoverage(parseLcov(readFileSync('coverage/lcov.info', 'utf8')), parseAddedLines(diff))

  const lines: string[] = ['### Coverage of changed code']
  if (result.pct === null) {
    lines.push('No coverable lines changed — gate not applicable.')
  } else {
    lines.push(`**${result.pct}%** (${result.covered}/${result.total} changed lines covered; required ${threshold}%)`)
    if (result.uncovered.length) {
      lines.push('', 'Uncovered changed lines:')
      for (const u of result.uncovered.slice(0, 50)) lines.push(`- ${u.file}:${u.line}`)
    }
  }
  const text = lines.join('\n')
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n')

  if (result.pct !== null && result.pct < threshold) {
    console.error(`Changed-code coverage ${result.pct}% is below ${threshold}%.`)
    return 1
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main())
