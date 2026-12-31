import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkApps } from './apps.mjs'

const server = ['list', 'distributeddiscussion', 'physics', 'traffic']
const pages = [...server, 'home']
const blood_web = ['list', 'distributeddiscussion', 'traffic'] // every blood-web page folder, whether or not ported
const ported = ['list', 'distributeddiscussion', 'traffic'] // the ones whose page is built now
const suites = ['physics', 'home', 'highway']

test('pages of their own, blood-web pages, and the highway', () => {
  checkApps(server, pages, suites, ported, blood_web)
  assert.throws(() => checkApps(server, pages, suites.slice(0, -1), ported, blood_web), /missing highway/)
  assert.throws(() => checkApps(server, pages, suites.slice(1), ported, blood_web), /missing physics for physics/)
})
test('an app needs a unique registration and a page', () => {
  assert.throws(() => checkApps([...server, 'list'], pages, suites, ported, blood_web), /duplicate list/)
  assert.throws(() => checkApps(server, pages.slice(1), suites, ported, blood_web), /missing list/)
  assert.throws(() => checkApps(server, [...pages, 'old'], suites, ported, blood_web), /unexpected old/)
})
test('every app but Home and Physics has a blood-web page, and every ported page an app', () => {
  assert.throws(() => checkApps(server, pages, suites, ported, blood_web.slice(1)), /no page for list/)
  assert.throws(() => checkApps(server, pages, suites, [...ported, 'gone'], blood_web), /no folder for gone/)
  assert.throws(() => checkApps(server, pages, suites, [...ported, 'list'], blood_web), /duplicate list/)
})
