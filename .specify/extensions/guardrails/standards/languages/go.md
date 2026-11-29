# Go: Default Standard

**Baseline**: Effective Go · Go Code Review Comments · Google Go Style Guide · Go security best practices.

## Tooling (enforce in CI)

- `gofmt`/`goimports`, `go vet`, staticcheck (or golangci-lint with a committed config), gosec, `govulncheck`.
- `go test -race` with coverage.

## Rules

- MUST be `gofmt`-clean. Formatting is never discussed in review.
- MUST handle every error; wrap with context using `fmt.Errorf("...: %w", err)`; MUST NOT `panic` for expected failures.
- MUST pass `context.Context` as the first parameter to request-scoped functions and honour cancellation; set timeouts on outbound calls.
- MUST NOT start goroutines without a way to stop them (context, done channel, errgroup).
- SHOULD accept interfaces, return concrete types; keep interfaces small and defined by the consumer.
- MUST use parameterised queries; MUST use `crypto/rand` for secrets.
- SHOULD keep package names short, lowercase, no `util`/`common` grab-bags.
- MUST support only Go releases still receiving security fixes.

## Review checklist

- [ ] vet/staticcheck/gosec/govulncheck clean; tests pass with `-race`
- [ ] All errors handled and wrapped; contexts propagated
- [ ] No goroutine leaks
