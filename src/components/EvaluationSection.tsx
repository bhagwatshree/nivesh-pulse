import { useMemo, useState } from 'react'
import { buildDayDetail, listDays, type LabeledCosts } from '../engine/evaluation/dayDetail'
import { useEvaluation } from '../hooks/useEvaluation'
import { inr } from '../lib/allocation'
import EvaluationScorecard from './EvaluationScorecard'

// Six-month paper evaluation (spec 003): a list of days and, for the chosen day, why that stock was
// picked and how the trade settled. Status is always written out, never colour alone.

const NO_TRADE_WORDS: Record<string, string> = {
  price_above_allocation: 'one share cost more than the allocation',
  data_unavailable: 'price data was not available',
  no_selection: 'no stock was selected',
  unfillable_close: 'the closing price could not be fixed',
}

function CostsTable({ title, costs }: { title: string; costs: LabeledCosts }) {
  const c = costs.costs
  return (
    <table className="eval-table">
      <caption>
        {title}{' '}
        <span className="eval-note">
          ({costs.provisional ? 'provisional' : 'verified'} rates: {costs.rateSetId})
        </span>
      </caption>
      <tbody>
        <tr>
          <th scope="row">Brokerage</th>
          <td>{inr(c.brokerage, 2)}</td>
        </tr>
        <tr>
          <th scope="row">STT</th>
          <td>{inr(c.stt, 2)}</td>
        </tr>
        <tr>
          <th scope="row">Exchange and SEBI fees</th>
          <td>{inr(c.exchangeTxn + c.sebiFees, 2)}</td>
        </tr>
        <tr>
          <th scope="row">GST and stamp duty</th>
          <td>{inr(c.gst + c.stampDuty, 2)}</td>
        </tr>
        <tr>
          <th scope="row">Total costs</th>
          <td>{inr(c.total, 2)}</td>
        </tr>
        <tr>
          <th scope="row">Net</th>
          <td>{inr(costs.net, 2)}</td>
        </tr>
      </tbody>
    </table>
  )
}

export default function EvaluationSection() {
  const { report, error } = useEvaluation()
  const [picked, setPicked] = useState<string | null>(null)

  const dates = useMemo(() => (report ? listDays(report) : []), [report])
  const date = picked && dates.includes(picked) ? picked : (dates[0] ?? null)
  const detail = useMemo(() => (report && date ? buildDayDetail({ ...report, date }) : null), [report, date])

  return (
    <section id="evaluation" className="anchor-section section-block" aria-labelledby="evaluation-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Paper evaluation · no real orders</p>
          <h2 id="evaluation-title">One stock a day: how each day went</h2>
        </div>
        <span className="section-meta">
          {report ? `${dates.length} day${dates.length === 1 ? '' : 's'} recorded` : 'Not loaded'}
        </span>
      </div>

      <article className="panel screener-panel">
        {error && (
          <p className="screener-updated" role="alert">
            The evaluation is unavailable: {error}
          </p>
        )}
        {!report && !error && (
          <p className="screener-updated" role="status">
            Loading…
          </p>
        )}
        {report && <EvaluationScorecard report={report} />}
        {report && dates.length === 0 && <p className="screener-updated">No days recorded yet.</p>}

        {report && dates.length > 0 && (
          <div className="eval-layout">
            <ul className="eval-days" aria-label="Days recorded">
              {dates.map((d) => {
                const s = buildDayDetail({ ...report, date: d })
                return (
                  <li key={d}>
                    <button type="button" className="eval-day" aria-pressed={d === date} onClick={() => setPicked(d)}>
                      <span>{d}</span>
                      <span className="eval-note">{s.statusText}</span>
                    </button>
                  </li>
                )
              })}
            </ul>

            {detail && (
              <div className="eval-detail" role="region" aria-label={`Details for ${detail.date}`}>
                <h3 className="track-h">
                  {detail.date} · {detail.statusText}
                  {detail.noTradeReason ? ` (${NO_TRADE_WORDS[detail.noTradeReason] ?? detail.noTradeReason})` : ''}
                </h3>

                {detail.selection && (
                  <div>
                    <p>
                      {detail.selection.status === 'selected'
                        ? `Selected ${detail.selection.symbol} (rank ${detail.selection.rank}) at ${detail.selection.generatedAt}, before the open.`
                        : `No stock selected (${detail.selection.reason}) at ${detail.selection.generatedAt}.`}
                    </p>
                    {detail.selection.newsUnavailable && (
                      <p className="eval-note">Overnight news could not be read, so no news check was applied.</p>
                    )}
                    {detail.selection.skipped.length > 0 && (
                      <ul>
                        {detail.selection.skipped.map((s) => (
                          <li key={s.symbol}>
                            Skipped {s.symbol}: “{s.headline}” (rule {s.rule})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {detail.ranking ? (
                  <table className="eval-table">
                    <caption>
                      Ranking made at {detail.ranking.generatedAt} from {detail.ranking.basedOnDate} (ties:{' '}
                      {detail.ranking.tiebreak})
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Rank</th>
                        <th scope="col">Stock</th>
                        <th scope="col">Score</th>
                        <th scope="col">Volume z</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.ranking.entries.map((e) => (
                        <tr key={e.symbol}>
                          <td>{e.rank}</td>
                          <td>
                            {e.symbol}
                            {e.ineligibleReason ? ` (not eligible: ${e.ineligibleReason})` : ''}
                          </td>
                          <td>
                            {e.score} / {e.scoreMax}
                          </td>
                          <td>{e.volumeZScore.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="eval-note">The full ranking is shown for the latest day only.</p>
                )}

                {detail.trade && (
                  <>
                    <p>
                      Bought {detail.trade.quantity} × {detail.trade.symbol} at {detail.trade.entryPrice} (bar{' '}
                      {detail.trade.entryBar}, raw {detail.trade.entryPriceRaw}); sold at {detail.trade.exitPrice} (bar{' '}
                      {detail.trade.exitBar}, raw {detail.trade.exitPriceRaw}), ended by{' '}
                      {detail.trade.endedBy === 'stop' ? 'the stop' : 'the close'}. Stop was {detail.trade.stopPrice};
                      slippage allowance {detail.trade.slippageBps} bps each way. Gross {inr(detail.trade.gross, 2)}.
                    </p>
                    <CostsTable title="Costs as first reported" costs={detail.trade.costsAsSettled} />
                    {detail.trade.costsCurrent && (
                      <CostsTable title="Costs recomputed now" costs={detail.trade.costsCurrent} />
                    )}
                    {detail.trade.costsDiffer && (
                      <p className="eval-note">The recomputed costs differ from those first reported.</p>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </article>
    </section>
  )
}
