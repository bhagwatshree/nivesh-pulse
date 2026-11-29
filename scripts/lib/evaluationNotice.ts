// The "no selection before the open" notice and the "selection job did not finish" notice
// (spec 003 FR-014, SC-008). Messages carry the date and a short reason only: no token, no prices,
// no headline text. They go out through the same email provider the login check already uses.

import { isValidDate } from '../../src/engine/evaluation/calendar'
import { limitedFetch } from '../../src/lib/http'

// Every outbound call has a hard limit (spec 002, contracts/outbound-call-policy.md).
const emailFetch = limitedFetch('email', 15000)

export interface NoticeMessage {
  subject: string
  html: string
}

const KNOWN_REASONS = new Set(['no_ranking', 'all_candidates_skipped', 'data_unavailable', 'late_run'])
const APP_URL = 'https://bhagwatshree.github.io/nivesh-pulse/'

/** Only a real calendar date is shown; anything else is replaced so nothing arbitrary is echoed. */
function safeDate(date: string): string {
  return isValidDate(date) ? date : 'an unknown date'
}

export function noSelectionMessage(date: string, reason: string): NoticeMessage {
  const day = safeDate(date)
  const why = KNOWN_REASONS.has(reason) ? reason : 'unknown'
  return {
    subject: `NiveshPulse: no stock selected for ${day}`,
    html:
      `<p>No stock could be selected before the market opens on ${day} (reason: ${why}).</p>` +
      `<p>No trade will be recorded for that day in the six-month evaluation; it will appear in the daily report as a day with no trade.</p>` +
      `<p>If the cause is a missing broker login, <a href="${APP_URL}">open NiveshPulse and connect Upstox</a> before tomorrow's evening ranking.</p>`,
  }
}

export function jobFailedMessage(date: string): NoticeMessage {
  const day = safeDate(date)
  return {
    subject: `NiveshPulse: the selection job did not finish for ${day}`,
    html:
      `<p>The selection job for ${day} did not finish, so there may be no selection before the market opens.</p>` +
      `<p>Open the run in GitHub Actions to see why. If no selection is stored, no trade is recorded for that day.</p>`,
  }
}

type Env = Record<string, string | undefined>

/**
 * Sends a notice. Needs RESEND_API_KEY and REPORT_TO in the environment: the recipient is deliberately
 * not hard-coded here. A missing value fails the job loudly, which GitHub also reports by email.
 */
export async function sendNotice(message: NoticeMessage, env: Env = process.env): Promise<void> {
  const apiKey = env.RESEND_API_KEY
  const to = env.REPORT_TO
  if (!apiKey) throw new Error('RESEND_API_KEY is not set — cannot send the notice.')
  if (!to) throw new Error('REPORT_TO is not set — cannot send the notice.')
  const from = env.REPORT_FROM ?? 'NiveshPulse <onboarding@resend.dev>'
  const response = await emailFetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject: message.subject, html: message.html }),
  })
  if (!response.ok) throw new Error(`Email provider HTTP ${response.status}`)
}
