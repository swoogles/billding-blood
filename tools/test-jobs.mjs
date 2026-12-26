// Called by test-migrate.sh only, against its disposable cluster and a loopback SMTP sink.
import { strict as assert } from 'node:assert'
import { execFile, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const url = process.argv[2]
assert.match(url ?? '', /^postgres:\/\/tester@127\.0\.0\.1:\d+\/postgres\?sslmode=disable$/)
const sql = query => execFileSync('psql', ['-XAtq', '-v', 'ON_ERROR_STOP=1', url, '-c', query], {encoding: 'utf8'}).trim()
const bin = fileURLToPath(new URL('../out/billding', import.meta.url))
const messages = []
let mode = 'accept'
const smtp = createServer(socket => {
  let buffer = '', body = false
  socket.on('error', () => {})
  socket.write('220 ready\r\n')
  socket.on('data', bytes => {
    buffer += bytes.toString()
    for (;;) {
      const delimiter = body ? '\r\n.\r\n' : '\r\n'
      const at = buffer.indexOf(delimiter)
      if (at < 0) return
      const line = buffer.slice(0, at)
      buffer = buffer.slice(at + delimiter.length)
      if (body) {
        messages.push(line)
        body = false
        if (mode === 'lost') return socket.destroy()
        socket.write('250 accepted\r\n')
      } else if (line.startsWith('AUTH ')) socket.write('235 ok\r\n')
      else if (line.startsWith('RCPT ') && mode === 'reject') socket.write('450 unavailable\r\n')
      else if (line === 'DATA') { body = true; socket.write('354 ready\r\n') }
      else if (line === 'QUIT') socket.end('221 bye\r\n')
      else socket.write('250 ok\r\n')
    }
  })
})
await new Promise(resolve => smtp.listen(0, '127.0.0.1', resolve))
try {
  const env = {
    DATABASE_URL: url, AUTH_DEV_LOGIN: 'true', BASE_DOMAIN: 'localhost',
    AUTH_SMTP_HOST: '127.0.0.1', AUTH_SMTP_PORT: String(smtp.address().port),
    AUTH_SMTP_USER: 'post@example.com', AUTH_SMTP_PASSWORD: 'fake'
  }
  const run = async (command = 'once') => {
    const {stderr} = await promisify(execFile)(bin, ['jobs', command, 'santa'], {env, timeout: 20000})
    assert.doesNotMatch(stderr, /@example\.com|TestReceiver/)
    return stderr
  }
  sql(`INSERT INTO secret_santa.exchanges(id, name, organizer)
       VALUES ('00000000-0000-0000-0000-000000000001','Practice','organizer@example.com');
       INSERT INTO secret_santa.draws(id, exchange_id, year, letter, budget, drawn_by)
       SELECT '00000000-0000-0000-0000-000000000002', id, 2026, 'hr', '', organizer FROM secret_santa.exchanges;
       INSERT INTO secret_santa.assignments(draw_id,giver_email,giver_name,receiver_email,receiver_name)
       SELECT id, 'giver' || i || '@example.com', 'Giver' || i, 'receiver' || i || '@example.com', 'TestReceiver' || i
       FROM secret_santa.draws CROSS JOIN generate_series(1,2) i`)
  const state = () => sql("SELECT state FROM jobs.schedules WHERE name='santa'")
  const due = () => sql("UPDATE jobs.schedules SET due_at=now() WHERE name='santa'")
  await run()
  assert.match(await run('status'), /enabled=f/)
  assert.equal(messages.length, 0)
  sql("UPDATE jobs.schedules SET enabled=true WHERE name='santa'")
  await Promise.all([run(), run()])
  assert.equal(state(), 'done')
  assert.equal(messages.length, 1)
  assert.match(messages[0], /To: <giver1@example.com>/)
  const text = Buffer.from(messages[0].split('\r\n\r\n')[1], 'base64').toString()
  assert.match(text, /TestReceiver1/)
  assert.match(text, /santa\.localhost:8090/)
  assert.equal(sql('SELECT count(emailed_at) FROM secret_santa.assignments'), '1')
  await run()
  assert.equal(messages.length, 1)
  due()
  mode = 'reject'
  await run()
  assert.equal(state(), 'retry')
  assert.equal(sql('SELECT sum(send_failures) FROM secret_santa.assignments'), '1')
  assert.equal(sql('SELECT count(*) FROM jobs.santa_claim'), '0')
  due()
  mode = 'lost'
  await run()
  assert.equal(state(), 'review')
  assert.equal(sql('SELECT count(*) FROM jobs.santa_claim'), '1')
  due()
  await run()
  assert.equal(messages.length, 2)
  assert.equal(sql('SELECT count(emailed_at) FROM secret_santa.assignments'), '1')
  console.log('PASS: disabled sender, race, spacing, retry and ambiguous delivery hold')
} finally {
  smtp.close()
}
