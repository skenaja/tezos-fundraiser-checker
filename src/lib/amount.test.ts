import { describe, it, expect } from 'vitest'
import BigNumber from 'bignumber.js'
import {
  tezToMutez,
  mutezToTez,
  formatTez,
  computeMaxSweepMutez,
  totalSweepCostMutez,
  isDust,
  MUTEZ_PER_TEZ,
} from './amount'

describe('tez <-> mutez conversion', () => {
  it('converts tez to integer mutez', () => {
    expect(tezToMutez(1).toString()).toBe('1000000')
    expect(tezToMutez('0.000001').toString()).toBe('1')
    expect(tezToMutez('123.456789').toString()).toBe('123456789')
  })

  it('floors sub-mutez precision rather than rounding up', () => {
    // 0.0000019 tez = 1.9 mutez -> must floor to 1, never 2
    expect(tezToMutez('0.0000019').toString()).toBe('1')
  })

  it('round-trips without float error', () => {
    const mutez = '4294967297'
    expect(tezToMutez(mutezToTez(mutez)).toString()).toBe(mutez)
  })

  it('formats mutez as full-precision tez', () => {
    expect(formatTez(MUTEZ_PER_TEZ)).toBe('1')
    expect(formatTez(1)).toBe('0.000001')
    expect(formatTez('1500000')).toBe('1.5')
  })
})

describe('computeMaxSweepMutez', () => {
  const base = {
    balanceMutez: 10_000_000, // 10 tez
    feeMutez: 1_000,
    revealFeeMutez: 374,
    burnFeeMutez: 0,
  }

  it('subtracts fee + reveal + burn from balance', () => {
    expect(computeMaxSweepMutez(base).toString()).toBe(
      String(10_000_000 - 1_000 - 374),
    )
  })

  it('accounts for destination allocation burn', () => {
    expect(
      computeMaxSweepMutez({ ...base, burnFeeMutez: 64_250 }).toString(),
    ).toBe(String(10_000_000 - 1_000 - 374 - 64_250))
  })

  it('clamps to zero when fees exceed balance (never negative)', () => {
    const r = computeMaxSweepMutez({
      balanceMutez: 500,
      feeMutez: 1_000,
      revealFeeMutez: 374,
      burnFeeMutez: 0,
    })
    expect(r.toString()).toBe('0')
    expect(r.isNegative()).toBe(false)
  })

  it('returns an integer (no fractional mutez)', () => {
    const r = computeMaxSweepMutez({ ...base, feeMutez: '999.7' })
    expect(r.isInteger()).toBe(true)
  })

  it('handles realistic large balances precisely', () => {
    const r = computeMaxSweepMutez({
      balanceMutez: new BigNumber('1000000000000'), // 1,000,000 tez
      feeMutez: 1_420,
      revealFeeMutez: 374,
      burnFeeMutez: 0,
    })
    expect(r.toString()).toBe(String(1_000_000_000_000 - 1_420 - 374))
  })
})

describe('totalSweepCostMutez', () => {
  it('sums fee + reveal + burn', () => {
    expect(
      totalSweepCostMutez({
        balanceMutez: 0,
        feeMutez: 1_000,
        revealFeeMutez: 374,
        burnFeeMutez: 64_250,
      }).toString(),
    ).toBe('65624')
  })
})

describe('isDust', () => {
  it('is true when fees consume the whole balance', () => {
    expect(
      isDust({ balanceMutez: 1_000, feeMutez: 1_000, revealFeeMutez: 374, burnFeeMutez: 0 }),
    ).toBe(true)
  })

  it('is false when something is left to send', () => {
    expect(
      isDust({ balanceMutez: 2_000_000, feeMutez: 1_000, revealFeeMutez: 374, burnFeeMutez: 0 }),
    ).toBe(false)
  })
})
