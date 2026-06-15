import { describe, it, expect } from 'vitest'
import BigNumber from 'bignumber.js'
import { getRevealFee, type TezosToolkit } from '@taquito/taquito'
import { estimateSweep } from './tezos'

const PKH = 'tz1ZfrERcALBwmAqwonRXYVQBDT9BjNjBHJu'
const DEST = 'tz1burnburnburnburnburnburnburjAYjjX'
const REVEAL_FEE = getRevealFee(PKH) // real Taquito reveal fee for a tz1

interface FakeOpts {
  balanceMutez: BigNumber.Value
  managerKey: unknown // string | {key} | null  (null = unrevealed)
  estimate?: { suggestedFeeMutez: number; burnFeeMutez: number; gasLimit: number; storageLimit: number }
  calls: Array<Record<string, unknown>>
}

function makeTezos(opts: FakeOpts): TezosToolkit {
  return {
    signer: { publicKeyHash: async () => PKH },
    tz: { getBalance: async () => new BigNumber(opts.balanceMutez) },
    rpc: { getManagerKey: async () => opts.managerKey },
    estimate: {
      transfer: async (params: Record<string, unknown>) => {
        opts.calls.push(params)
        return opts.estimate ?? { suggestedFeeMutez: 0, burnFeeMutez: 0, gasLimit: 0, storageLimit: 0 }
      },
    },
  } as unknown as TezosToolkit
}

describe('estimateSweep', () => {
  it('estimates against a tiny (1 mutez) trial amount, never the full balance', async () => {
    const calls: FakeOpts['calls'] = []
    const Tezos = makeTezos({
      balanceMutez: 5_000_000,
      managerKey: null,
      estimate: { suggestedFeeMutez: 500, burnFeeMutez: 0, gasLimit: 1000, storageLimit: 0 },
      calls,
    })
    await estimateSweep(Tezos, DEST)
    expect(calls).toHaveLength(1)
    // Must NOT pass the (near-)full balance, or simulation could overdraw.
    expect(calls[0].amount).toBe(1)
    expect(calls[0].mutez).toBe(true)
  })

  it('subtracts fee + reveal + burn for an unrevealed account → fresh destination', async () => {
    const calls: FakeOpts['calls'] = []
    const Tezos = makeTezos({
      balanceMutez: 5_000_000,
      managerKey: null, // unrevealed
      estimate: { suggestedFeeMutez: 500, burnFeeMutez: 64_250, gasLimit: 1000, storageLimit: 277 },
      calls,
    })
    const est = await estimateSweep(Tezos, DEST)
    expect(est.revealed).toBe(false)
    expect(est.revealFeeMutez.toString()).toBe(String(REVEAL_FEE))
    expect(est.maxAmountMutez.toString()).toBe(String(5_000_000 - 500 - REVEAL_FEE - 64_250))
    expect(est.gasLimit).toBe(1000)
    expect(est.storageLimit).toBe(277)
  })

  it('charges no reveal fee for an already-revealed account', async () => {
    const calls: FakeOpts['calls'] = []
    const Tezos = makeTezos({
      balanceMutez: 5_000_000,
      managerKey: 'edpkuFrRoDSEbJYgxRtLx2ps82UdaYc1WwfS9sE11yhauZt5DgCHbU', // revealed
      estimate: { suggestedFeeMutez: 500, burnFeeMutez: 0, gasLimit: 1000, storageLimit: 0 },
      calls,
    })
    const est = await estimateSweep(Tezos, DEST)
    expect(est.revealed).toBe(true)
    expect(est.revealFeeMutez.toString()).toBe('0')
    expect(est.maxAmountMutez.toString()).toBe(String(5_000_000 - 500))
  })

  it('returns a zero estimate (and skips the node) when the balance cannot cover the reveal', async () => {
    const calls: FakeOpts['calls'] = []
    const Tezos = makeTezos({
      balanceMutez: 100, // < reveal fee
      managerKey: null,
      calls,
    })
    const est = await estimateSweep(Tezos, DEST)
    expect(est.maxAmountMutez.toString()).toBe('0')
    expect(calls).toHaveLength(0) // no wasted RPC simulation
  })
})
