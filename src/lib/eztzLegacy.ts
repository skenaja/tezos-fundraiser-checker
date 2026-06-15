import { normalizeFundraiserInput, type FundraiserInput } from './fundraiser'

/**
 * Bridge to the LEGACY eztz.js library (the original Tezos JS lib, shipped as a
 * prebuilt webpack bundle at `public/eztz.min.js`, a copy of the repo's
 * `dist/eztz.min.js`). We load it as a classic <script> — it leaks a global
 * `window.eztz` and bundles its own (old) libsodium. We use it only to
 * independently re-derive the fundraiser tz1 and prove it matches the modern
 * Taquito derivation.
 *
 * The fundraiser scheme is `mnemonicToSeed(mnemonic, email + password)` →
 * ed25519, which is exactly `eztz.crypto.generateKeys(mnemonic, email+password)`.
 */
interface EztzSodium {
  ready?: Promise<void>
  crypto_generichash: (len: number, input: Uint8Array) => Uint8Array
  from_string?: (s: string) => Uint8Array
  [k: string]: unknown
}
interface EztzGlobal {
  crypto: {
    generateKeys: (
      mnemonic: string,
      passphrase: string,
    ) => { pkh: string; pk: string; sk: string }
  }
  library: { sodium: EztzSodium }
}

declare global {
  interface Window {
    eztz?: EztzGlobal
  }
}

const SCRIPT_ATTR = 'data-eztz-legacy'
let loadPromise: Promise<EztzGlobal> | null = null

function injectScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[${SCRIPT_ATTR}]`)) return resolve()
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.setAttribute(SCRIPT_ATTR, 'true')
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Failed to load eztz.min.js'))
    document.head.appendChild(s)
  })
}

/**
 * Wait until the bundled libsodium runtime is usable. The old bundle exposes no
 * `.ready` promise (that came in later libsodium), so we poll a cheap hash op
 * until it stops throwing. Newer bundles with `.ready` are awaited directly.
 */
async function waitForSodium(eztz: EztzGlobal, timeoutMs = 10_000): Promise<void> {
  const sodium = eztz.library?.sodium
  if (!sodium) throw new Error('eztz: bundled libsodium missing')
  if (sodium.ready && typeof sodium.ready.then === 'function') {
    await sodium.ready
    return
  }
  const probe = sodium.from_string ? sodium.from_string('x') : new Uint8Array([1])
  const start = Date.now()
  for (;;) {
    try {
      sodium.crypto_generichash(20, probe)
      return
    } catch (e) {
      if (Date.now() - start > timeoutMs) {
        throw new Error('eztz: bundled libsodium did not initialize in time')
      }
      await new Promise((r) => setTimeout(r, 50))
    }
  }
}

/** Load (once) and return the legacy eztz global, fully initialized. */
export function loadEztz(): Promise<EztzGlobal> {
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    await injectScript(`${import.meta.env.BASE_URL}eztz.min.js`)
    const eztz = window.eztz
    if (!eztz?.crypto?.generateKeys) {
      throw new Error('eztz: global not available after load')
    }
    await waitForSodium(eztz)
    return eztz
  })().catch((err) => {
    // Allow a later retry if loading failed (network blip, etc.).
    loadPromise = null
    throw err
  })
  return loadPromise
}

/**
 * Derive the fundraiser tz1 using the LEGACY eztz.js bundle. Uses the same
 * normalized inputs as the Taquito path so the result is comparable.
 */
export async function deriveWithEztz(input: FundraiserInput): Promise<string> {
  const eztz = await loadEztz()
  const { mnemonic, email, password } = normalizeFundraiserInput(input)
  const keys = eztz.crypto.generateKeys(mnemonic, email + password)
  return keys.pkh
}
