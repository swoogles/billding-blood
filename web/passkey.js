// WebAuthn takes bytes for challenges and ids. The wire form is unpadded base64url.
const bytes = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
const encode = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer)))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const credential = entry => ({ ...entry, id: bytes(entry.id) })

export async function make(options) {
  const publicKey = { ...options, challenge: bytes(options.challenge), user: credential(options.user),
    excludeCredentials: options.excludeCredentials?.map(credential) }
  const { rawId, response } = await navigator.credentials.create({ publicKey })
  const key = response.getPublicKey()
  if (!key) throw Error('Missing public key')
  return { id: encode(rawId), clientDataJSON: encode(response.clientDataJSON),
    authenticatorData: encode(response.getAuthenticatorData()), publicKey: encode(key) }
}

export async function prove(options) {
  const publicKey = { ...options, challenge: bytes(options.challenge),
    allowCredentials: options.allowCredentials?.map(credential) }
  const { rawId, response } = await navigator.credentials.get({ publicKey })
  return { id: encode(rawId), clientDataJSON: encode(response.clientDataJSON),
    authenticatorData: encode(response.authenticatorData), signature: encode(response.signature) }
}
