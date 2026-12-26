// A classic worker's Wasm module: compile it once per URL, and give every caller a fresh instance and
// memory of it. A failed fetch or invalid module is forgotten, so the next attempt can try again.
(() => {
  const modules = new Map()

  function compiled(url) {
    let loading = modules.get(url)
    if (!loading) {
      loading = WebAssembly.compileStreaming(fetch(url)).catch(error => {
        if (modules.get(url) === loading) modules.delete(url)
        throw error
      })
      modules.set(url, loading)
    }
    return loading
  }

  globalThis.loadWasm = async (url, imports) => {
    const module = await compiled(url)
    return (await WebAssembly.instantiate(module, imports)).exports
  }
})()
