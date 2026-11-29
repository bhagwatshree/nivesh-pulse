// Boundary schemas for the proxy (spec 002, contracts/boundary-schemas.md).
// Unknown extra fields are tolerated (z.looseObject); required fields are strict.
//
// `zod` resolves from the repo-root node_modules (single copy shared with
// src/lib, so schemas and validate.ts see the same zod).

import { z } from 'zod'

// --- A. Request bodies --------------------------------------------------

export const AuthExchangeBody = z.object({
  code: z.string().min(1),
  redirect_uri: z.string().min(1),
})

export const RegisterTokenBody = z.object({
  token: z.string().min(1),
})

/** What scripts/run-screener-scan.ts publishes; the Worker stores it for /screener/latest. */
export const ScreenerPublishBody = z.looseObject({
  generatedAt: z.string().nullable(),
  picks: z.array(z.unknown()),
})

export const PortfolioResearchBody = z.looseObject({
  isins: z.array(z.unknown()),
})

// --- B. Upstream responses the Worker itself consumes -------------------

/** Upstox token endpoint. Only success bodies are inspected; error bodies are relayed as-is. */
export const UpstoxTokenResponse = z.looseObject({
  access_token: z.string().min(1),
})

// --- C. KV reads --------------------------------------------------------

/** `token:upstox` / `token:groww`. */
export const StoredTokenSchema = z.looseObject({
  accessToken: z.string().min(1),
  obtainedAt: z.number(),
})

/** `screener:latest` (same shape it was published with). */
export const StoredScreenerSchema = ScreenerPublishBody

/** `research:<isin>` cache entry written by handlePortfolioResearch. */
export const ResearchCacheSchema = z.looseObject({
  errors: z.number(),
})
