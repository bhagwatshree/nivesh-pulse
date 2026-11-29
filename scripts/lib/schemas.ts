// Boundary schema for the proxy's /internal/token response, as read by the
// scheduled scripts (spec 002, contracts/boundary-schemas.md §B).

import { z } from 'zod'

export const InternalTokenResponseSchema = z.looseObject({
  provider: z.enum(['upstox', 'groww']).nullable(),
  accessToken: z.string().nullable(),
  obtainedAt: z.number().optional(),
})
