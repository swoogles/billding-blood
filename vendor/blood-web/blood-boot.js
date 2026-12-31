// blood-boot.js — discovers `[data-bw-island]` roots and hydrates zero-import WASM islands.
import { loadWasmInstance, mountIsland, hexToBytes, preloadFeatures } from "./blood-core.js";

// Compile-time feature flag rewritten by scripts/build-js.mjs (false in blood-boot-slots-pure.min.js,
// where `data-bw-boot="interact"` still wakes on first pointerenter/focusin/click without replaying it).
const BW_REPLAY = true;

const rtCache = new Map();
let nextId = 1;

function getRuntime(src, noStore) {
  let p = rtCache.get(src);
  if (!p) {
    p = loadWasmInstance(src, { noStore }).catch((err) => {
      if (rtCache.get(src) === p) rtCache.delete(src);
      throw err;
    });
    rtCache.set(src, p);
  }
  return p;
}

function getRegistry() {
  if (typeof window === "undefined") return [];
  return (window.__bwIslands = window.__bwIslands || []);
}

export async function bootIsland(root) {
  if (!root || root.getAttribute("data-bw-hydrated") === "1") return null;
  if (root.__bwBooting) return root.__bwBootP;
  const name = root.getAttribute("data-bw-island");
  const src = root.getAttribute("data-bw-src");
  if (!src) {
    console.error(`blood-boot: missing data-bw-src on island "${name}"`);
    return null;
  }
  root.__bwBooting = true;
  return (root.__bwBootP = (async () => {
    const props = hexToBytes(root.getAttribute("data-bw-props") || "");
    const feat = root.getAttribute("data-bw-feat") || "";
    try {
      const noStore = root.hasAttribute("data-bw-dev");
      let p = getRuntime(src, noStore);
      let [rt] = await Promise.all([p, preloadFeatures(feat)]);
      if (rt.retired) {
        if (rtCache.get(src) === p) rtCache.delete(src);
        p = getRuntime(src, noStore);
        rt = await p;
      }
      if (root.isConnected === false) return null;
      let handle;
      try {
        handle = mountIsland(root, rt, nextId++, name, props);
      } catch (err) {
        if (rt.retired && rtCache.get(src) === p) rtCache.delete(src);
        throw err;
      }
      getRegistry().push(handle);
      return handle;
    } catch (err) {
      console.error(`blood-boot: failed to hydrate "${name}"`, err);
      return null;
    } finally {
      root.__bwBooting = false;
      root.__bwBootP = null;
    }
  })());
}

function isInside(root, node) {
  if (!root || !node) return false;
  if (typeof root.contains === "function") return root.contains(node);
  for (let cur = node; cur; cur = cur.parentNode) {
    if (cur === root) return true;
  }
  return false;
}

function captureTarget(root, el) {
  if (!el || !isInside(root, el)) return null;
  const path = [];
  let cur = el;
  while (cur && cur !== root) {
    const par = cur.parentNode;
    const kids = par?.childNodes;
    if (!kids) return { el, path: null, tag: el.tagName || "" };
    let idx = -1;
    for (let i = 0; i < kids.length; i++) {
      if (kids[i] === cur) { idx = i; break; }
    }
    if (idx < 0) return { el, path: null, tag: el.tagName || "" };
    path.push(idx);
    cur = par;
  }
  path.reverse();
  return { el, path, tag: el.tagName || "" };
}

function resolveTarget(root, snap) {
  if (!snap) return null;
  if (snap.el && snap.el.isConnected !== false && isInside(root, snap.el)) return snap.el;
  if (!snap.path) return null;
  let cur = root;
  for (let i = 0; i < snap.path.length; i++) {
    cur = cur?.childNodes?.[snap.path[i]];
    if (!cur) return null;
  }
  if (snap.tag && cur.tagName !== snap.tag) return null;
  return cur;
}

function isNativeSubmit(form, submitter) {
  const fa = submitter?.getAttribute?.("formaction");
  if (fa != null && fa !== "") return true;
  const act = form.getAttribute?.("action");
  if (act != null && act !== "") return true;
  const method = submitter?.getAttribute?.("formmethod") || form.getAttribute?.("method") || "";
  return String(method).toLowerCase() === "dialog";
}

