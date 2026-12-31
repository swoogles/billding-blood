// Makes the fixtures in server/passkey_tests.blood: what a phone's passkey sends, made by Node's own crypto, so the
// checks in server/passkey.blood are tested against an implementation that isn't theirs. Prints Blood constants:
//   node tools/passkey-fixture.mjs
// Each run makes a new key and signature; any run's output is as good as another's.
import crypto from 'node:crypto'

const RP = 'vault.example.com', ORIGIN = `https://${RP}`
const sha = b => crypto.createHash('sha256').update(b).digest()
const b64url = b => Buffer.from(b).toString('base64url')

const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
const spki = publicKey.export({ type: 'spki', format: 'der' })
const p384 = crypto.generateKeyPairSync('ec', { namedCurve: 'P-384' }).publicKey.export({ type: 'spki', format: 'der' })
const challenge = b64url(crypto.randomBytes(32))

// The RP id's hash, user present and verified (0x01 | 0x04), and a sign count of 7.
const count = Buffer.alloc(4); count.writeUInt32BE(7)
const authenticatorData = Buffer.concat([sha(RP), Buffer.from([0x05]), count])
const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: ORIGIN, crossOrigin: false }))
const signature = crypto.sign('sha256', Buffer.concat([authenticatorData, sha(clientDataJSON)]), privateKey)

const hex = (name, b) => `priv const ${name}: str = "${Buffer.from(b).toString('hex')}"`
console.log([
  '// Made by tools/passkey-fixture.mjs.',
  `priv const RP: str = "${RP}"`,
  `priv const ORIGIN: str = "${ORIGIN}"`,
  `priv const CHALLENGE: str = "${challenge}"`,
  hex('SPKI', spki),
  hex('P384_SPKI', p384),
  hex('AUTHENTICATOR_DATA', authenticatorData),
  hex('CLIENT_DATA', clientDataJSON),
  hex('SIGNATURE', signature),
].join('\n'))
