import { InMemorySigner } from '@taquito/signer'
import type { Signer } from '@taquito/taquito'

/**
 * Raw inputs from the original Tezos fundraiser (ICO) PDF.
 *
 * The fundraiser derived an ed25519 key as:
 *   seed = PBKDF2-HMAC-SHA512(mnemonic, "mnemonic" + email + password, 2048)[0:32]
 *   keypair = ed25519(seed)   ->  tz1 address
 *
 * This is exactly what `InMemorySigner.fromFundraiser(email, password, mnemonic)`
 * implements, so we delegate to Taquito's audited implementation rather than
 * re-deriving the key by hand.
 */
export interface FundraiserInput {
  mnemonic: string
  email: string
  password: string
}

export interface DerivedAccount {
  /** tz1... public key hash of the fundraiser account. */
  pkh: string
  /** Taquito signer holding the secret key in memory (never leaves the browser). */
  signer: Signer
}

/**
 * Collapse a pasted mnemonic to the canonical single-space-joined form the
 * fundraiser used. Trailing newlines / double spaces from copy-paste would
 * otherwise change the derived seed.
 */
export function normalizeMnemonic(mnemonic: string): string {
  return mnemonic.trim().replace(/\s+/g, ' ')
}

export interface NormalizedFundraiserInput {
  mnemonic: string
  email: string
  password: string
}

/**
 * Canonicalize the raw inputs the same way for every derivation backend, so a
 * cross-check between Taquito and the legacy eztz.js bundle compares the
 * derivation algorithm, not the input handling.
 */
export function normalizeFundraiserInput(input: FundraiserInput): NormalizedFundraiserInput {
  return {
    mnemonic: normalizeMnemonic(input.mnemonic),
    email: input.email.trim(),
    password: input.password.trim(),
  }
}

/**
 * Derive the fundraiser account from its mnemonic + email + password.
 *
 * Inputs are trimmed for paste-robustness (fundraiser emails contain no spaces
 * and passwords were auto-generated alphanumeric strings). The derivation is
 * fully offline — no network call is made here. Verify the returned `pkh`
 * against the tz1 on your fundraiser PDF before moving any funds.
 */
export async function deriveFundraiserAccount(
  input: FundraiserInput,
): Promise<DerivedAccount> {
  const { mnemonic, email, password } = normalizeFundraiserInput(input)

  if (!mnemonic) throw new Error('Mnemonic is required.')
  if (!email) throw new Error('Email is required.')
  if (!password) throw new Error('Password is required.')

  // `fromFundraiser` is synchronous in current Taquito, but await defensively in
  // case a future version returns a promise.
  const signer = await InMemorySigner.fromFundraiser(email, password, mnemonic)
  const pkh = await signer.publicKeyHash()
  return { pkh, signer }
}
