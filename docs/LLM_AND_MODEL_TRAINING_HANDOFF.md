# LLM and Model-Training Handoff

Date: 17 September 2026  
Project: NiveshPulse / InvestMentApp  
Purpose: Preserve the context and decisions from the architecture discussion so implementation can continue in a later session.

## 1. Objective

The current application uses a mostly deterministic decision engine. The goal is to make the analysis more dynamic by introducing:

1. A trained quantitative model for market-signal prediction.
2. An LLM for financial-news and corporate-announcement analysis.
3. The existing deterministic engine for final BUY, WAIT, and EXIT decisions, risk gates, sizing, and order validation.

The LLM must not independently trade, invent market facts, bypass a failed gate, calculate position size, or submit orders.

## 2. Existing codebase boundary

The repository already contains an appropriate deterministic core:

- `src/engine/decide.ts`: final BUY/WAIT/EXIT state transition.
- `src/engine/gates.ts`: hard gate evaluation.
- `src/engine/score.ts`: evidence score validation.
- `src/engine/size.ts`: capital and risk-based sizing.
- `src/engine/orders.ts`: paper-order logic.
- `src/engine/policy.ts`: versioned thresholds and limits.
- `docs/DATA_AND_DECISION_SPEC.md`: evidence, decision, and safety contract.

These components should remain authoritative. AI models produce bounded inputs for the engine; they do not replace it.

## 3. Target architecture

```text
Licensed market data + announcements + news
                    |
                    v
       Deterministic data validation
  freshness, completeness, gaps, halts, liquidity
                    |
                    v
          Canonical feature pipeline
 EMA, VWAP, ATR, volume, market and sector regime
                    |
          +---------+----------+
          |                    |
          v                    v
 Quantitative model       LLM evidence analyst
 probability/edge         news and event extraction
          |                    |
          +---------+----------+
                    |
                    v
        Deterministic score and gates
                    |
                    v
        Existing BUY / WAIT / EXIT engine
                    |
                    v
        Audit record + observed outcome
```

## 4. Responsibilities

### Quantitative prediction model

Use numerical, point-in-time features to estimate a defined outcome. Start with logistic regression as a transparent baseline, then evaluate LightGBM or XGBoost.

Possible inputs:

- EMA 9/21 relationships and distances.
- Price distance from session VWAP.
- ATR and volatility regime.
- Relative and time-of-day-normalized volume.
- Opening-range position.
- Nifty and sector relative strength.
- Spread, liquidity, and estimated slippage.
- Time of day.
- Structured event features created by the LLM.

Example prediction target:

> Did the configured target execute before the configured stop within the next six finalized five-minute candles, after realistic spread, slippage, fees, and other charges?

The output should be a calibrated probability and expected edge after costs, not a direct BUY/SELL instruction.

### LLM evidence analyst

Use the LLM for unstructured information:

- Classifying financial news and exchange/company announcements.
- Identifying event type, sentiment, materiality, ticker relevance, novelty, and uncertainty.
- Extracting verifiable facts from supplied source documents.
- Detecting conflicting or opposing evidence.
- Suggesting whether a verified adverse event should enter veto review.
- Producing a human-readable explanation after the deterministic decision has been made.

Example bounded output:

```json
{
  "eventType": "guidance_revision",
  "sentiment": "negative",
  "materiality": 0.84,
  "tickerRelevance": 0.98,
  "sourceReliability": 0.95,
  "verifiedFacts": ["Management reduced revenue guidance"],
  "uncertainties": ["Full filing has not yet been ingested"],
  "requiresVetoReview": true
}
```

Every fact must be traceable to supplied source material. Invalid JSON, unsupported claims, a timeout, or unavailable evidence must never create an optimistic trade signal.

### Deterministic engine

Keep these responsibilities outside all AI models:

- Price and indicator calculations.
- Feed freshness and completeness.
- Market-hours checks.
- Circuit, halt, and corporate-action handling.
- Position sizing.
- Stops and daily-loss limits.
- Concentration and maximum-position limits.
- BUY, WAIT, and EXIT state transitions.
- Order validation and submission.
- Kill switches.

## 5. Training architecture

Training adds an offline pipeline; it should not substantially change the live safety boundary.

