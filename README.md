# Tezos Fundraiser Wallet Recovery

A static, fully client-side web app to recover a **Tezos fundraiser (ICO) wallet**
from its mnemonic + email + password, show its `tz1` address and balance, and
sweep the funds to a modern wallet address.

Built with **Vite + React + TypeScript** and **[Taquito](https://taquito.io)**.
RPC: `https://rpc.tzkt.io/mainnet`.

## Why a modern wallet shows a different address

The 2017 fundraiser derived an **ed25519** key with a *flat* (non-HD) scheme and
used your **email + password** together as the BIP39 passphrase:

```
seed   = PBKDF2-HMAC-SHA512(mnemonic, "mnemonic" + email + password, 2048)[0:32]
keypair = ed25519(seed)   ->   tz1 address
```

Modern HD wallets differ in two ways, so they derive a *different* address from
the same mnemonic:

1. They use only the **password** as the passphrase (they don't prepend the email).
2. They use **BIP44 HD derivation** (`m/44'/1729'/0'/0'`) instead of taking the
   BIP39 seed directly.

This tool reproduces the original fundraiser scheme via Taquito's audited
[`InMemorySigner.fromFundraiser(email, password, mnemonic)`](https://taquito.io),
so the `tz1` it shows is your real fundraiser address.

### Derivation cross-check (modern vs legacy)

To prove the derivation, the app re-derives the address with **two independent
libraries** and shows them side by side:

- **Taquito** (modern SDK) — `InMemorySigner.fromFundraiser`.
- **eztz.js** (the original Tezos JS library) — loaded from the prebuilt
  `public/eztz.min.js` bundle (a copy of the repo's `dist/eztz.min.js`) and called
  as `eztz.crypto.generateKeys(mnemonic, email + password)`.

Both must produce the same `tz1`; the UI shows a ✓ Match / ✗ Mismatch badge. The
legacy bundle leaks a `window.eztz` global and ships its own (old) libsodium; the
bridge in [`src/lib/eztzLegacy.ts`](src/lib/eztzLegacy.ts) lazy-loads it and waits
for that libsodium to initialize. Both backends share the same input
normalization ([`normalizeFundraiserInput`](src/lib/fundraiser.ts)), so the
comparison tests the algorithm, not the input handling.

> `public/eztz.min.js` is a copy of the repo's `dist/eztz.min.js`. If the library
> is rebuilt, refresh the copy: `cp ../dist/eztz.min.js public/eztz.min.js`.

## Security model

- **Everything runs in your browser.** Your mnemonic, email, password and the
  derived secret key never leave the page. The only network traffic is the
  balance lookup and the final **signed** transaction sent to the RPC.
- Nothing is written to `localStorage`/`sessionStorage`; nothing is logged.
- For maximum safety, run it locally/offline and **verify the derived `tz1`
  matches the address on your fundraiser PDF** before moving funds.
- Transfers are irreversible — double-check the destination address.

## Commands

```bash
npm install      # Node >= 20.19 (Taquito 24 prefers Node >= 22; engine warnings are harmless)
npm run dev      # local dev server
npm run build    # type-check (tsc) + produce a static bundle in dist/
npm run preview  # serve the production build
npm test         # run the Vitest suite once
npm run test:watch
```

### Tests

`src/lib/*.test.ts` (34 tests, all offline):

- `fundraiser.test.ts` — derivation against the **published Taquito golden
  vector** (`zone cheese venture … oven` → `tz1ZfrERcALBwmAqwonRXYVQBDT9BjNjBHJu`),
  plus determinism, paste-whitespace tolerance, and wrong-input sensitivity.
- `tezos.test.ts` — sweep estimation math against a mocked toolkit (trial-amount
  safety, reveal-fee handling, fee/burn subtraction).
- `validation.test.ts` — destination address rules (tz1/2/3 ok; KT1, self-send,
  malformed rejected).
- `amount.test.ts` — mutez↔tez precision and max-sweep clamping.

## How the sweep works

1. **Derive** → show `tz1`, balance and whether the public key is revealed.
2. **Estimate fees** → estimates against a tiny trial amount (the fee/gas/storage
   /allocation-burn of a plain tez transfer are amount-independent), then computes
   `max = balance − fee − revealFee − burn`. Estimating against a near-full amount
   would overdraw during simulation and fail when sweeping to a brand-new wallet.
3. **Send** → sends the max with explicit fee/limits. If the account has never
   transacted, Taquito auto-prepends the one-time reveal operation (its fee is
   already subtracted).

Notes:
- The subtracted storage burn is slightly conservative, so a sweep to a brand-new
  destination may leave a tiny residual (~0.005 ꜩ). This guarantees the sweep
  never overdraws/fails; run a second sweep later if you want the last few mutez.
- **Activation:** a fundraiser account that was never activated on mainnet must be
  activated once with the *activation secret* from your PDF before it has a
  balance. The app offers this when the balance is zero.

## Deploying

`npm run build` emits a self-contained static bundle in `dist/` (relative asset
paths via `base: './'`), deployable to any static host. When hosting, set a strict
CSP header to harden a tool that handles a mnemonic, e.g.:

```
Content-Security-Policy: default-src 'self'; connect-src 'self' https://rpc.tzkt.io;
  script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
  base-uri 'self'; form-action 'none'; object-src 'none'
```

(`connect-src` restricted to the RPC is the key anti-exfiltration control. It is
a deploy-time header rather than a `<meta>` tag so it doesn't break the dev server.)
