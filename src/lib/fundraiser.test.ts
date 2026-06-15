import { describe, it, expect } from 'vitest'
import {
  deriveFundraiserAccount,
  normalizeMnemonic,
  normalizeFundraiserInput,
} from './fundraiser'

// Authoritative published fundraiser test vector taken verbatim from Taquito's
// own test suite:
// https://github.com/ecadlabs/taquito/blob/master/packages/taquito-signer/test/taquito-signer.spec.ts
const VECTOR = {
  email: 'rtphpwty.yohjelcp@tezos.example.org',
  password: 'HMYlTEu0EF',
  mnemonic:
    'zone cheese venture sad marriage attitude borrow limit country agent away raven nerve laptop oven',
  expectedPkh: 'tz1ZfrERcALBwmAqwonRXYVQBDT9BjNjBHJu',
}

describe('deriveFundraiserAccount', () => {
  it('derives the exact tz1 for the published fundraiser vector', async () => {
    const { pkh } = await deriveFundraiserAccount(VECTOR)
    expect(pkh).toBe(VECTOR.expectedPkh)
  })

  it('is deterministic', async () => {
    const a = await deriveFundraiserAccount(VECTOR)
    const b = await deriveFundraiserAccount(VECTOR)
    expect(a.pkh).toBe(b.pkh)
  })

  it('tolerates pasted whitespace/newlines in the mnemonic', async () => {
    const messy = {
      ...VECTOR,
      mnemonic: `  ${VECTOR.mnemonic.replace(/ /g, '  ')}\n`,
    }
    const { pkh } = await deriveFundraiserAccount(messy)
    expect(pkh).toBe(VECTOR.expectedPkh)
  })

  it('produces a different address when the password is wrong', async () => {
    const { pkh } = await deriveFundraiserAccount({
      ...VECTOR,
      password: 'WRONGPASSWORD',
    })
    expect(pkh).not.toBe(VECTOR.expectedPkh)
  })

  it('produces a different address when the email is wrong', async () => {
    const { pkh } = await deriveFundraiserAccount({
      ...VECTOR,
      email: 'someone.else@tezos.example.org',
    })
    expect(pkh).not.toBe(VECTOR.expectedPkh)
  })

  it('returns a signer that signs', async () => {
    const { signer, pkh } = await deriveFundraiserAccount(VECTOR)
    expect(await signer.publicKeyHash()).toBe(pkh)
    expect(typeof (await signer.publicKey())).toBe('string')
  })

  it('rejects empty inputs', async () => {
    await expect(
      deriveFundraiserAccount({ ...VECTOR, mnemonic: '   ' }),
    ).rejects.toThrow(/mnemonic/i)
    await expect(
      deriveFundraiserAccount({ ...VECTOR, email: '' }),
    ).rejects.toThrow(/email/i)
    await expect(
      deriveFundraiserAccount({ ...VECTOR, password: '' }),
    ).rejects.toThrow(/password/i)
  })
})

describe('normalizeMnemonic', () => {
  it('collapses internal whitespace and trims', () => {
    expect(normalizeMnemonic('  one   two\tthree\n')).toBe('one two three')
  })
})

describe('normalizeFundraiserInput', () => {
  it('collapses the mnemonic and trims email/password identically for every backend', () => {
    expect(
      normalizeFundraiserInput({
        mnemonic: '  zone   cheese\toven\n',
        email: '  a@b.org ',
        password: ' pw ',
      }),
    ).toEqual({ mnemonic: 'zone cheese oven', email: 'a@b.org', password: 'pw' })
  })

  it('leaves the golden vector unchanged', () => {
    expect(normalizeFundraiserInput(VECTOR)).toEqual({
      mnemonic: VECTOR.mnemonic,
      email: VECTOR.email,
      password: VECTOR.password,
    })
  })
})
