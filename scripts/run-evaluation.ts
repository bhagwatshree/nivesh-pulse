// Entry point for the paper-trading evaluation jobs (spec 003).
//
//   npm run eval:rank      after the close: rank the Nifty 50 for the next trading day
//   npm run eval:select    before the open: apply the news skip and store the day's selection
//   npm run eval:entry     just after the first bar (09:20): record the simulated buy
//   npm run eval:exit      just after the 15:10 bar (15:17): record the simulated sell (stop or close)
//   npm run eval:settle    after the close: build and store the day's trade
//   npm run eval:notice    tell the owner the select job did not finish
//   npm run eval:audit     read-only integrity and gap check of the stored ledger
//   npm run eval:policy    add a dated policy entry: --from YYYY-MM-DD --reason "<why>" [--min-trades N ...]
//
// Flags (after `--`): --dry-run uses the synthetic fixtures and stores or sends nothing;
// --date YYYY-MM-DD picks the day (for rank, the day whose data is used).

import { istDateOf } from '../src/engine/evaluation/calendar'
import { fetchIntradayCandles, fetchNews, fetchUpstoxToken } from './lib/evaluationData'
import { runAuditMode } from './lib/evaluationAuditRun'
import { createDryRunIo } from './lib/evaluationDryRun'
import { logEvaluation } from './lib/evaluationLog'
import { sendNotice } from './lib/evaluationNotice'
import {
  runEntry,
  runExit,
  runNotice,
  runRank,
  runSelect,
  runSettle,
  type RunDeps,
  type RunIo,
} from './lib/evaluationRun'
import { runPolicyMode } from './lib/evaluationPolicyRun'
import { loadLedger, saveRecord, savePolicyEntry } from './lib/evaluationStore'

const mode = process.argv[2]
const args = process.argv.slice(3)
const dryRun = args.includes('--dry-run')
const dateIndex = args.indexOf('--date')
const dateArg = dateIndex >= 0 ? args[dateIndex + 1] : undefined

/** Typical IST time of each job, used for a dry run on a chosen date so the dates and the open line up. */
function dryRunTime(date: string): number {
  const times: Record<string, string> = {
    rank: '16:10',
    select: '08:20',
    notice: '08:20',
    entry: '09:21',
    exit: '15:17',
  }
  const time = times[mode ?? ''] ?? '15:47'
  return Date.parse(`${date}T${time}:00+05:30`)
}

function liveIo(secret: string): RunIo {
  return {
    fetchToken: async () => (await fetchUpstoxToken(secret))?.accessToken ?? null,
    fetchCandles: fetchIntradayCandles,
    fetchNews,
    loadLedger: () => loadLedger(secret),
    save: async (kind, date, record) => void (await saveRecord(kind, date, record, secret)),
    sendNotice: (message) => sendNotice(message),
  }
}

async function main(): Promise<number> {
  const secret = process.env.SCAN_SHARED_SECRET
  // The audit reads the real ledger whatever the flags, so it always needs the secret.
  const needsSecret = mode === 'audit' || (!dryRun && mode !== 'notice')
  if (needsSecret && !secret) {
    console.error('SCAN_SHARED_SECRET is not set — refusing to run.')
    return 1
  }

  if (mode === 'audit') {
    const key = secret ?? ''
    return runAuditMode({ loadLedger: () => loadLedger(key), nowMs: Date.now(), log: (line) => console.log(line) })
  }

  if (mode === 'policy') {
    return runPolicyMode(args, {
      loadLedger: dryRun && !secret ? async () => ({ policy: [], records: [] }) : () => loadLedger(secret ?? ''),
      save: async (entry) => void (await savePolicyEntry(entry, secret ?? '')),
      log: (line) => console.log(line),
      dryRun,
      emit: logEvaluation,
    })
  }

  if (
    mode !== 'rank' &&
    mode !== 'select' &&
    mode !== 'entry' &&
    mode !== 'exit' &&
    mode !== 'settle' &&
    mode !== 'notice'
  ) {
    console.error(
      `Mode "${String(mode)}" is not available. Implemented: rank, select, entry, exit, settle, notice, audit, policy.`,
    )
    return 2
  }

  const date = dateArg ?? istDateOf(Date.now())
  const deps: RunDeps = {
    io: dryRun ? createDryRunIo({ mode, date }) : liveIo(secret ?? ''),
    nowMs: dryRun && dateArg ? dryRunTime(dateArg) : Date.now(),
    dryRun,
    print: (line) => console.log(line),
    emit: logEvaluation,
  }

  const result =
    mode === 'rank'
      ? await runRank(deps, dateArg)
      : mode === 'select'
        ? await runSelect(deps, dateArg)
        : mode === 'entry'
          ? await runEntry(deps, dateArg)
          : mode === 'exit'
            ? await runExit(deps, dateArg)
            : mode === 'settle'
              ? await runSettle(deps, dateArg)
              : await runNotice(deps, dateArg)
  console.log(`${mode} ${result.date}: ${result.outcome}${dryRun ? ' (dry run)' : ''}`)
  // A select that ran too late is a failure the owner must hear about; so is any thrown error (below).
  return result.outcome === 'late' ? 1 : 0
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
