import { useEffect, useState } from 'react'
import { growwConfig } from '../config/groww'
import { upstoxConfig } from '../config/upstox'
import { EvaluationReportSchema, type EvaluationReport } from '../lib/evaluationSchemas'
import { limitedFetch } from '../lib/http'

// Every outbound call has a hard limit (spec 002, contracts/outbound-call-policy.md).
const proxyFetch = limitedFetch('proxy', 10000)

// The evaluation changes once a day, so a slow refresh is enough.
const REFRESH_MS = 5 * 60_000

/**
 * Reads the Worker's public, read-only /evaluation/report (spec 003). A response that does not match the
 * schema is treated as unavailable rather than shown half-understood.
 */
export function useEvaluation() {
  const [report, setReport] = useState<EvaluationReport | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const proxyUrl = upstoxConfig?.proxyUrl ?? growwConfig?.proxyUrl
    if (!proxyUrl) {
      setError('no data service configured in this build (local dev needs a .env.local)')
      return
    }
    let cancelled = false
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await proxyFetch(`${proxyUrl}/evaluation/report`, { signal: controller.signal })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const parsed = EvaluationReportSchema.safeParse(await response.json())
        if (!parsed.success) throw new Error('the evaluation data was not in the expected shape')
        if (!cancelled) {
          setReport(parsed.data)
          setError(null)
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load the evaluation.')
      }
    }
    void load()
    const timer = window.setInterval(load, REFRESH_MS)
    return () => {
      cancelled = true
      controller.abort()
      window.clearInterval(timer)
    }
  }, [])

  return { report, error }
}
