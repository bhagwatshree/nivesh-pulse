# Profile: cloud-aws

**Baseline**: AWS Well-Architected Framework (operational excellence, security, reliability, performance efficiency, cost optimisation, sustainability) · AWS Security Reference Architecture · AWS Foundational Security Best Practices (Security Hub) · CIS AWS Foundations Benchmark.

## Constitution rules

- All AWS resources are defined in IaC (see `terraform-iac.md`) and deployed through the pipeline. No manual changes in shared accounts.
- IAM follows least privilege: one role per workload, scoped actions and resources, no long-lived access keys for workloads or CI (use IAM roles and OIDC federation).
- Data is encrypted at rest with KMS (customer-managed keys for personal or regulated data) and in transit with TLS.
- Secrets live in Secrets Manager or SSM Parameter Store (SecureString) with rotation where supported.
- Every resource carries the mandatory tags (owner, service, environment, cost-center, data-classification).
- Production and non-production run in separate accounts (AWS Organizations); guardrails via SCPs/Control Tower where available.
- AWS SDK clients set explicit timeouts and retry modes; SDK calls are wrapped so they can be tested without AWS.

## Spec must answer

- Which data does the feature store or move, and in which AWS Region(s)? Any data residency rule?
- Expected load (requests/s, data volume, peak events) and availability target.
- Recovery objectives if the feature fails: RPO and RTO.

## Plan must include

- **AWS services table**: service, purpose, why this service, alternatives rejected.
- **IAM**: draft policy per role (actions + resource ARNs), and who/what assumes it.
- **Network**: VPC/subnets, public vs private endpoints, security groups, VPC endpoints/PrivateLink for AWS APIs where data is sensitive.
- **Resilience**: multi-AZ by default; DLQs for async processing; idempotent consumers; backup and restore approach meeting RPO/RTO.
- **Quotas and limits**: service quotas that could be hit (Lambda concurrency, API Gateway throttles, DynamoDB capacity, SQS message size).
- **Cost**: monthly estimate at expected and peak load (AWS Pricing Calculator), with budget alarm.
- **Environments**: how dev/test/prod differ; how the feature is tested locally (LocalStack, SAM local, emulators).

## Required tasks

- IaC for every new resource, with security scan (Checkov/cfn-guard/cdk-nag) clean.
- IAM policy least-privilege review (IAM Access Analyzer policy validation).
- CloudWatch (or the observability backend) alarms for errors, throttles, DLQ depth, latency.
- Budget/cost alarm for new spend.
- Integration tests against emulators or an ephemeral environment.

## Review checks

- No `"Action": "*"` or `"Resource": "*"` for workload roles; no access keys in code/CI.
- Encryption, public-access blocks, logging (CloudTrail, access logs) enabled.
- Tags present; multi-AZ or justified; DLQs on async paths; SDK timeouts set.
