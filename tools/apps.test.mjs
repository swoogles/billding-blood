import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkApps } from './apps.mjs'

const server = ['list', 'distributeddiscussion', 'physics', 'traffic']
const pages = [...server, 'home']
const made = ['list', 'distributeddiscussion', 'traffic']
const suites = ['physics', 'home', 'highway']

test('pages of their own, blood-web pages, and the highway', () => {
  checkApps(server, pages, suites, made)
  assert.throws(() => checkApps(server, pages, suites.slice(0, -1), made), /missing highway/)
  assert.throws(() => checkApps(server, pages, suites.slice(1), made), /missing physics for physics/)
})
test('an app needs a unique registration and a page', () => {
  assert.throws(() => checkApps([...server, 'list'], pages, suites, made), /duplicate list/)
  assert.throws(() => checkApps(server, pages.slice(1), suites, made), /missing list/)
  assert.throws(() => checkApps(server, [...pages, 'old'], suites, made), /unexpected old/)
})
test('every app but Home and Physics has a blood-web page, and every such page an app', () => {
  assert.throws(() => checkApps(server, pages, suites, made.slice(1)), /no page for list/)
  assert.throws(() => checkApps(server, pages, suites, [...made, 'gone']), /no folder for gone/)
  assert.throws(() => checkApps(server, pages, suites, [...made, 'list']), /duplicate list/)
})
