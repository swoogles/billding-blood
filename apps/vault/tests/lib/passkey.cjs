// A fingerprint for a Vault test's browser: Chromium's virtual authenticator, or for WebKit (which has none) a phone in Node that answers
// navigator.credentials for this site. As preview.cjs and recipients.cjs have it, for the suites that came after them.
const crypto = require('crypto')
const { PORT } = require('../../../../e2e/harness.cjs')

const RP = 'vault.localhost', ORIGIN = `http://${RP}:${PORT}`
const sha = b => crypto.createHash('sha256').update(b).digest()
const b64 = b => Buffer.from(b).toString('base64url')

// A phone with one passkey for this site.
function phone() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const id = crypto.randomBytes(16)
  let count = 0
  const data = (flags, n) => { const c = Buffer.alloc(4); c.writeUInt32BE(n); return Buffer.concat([sha(RP), Buffer.from([flags]), c]) }
  const client = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin: ORIGIN, crossOrigin: false }))
  return {
    create: ({ challenge }) => ({ id: b64(id), clientDataJSON: b64(client('webauthn.create', challenge)), authenticatorData: b64(data(0x45, 0)), publicKey: b64(publicKey.export({ type: 'spki', format: 'der' })) }),
    get({ challenge }) {
      const a = data(0x05, ++count), c = client('webauthn.get', challenge)
      return { id: b64(id), clientDataJSON: b64(c), authenticatorData: b64(a), signature: b64(crypto.sign('sha256', Buffer.concat([a, sha(c)]), privateKey)) }
    },
  }
}

// A fingerprint for page `p`'s browser, and no share sheet or clipboard, so a link is shown to copy in both browsers. Reloads `p`.
async function fingerprint(p) {
  if (process.env.BROWSER !== 'webkit') {
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  } else {
    const mine = phone()
    await p.context().exposeBinding('phone', (_, kind, options) => mine[kind](options))
    await p.context().addInitScript(() => {
      const text = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
      const bytes = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)).buffer
      const ask = (kind, { challenge }) => window.phone(kind, { challenge: text(challenge) })
      Object.defineProperty(navigator, 'credentials', { configurable: true, value: {
        async create({ publicKey }) {
          const r = await ask('create', publicKey)
          return { rawId: bytes(r.id), response: { clientDataJSON: bytes(r.clientDataJSON), getAuthenticatorData: () => bytes(r.authenticatorData), getPublicKey: () => bytes(r.publicKey) } }
        },
        async get({ publicKey }) {
          const r = await ask('get', publicKey)
          return { rawId: bytes(r.id), response: { clientDataJSON: bytes(r.clientDataJSON), authenticatorData: bytes(r.authenticatorData), signature: bytes(r.signature) } }
        },
      } })
    })
  }
  await p.context().addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
    if (navigator.clipboard) navigator.clipboard.writeText = () => Promise.reject(new DOMException('Not allowed', 'NotAllowedError'))
  })
  await p.reload()
}

module.exports = { fingerprint, RP, ORIGIN }
