# SQL and Database Changes: Default Standard

**Baseline**: SQL Style Guide (sqlstyle.guide) for readability · vendor documentation for the target engine · OWASP SQL Injection Prevention Cheat Sheet.

## Rules

- MUST change schemas only through versioned migrations (Flyway, Liquibase, Alembic, Prisma Migrate, EF migrations or equivalent) checked into the repo.
- MUST make migrations backward compatible for at least one release (expand → migrate → contract) so app and schema can deploy independently.
- MUST include a rollback or forward-fix plan for every migration in the plan.
- MUST NOT run long-locking operations on large tables without an online strategy (batching, concurrent index creation, etc.).
- MUST use parameterised queries in application code.
- SHOULD use consistent `snake_case` names, singular or plural tables consistently, explicit column lists (no `SELECT *` in application queries).
- MUST define primary keys, required foreign keys and `NOT NULL` where data is mandatory.
- MUST classify columns holding personal data (pii-gdpr profile) and encrypt sensitive ones at rest where required.
- SHOULD index for the queries in the plan, and verify with the query plan on realistic data volume.

## Review checklist

- [ ] Migration versioned, reversible or forward-fixable, backward compatible
- [ ] No locking risk on large tables
- [ ] PII columns identified
