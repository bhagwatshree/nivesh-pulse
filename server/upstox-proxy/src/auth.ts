// Shared-secret check for the proxy's internal routes (security.md: fail closed).
//
// - A missing or empty secret denies every request. Without this, an unset Worker secret would turn the
//   expected header into "Bearer undefined" and let anyone who sends exactly that in.
// - The comparison does not stop at the first different character, so its timing does not show how much of
//   a guess was right. (It still shows the secret's length; that is acceptable for a long random secret.)

export function isAuthorizedBearer(header: string | null, secret: string | undefined): boolean {
  if (typeof secret !== 'string' || secret.length === 0 || header === null) return false
  const expected = `Bearer ${secret}`
  let diff = header.length ^ expected.length
  const length = Math.max(header.length, expected.length)
  for (let i = 0; i < length; i++) {
    diff |= (header.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0)
  }
  return diff === 0
}
