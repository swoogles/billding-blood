import { begin, tell } from '/page.js'
import { make, prove } from '/passkey.js'

function privacy() {
  document.documentElement.style.filter = document.hidden ? 'blur(24px)' : ''
}
document.addEventListener('visibilitychange', privacy)
privacy()

const passkey = act => async ({ key, body }) => {
  let status = 200
  try {
    body = JSON.stringify(await act(JSON.parse(body)))
  } catch (err) {
    status = 400
    body = err.name === 'NotAllowedError' ? 'Fingerprint cancelled or timed out. Try again.'
      : 'Couldn’t use a passkey. Check that your browser and device support passkeys.'
  }
  tell(3, JSON.stringify({ key, status, body }), true)
}

begin({ app: 'vault', theme: 'pop', accent: 'indigo', keys: {},
  ops: { 'passkey-make': passkey(make), 'passkey-prove': passkey(prove) } })