```text
Historical point-in-time data
   -> canonical feature generation
   -> outcome labelling
   -> chronological train/validation/test split
   -> model training
   -> after-cost backtesting
   -> calibration and comparison
   -> model registry
   -> human approval
   -> shadow deployment
   -> production inference
```

Required controls:

- Reconstruct exactly what was known at the decision timestamp.
- Use finalized candles only.
- Do not use articles or filings received after the decision time.
- Preserve historical index/universe membership.
- Preserve raw data hashes and normalization versions.
- Use chronological walk-forward evaluation, not random row splitting.
- Include spread, slippage, charges, rejects, and partial fills.
- Prevent an automatically retrained model from publishing directly to production.

Each live prediction should retain:

```ts
interface ModelPrediction {
  modelVersion: string
  probabilityOfTargetBeforeStop: number
  expectedReturnAfterCosts: number
  calibrationBucket: string
  generatedAt: string
  featureSnapshotId: string
}
```

## 6. Language and service split

Use TypeScript and Python together.

### Keep in TypeScript

- React/Vite frontend.
- Application API where appropriate.
- Runtime schema validation at the application boundary.
- Existing gates and risk policies.
- Final BUY/WAIT/EXIT decision.
- Order validation.

### Add in Python

- Dataset construction.
- Feature engineering.
- Labelling.
- Backtesting.
- Logistic regression, LightGBM, or XGBoost training.
- Probability calibration and evaluation.
- Model inference service.
- LLM evidence integration, if convenient.

Suggested Python tools:

- Python 3.12.
- Polars or Pandas.
- NumPy.
- scikit-learn.
- LightGBM or XGBoost.
- FastAPI and Pydantic.
- MLflow or an equivalent model registry.
- SHAP for diagnostic explanations.

Potential structure:

```text
ml-service/
  app/
    api.py
    schemas.py
    features.py
    inference.py
    llm_evidence.py
  training/
    build_dataset.py
    label_outcomes.py
    train.py
    evaluate.py
    backtest.py
  tests/
```

The programming language used to call an external LLM does not materially alter token cost. Model choice, input/output length, caching, batching, and call frequency determine API cost. Python is recommended for training because its libraries execute heavy numerical work in optimized native code and provide a better ML ecosystem.

## 7. Model-provider decision

No provider should be assumed to be universally best. The final selection should come from a project-specific evaluation set containing Indian-market announcements, financial news, conflicting evidence, and expected structured outputs.

Suggested starting roles discussed:

| Workload | Starting option |
| --- | --- |
| Routine high-volume classification | Small/fast provider model |
| Main news and announcement analysis | Gemini Flash-class model or GPT balanced model |
| Difficult or conflicting evidence | Stronger reasoning model, called selectively |
| Market-price prediction | Locally trained LightGBM/XGBoost, not an LLM |
| Final action and risk enforcement | Existing deterministic engine |

For the immediate prototype, Gemini is acceptable. Provider selection must remain configurable so Gemini can later be compared with GPT, Claude, or another provider without rewriting the engine.

## 8. Gemini testing plan

Gemini can be used during development for news/event extraction and explanations.

Environment configuration should resemble:

```env
LLM_PROVIDER=gemini
LLM_MODEL=gemini-3.8-flash
GEMINI_API_KEY=replace_with_secret
```

Important security rule: never use `VITE_GEMINI_API_KEY`. Vite-prefixed environment variables are bundled into the browser and exposed to users.

Correct flow:

```text
React browser -> application backend -> Gemini API
```

The key must exist only in the backend environment or an appropriate secret manager. Never send broker credentials, broker tokens, account numbers, or unnecessary personal data to an LLM.

As of the discussion date, Google's documentation distinguishes free and paid usage. Use the free tier only with synthetic or public test content after reviewing the applicable terms. Use an appropriate paid/enterprise configuration before sending sensitive or production data. Confirm current terms again before deployment because provider policies and model identifiers can change.

## 9. Provider-independent interface

Create a stable local interface:

```ts
interface EvidenceAnalyzer {
  analyze(input: EvidenceInput): Promise<EvidenceResult>
}
```

Possible adapters:

```text
GeminiEvidenceAnalyzer
OpenAIEvidenceAnalyzer
ClaudeEvidenceAnalyzer
```

The decision engine should receive only the validated `EvidenceResult`. Provider-specific response formats, retries, authentication, and rate-limit handling remain inside each adapter.

