# Profile: cloud-generic (Azure, GCP, Kubernetes, on-prem)

**Baseline**: 12-Factor App · the provider's Well-Architected framework (Azure WAF, Google Cloud Architecture Framework) · CIS Benchmarks · Kubernetes Pod Security Standards (restricted) for clusters.

## Constitution rules

- Infrastructure is code; no manual changes in shared environments.
- Workloads use managed identities / workload identity; no static keys.
- Config comes from the environment; secrets from the platform secret store.
- Data encrypted at rest and in transit; least-privilege access everywhere.
- Workloads are stateless where possible, horizontally scalable, and shut down gracefully.

## Spec must answer

- Data stored/moved and where (region, residency).
- Load, availability target, RPO/RTO.

## Plan must include

- Services table (service, purpose, why, alternatives).
- Identity and access (roles, scopes).
- Network exposure (ingress, egress, private endpoints).
- Resilience (zones, retries, queues/DLQs, backups) and cost estimate.
- For Kubernetes: resource requests/limits, probes, PodDisruptionBudget, NetworkPolicies, restricted pod security.

## Required tasks

- IaC/manifests with security scan clean (Checkov, Trivy, kube-linter or similar).
- Alerts for errors, saturation and latency; cost alert for new spend.

## Review checks

- No static credentials; least privilege; encryption on; no unintended public exposure.
- Probes, limits and graceful shutdown present for containers.
