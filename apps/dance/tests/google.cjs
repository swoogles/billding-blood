// The page's part in Google calendars (once e2e/dance_google.cjs; the server's part is server/dance_google_tests.blood): a dancer
// following the calendar for their pieces goes to Google's consent for that one, from this site; an admin reaches the setup from
// the app. A test never goes to Google: the server's answer is caught before the browser follows it.
const { HOME, has, press } = require('../../../e2e/next.cjs')('dance')
const { run, sql, check, until, down, up, shot, LONG } = require('../../../e2e/harness.cjs')

const n = String(Date.now()).slice(-6), ANA = `ana@${n}.example.com`
const SUBSCRIBE = 'https://www.googleapis.com/auth/calendar.calendarlist'

run(async person => {
  await down()
  // Google's steps are sealed with the Scala app's key, so they're off without one.
  await up({ DANCE_GOOGLE_CLIENT_ID: 'test-client', DANCE_GOOGLE_CLIENT_SECRET: 'test-secret', SCALA_SIGNING_KEY: require('crypto').randomBytes(32).toString('base64') })
  sql(`DELETE FROM dance.google_calendars;
    INSERT INTO dance.google_calendars (name, value) VALUES ('uprising.ics', 'made@example.com'), ('public/uprising.ics', 'made@example.com');
    INSERT INTO dance.people (email, body) VALUES ('${ANA}', '{"pieces":["uprising"],"chosen":true}')`)

  const p = await person('dance', ANA, `${HOME}?show=schedule`)
  await until('the schedule', has(p, 'Follow in your calendar'), LONG)
  // The page keeps what the server said once it has it, Google's calendars with it.
  await until("the server's word on them", () => p.evaluate(() => localStorage.getItem('dance.kept.view')?.includes('uprising.ics')))
  await press(p, 'Follow in your calendar')
  await until('Google among the calendars', has(p, 'Subscribe with Google'))
  let sent
  await p.route(`${p.site}/api/calendar/google/*`, async r => {
    if (r.request().method() !== 'POST') return r.continue()
    const answer = await r.fetch({ maxRedirects: 0 })
    sent = { path: new URL(r.request().url()).pathname, origin: r.request().headers().origin, status: answer.status(), to: answer.headers().location ?? '' }
    await r.fulfill({ status: 200, contentType: 'text/plain', body: 'Off to Google' })
  })
  await press(p, 'Subscribe with Google')
  await until('the page asks the server, from this site', () => sent)
  const to = new URL(sent.to || 'x:')
  check('for the feed of their pieces', sent.path === '/api/calendar/google/uprising.ics' && sent.origin === p.site, sent)
  check("and goes to Google's consent, to add it to their list", sent.status === 303 && to.host === 'accounts.google.com' &&
    to.searchParams.get('scope') === SUBSCRIBE && to.searchParams.get('state')?.startsWith('uprising.ics:'), sent)

  const admin = await person('dance', 'admin@example.com', HOME)
  await until('an admin has the setup', has(admin, 'Google calendars'), LONG)
  const [opened] = await Promise.all([admin.context().waitForEvent('page'), press(admin, 'Google calendars')])
  await opened.waitForLoadState()
  check('which opens apart, at the setup', new URL(opened.url()).pathname === '/api/calendar/google/setup', opened.url())
  await until('offering to connect the organizer', async () => (await opened.innerText('body')).includes('Connect organizer'))
  await shot(opened, 'dance-google-setup')
  sql('DELETE FROM dance.google_calendars')
})
