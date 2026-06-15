import { TezosToolkit, getRevealFee } from '@taquito/taquito'
import type { Signer } from '@taquito/taquito'
import BigNumber from 'bignumber.js'
import { computeMaxSweepMutez } from './amount'

export const MAINNET_RPC = 'https://rpc.tzkt.io/mainnet'
export const TZKT_BASE = 'https://tzkt.io'

/** Build a toolkit pointed at the tzkt mainnet RPC with the in-memory signer attached. */
export function createToolkit(signer: Signer, rpc: string = MAINNET_RPC): TezosToolkit {
  const Tezos = new TezosToolkit(rpc)
  Tezos.setProvider({ signer })
  return Tezos
}

/**
 * Account balance in mutez. Rebuilt from string so the value is an instance of
 * THIS module's bignumber.js (Taquito nests its own copy with an incompatible
 * private-field type identity).
 */
export async function getBalanceMutez(Tezos: TezosToolkit, pkh: string): Promise<BigNumber> {
  const balance = await Tezos.tz.getBalance(pkh)
  return new BigNumber(balance.toString())
}

/** Whether the account's public key has already been revealed on-chain. */
export async function isRevealed(Tezos: TezosToolkit, pkh: string): Promise<boolean> {
  const managerKey = await Tezos.rpc.getManagerKey(pkh)
  if (managerKey == null) return false
  if (typeof managerKey === 'string') return managerKey.length > 0
  return Boolean(managerKey.key)
}

export interface SweepEstimate {
  balanceMutez: BigNumber
  feeMutez: BigNumber
  revealFeeMutez: BigNumber
  burnFeeMutez: BigNumber
  /** balance − fee − reveal − burn, clamped to 0. */
  maxAmountMutez: BigNumber
  gasLimit: number
  storageLimit: number
  revealed: boolean
}

/**
 * Estimate the cost of emptying the account into `destination`.
 *
 * Follows Taquito's documented drain recipe but additionally accounts for the
 * allocation burn that applies when the destination is a not-yet-funded
 * implicit account (`burnFeeMutez`), so the sweep also works to a brand-new
 * wallet address.
 */
export async function estimateSweep(
  Tezos: TezosToolkit,
  destination: string,
): Promise<SweepEstimate> {
  const pkh = await Tezos.signer.publicKeyHash()
  const balance = await getBalanceMutez(Tezos, pkh)
  const revealed = await isRevealed(Tezos, pkh)
  const revealFee = revealed ? new BigNumber(0) : new BigNumber(getRevealFee(pkh))

  // Nothing to send — return a zero estimate without troubling the node.
  if (balance.minus(revealFee).isLessThanOrEqualTo(0)) {
    return {
      balanceMutez: balance,
      feeMutez: new BigNumber(0),
      revealFeeMutez: revealFee,
      burnFeeMutez: new BigNumber(0),
      maxAmountMutez: new BigNumber(0),
      gasLimit: 0,
      storageLimit: 0,
      revealed,
    }
  }

  // Estimate against a tiny (1 mutez) amount, NOT a near-full one. The fee,
  // gas, storage and allocation burn for a plain tez transfer are effectively
  // independent of the amount, so a tiny trial yields the real costs while
  // guaranteeing the simulation cannot overdraw the balance — which would
  // otherwise make estimation FAIL when sweeping to a brand-new (unallocated)
  // destination (amount + reveal + ~0.06 ꜩ burn > balance). The few-byte
  // difference in the amount's encoding is absorbed by Taquito's fee buffer.
  const est = await Tezos.estimate.transfer({
    to: destination,
    amount: 1,
    mutez: true,
  })

  const feeMutez = new BigNumber(est.suggestedFeeMutez)
  // Conservative: the estimated burn includes a small storage buffer, so the
  // node burns slightly less on-chain. Subtracting the full estimate can leave
  // a tiny residual (~0.005 ꜩ) but guarantees the sweep never overdraws/fails.
  const burnFeeMutez = new BigNumber(est.burnFeeMutez)
  const maxAmountMutez = computeMaxSweepMutez({
    balanceMutez: balance,
    feeMutez,
    revealFeeMutez: revealFee,
    burnFeeMutez,
  })

  return {
    balanceMutez: balance,
    feeMutez,
    revealFeeMutez: revealFee,
    burnFeeMutez,
    maxAmountMutez,
    gasLimit: est.gasLimit,
    storageLimit: est.storageLimit,
    revealed,
  }
}

/**
 * Send the full sweep amount with explicit fee/limits from {@link estimateSweep}.
 * A reveal op is auto-prepended by Taquito when the account is unrevealed (it
 * carries its own fee, which we already subtracted from the amount).
 */
export async function sendSweep(
  Tezos: TezosToolkit,
  est: SweepEstimate,
  destination: string,
): Promise<string> {
  if (est.maxAmountMutez.isLessThanOrEqualTo(0)) {
    throw new Error('Balance is too low to cover network fees.')
  }
  const op = await Tezos.contract.transfer({
    to: destination,
    amount: est.maxAmountMutez.toNumber(),
    mutez: true,
    fee: est.feeMutez.toNumber(),
    gasLimit: est.gasLimit,
    storageLimit: est.storageLimit,
  })
  await op.confirmation(1)
  return op.hash
}

/**
 * Send a user-specified (partial) amount, letting Taquito estimate fees. Use
 * this only when the amount leaves headroom for fees; for emptying the account
 * use {@link sendSweep}.
 */
export async function sendTransfer(
  Tezos: TezosToolkit,
  destination: string,
  amountMutez: BigNumber,
): Promise<string> {
  const op = await Tezos.contract.transfer({
    to: destination,
    amount: amountMutez.toNumber(),
    mutez: true,
  })
  await op.confirmation(1)
  return op.hash
}

/** Activate a fundraiser account that has never been activated, using its PDF secret. */
export async function activateAccount(
  Tezos: TezosToolkit,
  pkh: string,
  secret: string,
): Promise<string> {
  const op = await Tezos.tz.activate(pkh, secret.trim())
  await op.confirmation(1)
  return op.hash
}

export const accountUrl = (pkh: string): string => `${TZKT_BASE}/${pkh}`
export const operationUrl = (hash: string): string => `${TZKT_BASE}/${hash}`
