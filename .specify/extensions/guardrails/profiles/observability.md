# Profile: observability

**Baseline**: OpenTelemetry (traces, metrics, logs) and its semantic conventions · W3C Trace Context · Google SRE practices for SLOs and alerting · RED (rate, errors, duration) for services and USE (utilisation, saturation, errors) for resources.

## Constitution rules

- Instrument with OpenTelemetry APIs/SDKs, not vendor-specific agents or APIs in application code. The backend (`observability.backend`) is a deployment choice that can change without code changes.
- Every request carries a trace context (W3C `traceparent`) across services, queues and SDK calls; logs include trace and span IDs.
- Logs are structured (JSON), levelled and free of secrets and personal data.
- User-facing services have SLOs (availability and latency) with error budgets; alerts fire on symptoms (SLO burn rate), not on every cause.
- Every alert has an owner and a runbook link.
- Metric labels have bounded cardinality: no user IDs, emails, raw URLs or request IDs as labels.

## Spec must answer

- What does "working" mean for users of this feature (the SLI)? Target (SLO)?
- Which business events matter enough to measure?

## Plan must include

- Telemetry table: signal (metric/trace/log/event), name (OTel semantic conventions where they exist), attributes, purpose.
- SLOs and alert rules (burn-rate thresholds), dashboard changes.
- Sampling strategy for traces; log retention.

## Required tasks

- OTel instrumentation (auto + manual spans for key operations).
- Dashboards and alerts as code (Grafana JSON/Terraform, Dynatrace Monaco/Terraform, CloudWatch via IaC, etc.).
- Runbook entries for new alerts.

## Review checks

- No vendor SDK calls in business code; trace context propagated.
- No PII in telemetry; metric label cardinality bounded.
- Alerts linked to runbooks.