// 0 = ignore (let browser handle), 1 = capture, 2 = capture + preventDefault (action-less owned form submit).
function classifyClick(root, ev) {
  if (!ev || ev.__bwReplayed || ev.defaultPrevented) return 0;
  if (ev.button != null && ev.button !== 0) return 0;
  if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return 0;
  const t = ev.target;
  if (!t || !isInside(root, t)) return 0;
  let submitEl = null;
  for (let cur = t; cur; cur = cur.parentNode) {
    const tag = cur.tagName ? String(cur.tagName).toUpperCase() : "";
    if (tag === "A" && (cur.hasAttribute?.("href") || cur.getAttribute?.("href") != null)) return 0;
    if (!submitEl && (tag === "BUTTON" || tag === "INPUT")) {
      const type = String(cur.getAttribute?.("type") ?? "").toLowerCase();
      if ((tag === "BUTTON" && (type === "" || type === "submit")) ||
          (tag === "INPUT" && (type === "submit" || type === "image"))) {
        submitEl = cur;
      }
    }
    if (tag === "FORM" && submitEl && (!submitEl.form || submitEl.form === cur)) {
      // Progressive-enhancement and dialog forms submit natively once; do not replay.
      if (isNativeSubmit(cur, submitEl)) return 0;
      // Island-owned form without an action: suppress the premature GET reload until hydrated.
      return 2;
    }
    if (cur === root) break;
  }
  const own = submitEl?.form;
  if (own) {
    if (!isInside(root, own)) return 0;
    if (isNativeSubmit(own, submitEl)) return 0;
    return 2;
  }
  return 1;
}

function makeReplayEvent(type, init) {
  let ev;
  const cancelable = type === "click" || type === "submit";
  if (type === "click" && typeof MouseEvent === "function") {
    ev = new MouseEvent("click", {
      bubbles: true, cancelable: true,
      button: init.button, clientX: init.clientX, clientY: init.clientY,
    });
  } else if (type === "submit" && typeof SubmitEvent === "function") {
    try {
      ev = new SubmitEvent("submit", { bubbles: true, cancelable: true, submitter: init?.submitter || null });
    } catch {
      ev = new Event("submit", { bubbles: true, cancelable: true });
      if (init?.submitter) ev.submitter = init.submitter;
    }
  } else if (type === "focusin" && typeof FocusEvent === "function") {
    ev = new FocusEvent("focusin", { bubbles: true, cancelable: false });
  } else if (typeof Event === "function") {
    ev = new Event(type, { bubbles: true, cancelable });
    if (type === "click") {
      ev.button = init.button;
      ev.clientX = init.clientX;
      ev.clientY = init.clientY;
    } else if (type === "submit" && init?.submitter) {
      ev.submitter = init.submitter;
    }
  } else {
    ev = { type, bubbles: true, cancelable, ...init };
  }
  ev.__bwReplayed = true;
  return ev;
}

function actionlessForm(root, ev) {
  if (!ev || ev.__bwReplayed || ev.defaultPrevented) return null;
  const form = ev.target;
  if (!form || !isInside(root, form)) return null;
  const tag = form.tagName ? String(form.tagName).toUpperCase() : "";
  if (tag !== "FORM") return null;
  return isNativeSubmit(form, ev.submitter) ? null : form;
}

