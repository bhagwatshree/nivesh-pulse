// On-time scheduler. GitHub's own `schedule:` trigger ran this repo's jobs 6 to 18 hours late (and the
// 5-minute scan about once a day), so the time-critical jobs would refuse or miss their window. A
// Cloudflare cron trigger fires on time and starts the existing GitHub workflows with `workflow_dispatch`,
// which starts within seconds. The workflows and their own time checks are unchanged.
//
// One trigger (`*/5 2-10 * * 1-5` UTC, set in wrangler.toml) fires every five minutes from 07:30 to 16:25 IST on
// weekdays; this module decides what, if anything, is due in that slot.

import { istDateOf, istMinutesOf, isWeekday } from '../../../src/engine/evaluation/calendar'
import { limitedFetch } from '../../../src/lib/http'
import type { Env } from './index'

const githubFetch = limitedFetch('github', 8000)

export const REPO = 'bhagwatshree/nivesh-pulse'
export const REF = 'main'

const at = (h: number, m: number) => h * 60 + m

/** One-off jobs: IST minute of the day, and the workflow that runs it. */
const TIMED: readonly { minutes: number; workflow: string }[] = [
  { minutes: at(8, 20), workflow: 'evaluation-select.yml' }, // before the 09:15 open
  { minutes: at(9, 25), workflow: 'evaluation-entry.yml' }, // the first bar (09:15 to 09:20) is complete
  { minutes: at(15, 20), workflow: 'evaluation-exit.yml' }, // the 15:10 bar ends at 15:15
  { minutes: at(15, 45), workflow: 'daily-report.yml' }, // after the 15:30 close: settle, then the report
  { minutes: at(16, 10), workflow: 'evaluation-rank.yml' }, // after the close: rank for the next day
]

/** The screener scan runs every slot while the market is open (it skips itself when closed). */
const SCAN_FROM = at(9, 15)
const SCAN_TO = at(15, 30)

/** Workflows due in the slot that fired at `scheduledMs` (a five-minute slot, rounded down). */
export function workflowsDue(scheduledMs: number): string[] {
  if (!isWeekday(istDateOf(scheduledMs))) return []
  const slot = Math.floor(istMinutesOf(scheduledMs) / 5) * 5
  const due = TIMED.filter((job) => job.minutes === slot).map((job) => job.workflow)
  if (slot >= SCAN_FROM && slot <= SCAN_TO) due.push('screener-scan.yml')
  return due
}

/** Starts one workflow. Logs a bounded event; never logs the token or the response body. */
async function dispatch(workflow: string, token: string): Promise<boolean> {
  try {
    const response = await githubFetch(
      `https://api.github.com/repos/${REPO}/actions/workflows/${workflow}/dispatches`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'nivesh-pulse-scheduler',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ref: REF }),
      },
    )
    const ok = response.status === 204
    console.log(JSON.stringify({ event: 'scheduler.dispatch', workflow, ok, status: response.status }))
    return ok
  } catch {
    console.log(JSON.stringify({ event: 'scheduler.dispatch', workflow, ok: false, status: 0 }))
    return false
  }
}

export async function runScheduled(scheduledMs: number, env: Env): Promise<void> {
  const due = workflowsDue(scheduledMs)
  if (due.length === 0) return
  const token = env.GITHUB_DISPATCH_TOKEN
  if (!token) {
    console.log(JSON.stringify({ event: 'scheduler.no_token', count: due.length }))
    return
  }
  await Promise.all(due.map((workflow) => dispatch(workflow, token)))
}
