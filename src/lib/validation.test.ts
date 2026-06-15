import { describe, it, expect } from 'vitest'
import { b58Encode, PrefixV2 } from '@taquito/utils'
import { checkDestination, checkMnemonicWordCount } from './validation'

// Build guaranteed checksum-valid addresses of each type so we test OUR rules,
// not Taquito's base58 validator (which we trust). 20-byte zero payload.
const PAYLOAD = new Uint8Array(20)
const TZ1 = b58Encode(PAYLOAD, PrefixV2.Ed25519PublicKeyHash)
const TZ2 = b58Encode(PAYLOAD, PrefixV2.Secp256k1PublicKeyHash)
const TZ3 = b58Encode(PAYLOAD, PrefixV2.P256PublicKeyHash)
const KT1 = b58Encode(PAYLOAD, PrefixV2.ContractHash)

describe('checkDestination', () => {
  it('accepts valid implicit addresses (tz1/tz2/tz3)', () => {
    expect(checkDestination(TZ1).ok).toBe(true)
    expect(checkDestination(TZ2).ok).toBe(true)
    expect(checkDestination(TZ3).ok).toBe(true)
  })

  it('tolerates surrounding whitespace', () => {
    expect(checkDestination(`  ${TZ1}  `).ok).toBe(true)
  })

  it('rejects empty input', () => {
    expect(checkDestination('').ok).toBe(false)
  })

  it('rejects malformed / bad-checksum addresses', () => {
    expect(checkDestination('tz1notarealaddress').ok).toBe(false)
    expect(checkDestination('hello world').ok).toBe(false)
    // mutate the last char -> checksum failure
    expect(checkDestination(TZ1.slice(0, -1) + (TZ1.endsWith('1') ? '2' : '1')).ok).toBe(false)
  })

  it('rejects KT1 contract addresses', () => {
    const r = checkDestination(KT1)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/implicit/i)
  })

  it('rejects sending to the source account itself', () => {
    const r = checkDestination(TZ1, TZ1)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/same/i)
  })

  it('allows a different destination than the source', () => {
    expect(checkDestination(TZ2, TZ1).ok).toBe(true)
  })
})

describe('checkMnemonicWordCount', () => {
  it('accepts exactly 15 words', () => {
    expect(checkMnemonicWordCount(Array(15).fill('word').join(' ')).ok).toBe(true)
  })

  it('rejects the wrong number of words', () => {
    expect(checkMnemonicWordCount('').ok).toBe(false)
    expect(checkMnemonicWordCount(Array(12).fill('w').join(' ')).ok).toBe(false)
    expect(checkMnemonicWordCount(Array(24).fill('w').join(' ')).ok).toBe(false)
  })

  it('ignores irregular spacing', () => {
    expect(checkMnemonicWordCount('  ' + Array(15).fill('word').join('   ') + '\n').ok).toBe(true)
  })
})
