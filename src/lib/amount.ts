import BigNumber from 'bignumber.js'

export const MUTEZ_PER_TEZ = 1_000_000

/** Convert a tez amount (string or number) to integer mutez. */
export function tezToMutez(tez: BigNumber.Value): BigNumber {
  return new BigNumber(tez).times(MUTEZ_PER_TEZ).integerValue(BigNumber.ROUND_DOWN)
}

/** Convert integer mutez to a tez BigNumber. */
export function mutezToTez(mutez: BigNumber.Value): BigNumber {
  return new BigNumber(mutez).div(MUTEZ_PER_TEZ)
}

/** Format mutez as a human tez string with full 6-dp precision (no rounding loss). */
export function formatTez(mutez: BigNumber.Value): string {
  return mutezToTez(mutez).toFormat()
}

export interface SweepCosts {
  /** Account balance, in mutez. */
  balanceMutez: BigNumber.Value
  /** Suggested transaction fee, in mutez. */
  feeMutez: BigNumber.Value
  /** Reveal fee, in mutez (0 if the account is already revealed). */
  revealFeeMutez: BigNumber.Value
  /** Storage burn for the transfer, in mutez (e.g. allocating an empty destination). */
  burnFeeMutez: BigNumber.Value
}

/**
 * Maximum amount (in mutez) that can be sent while emptying the account:
 *   balance − fee − revealFee − burn
 *
 * Clamped to 0 — never returns a negative amount. All inputs are treated as
 * integer mutez; the result is an integer.
 */
export function computeMaxSweepMutez(costs: SweepCosts): BigNumber {
  const max = new BigNumber(costs.balanceMutez)
    .minus(costs.feeMutez)
    .minus(costs.revealFeeMutez)
    .minus(costs.burnFeeMutez)
    .integerValue(BigNumber.ROUND_DOWN)
  return max.isNegative() ? new BigNumber(0) : max
}

/** Total cost (fee + reveal + burn) of a sweep, in mutez. */
export function totalSweepCostMutez(costs: SweepCosts): BigNumber {
  return new BigNumber(costs.feeMutez)
    .plus(costs.revealFeeMutez)
    .plus(costs.burnFeeMutez)
}

/** True when the balance cannot even cover the fees (nothing left to send). */
export function isDust(costs: SweepCosts): boolean {
  return computeMaxSweepMutez(costs).isZero()
}
