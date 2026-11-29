import { describe, expect, it } from 'vitest'
import { isAuthorizedBearer } from './auth'

describe('isAuthorizedBearer (fail closed)', () => {
  it('accepts the exact header', () => {
    expect(isAuthorizedBearer('Bearer s3cret', 's3cret')).toBe(true)
  })

  it('refuses a wrong, shorter, longer or differently cased header', () => {
    for (const header of ['Bearer s3cre', 'Bearer s3crets', 'Bearer S3CRET', 'bearer s3cret', 's3cret', 'Bearer ', ''])
      expect(isAuthorizedBearer(header, 's3cret')).toBe(false)
  })

  it('refuses a missing header', () => {
    expect(isAuthorizedBearer(null, 's3cret')).toBe(false)
  })

  it('refuses everything when the secret is unset or empty, including "Bearer undefined"', () => {
    for (const secret of [undefined, '']) {
      expect(isAuthorizedBearer('Bearer undefined', secret)).toBe(false)
      expect(isAuthorizedBearer('Bearer ', secret)).toBe(false)
      expect(isAuthorizedBearer('Bearer', secret)).toBe(false)
      expect(isAuthorizedBearer(null, secret)).toBe(false)
    }
  })
})