function scheduleBootReplay(root, mode, start) {
  const isInteract = mode === "interact";
  let started = false;
  let bootP = null;
  let io = null;
  let pendingClick = null;
  let pendingFocus = null;
  let pendingSubmit = null;
  const isHydrated = () => root.getAttribute?.("data-bw-hydrated") === "1";
  const cleanup = () => {
    if (io) { io.disconnect(); io = null; }
    root.removeEventListener?.("submit", onSubmit);
    if (isInteract) {
      root.removeEventListener("pointerenter", onPointer);
      root.removeEventListener("focusin", onFocus);
      root.removeEventListener("click", onClick);
    }
  };
  const clearPending = () => {
    pendingClick = null;
    pendingFocus = null;
    pendingSubmit = null;
  };
  const replay = (handle) => {
    const fc = pendingFocus;
    const ck = pendingClick;
    const sb = pendingSubmit;
    clearPending();
    cleanup();
    if (handle === null || handle === false) return;
    if (root.isConnected === false) return;
    if (handle && typeof handle.unmount === "function" && !isHydrated()) return;
    if (fc && typeof document !== "undefined") {
      const ft = resolveTarget(root, fc);
      const active = document.activeElement;
      if (ft && typeof ft.dispatchEvent === "function" &&
          (active === ft || (ft !== fc.el && active === fc.el))) {
        ft.dispatchEvent(makeReplayEvent("focusin"));
      }
    }
    if (ck) {
      const ct = resolveTarget(root, ck.snap);
      if (ct && typeof ct.dispatchEvent === "function") {
        ct.dispatchEvent(makeReplayEvent("click", ck.init));
      }
    }
    if (sb && isHydrated()) {
      const st = resolveTarget(root, sb.snap);
      if (st && typeof st.dispatchEvent === "function") {
        const submitter = sb.sub ? resolveTarget(root, sb.sub) : null;
        st.dispatchEvent(makeReplayEvent("submit", {
          submitter: submitter && submitter.form === st ? submitter : null,
        }));
      }
    }
  };
  const begin = () => {
    if (started) return bootP;
    started = true;
    if (io) { io.disconnect(); io = null; }
    if (isInteract) root.removeEventListener("pointerenter", onPointer);
    try {
      bootP = start(root);
    } catch (err) {
      clearPending();
      cleanup();
      if (isInteract) return null;
      throw err;
    }
    Promise.resolve(bootP).then(replay, () => {
      clearPending();
      cleanup();
    });
    return bootP;
  };
  const onSubmit = (ev) => {
    if (isHydrated()) return;
    const form = actionlessForm(root, ev);
    if (!form) return;
    ev.preventDefault?.();
    const snap = captureTarget(root, form);
    if (snap) {
      const sub = ev.submitter && isInside(root, ev.submitter) ? captureTarget(root, ev.submitter) : null;
      pendingSubmit = { snap, sub };
      if (pendingClick?.isSubmit) pendingClick = null;
    }
    begin();
  };
  const onPointer = () => begin();
  const onFocus = (ev) => {
    if (ev && !ev.__bwReplayed && !isHydrated()) {
      const snap = captureTarget(root, ev.target);
      if (snap) pendingFocus = snap;
    }
    if (!ev?.__bwReplayed) begin();
  };
  const onClick = (ev) => {
    if (ev && !isHydrated()) {
      const kind = classifyClick(root, ev);
      if (kind > 0) {
        if (kind === 2) ev.preventDefault?.();
        if (!(kind === 2 && pendingSubmit)) {
          const snap = captureTarget(root, ev.target);
          if (snap) {
            pendingClick = {
              snap,
              isSubmit: kind === 2,
              init: { button: ev.button || 0, clientX: ev.clientX || 0, clientY: ev.clientY || 0 },
            };
          }
        }
      }
    }
    if (!ev?.__bwReplayed) begin();
  };
  if (!isHydrated() && typeof root.addEventListener === "function") {
    root.addEventListener("submit", onSubmit);
  }
  if (mode === "idle") {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => begin());
    else setTimeout(() => begin(), 200);
    return null;
  }
  if (mode === "visible") {
    if (typeof IntersectionObserver === "function") {
      io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            begin();
            return;
          }
        }
      });
      io.observe(root);
      return null;
    }
    return begin();
  }
  if (isInteract) {
    root.addEventListener("pointerenter", onPointer, { once: true, passive: true });
    root.addEventListener("focusin", onFocus, { passive: true });
    // Non-passive so an action-less island-owned <form> submit can call preventDefault() until hydrated.
    root.addEventListener("click", onClick);
    return null;
  }
  return begin();
}

/// Schedules `start(root)` according to `data-bw-boot` (`eager`, `visible`, `idle`, `interact`, `manual`).
/// Returns a Promise for `eager` (or unsupported-API fallback) starts so `bootAll` can await them in parallel.
export function scheduleBoot(root, start = bootIsland) {
  const mode = (root.getAttribute("data-bw-boot") || "eager").toLowerCase();
  if (mode === "manual") return null;
  if (BW_REPLAY) return scheduleBootReplay(root, mode, start);
  if (mode === "idle") {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => start(root));
    else setTimeout(() => start(root), 200);
    return null;
  }
  if (mode === "visible") {
    if (typeof IntersectionObserver === "function") {
      const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            io.disconnect();
            start(root);
            return;
          }
        }
      });
      io.observe(root);
      return null;
    }
    return start(root);
  }
  if (mode === "interact") {
    const wake = () => {
      root.removeEventListener("pointerenter", wake);
      root.removeEventListener("focusin", wake);
      root.removeEventListener("click", wake);
      start(root);
    };
    const opt = { once: true, passive: true };
    root.addEventListener("pointerenter", wake, opt);
    root.addEventListener("focusin", wake, opt);
    root.addEventListener("click", wake, opt);
    return null;
  }
  return start(root);
}

export async function bootAll(doc = document, start = bootIsland) {
  const roots = doc.querySelectorAll("[data-bw-island]");
  const eager = [];
  for (const root of roots) {
    if (root.getAttribute("data-bw-hydrated") === "1" || root.__bwBooting || root.__bwScheduled) continue;
    root.__bwScheduled = true;
    const p = scheduleBoot(root, start);
    if (p) eager.push(p);
  }
  if (eager.length) await Promise.all(eager);
}

if (typeof window !== "undefined") {
  getRegistry();
  window.__bwBoot = bootIsland;
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => bootAll(), { once: true });
  } else {
    bootAll();
  }
}
