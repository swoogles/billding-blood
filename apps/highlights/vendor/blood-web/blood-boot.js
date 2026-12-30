// blood-boot.js — discovers `[data-bw-island]` roots and hydrates zero-import WASM islands.
import { loadWasmInstance, mountIsland, hexToBytes, preloadFeatures } from "./blood-core.js";

const registry = (window.__bwIslands = window.__bwIslands || []);
const rtCache = new Map();
let nextId = 1;

async function bootAll() {
  const roots = document.querySelectorAll("[data-bw-island]");
  for (const root of roots) {
    if (root.getAttribute("data-bw-hydrated") === "1") continue;
    const name = root.getAttribute("data-bw-island");
    const src = root.getAttribute("data-bw-src");
    if (!src) {
      console.error(`blood-boot: missing data-bw-src on island "${name}"`);
      continue;
    }
    const props = hexToBytes(root.getAttribute("data-bw-props") || "");
    const feat = root.getAttribute("data-bw-feat") || "";
    try {
      let p = rtCache.get(src);
      if (!p) {
        p = loadWasmInstance(src, { noStore: root.hasAttribute("data-bw-dev") });
        rtCache.set(src, p);
      }
      const [rt] = await Promise.all([p, preloadFeatures(feat)]);
      const handle = mountIsland(root, rt, nextId++, name, props);
      registry.push(handle);
    } catch (err) {
      console.error(`blood-boot: failed to hydrate "${name}"`, err);
    }
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootAll, { once: true });
} else {
  bootAll();
}
