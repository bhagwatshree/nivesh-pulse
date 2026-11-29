# C# / .NET: Default Standard

**Baseline**: Microsoft .NET coding conventions and C# identifier naming rules · .NET Framework Design Guidelines (for libraries) · OWASP ASVS.

## Tooling (enforce in CI)

- `.editorconfig` committed; `dotnet format --verify-no-changes`.
- Roslyn analyzers with `AnalysisLevel` latest and `TreatWarningsAsErrors` for new projects; security analyzers enabled.
- xUnit/NUnit, coverage via coverlet.

## Rules

- MUST enable nullable reference types (`<Nullable>enable</Nullable>`) in new projects.
- MUST follow naming: `PascalCase` types/members, `camelCase` locals/parameters, `_camelCase` private fields, `I` prefix for interfaces.
- MUST use `async`/`await` end to end; no `.Result`/`.Wait()`; pass `CancellationToken` through.
- MUST dispose `IDisposable`/`IAsyncDisposable` with `using`.
- MUST use parameterised queries (EF Core or Dapper parameters); never string-built SQL.
- MUST use `IHttpClientFactory` (no `new HttpClient()` per call) with timeouts and resilience policies.
- SHOULD use records for immutable data and dependency injection via constructors.
- MUST target a supported .NET release (LTS preferred).

## Review checklist

- [ ] `dotnet format` and analyzers clean; nullable warnings addressed
- [ ] No sync-over-async; cancellation tokens passed
- [ ] HttpClient via factory; queries parameterised
