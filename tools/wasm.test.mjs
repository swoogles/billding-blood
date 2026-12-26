import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const loader = fs.readFileSync(new URL('../web/wasm.js', import.meta.url), 'utf8')
// (module (global (export "g") (mut i32) (i32.const 0)))
const bytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 6, 6, 1, 127, 1, 65, 0, 11, 7, 5, 1, 1, 103, 3, 0])
const compiled = await WebAssembly.compile(bytes)

function worker({
  fetch = async () => { throw Error('unexpected fetch') },
  compileStreaming = async response => WebAssembly.compile(await (await response).arrayBuffer()),
  instantiate = WebAssembly.instantiate.bind(WebAssembly),
} = {}) {
  const context = vm.createContext({
    fetch,
    WebAssembly: Object.assign(Object.create(WebAssembly), { compileStreaming, instantiate }),
  })
  vm.runInContext(loader, context)
  return context.loadWasm
}

test('a failed fetch rejects and the next attempt tries again', async () => {
  let fetches = 0
  const load = worker({
    fetch: async () => {
      fetches++
      if (fetches === 1) throw Error('offline')
      return new Response(bytes, { headers: { 'content-type': 'application/wasm' } })
    },
  })
  await assert.rejects(load('/x.wasm'), /offline/)
  const exports = await load('/x.wasm')
  assert.equal(exports.g.value, 0)
  assert.equal(fetches, 2)
})

test('an invalid module rejects and the next attempt tries again', async () => {
  let compiles = 0
  const load = worker({
    fetch: async () => ({}),
    compileStreaming: async response => {
      await response
      compiles++
      if (compiles === 1) throw Error('invalid module')
      return compiled
    },
  })
  await assert.rejects(load('/x.wasm'), /invalid module/)
  const exports = await load('/x.wasm')
  assert.equal(exports.g.value, 0)
  assert.equal(compiles, 2)
})

test('a cached module is fetched and compiled once, with a fresh instance each time', async () => {
  let fetches = 0, compiles = 0
  const load = worker({
    fetch: async () => { fetches++; return new Response(bytes) },
    compileStreaming: async response => {
      await response
      compiles++
      return compiled
    },
  })
  const first = await load('/x.wasm')
  const second = await load('/x.wasm')
  assert.equal(fetches, 1)
  assert.equal(compiles, 1)
  assert.notEqual(first, second)
  assert.notEqual(first.g, second.g)
  first.g.value = 7
  assert.equal(second.g.value, 0)
  assert.equal(first.g.value, 7)
})

test('concurrent startups share a load and still get their own instances', async () => {
  let fetches = 0, compiles = 0
  let release
  const gate = new Promise(done => { release = done })
  const load = worker({
    fetch: async () => { fetches++; await gate; return new Response(bytes) },
    compileStreaming: async response => { compiles++; return WebAssembly.compile(await (await response).arrayBuffer()) },
  })
  const starts = [load('/x.wasm'), load('/x.wasm')]
  release()
  const [first, second] = await Promise.all(starts)
  assert.equal(fetches, 1)
  assert.equal(compiles, 1)
  assert.notEqual(first.g, second.g)
})

test('a failed start keeps the compiled module for the next start', async () => {
  let fetches = 0, compiles = 0, starts = 0
  const load = worker({
    fetch: async () => { fetches++; return new Response(bytes) },
    compileStreaming: async response => {
      await response
      compiles++
      return compiled
    },
    instantiate: async (module, imports) => {
      starts++
      if (starts === 1) throw Error('bad imports')
      return WebAssembly.instantiate(module, imports)
    },
  })
  await assert.rejects(load('/x.wasm'), /bad imports/)
  const exports = await load('/x.wasm')
  assert.equal(exports.g.value, 0)
  assert.equal(fetches, 1)
  assert.equal(compiles, 1)
  assert.equal(starts, 2)
})

test('physics and traffic keep the shared loader in their offline files', () => {
  const physics = JSON.parse(fs.readFileSync(new URL('../web/apps/physics/app.json', import.meta.url), 'utf8'))
  const traffic = JSON.parse(fs.readFileSync(new URL('../web/apps/traffic/app.json', import.meta.url), 'utf8'))
  assert.ok(physics.files.includes('wasm.js'))
  // With no `files`, tools/site.mjs includes every shared file.
  assert.equal(traffic.files, undefined)
})
