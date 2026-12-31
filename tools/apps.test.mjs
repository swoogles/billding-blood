import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkApps, checkEntry } from './apps.mjs'

const server = ['list', 'distributeddiscussion', 'physics', 'traffic']
const pages = [...server, 'home']
const client = `match m.page.app {
  "list" => .Lists, "distributeddiscussion" => .Discuss, "traffic" => .Traffic, _ => .Lines,
}`
const suites = ['lists', 'discuss', 'physics', 'traffic', 'home', 'highway']

test('custom pages, suite aliases and both traffic paths', () => {
  checkApps(server, pages, client, suites)
  assert.throws(() => checkApps(server, pages, client, suites.slice(0, -1)), /missing highway/)
})
test('an app needs a unique registration and a page', () => {
  assert.throws(() => checkApps([...server, 'list'], pages, client, suites), /duplicate list/)
  assert.throws(() => checkApps(server, pages.slice(1), client, suites), /missing list/)
  assert.throws(() => checkApps(server, [...pages, 'old'], client, suites), /unexpected old/)
})
test('shared client dispatch and suite coverage cannot silently drift', () => {
  assert.throws(() => checkApps(server, pages, client.replace('"list"', '"old"'), suites), /missing list/)
  assert.throws(() => checkApps(server, pages, client.replace('.Discuss', '.Lists'), suites), /duplicate Lists/)
  assert.throws(() => checkApps(server, pages, client, suites.slice(1)), /missing lists/)
  checkApps(server, pages, client, suites.slice(1), ['list'])
})
test('a page takes its app from its folder, and may not name another', () => {
  checkEntry('school', "begin({ theme: 'pop', keys: { url: 'url' } })", {})
  checkEntry('school', "begin({ app: 'school', keys: {} })", {})
  assert.throws(() => checkEntry('school', "begin({ app: 'feasts', keys: {} })", {}), /names feasts, not school/)
  assert.throws(() => checkEntry('school', "start({ keys: {} })", {}), /expected begin/)
  assert.throws(() => checkEntry('school', "begin({ keys: {} })", { page: 'front.html' }), /needs page.html/)
})
