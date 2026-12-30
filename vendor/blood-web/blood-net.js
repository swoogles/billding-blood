// blood-net.js — fetch, SSE (EventSource), timers, and client-side routing for blood-web v4.
const te = new TextEncoder();

export function createNet(host, emitTrace) {
  const fetches = new Map(); // `${kind}:${key}` -> Set<AbortController>
  const streams = new Map(); // key -> EventSource
  const timers = new Map();  // key -> timeoutId
  let routeOn = false;
  let shortcuts = [];
  let shortcutGen = 0;
  let keyDownOn = false;
  let keyUpOn = false;

  function isEditableTarget(t) {
    if (!t || t.nodeType !== 1) return false;
    const tag = t.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    return !!t.isContentEditable;
  }

  function matchShortcuts(e, isUp) {
    if (!shortcuts.length || !host.isCurrentGen(shortcutGen)) return;
    if (e.isComposing || e.keyCode === 229) return;
    const rawKey = typeof e.key === "string" ? e.key : "";
    const ek = rawKey.length === 1 ? rawKey.toLowerCase() : rawKey;
    const editable = isEditableTarget(e.target);
    for (const s of shortcuts) {
      const f = s.flags;
      if (!!(f & 128) !== isUp) continue;
      if (e.repeat && !(f & 64)) continue;
      if ((f & 32) && editable) continue;
      if (!!e.shiftKey !== !!(f & 1)) continue;
      if (!!e.ctrlKey !== !!(f & 2)) continue;
      if (!!e.altKey !== !!(f & 4)) continue;
      if (!!e.metaKey !== !!(f & 8)) continue;
      const sk = s.key.length === 1 ? s.key.toLowerCase() : s.key;
      if (ek !== sk) continue;
      if (f & 16) e.preventDefault?.();
      host.sendShortcut(s.id, e);
      return;
    }
  }

  const onKeyDown = (e) => matchShortcuts(e, false);
  const onKeyUp = (e) => matchShortcuts(e, true);

  function setShortcuts(list, gen) {
    shortcuts = Array.isArray(list) ? list : [];
    shortcutGen = gen;
    const wantDown = shortcuts.some((s) => !(s.flags & 128));
    const wantUp = shortcuts.some((s) => !!(s.flags & 128));
    if (typeof window === "undefined") return;
    if (wantDown !== keyDownOn) {
      keyDownOn = wantDown;
      if (wantDown) window.addEventListener("keydown", onKeyDown);
      else window.removeEventListener("keydown", onKeyDown);
    }
    if (wantUp !== keyUpOn) {
      keyUpOn = wantUp;
      if (wantUp) window.addEventListener("keyup", onKeyUp);
      else window.removeEventListener("keyup", onKeyUp);
    }
  }

  // billding-blood patch: a route is the path and its query, and the first is the address the page opened on.
  const here = () => location.pathname + location.search;

  function onPopState() {
    if (!routeOn) return;
    host.sendRoute(here());
  }

  function onDocClick(e) {
    if (!routeOn || e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target?.closest?.("a[href]");
    if (!a || !host.root.contains(a)) return;
    if (a.hasAttribute("data-native") || a.hasAttribute("download") || a.target) return;
    const href = a.getAttribute("href") || "";
    if (!href.startsWith("/") || href.startsWith("//")) return;
    const url = new URL(href, location.origin);
    if (url.origin !== location.origin) return;
    if (url.searchParams.get("nojs") === "1") return;
    e.preventDefault();
    const to = url.pathname + url.search;
    if (to !== here()) {
      history.pushState(null, "", to);
      host.sendRoute(to);
    }
  }

  function setRouteSub(on) {
    if (on === routeOn) return;
    routeOn = on;
    if (on) {
      window.addEventListener("popstate", onPopState);
      document.addEventListener("click", onDocClick);
      queueMicrotask(() => { if (routeOn) host.sendRoute(here()); });
    } else {
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("click", onDocClick);
    }
  }

  async function runFetch(kind, key, method, url, contentType, bodyBytes, extraHeaders, gen) {
    const mapKey = `${kind}:${key}`;
    // Reads (v.load and GET/HEAD) are latest-wins; concurrent mutations (POST/PATCH/DELETE)
    // must not cancel an earlier in-flight write sharing the same handler key.
    const isRead = kind === 1 || method === "GET" || method === "HEAD";
    let set = fetches.get(mapKey);
    if (isRead && set) {
      for (const prev of set) prev.abort();
      set.clear();
    }
    if (!set) { set = new Set(); fetches.set(mapKey, set); }
    const ac = new AbortController();
    set.add(ac);
    const release = () => {
      set.delete(ac);
      if (set.size === 0 && fetches.get(mapKey) === set) fetches.delete(mapKey);
    };
    const t0 = performance.now();
    const headers = {};
    if (contentType) headers["Content-Type"] = contentType;
    if (Array.isArray(extraHeaders)) {
      for (const [k, v] of extraHeaders) headers[k] = v;
    }
    const init = { method, headers, signal: ac.signal, cache: "no-store" };
    if (bodyBytes && bodyBytes.byteLength > 0 && method !== "GET" && method !== "HEAD") {
      init.body = bodyBytes;
    }
    try {
      const resp = await fetch(url, init);
      const buf = new Uint8Array(await resp.arrayBuffer());
      const ms = Math.round(performance.now() - t0);
      release();
      if (!host.isCurrentGen(gen)) return;
      emitTrace("http", () => ({
        method, url, status: resp.status, bytes: buf.byteLength, ms,
        kind: kind === 1 ? "v.load" : "c.fetch",
        preview: new TextDecoder().decode(buf.subarray(0, 180)),
      }));
      if (kind === 1) host.sendLoad(key, 1, resp.status, buf);
      else host.sendFetch(key, 1, resp.status, buf);
    } catch (err) {
      release();
      if (!host.isCurrentGen(gen)) return;
      const aborted = err?.name === "AbortError";
      if (aborted) return;
      const ms = Math.round(performance.now() - t0);
      emitTrace("http", { method, url, status: 0, bytes: 0, ms, kind: "error", preview: String(err) });
      if (kind === 1) host.sendLoad(key, 0, 0, new Uint8Array(0));
      else host.sendFetch(key, 0, 0, new Uint8Array(0));
    }
  }

  function abortFetch(key) {
    for (const prefix of ["0:", "1:"]) {
      const set = fetches.get(prefix + key);
      if (set) {
        for (const ac of set) ac.abort();
        fetches.delete(prefix + key);
      }
    }
  }

  function openSse(key, url, events, gen) {
    closeSse(key);
    const es = new EventSource(url);
    let retries = 0;
    const onOpen = () => {
      if (!host.isCurrentGen(gen)) return;
      retries = 0;
      emitTrace("sse", { name: "open", url, data: "connected" });
      host.sendSse(key, 0, "", "", "");
    };
    const onMsg = (name) => (ev) => {
      if (!host.isCurrentGen(gen)) return;
      const id = ev.lastEventId || "";
      const data = typeof ev.data === "string" ? ev.data : "";
      emitTrace("sse", () => ({ name, id, data: data.slice(0, 200) }));
      host.sendSse(key, 1, id, name, data);
    };
    es.addEventListener("open", onOpen);
    const names = Array.isArray(events) && events.length > 0 ? events : ["message"];
    for (const name of new Set(names)) {
      es.addEventListener(name, onMsg(name));
    }
    es.addEventListener("error", () => {
      if (!host.isCurrentGen(gen)) return;
      retries += 1;
      host.sendSse(key, 2, "", "", "", retries);
    });
    streams.set(key, es);
  }

  function closeSse(key) {
    const es = streams.get(key);
    if (es) { es.close(); streams.delete(key); }
  }

  function setTimer(key, ms, gen) {
    cancelTimer(key);
    const id = setTimeout(() => {
      timers.delete(key);
      if (host.isCurrentGen(gen)) host.sendTimer(key);
    }, ms);
    timers.set(key, id);
  }

  function cancelTimer(key) {
    const id = timers.get(key);
    if (id !== undefined) { clearTimeout(id); timers.delete(key); }
  }

  function navigate(url, replace) {
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
    host.sendRoute(here());
  }

  function stopAll() {
    for (const set of fetches.values()) {
      for (const ac of set) ac.abort();
    }
    fetches.clear();
    for (const es of streams.values()) es.close();
    streams.clear();
    for (const id of timers.values()) clearTimeout(id);
    timers.clear();
    setRouteSub(false);
    setShortcuts([], 0);
  }

  return { runFetch, abortFetch, openSse, closeSse, setTimer, cancelTimer, navigate, setRouteSub, setShortcuts, stopAll, te };
}