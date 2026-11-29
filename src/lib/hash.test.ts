import { describe, expect, it } from 'vitest'
import { canonicalJson, hashRecord, sha256Hex } from './hash'

describe('canonicalJson', () => {
  it('sorts keys at every level', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [{ z: 1, y: 2 }] } })).toBe('{"a":{"c":[{"y":2,"z":1}],"d":2},"b":1}')
  })

  it('drops undefined members and keeps null and arrays in order', () => {
    expect(canonicalJson({ a: undefined, b: null, c: [3, 1, 2] })).toBe('{"b":null,"c":[3,1,2]}')
  })
})

describe('sha256Hex', () => {
  it('matches the published SHA-256 test vector for "abc"', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('hashRecord', () => {
  it('is independent of key order and changes when any value changes', async () => {
    const a = await hashRecord({ date: '2026-12-01', symbol: 'TCS', rank: 1 })
    const b = await hashRecord({ rank: 1, symbol: 'TCS', date: '2026-12-01' })
    const c = await hashRecord({ rank: 2, symbol: 'TCS', date: '2026-12-01' })
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })
})