Every evidence result should retain:

- Provider.
- Exact model identifier.
- Prompt version.
- Schema version.
- Source-document identifiers and hashes.
- Request timestamp and latency.
- Validation outcome.
- Raw response location or hash where retention is permitted.

## 10. Local context contract

Do not rely on an LLM remembering a conversation. Build and store a canonical `DecisionContext` locally for every analysis:

```json
{
  "contextVersion": "dc1.0",
  "symbol": "RELIANCE",
  "decisionTime": "2026-09-17T10:30:00+05:30",
  "marketFeatures": {},
  "position": {},
  "riskState": {},
  "news": [],
  "announcements": [],
  "fundamentals": {},
  "previousDecision": {},
  "allowedTask": "Extract evidence only"
}
```

Store the authoritative complete context locally. Send only the minimum relevant and redacted portion to the selected model. This provides consistent inputs across Gemini, GPT, and Claude while controlling privacy, cost, and token usage.

## 11. Cost and latency controls

- Call the LLM only for a new or changed article/announcement, not for every stock on every five-minute candle.
- Hash source content and reuse cached analysis.
- Deduplicate syndicated stories.
- Use a smaller model for routine classification.
- Escalate only high-materiality or ambiguous events.
- Send relevant excerpts rather than entire document collections.
- Use batch APIs for offline processing where appropriate.
- Keep all numerical indicators and risk calculations outside the LLM.
- Add exponential backoff for rate limits and transient errors.
- Treat exhausted quota or provider failure as unavailable evidence, not positive evidence.

## 12. Evaluation before production

Build a human-reviewed evaluation set before choosing a final provider or enabling LLM evidence in decisions.

Measure:

- JSON/schema-valid response rate.
- Event-type classification accuracy.
- Materiality agreement with reviewers.
- Ticker-relevance accuracy.
- Unsupported-claim/hallucination rate.
- Citation/source-grounding accuracy.
- Adverse-event recall.
- Latency percentiles.
- Cost per processed document.
- Consistency across repeated calls.
- Effect on final decisions when replayed through deterministic gates.

Run the LLM in shadow mode first: save outputs without allowing them to change visible signals. Promote in stages:

1. Explanations only.
2. News and announcement classification.
3. Bounded evidence contribution.
4. Adverse-event veto review, subject to strict validation.

## 13. Suggested implementation sequence for the next session

1. Add a backend-only LLM service skeleton; do not call Gemini from React.
2. Define `EvidenceInput`, `EvidenceResult`, and `DecisionContext` schemas.
3. Implement the provider-independent `EvidenceAnalyzer` interface.
4. Implement a Gemini adapter with structured output, timeout, retry, and validation.
5. Add source hashing and an analysis cache.
6. Persist provider/model/prompt/schema versions with every result.
7. Add fixtures and unit tests for positive, negative, neutral, contradictory, invalid, and unavailable evidence.
8. Connect LLM output only to a shadow/audit view initially.
9. Add the Python service and canonical feature contract.
10. Establish logistic-regression baseline, then compare LightGBM/XGBoost.
11. Add walk-forward, after-cost backtesting and probability calibration.
12. Only after evaluation, introduce a bounded model signal into the existing deterministic engine.

## 14. Decisions made

- Do not replace the deterministic decision engine with an LLM.
- Do not train an LLM to predict candles as the first approach.
- Use a conventional supervised model for quantitative prediction.
- Use an LLM for structured unstructured-data analysis and explanations.
- Use Python for training/backtesting/inference and retain TypeScript for the product and safety engine.
- Gemini API is acceptable for prototype testing.
- Keep provider integration behind an interface so it can be replaced or benchmarked.
- Keep complete authoritative context locally and send only relevant context to the provider.
- Never expose an LLM API key through Vite/frontend variables.
- Start with shadow mode and human-reviewed evaluation.

## 15. Still to decide

- Exact first LLM model after verifying the models available to the project's Gemini account.
- Whether the first backend LLM adapter belongs in the existing Cloudflare worker, a new Node service, or the planned Python service.
- Database choice and deployment environment for the first prototype.
- Initial stock universe and historical-data provider.
- Exact outcome horizon, target, stop, and fee/slippage policy used for training labels.
- Evaluation-set size and reviewer process.
- Whether MLflow is appropriate or a simpler artifact registry is sufficient initially.

