import { useMemo, useState } from 'react'
import type { TezosToolkit } from '@taquito/taquito'
import BigNumber from 'bignumber.js'
import { deriveFundraiserAccount } from './lib/fundraiser'
import { deriveWithEztz } from './lib/eztzLegacy'
import { checkDestination, checkMnemonicWordCount } from './lib/validation'
import { formatTez } from './lib/amount'
import {
  createToolkit,
  estimateSweep,
  sendSweep,
  activateAccount,
  getBalanceMutez,
  isRevealed,
  accountUrl,
  operationUrl,
  MAINNET_RPC,
  type SweepEstimate,
} from './lib/tezos'

function errToString(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === 'string') return e
  try {
    return JSON.stringify(e)
  } catch {
    return String(e)
  }
}

interface Account {
  pkh: string
  Tezos: TezosToolkit
}

export default function App() {
  // --- Step 1: fundraiser inputs ---
  const [mnemonic, setMnemonic] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showSecrets, setShowSecrets] = useState(false)

  const [account, setAccount] = useState<Account | null>(null)
  const [deriving, setDeriving] = useState(false)
  const [deriveError, setDeriveError] = useState<string | null>(null)

  // --- Step 2: on-chain account state ---
  const [balance, setBalance] = useState<BigNumber | null>(null)
  const [revealed, setRevealed] = useState<boolean | null>(null)
  const [loadingAccount, setLoadingAccount] = useState(false)

  // Legacy eztz.js cross-check (independent re-derivation)
  const [eztzPkh, setEztzPkh] = useState<string | null>(null)
  const [eztzError, setEztzError] = useState<string | null>(null)
  const [eztzChecking, setEztzChecking] = useState(false)

  // --- Activation (optional) ---
  const [secret, setSecret] = useState('')
  const [activating, setActivating] = useState(false)
  const [activateError, setActivateError] = useState<string | null>(null)
  const [activateHash, setActivateHash] = useState<string | null>(null)

  // --- Step 3: sweep ---
  const [destination, setDestination] = useState('')
  const [est, setEst] = useState<SweepEstimate | null>(null)
  const [estimating, setEstimating] = useState(false)
  const [estimateError, setEstimateError] = useState<string | null>(null)
  const [confirmChecked, setConfirmChecked] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [opHash, setOpHash] = useState<string | null>(null)

  const mnemonicCheck = useMemo(
    () => (mnemonic.trim() ? checkMnemonicWordCount(mnemonic) : { ok: true }),
    [mnemonic],
  )
  const destinationCheck = useMemo(
    () => (destination.trim() ? checkDestination(destination, account?.pkh) : { ok: true }),
    [destination, account],
  )

  async function loadAccountState(Tezos: TezosToolkit, pkh: string) {
    setLoadingAccount(true)
    // The balance may have changed (derive / activate / refresh / after a send),
    // so any prior fee estimate is now stale — force a fresh "Estimate fees".
    setEst(null)
    setConfirmChecked(false)
    try {
      const [bal, rev] = await Promise.all([
        getBalanceMutez(Tezos, pkh),
        isRevealed(Tezos, pkh),
      ])
      setBalance(bal)
      setRevealed(rev)
    } catch (e) {
      // Surface as account-load error via balance reset; show in card.
      setBalance(null)
      setRevealed(null)
      setDeriveError(`Derived ${pkh}, but reading the chain failed: ${errToString(e)}`)
    } finally {
      setLoadingAccount(false)
    }
  }

  async function onDerive(e: React.FormEvent) {
    e.preventDefault()
    setDeriveError(null)
    setEst(null)
    setOpHash(null)
    setActivateHash(null)
    if (!mnemonicCheck.ok) {
      setDeriveError(mnemonicCheck.error ?? 'Invalid mnemonic.')
      return
    }
    setDeriving(true)
    try {
      const { pkh, signer } = await deriveFundraiserAccount({ mnemonic, email, password })
      const Tezos = createToolkit(signer)
      const next = { pkh, Tezos }
      setAccount(next)
      // Independent cross-check with the legacy eztz.js bundle (non-blocking).
      setEztzPkh(null)
      setEztzError(null)
      setEztzChecking(true)
      deriveWithEztz({ mnemonic, email, password })
        .then(setEztzPkh)
        .catch((err) => setEztzError(errToString(err)))
        .finally(() => setEztzChecking(false))
      await loadAccountState(Tezos, pkh)
    } catch (err) {
      setAccount(null)
      setDeriveError(errToString(err))
    } finally {
      setDeriving(false)
    }
  }

  async function onActivate() {
    if (!account || !secret.trim() || activating) return
    setActivateError(null)
    setActivateHash(null)
    setActivating(true)
    try {
      const hash = await activateAccount(account.Tezos, account.pkh, secret)
      setActivateHash(hash)
      await loadAccountState(account.Tezos, account.pkh)
    } catch (err) {
      setActivateError(errToString(err))
    } finally {
      setActivating(false)
    }
  }

  async function onEstimate() {
    if (!account || estimating) return
    setEstimateError(null)
    setEst(null)
    setOpHash(null)
    setConfirmChecked(false)
    const check = checkDestination(destination, account.pkh)
    if (!check.ok) {
      setEstimateError(check.error ?? 'Invalid destination.')
      return
    }
    setEstimating(true)
    try {
      const e = await estimateSweep(account.Tezos, destination.trim())
      setEst(e)
      if (e.maxAmountMutez.isLessThanOrEqualTo(0)) {
        setEstimateError('The balance is too low to cover network fees.')
      }
    } catch (err) {
      setEstimateError(errToString(err))
    } finally {
      setEstimating(false)
    }
  }

  async function onSend() {
    if (!account || !est || sending) return
    setSendError(null)
    setOpHash(null)
    setSending(true)
    try {
      const hash = await sendSweep(account.Tezos, est, destination.trim())
      setOpHash(hash)
      await loadAccountState(account.Tezos, account.pkh)
      setEst(null)
      setConfirmChecked(false)
    } catch (err) {
      setSendError(errToString(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <main className="container">
      <h1>Tezos Fundraiser Wallet Recovery</h1>

      <section className="banner">
        <strong>Read before you start.</strong>
        <ul>
          <li>
            Everything runs in your browser. Your mnemonic, email and password are
            never sent anywhere — only the final <em>signed</em> transaction goes to
            the RPC (<code>{MAINNET_RPC}</code>).
          </li>
          <li>
            For maximum safety, run this on an offline / trusted machine and verify
            the derived <code>tz1</code> matches the address on your fundraiser PDF
            before moving funds.
          </li>
          <li>This is recovery tooling for your own fundraiser wallet. Double-check the destination address — transfers are irreversible.</li>
        </ul>
      </section>

      {/* Step 1 — inputs */}
      <section className="card">
        <h2>1. Your fundraiser details</h2>
        <form onSubmit={onDerive}>
          <label>
            Mnemonic (15 words)
            <textarea
              value={mnemonic}
              onChange={(e) => setMnemonic(e.target.value)}
              rows={3}
              autoComplete="off"
              spellCheck={false}
              placeholder="word1 word2 ... word15"
              style={showSecrets ? undefined : ({ WebkitTextSecurity: 'disc' } as React.CSSProperties)}
            />
          </label>
          {!mnemonicCheck.ok && <p className="error">{mnemonicCheck.error}</p>}

          <label>
            Email
            <input
              type={showSecrets ? 'text' : 'password'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
              placeholder="name.surname@tezos.example.org"
            />
          </label>

          <label>
            Password
            <input
              type={showSecrets ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
              placeholder="password from your PDF"
            />
          </label>

          <label className="inline">
            <input
              type="checkbox"
              checked={showSecrets}
              onChange={(e) => setShowSecrets(e.target.checked)}
            />
            Show secrets
          </label>

          <button type="submit" disabled={deriving || !mnemonicCheck.ok}>
            {deriving ? 'Deriving…' : 'Derive my address'}
          </button>
        </form>
        {deriveError && <p className="error">{deriveError}</p>}
      </section>

      {/* Step 2 — account */}
      {account && (
        <section className="card">
          <h2>2. Your fundraiser account</h2>
          <p className="kv">
            <span>Address</span>
            <code className="addr">{account.pkh}</code>
          </p>
          <p className="kv">
            <span>Balance</span>
            <span>
              {loadingAccount
                ? 'Loading…'
                : balance
                  ? `${formatTez(balance)} ꜩ`
                  : '—'}
            </span>
          </p>
          <p className="kv">
            <span>Public key revealed</span>
            <span>{revealed == null ? '—' : revealed ? 'Yes' : 'No (will reveal on first transfer)'}</span>
          </p>
          <p>
            <a href={accountUrl(account.pkh)} target="_blank" rel="noreferrer">
              View on tzkt.io ↗
            </a>{' '}
            <button
              type="button"
              className="link"
              onClick={() => loadAccountState(account.Tezos, account.pkh)}
              disabled={loadingAccount}
            >
              Refresh
            </button>
          </p>

          <div className="crosscheck">
            <p className="crosscheck-title">Derivation cross-check</p>
            <p className="hint">
              The same fundraiser inputs derived independently by two different
              libraries. They must produce the same address.
            </p>
            <p className="kv">
              <span>Taquito (modern SDK)</span>
              <code className="addr">{account.pkh}</code>
            </p>
            <p className="kv">
              <span>eztz.js (legacy bundle)</span>
              <code className="addr">
                {eztzChecking ? 'deriving…' : eztzError ? '—' : (eztzPkh ?? '—')}
              </code>
            </p>
            {eztzPkh &&
              (eztzPkh === account.pkh ? (
                <p className="success">✓ Match — both libraries derived the same address.</p>
              ) : (
                <p className="error">✗ Mismatch — the two derivations disagree. Do not proceed.</p>
              ))}
            {eztzError && (
              <p className="error">Legacy cross-check unavailable: {eztzError}</p>
            )}
          </div>

          {balance != null && balance.isZero() && (
            <details className="subpanel">
              <summary>Account empty? It may need activation first</summary>
              <p>
                Fundraiser accounts must be activated once on mainnet using the
                <strong> activation code (secret)</strong> from your PDF. If you have
                already activated and swept it, the balance is simply zero.
              </p>
              <label>
                Activation secret
                <input
                  type="text"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  autoComplete="off"
                  placeholder="activation code from your fundraiser PDF"
                />
              </label>
              <button type="button" onClick={onActivate} disabled={activating || !secret.trim()}>
                {activating ? 'Activating…' : 'Activate account'}
              </button>
              {activateHash && (
                <p className="success">
                  Activated. Operation:{' '}
                  <a href={operationUrl(activateHash)} target="_blank" rel="noreferrer">
                    {activateHash} ↗
                  </a>
                </p>
              )}
              {activateError && <p className="error">{activateError}</p>}
            </details>
          )}
        </section>
      )}

      {/* Step 3 — sweep */}
      {account && (
        <section className="card">
          <h2>3. Move funds to your new wallet</h2>
          <p className="hint">
            Paste the receive address (tz1/tz2/tz3) from your new HD wallet (e.g.
            Temple, Kukai or a Ledger). This sweeps the <strong>entire balance</strong>,
            minus network fees.
          </p>
          <label>
            Destination address
            <input
              type="text"
              value={destination}
              onChange={(e) => {
                setDestination(e.target.value)
                setEst(null)
                setOpHash(null)
              }}
              autoComplete="off"
              spellCheck={false}
              placeholder="tz1…"
            />
          </label>
          {!destinationCheck.ok && <p className="error">{destinationCheck.error}</p>}

          <button
            type="button"
            onClick={onEstimate}
            disabled={estimating || !destination.trim() || !destinationCheck.ok || loadingAccount}
          >
            {estimating ? 'Estimating…' : 'Estimate fees'}
          </button>
          {estimateError && <p className="error">{estimateError}</p>}

          {est && est.maxAmountMutez.isGreaterThan(0) && (
            <div className="estimate">
              <p className="kv"><span>Balance</span><span>{formatTez(est.balanceMutez)} ꜩ</span></p>
              <p className="kv"><span>Network fee</span><span>{formatTez(est.feeMutez)} ꜩ</span></p>
              {est.revealFeeMutez.isGreaterThan(0) && (
                <p className="kv"><span>Reveal fee (first transfer)</span><span>{formatTez(est.revealFeeMutez)} ꜩ</span></p>
              )}
              {est.burnFeeMutez.isGreaterThan(0) && (
                <p className="kv"><span>Storage/allocation burn</span><span>{formatTez(est.burnFeeMutez)} ꜩ</span></p>
              )}
              <p className="kv total">
                <span>Amount sent to destination</span>
                <strong>{formatTez(est.maxAmountMutez)} ꜩ</strong>
              </p>

              <label className="inline">
                <input
                  type="checkbox"
                  checked={confirmChecked}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                />
                I have verified the destination address is correct and under my control.
              </label>
              <button
                type="button"
                className="danger"
                onClick={onSend}
                disabled={sending || !confirmChecked}
              >
                {sending ? 'Sending… (do not close)' : `Send ${formatTez(est.maxAmountMutez)} ꜩ`}
              </button>
            </div>
          )}
          {sendError && <p className="error">{sendError}</p>}
          {opHash && (
            <p className="success">
              Sent! Operation:{' '}
              <a href={operationUrl(opHash)} target="_blank" rel="noreferrer">
                {opHash} ↗
              </a>
            </p>
          )}
        </section>
      )}

      <footer>
        Built on <a href="https://taquito.io" target="_blank" rel="noreferrer">Taquito</a>.
        RPC: {MAINNET_RPC}. No keys or secrets are stored or transmitted.
      </footer>
    </main>
  )
}
