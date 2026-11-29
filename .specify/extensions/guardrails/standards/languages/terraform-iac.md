# Infrastructure as Code (Terraform, CloudFormation, CDK): Default Standard

**Baseline**: HashiCorp Terraform style conventions and module structure · AWS CloudFormation best practices · AWS CDK best practices · CIS Benchmarks for the target cloud.

## Tooling (enforce in CI)

| IaC | Format / lint | Security / policy |
|---|---|---|
| Terraform / OpenTofu | `terraform fmt -check`, `terraform validate`, TFLint | Checkov or Trivy config scan; optional OPA/Conftest policies |
| CloudFormation / SAM | cfn-lint | cfn-guard, Checkov |
| CDK | ESLint/compiler for the CDK language | cdk-nag |

## Rules

- MUST create and change cloud resources only through IaC; console changes are drift and must be reverted or codified.
- MUST keep remote state encrypted with locking (e.g. S3 + DynamoDB or native S3 locking); MUST NOT commit state files.
- MUST pin provider and module versions.
- MUST NOT hard-code secrets, account IDs or environment-specific values; use variables, SSM Parameter Store or Secrets Manager references.
- MUST tag every resource with at least: `owner`, `service`, `environment`, `cost-center`, `data-classification`.
- MUST apply least privilege for IAM; no `*` actions on `*` resources outside break-glass roles.
- MUST enable encryption at rest and in transit by default; MUST block public access to storage unless the plan justifies it.
- MUST run `plan` in CI and require review of the plan output before `apply` to shared environments.
- SHOULD structure as small reusable modules + thin environment compositions.

## Review checklist

- [ ] fmt/validate/lint clean; security scan has no high findings
- [ ] Versions pinned; no secrets; tags present
- [ ] IAM least privilege; encryption on; no unintended public access
