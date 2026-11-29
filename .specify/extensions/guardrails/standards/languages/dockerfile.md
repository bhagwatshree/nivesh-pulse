# Containers (Dockerfile / OCI images): Default Standard

**Baseline**: Docker build best practices · CIS Docker Benchmark · SLSA for build provenance.

## Tooling (enforce in CI)

- hadolint for Dockerfiles; Trivy or Grype image scan; SBOM generation (Syft or BuildKit SBOM).

## Rules

- MUST use a minimal, maintained base image pinned by digest or exact tag (distroless, slim, Alpine where compatible).
- MUST use multi-stage builds; build tools stay out of the runtime image.
- MUST run as a non-root user and SHOULD use a read-only root filesystem.
- MUST NOT bake secrets into images or build args; use runtime secrets or build secrets mounts.
- MUST define a health check (in the image or the orchestrator).
- MUST scan images and block releases with vulnerabilities at or above `quality.dependency_max_severity`.
- SHOULD sign images (cosign/Notation) and publish provenance attestations.
