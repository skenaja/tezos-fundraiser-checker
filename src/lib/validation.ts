import { validateAddress, ValidationResult } from '@taquito/utils'

export interface DestinationCheck {
  ok: boolean
  error?: string
}

/**
 * Validate a destination Tezos address (the receive address of your new wallet).
 *
 * Accepts implicit accounts (tz1/tz2/tz3). Rejects:
 *  - empty / malformed / bad-checksum addresses,
 *  - KT1 originated-contract addresses (sweeping a recovery to a contract is
 *    almost never intended and risks loss — require an implicit address),
 *  - the source address itself (sending to yourself just burns fees).
 */
export function checkDestination(
  destination: string,
  sourcePkh?: string,
): DestinationCheck {
  const addr = destination.trim()
  if (!addr) return { ok: false, error: 'Enter a destination address.' }

  const result = validateAddress(addr)
  if (result !== ValidationResult.VALID) {
    return { ok: false, error: 'That is not a valid Tezos address.' }
  }

  if (!/^tz[123]/.test(addr)) {
    return {
      ok: false,
      error: 'Enter an implicit address (tz1, tz2 or tz3), not a KT1 contract.',
    }
  }

  if (sourcePkh && addr === sourcePkh.trim()) {
    return {
      ok: false,
      error: 'Destination is the same as the source account.',
    }
  }

  return { ok: true }
}

/** A Tezos fundraiser mnemonic is 15 words. */
export function checkMnemonicWordCount(mnemonic: string): DestinationCheck {
  const words = mnemonic.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return { ok: false, error: 'Enter your mnemonic.' }
  if (words.length !== 15) {
    return {
      ok: false,
      error: `Fundraiser mnemonics have 15 words; you entered ${words.length}.`,
    }
  }
  return { ok: true }
}
