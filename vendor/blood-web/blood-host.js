// blood-host.js — opt-in lazy browser hooks chunk for blood-web v4 (OP_CMD_HOST = 47, IN_HOST = 11).
// Loaded only when an island declares a host subscription, emits a host command, or sets data-bw-feat="host".
const td = new TextDecoder("utf-8", { ignoreBOM: true });
const te = new TextEncoder();
const EMPTY = new Uint8Array(0);
const ALIGN = ["start", "center", "end", "nearest"];
const SAFE_ATTR_RE = /^[A-Za-z0-9._-]+$/;
const SAFE_COLON_ATTR_RE = /^(?:data-|xml:|xlink:)[A-Za-z0-9._:-]+$/i;
const URL_ATTRS = new Set(["href", "src", "action", "formaction", "poster", "cite", "data", "xlink:href"]);
const CTRL_RE = /[\x00-\x1f\x7f]/;
const BIDI_RE = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const MIME_RE = /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+(?:\s*;[\x20-\x7e]*)?$/;
const SANDBOX_FLAGS = [
  [1, "allow-scripts"],
  [2, "allow-forms"],
  [4, "allow-popups"],
  [8, "allow-modals"],
];
const SCHEME_RE = /^([^/?#]*):/;
const MAX_MEASURED = 4096;
const MAX_INTL_CACHE = 64;
const MAX_INTL_BATCH = 1024;
const DATE_STYLES = ["", "short", "medium", "long", "full"];
const REL_UNITS = ["second", "minute", "hour", "day", "week", "month", "quarter", "year"];
const DISP_KINDS = ["region", "language", "currency"];
const intlCache = new Map();

function getIntl(key, make) {
  let fmt = intlCache.get(key);
  if (fmt) return fmt;
  fmt = make();
  if (intlCache.size >= MAX_INTL_CACHE) intlCache.delete(intlCache.keys().next().value);
  intlCache.set(key, fmt);
  return fmt;
}

function formatIntlItem(r, hasIntl, defLocale, defTz) {
  const tag = r.u8();
  if (tag === 0) {
    const ms = Number(r.i64()), loc = r.str(), tz = r.str(), ds = r.u8(), ts = r.u8(), h12 = r.u8();
    if (!hasIntl || !Number.isFinite(ms) || ds > 4 || ts > 4 || h12 > 2) return "";
    const opts = {};
    if (ds) opts.dateStyle = DATE_STYLES[ds];
    if (ts) opts.timeStyle = DATE_STYLES[ts];
    if (tz) opts.timeZone = tz;
    if (h12 === 1) opts.hour12 = false;
    else if (h12 === 2) opts.hour12 = true;
    try {
      return getIntl(JSON.stringify([0, loc || defLocale, tz || defTz, opts]), () => new Intl.DateTimeFormat(loc || undefined, opts)).format(ms);
    } catch { return ""; }
  }
  if (tag === 1) {
    const val = r.f64(), loc = r.str(), st = r.u8(), cur = r.str(), rMin = r.u8(), rMax = r.u8(), grp = r.u8() === 1;
    if (!hasIntl || !Number.isFinite(val) || st > 3) return "";
    const opts = {};
    const min = rMin === 255 ? -1 : Math.min(rMin, 20);
    if (min >= 0) opts.minimumFractionDigits = min;
    if (rMax !== 255) opts.maximumFractionDigits = Math.max(min, Math.min(rMax, 20));
    if (!grp) opts.useGrouping = false;
    if (st === 0) opts.style = "decimal";
    else if (st === 1) opts.style = "percent";
    else if (st === 2) { opts.style = "currency"; opts.currency = cur; }
    else { opts.notation = "compact"; opts.compactDisplay = "short"; }
    try {
      return getIntl(JSON.stringify([1, loc || defLocale, opts]), () => new Intl.NumberFormat(loc || undefined, opts)).format(val);
    } catch { return ""; }
  }
  if (tag === 2) {
    const val = r.f64(), unit = r.u8(), loc = r.str(), short = r.u8() === 1, autoNum = r.u8() === 1;
    const u = REL_UNITS[unit];
    if (!hasIntl || !u || !Number.isFinite(val)) return "";
    const opts = { style: short ? "short" : "long", numeric: autoNum ? "auto" : "always" };
    try {
      return getIntl(JSON.stringify([2, loc || defLocale, opts]), () => new Intl.RelativeTimeFormat(loc || undefined, opts)).format(val, u);
    } catch { return ""; }
  }
  if (tag === 3) {
    const code = r.str(), kind = r.u8(), loc = r.str();
    const type = DISP_KINDS[kind];
    if (!hasIntl || !type) return "";
    const opts = { type };
    try {
      return getIntl(JSON.stringify([3, loc || defLocale, opts]), () => new Intl.DisplayNames(loc || undefined, opts)).of(code) ?? "";
    } catch { return ""; }
  }
  return null;
}
const MAX_IDB_NAME = 128;
const MAX_IDB_KEY = 1024;
const MAX_IDB_VAL = 16_777_216;
const MAX_IDB_BATCH = 1024;
const MAX_IDB_KEYS = 4096;
const IDB_OPEN_TIMEOUT_MS = 10_000;
const IDB_OK = new Uint8Array([2]);
const IDB_NONE = new Uint8Array([0]);
const IDB_INVALID = new Uint8Array([8]);
const idbCaches = new WeakMap();

function getIdbFactory() {
  try {
    const f = typeof globalThis !== "undefined" ? globalThis.indexedDB : null;
    return f && typeof f.open === "function" ? f : null;
  } catch { return null; }
}

function getIdbCache(idb) {
  let c = idbCaches.get(idb);
  if (!c) { c = new Map(); idbCaches.set(idb, c); }
  return c;
}

function encodeIdbErr(err, aborted = false) {
  if (err?._bwUnavail) return new Uint8Array([4]);
  if (err?._bwBlocked) return new Uint8Array([6]);
  const name = typeof err?.name === "string" ? err.name : "";
  if (name === "SecurityError") return new Uint8Array([4]);
  if (name === "QuotaExceededError") return new Uint8Array([5]);
  if (name === "AbortError") return new Uint8Array([7]);
  if (name === "DataError") return IDB_INVALID;
  if (aborted && !err) return new Uint8Array([7]);
  const raw = (typeof err?.message === "string" && err.message) || name || "indexedDB error";
  const msg = truncUtf8(raw, 512);
  return new W(5 + msg.length * 3).u8(9).str(msg).done();
}

function openIdb(idb, name, store) {
  const cache = getIdbCache(idb);
  const hit = cache.get(name);
  if (hit) return hit;
  let p, syncFailed = false;
  const evict = () => { if (cache.get(name) === p) cache.delete(name); };
  p = new Promise((resolve, reject) => {
    let settled = false;
    let req;
    try {
      req = idb.open(name, 1);
    } catch (err) {
      settled = true;
      syncFailed = true;
      reject(err);
      return;
    }
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      evict();
      reject({ _bwBlocked: true });
    }, IDB_OPEN_TIMEOUT_MS);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
    };
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      evict();
      reject({ _bwBlocked: true });
    };
    req.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      evict();
      reject(req.error || new Error("open failed"));
    };
    req.onsuccess = () => {
      const db = req.result;
      if (settled) { try { db?.close?.(); } catch {} return; }
      settled = true;
      clearTimeout(timer);
      db.onversionchange = () => {
        try { db.close(); } catch {}
        evict();
      };
      db.onclose = evict;
      resolve(db);
    };
  });
  if (!syncFailed) cache.set(name, p);
  return p;
}

function idbTakeBytes(r) {
  if (r.p + 4 > r.b.byteLength) return null;
  const n = r.u32();
  if (n > r.b.byteLength - r.p) return null;
  const s = r.b.subarray(r.p, r.p + n);
  r.p += n;
  return s;
}

function idbTakeStr(r, min, max) {
  const b = idbTakeBytes(r);
  if (!b || b.byteLength < min || b.byteLength > max) return null;
  return td.decode(b);
}

// Synchronously parses and copies all value bytes out of the caller/Wasm buffer before any await.
function parseIdbCmd(r) {
  if (r.p >= r.b.byteLength) return null;
  const op = r.u8();
  if (op === 255) return null;
  const db = idbTakeStr(r, 1, MAX_IDB_NAME);
  const store = db !== null ? idbTakeStr(r, 1, MAX_IDB_NAME) : null;
  if (db === null || store === null) return null;
  let cmd = null;
  if (op === 0) { // GET
    const key = idbTakeStr(r, 1, MAX_IDB_KEY);
    if (key === null || r.p + 4 > r.b.byteLength) return null;
    const maxBytes = Math.min(r.u32(), MAX_IDB_VAL);
    cmd = { op, db, store, key, maxBytes };
  } else if (op === 1) { // PUT
    const key = idbTakeStr(r, 1, MAX_IDB_KEY);
    const val = key !== null ? idbTakeBytes(r) : null;
    if (!val || val.byteLength > MAX_IDB_VAL) return null;
    cmd = { op, db, store, key, val: val.slice() };
  } else if (op === 2) { // DELETE
    const key = idbTakeStr(r, 1, MAX_IDB_KEY);
    if (key === null) return null;
    cmd = { op, db, store, key };
  } else if (op === 3) { // BATCH
    if (r.p + 4 > r.b.byteLength) return null;
    const count = r.u32();
    if (count > MAX_IDB_BATCH) return null;
    const ops = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      if (r.p >= r.b.byteLength) return null;
      const kind = r.u8();
      const key = idbTakeStr(r, 1, MAX_IDB_KEY);
      if (key === null) return null;
      if (kind === 0) {
        const val = idbTakeBytes(r);
        if (!val || val.byteLength > MAX_IDB_VAL - total) return null;
        total += val.byteLength;
        ops.push([0, key, val.slice()]);
      } else if (kind === 1) {
        ops.push([1, key]);
      } else return null;
    }
    cmd = { op, db, store, ops };
  } else if (op === 4) { // KEYS
    const prefix = idbTakeStr(r, 0, MAX_IDB_KEY);
    if (prefix === null || r.p + 4 > r.b.byteLength) return null;
    const limit = Math.min(r.u32(), MAX_IDB_KEYS);
    cmd = { op, db, store, prefix, limit };
  } else if (op === 5) { // CLEAR
    cmd = { op, db, store };
  } else return null;
  return r.p === r.b.byteLength ? cmd : null;
}

function execIdb(cmd, send, retried = false) {
  const idb = getIdbFactory();
  if (!idb) { send(new Uint8Array([4])); return; }
  const entry = openIdb(idb, cmd.db, cmd.store);
  entry.then((db) => {
    if (!db.objectStoreNames.contains(cmd.store)) {
      send(encodeIdbErr({ name: "NotFoundError", message: "object store not found" }));
      return;
    }
    if (cmd.op === 4 && cmd.limit === 0) {
      send(new Uint8Array([3, 0, 0, 0, 0]));
      return;
    }
    const mode = cmd.op === 0 || cmd.op === 4 ? "readonly" : "readwrite";
    let tx, os;
    try {
      tx = db.transaction(cmd.store, mode);
      os = tx.objectStore(cmd.store);
    } catch (err) {
      if (err?.name === "InvalidStateError") {
        const cache = getIdbCache(idb);
        if (cache.get(cmd.db) === entry) cache.delete(cmd.db);
        if (!retried) { execIdb(cmd, send, true); return; }
      }
      send(encodeIdbErr(err));
      return;
    }
    let done = false, firstErr = null;
    const finish = (pl) => { if (done) return; done = true; send(pl); };
    tx.onerror = (e) => { if (!firstErr) firstErr = e?.target?.error || tx.error; };
    tx.onabort = () => finish(encodeIdbErr(firstErr || tx.error, true));
    try {
      if (cmd.op === 0) {
        const req = os.get(cmd.key);
        req.onerror = () => { if (!firstErr) firstErr = req.error; finish(encodeIdbErr(req.error)); };
        req.onsuccess = () => {
          const v = req.result;
          if (v === undefined) { finish(IDB_NONE); return; }
          let u8;
          if (v instanceof Uint8Array) u8 = v;
          else if (v instanceof ArrayBuffer) u8 = new Uint8Array(v);
          else if (ArrayBuffer.isView(v)) u8 = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
          else { finish(encodeIdbErr({ message: "unexpected value type" })); return; }
          if (u8.byteLength > cmd.maxBytes) { finish(IDB_INVALID); return; }
          finish(new W(5 + u8.byteLength).u8(1).bytes(u8).done());
        };
      } else if (cmd.op === 4) {
        const out = [];
        const hasRange = typeof IDBKeyRange !== "undefined" && typeof IDBKeyRange.lowerBound === "function";
        const range = hasRange ? IDBKeyRange.lowerBound(cmd.prefix) : undefined;
        const req = typeof os.openKeyCursor === "function" ? os.openKeyCursor(range) : os.openCursor(range);
        const replyKeys = () => {
          let est = 5;
          for (const k of out) est += 4 + k.length * 3;
          const w = new W(est).u8(3).u32(out.length);
          for (const k of out) w.str(k);
          finish(w.done());
        };
        req.onerror = () => { if (!firstErr) firstErr = req.error; finish(encodeIdbErr(req.error)); };
        req.onsuccess = () => {
          const cur = req.result;
          if (!cur) { replyKeys(); return; }
          const k = cur.key;
          if (typeof k !== "string") {
            if (hasRange) { replyKeys(); return; }
            cur.continue();
            return;
          }
          if (k.startsWith(cmd.prefix)) {
            out.push(k);
            if (out.length >= cmd.limit) { replyKeys(); return; }
          } else if (hasRange || k > cmd.prefix) {
            replyKeys();
            return;
          }
          cur.continue();
        };
      } else {
        tx.oncomplete = () => finish(IDB_OK);
        if (cmd.op === 1) os.put(cmd.val, cmd.key);
        else if (cmd.op === 2) os.delete(cmd.key);
        else if (cmd.op === 3) {
          for (const it of cmd.ops) {
            if (it[0] === 0) os.put(it[2], it[1]);
            else os.delete(it[1]);
          }
        } else os.clear();
      }
    } catch (err) {
      if (!firstErr) firstErr = err;
      try { tx.abort(); } catch {}
      finish(encodeIdbErr(err));
    }
  }, (err) => send(encodeIdbErr(err)));
}
const WIDGET_SEL = '[role="slider"],[role="spinbutton"],[role="radio"],[role="listbox"],[role="combobox"],[role="menu"],[role="menubar"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="tree"],[role="treeitem"],[role="treegrid"],[role="grid"],[role="gridcell"],[role="img"],[role="application"],[role="scrollbar"],[role="separator"][tabindex],video[controls],audio[controls],svg[role="button"],canvas[role="button"],svg [role="button"],[data-bw-keys]';
const buses = new WeakMap();
let activeRafTs = null;

function isSafeAttrName(name) {
  if (typeof name !== "string" || !name) return false;
  const lo = name.toLowerCase();
  if (lo.startsWith("on") || lo === "srcdoc" || lo === "sandbox") return false;
  return SAFE_ATTR_RE.test(name) || SAFE_COLON_ATTR_RE.test(name);
}

function isUrlAttr(name) {
  return URL_ATTRS.has(name.toLowerCase());
}

// Mirrors pkg/web/safe.blood is_safe_url.
function isSafeUrl(raw) {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s) return true;
  const c0 = s[0];
  if (c0 === "/" || c0 === "#" || c0 === "?" || c0 === ".") return true;
  let sc = "";
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code <= 32 || code === 127) continue;
    const ch = s[i];
    if (ch === "/" || ch === "?" || ch === "#") return true;
    if (ch === ":") return sc === "https" || sc === "http" || sc === "mailto" || sc === "tel";
    sc += ch.toLowerCase();
  }
  return true;
}

// Mirrors pkg/web/safe.blood is_safe_load_url.
function isSafeLoadUrl(raw) {
  if (typeof raw !== "string" || CTRL_RE.test(raw)) return false;
  const s = raw.trim();
  if (!s || s[0] === "\\") return false;
  if (s[0] === "/") return s.length < 2 || (s[1] !== "/" && s[1] !== "\\");
  if (s[0] === "#" || s[0] === "?" || s[0] === ".") return true;
  const m = SCHEME_RE.exec(s);
  if (!m) return true;
  const sc = m[1].toLowerCase();
  return sc === "https" || sc === "http";
}

// Mirrors pkg/web/socket.blood is_safe_ws_url and resolves same-origin /path against location.href.
function resolveWsUrl(raw) {
  if (typeof raw !== "string" || CTRL_RE.test(raw)) return null;
  const s = raw.trim();
  if (!s) return null;
  if (s[0] === "/") {
    if (s.length >= 2 && (s[1] === "/" || s[1] === "\\")) return null;
    const base = typeof location !== "undefined" && location?.href
      ? location.href
      : (typeof window !== "undefined" ? window.location?.href : "");
    if (!base) return null;
    try {
      const u = new URL(s, base);
      if (u.protocol === "https:") u.protocol = "wss:";
      else if (u.protocol === "http:") u.protocol = "ws:";
      else return null;
      return u.href;
    } catch { return null; }
  }
  if (!/^wss?:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    return (u.protocol === "ws:" || u.protocol === "wss:") && u.host ? u.href : null;
  } catch { return null; }
}

function truncUtf8(s, max) {
  const eb = te.encode(s);
  if (eb.byteLength <= max) return s;
  let end = max;
  while (end > 0 && (eb[end] & 0xc0) === 0x80) end--;
  return td.decode(eb.subarray(0, end));
}
function getBus() {
  const k = typeof document !== "undefined" ? document : globalThis;
  let b = buses.get(k);
  if (!b) { b = { listeners: new Set(), sticky: new Map() }; buses.set(k, b); }
  return b;
}

function callBus(fn, topic, data) {
  try { fn(topic, data); } catch (err) { console.error("blood-host: broadcast listener failed", err); }
}

function emitBus(bus, topic, data) {
  for (const fn of [...bus.listeners]) callBus(fn, topic, data);
}

function getRaf() {
  if (typeof requestAnimationFrame === "function") return requestAnimationFrame;
  return typeof window !== "undefined" && typeof window.requestAnimationFrame === "function" ? window.requestAnimationFrame : null;
}

function getCaf() {
  if (typeof cancelAnimationFrame === "function") return cancelAnimationFrame;
  return typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function" ? window.cancelAnimationFrame : null;
}

function num(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function applyStyle(el, prop, val) {
  const st = el?.style;
  if (!st || !prop) return;
  if (val === "") st.removeProperty?.(prop);
  else st.setProperty?.(prop, val);
}

function applyAttr(el, name, set, val) {
  if (!el || typeof name !== "string") return;
  const lo = name.toLowerCase();
  if (lo === "sandbox" || lo === "srcdoc") return;
  try {
    if (set) el.setAttribute?.(name, val);
    else el.removeAttribute?.(name);
  } catch {}
}

function sanitizeFilename(raw) {
  if (typeof raw !== "string") return "download";
  const parts = raw.replace(/[\x00-\x1f\x7f]/g, "").replace(BIDI_RE, "").split(/[\\/]+/);
  const base = (parts[parts.length - 1] || "").replace(/^[.\s]+|[.\s]+$/g, "");
  return base || "download";
}

function sanitizeMime(raw) {
  if (typeof raw !== "string" || CTRL_RE.test(raw)) return "application/octet-stream";
  const s = raw.trim();
  return MIME_RE.test(s) ? s : "application/octet-stream";
}

function sandboxTokens(flags) {
  const out = [];
  for (const [bit, tok] of SANDBOX_FLAGS) {
    if (flags & bit) out.push(tok);
  }
  return out.join(" ");
}

function toU64(n) {
  return BigInt(typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0);
}

function toI64(n) {
  return BigInt.asIntN(64, BigInt(typeof n === "number" && Number.isFinite(n) ? Math.trunc(n) : 0));
}

class R {
  constructor(u8) {
    this.b = u8;
    this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    this.p = 0;
  }
  u8() { return this.b[this.p++]; }
  u16() { const v = this.dv.getUint16(this.p, true); this.p += 2; return v; }
  u32() { const v = this.dv.getUint32(this.p, true); this.p += 4; return v; }
  i32() { const v = this.dv.getInt32(this.p, true); this.p += 4; return v; }
  u64() { const v = this.dv.getBigUint64(this.p, true); this.p += 8; return v; }
  i64() { const v = this.dv.getBigInt64(this.p, true); this.p += 8; return v; }
  f32() { const v = this.dv.getFloat32(this.p, true); this.p += 4; return v; }
  f64() { const v = this.dv.getFloat64(this.p, true); this.p += 8; return v; }
  bytes() { const n = this.u32(); const s = this.b.subarray(this.p, this.p + n); this.p += n; return s; }
  str() { return td.decode(this.bytes()); }
}

class W {
  constructor(cap = 32) {
    this.b = new Uint8Array(cap);
    this.dv = new DataView(this.b.buffer);
    this.p = 0;
  }
  grow(n) {
    if (this.p + n <= this.b.length) return;
    let c = this.b.length * 2;
    while (c < this.p + n) c *= 2;
    const nb = new Uint8Array(c);
    nb.set(this.b.subarray(0, this.p));
    this.b = nb;
    this.dv = new DataView(nb.buffer);
  }
  u8(v) { this.grow(1); this.b[this.p++] = v & 255; return this; }
  u16(v) { this.grow(2); this.dv.setUint16(this.p, v, true); this.p += 2; return this; }
  i16(v) { this.grow(2); this.dv.setInt16(this.p, v, true); this.p += 2; return this; }
  u32(v) { this.grow(4); this.dv.setUint32(this.p, v >>> 0, true); this.p += 4; return this; }
  u64(v) { this.grow(8); this.dv.setBigUint64(this.p, v, true); this.p += 8; return this; }
  i64(v) { this.grow(8); this.dv.setBigInt64(this.p, v, true); this.p += 8; return this; }
  f32(v) { this.grow(4); this.dv.setFloat32(this.p, v, true); this.p += 4; return this; }
  f64(v) { this.grow(8); this.dv.setFloat64(this.p, v, true); this.p += 8; return this; }
  bytes(eb) {
    this.u32(eb.byteLength);
    this.grow(eb.byteLength);
    this.b.set(eb, this.p);
    this.p += eb.byteLength;

    return this;
  }
  str(s) { return this.bytes(te.encode(s)); }
  done() { return this.b.subarray(0, this.p); }
}

function getDpr() {
  return (typeof window !== "undefined" && window.devicePixelRatio) || 1;
}

function getStorage(kind) {
  if (typeof window === "undefined") return null;
  try { return kind === 1 ? window.sessionStorage : window.localStorage; } catch { return null; }
}

function isEditable(t) {
  if (!t || t.nodeType !== 1) return false;
  const tag = t.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return !!t.isContentEditable;
}

function encodeResize(w, h) {
  return new W(12).f32(w || 0).f32(h || 0).f32(getDpr()).done();
}

function encodePointer(e) {
  const pt = e.pointerType;
  const pk = pt === "touch" ? 1 : pt === "pen" ? 2 : pt === "mouse" || pt === undefined ? 0 : 3;
  const mods = (e.shiftKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.altKey ? 4 : 0) | (e.metaKey ? 8 : 0);
  return new W(33)
    .u8(e.button || 0).f32(e.clientX || 0).f32(e.clientY || 0).u8(pk)
    .u16(e.buttons || 0).u32(e.pointerId | 0).u8(mods)
    .f32(0).f32(0).f32(0).f32(0).done();
}

function encodeFrame(now, dt) {
  const win = typeof window !== "undefined" ? window : null;
  return new W(28)
    .f64(now).f32(dt).f32(getDpr())
    .f32(win?.innerWidth || 0).f32(win?.innerHeight || 0)
    .f32(win?.scrollY || 0).done();
}

export function createHost(host) {
  const subs = new Map(); // `${kind}:${key}` -> { closed, stop }
  const sockets = new Map(); // raw key -> { send, close }
  const pendingWs = new Map(); // raw key -> Array<{ frame, gen }> flushed after same-turn DEL/SET
  let pendingWsFlush = false;
  const onceRafs = new Set();
  const fileSeq = new Map();
  let wordState = null;
  let disposed = false;

  function queryAll(sel, isDoc) {
    const scope = isDoc ? (typeof document !== "undefined" ? document : null) : host.root;
    if (!scope || !sel) return [];
    try { return scope.querySelectorAll?.(sel) || []; } catch { return []; }
  }

  function resolveWordRoot(sel) {
    const d = typeof document !== "undefined" ? document : null;
    if (!sel) return host.root;
    if (sel === "html" || sel === ":root") return d?.documentElement || null;
    if (sel === "body") return d?.body || null;
    try { const q = host.root?.querySelector?.(sel); if (q) return q; } catch {}
    try { return d?.querySelector?.(sel) || null; } catch { return null; }
  }

  function undoWordCut(c) {
    for (const part of c.parts) {
      if (part.parentNode) part.remove?.();
    }
    if (c.orig.parentNode && (c.orig.nodeValue ?? "") === "") c.orig.nodeValue = c.text;
  }

  function restoreWords() {
    if (!wordState) return;
    for (let i = wordState.cuts.length - 1; i >= 0; i--) undoWordCut(wordState.cuts[i]);
    wordState = null;
  }

  function runTextWords(key, s, gen) {
    if (s === "restore") { restoreWords(); return; }
    const nl = s.indexOf("\n");
    const op = nl < 0 ? s : s.slice(0, nl);
    const rest = nl < 0 ? "" : s.slice(nl + 1);
    if (op === "split") {
      restoreWords();
      const d = typeof document !== "undefined" ? document : null;
      const win = typeof window !== "undefined" ? window : null;
      const [rootSel = "", excludeSel = "", maxRaw = "0", baseCls = ""] = rest.split("\n");
      const maxWords = Math.min(MAX_MEASURED, Math.max(0, Number(maxRaw) || 0));
      const hostEl = resolveWordRoot(rootSel);
      if (!hostEl || !d?.createTreeWalker || !d?.createRange || maxWords <= 0) {
        defer(gen, 40, key, new Uint8Array(4));
        return;
      }
      const vh = num(win?.innerHeight) || 800;
      const gcs = win?.getComputedStyle || (typeof getComputedStyle === "function" ? getComputedStyle : null);
      const tall = hostEl.getBoundingClientRect().height;
      const range = d.createRange();
      const plans = [];
      let total = 0;
      const walker = d.createTreeWalker(hostEl, 4);
      for (let node = walker.nextNode(); node && total < maxWords; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || !/\S/.test(node.data)) continue;
        if (parent.closest?.("script,style,svg,canvas,textarea,input")) continue;
        if (excludeSel) {
          let excluded = false;
          try { excluded = Boolean(parent.closest?.(excludeSel)); } catch {
            defer(gen, 40, key, new Uint8Array(4));
            return;
          }
          if (excluded) continue;
        }
        range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        if (box.width < 2 || box.height < 4 || box.bottom < -vh * 0.3 || box.top > vh * 1.5) continue;
        const cs = gcs ? gcs(parent) : null;
        if (cs && (cs.visibility === "hidden" || cs.whiteSpace?.startsWith("pre"))) continue;
        const tokens = node.data.split(/(\s+)/);
        const was = [];
        let at = 0;
        for (const tok of tokens) {
          if (tok !== "" && !/^\s/.test(tok)) {
            if (total + was.length >= maxWords) break;
            range.setStart(node, at);
            range.setEnd(node, at + tok.length);
            const rects = range.getClientRects();
            if (rects.length !== 1) { was.length = 0; break; }
            was.push(rects[0]);
          }
          at += tok.length;
        }
        if (was.length === 0) continue;
        plans.push({ node, tokens, was });
        total += was.length;
      }
      const cuts = [];
      for (const { node, tokens, was } of plans) {
        const parent = node.parentNode;
        if (!parent) continue;
        const frag = d.createDocumentFragment();
        const parts = [], els = [], words = [];
        for (let ti = 0; ti < tokens.length; ti++) {
          const tok = tokens[ti];
          if (tok === "") continue;
          if (/^\s/.test(tok)) { parts.push(frag.appendChild(d.createTextNode(tok))); continue; }
          if (els.length >= was.length) {
            parts.push(frag.appendChild(d.createTextNode(tokens.slice(ti).join(""))));
            break;
          }
          const el = d.createElement("span");
          if (baseCls) el.className = baseCls;
          el.style.display = "inline-block";
          el.style.textIndent = "0";
          el.textContent = tok;
          els.push(el);
          words.push(tok);
          parts.push(frag.appendChild(el));
        }
        const text = node.nodeValue ?? node.data ?? "";
        node.nodeValue = "";
        parent.insertBefore(frag, node.nextSibling);
        cuts.push({ orig: node, text, parent, parts, els, was, words });
      }
      for (let i = cuts.length - 1; i >= 0; i--) {
        const c = cuts[i];
        let same = true;
        for (let k = 0; k < c.els.length && same; k++) {
          const a = c.was[k], b = c.els[k].getBoundingClientRect();
          same = Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.top + a.bottom - b.top - b.bottom) < 2;
        }
        if (!same) { undoWordCut(c); cuts.splice(i, 1); }
      }
      if (cuts.length === 0 || Math.abs(hostEl.getBoundingClientRect().height - tall) > 0.01) {
        for (let i = cuts.length - 1; i >= 0; i--) undoWordCut(cuts[i]);
        defer(gen, 40, key, new Uint8Array(4));
        return;
      }
      const spans = [], origText = [], items = [];
      for (const c of cuts) {
        for (let k = 0; k < c.els.length; k++) {
          const idx = spans.length, el = c.els[k], q = c.was[k], word = c.words[k];
          el.setAttribute("data-bw-w", String(idx));
          spans.push(el);
          origText.push(word);
          items.push([idx, q, word]);
        }
      }
      wordState = { cuts, spans, origText, baseCls };
      const out = new W(4 + items.length * 32).u32(items.length);
      for (const [idx, q, word] of items) {
        out.u32(idx).f32(num(q.left)).f32(num(q.top)).f32(num(q.width)).f32(num(q.height)).str(word);
      }
      defer(gen, 40, key, out.done());
    } else if (op === "pose" && wordState) {
      for (const line of rest.split("\n")) {
        if (!line) continue;
        const p = line.split(",");
        const el = wordState.spans[Number(p[0])];
        if (!el) continue;
        if (p.length < 2 || p[1] === "") { el.style.transform = ""; el.style.opacity = ""; continue; }
        const x = p[1], y = p[2] || "0", rot = p[3] || "0", sx = p[4] || "1", sy = p[5] || "1";
        const alpha = p[6] !== undefined && p[6] !== "" ? p[6] : "1";
        el.style.transform = `translate3d(${x}px,${y}px,0) rotate(${rot}deg) scale(${sx},${sy})`;
        el.style.opacity = alpha;
      }
    } else if (op === "text" && wordState) {
      for (const line of rest.split("\n")) {
        if (!line) continue;
        const p = line.split("\t");
        const idx = Number(p[0]);
        const el = wordState.spans[idx];
        if (!el) continue;
        el.textContent = p[1] ? p[1] : wordState.origText[idx];
        if (p.length >= 3) {
          const extra = p[2];
          el.className = wordState.baseCls ? (extra ? `${wordState.baseCls} ${extra}` : wordState.baseCls) : extra;
        }
      }
    }
  }

  const alive = (gen) => !disposed && (!host.isMounted || host.isMounted()) && host.isCurrentGen(gen);

  function flushPendingWs() {
    if (!pendingWsFlush) return;
    pendingWsFlush = false;
    if (!pendingWs.size) return;
    const batch = [...pendingWs.entries()];
    pendingWs.clear();
    for (const [key, q] of batch) {
      const sock = sockets.get(key);
      if (!sock) continue;
      for (const item of q) {
        if (alive(item.gen)) sock.send(item.frame);
      }
    }
  }
  const defer = (gen, kind, key, payload) => {
    queueMicrotask(() => {
      if (alive(gen)) host.sendHost(kind, key, payload);
    });
  };

  function resolveTarget(r) {
    const tag = r.u8();
    if (tag === 0) return host.nodeByKey(r.u64());
    if (tag === 1) return host.root;
    if (tag === 2) {
      const sel = r.str();
      if (!sel) return host.root;
      try { return host.root?.querySelector?.(sel) || null; } catch { return null; }
    }
    if (tag === 3) {
      const sel = r.str();
      if (!sel || typeof document === "undefined") return null;
      try { return document.querySelector?.(sel) || null; } catch { return null; }
    }
    return null;
  }

  function delSub(kind, key) {
    const id = `${kind}:${key}`;
    const prev = subs.get(id);
    if (prev) {
      subs.delete(id);
      prev.closed = true;
      prev.stop?.();
    }
  }

  function setSub(kind, key, spec, gen) {
    delSub(kind, key);
    const id = `${kind}:${key}`;
    const entry = { closed: false, stop: null };
    const send = (pl = EMPTY, ev = null) => {
      if (!entry.closed && alive(gen)) host.sendHost(kind, key, pl, ev);
    };
    const r = new R(spec);

    if (kind === 1) { // HK_RESIZE
      const el = resolveTarget(r);
      if (!el || typeof ResizeObserver !== "function") return;
      const ro = new ResizeObserver((entries) => {
        if (entry.closed || !alive(gen)) return;
        const last = entries[entries.length - 1];
        const cr = last?.contentRect || el.getBoundingClientRect?.();
        if (cr) send(encodeResize(cr.width, cr.height));
      });
      ro.observe(el);
      entry.stop = () => ro.disconnect();
    } else if (kind === 2) { // HK_INTERSECT
      const el = resolveTarget(r);
      const threshold = r.f32();
      const rootMargin = r.str();
      if (!el || typeof IntersectionObserver !== "function") return;
      const opts = rootMargin ? { threshold, rootMargin } : { threshold };
      const io = new IntersectionObserver((entries) => {
        if (entry.closed || !alive(gen)) return;
        const last = entries[entries.length - 1];
        if (!last) return;
        send(new W(5).u8(last.isIntersecting ? 1 : 0).f32(last.intersectionRatio || 0).done());
      }, opts);
      io.observe(el);
      entry.stop = () => io.disconnect();
    } else if (kind === 3) { // HK_MEDIA
      const query = r.str();
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
      const mql = window.matchMedia(query);
      const fn = (e) => send(new Uint8Array([e.matches ? 1 : 0]));
      mql.addEventListener?.("change", fn);
      entry.stop = () => mql.removeEventListener?.("change", fn);
      const init = mql.matches ? 1 : 0;
      queueMicrotask(() => send(new Uint8Array([init])));
    } else if (kind === 4) { // HK_FONTS_READY
      const ready = typeof document !== "undefined" && document.fonts?.ready;
      if (!ready || typeof ready.then !== "function") return;
      ready.then(() => send(EMPTY), () => {});
    } else if (kind === 5) { // HK_WIN_RESIZE
      if (typeof window === "undefined") return;
      const fn = () => send(encodeResize(window.innerWidth, window.innerHeight));
      window.addEventListener("resize", fn);
      entry.stop = () => window.removeEventListener("resize", fn);
    } else if (kind === 6) { // HK_WIN_SCROLL
      if (typeof window === "undefined") return;
      const fn = () => {
        const de = typeof document !== "undefined" ? document.documentElement : null;
        send(new W(16)
          .f32(window.scrollY || 0).f32(window.scrollX || 0)
          .f32(de?.scrollHeight || 0).f32(window.innerHeight || de?.clientHeight || 0).done());
      };
      window.addEventListener("scroll", fn, { passive: true });
      entry.stop = () => window.removeEventListener("scroll", fn);
    } else if (kind === 7) { // HK_WIN_BLUR
      if (typeof window === "undefined") return;
      const fn = () => send(EMPTY);
      window.addEventListener("blur", fn);
      entry.stop = () => window.removeEventListener("blur", fn);
    } else if (kind === 8) { // HK_WIN_KEY
      if (typeof window === "undefined") return;
      const flags = spec.byteLength ? r.u8() : 0;
      const name = (flags & 1) ? "keyup" : "keydown";
      const cap = !!(flags & 2);
      const fn = (e) => {
        const path = typeof e.composedPath === "function" ? e.composedPath() : null;
        const raw = (path && path.length ? path[0] : null) ?? e.target;
        const t = raw && raw.nodeType === 1 ? raw : raw?.parentElement ?? null;
        const hit = (sel) => {
          if (path && path.length) {
            for (let i = 0; i < path.length; i++) {
              const n = path[i];
              if (n && n.nodeType === 1 && n.matches?.(sel)) return true;
            }
            return false;
          }
          return !!t?.closest?.(sel);
        };
        const composing = !!(e.isComposing || e.keyCode === 229);
        const mods = (e.shiftKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.altKey ? 4 : 0)
          | (e.metaKey ? 8 : 0) | (composing ? 16 : 0) | (e.repeat ? 32 : 0);
        const ed = isEditable(t) || (!!path && path.some((n) => n && n.nodeType === 1 && isEditable(n)));
        const ctrl = ed || hit("button,a[href],summary");
        const dlg = hit('dialog,[popover],[role="dialog"]');
        const widget = ed || hit(WIDGET_SEL);
        const cf = (ed ? 1 : 0) | (ctrl ? 2 : 0) | (dlg ? 4 : 0) | (widget ? 8 : 0);
        send(new W(32).str(e.key || "").u8(mods).u8(cf).done(), e);
      };
      window.addEventListener(name, fn, cap);
      entry.stop = () => window.removeEventListener(name, fn, cap);
    } else if (kind === 9) { // HK_WIN_POINTER_DOWN
      if (typeof window === "undefined") return;
      const fn = (e) => send(encodePointer(e));
      window.addEventListener("pointerdown", fn, { capture: true, passive: true });
      entry.stop = () => window.removeEventListener("pointerdown", fn, { capture: true });
    } else if (kind === 10 || kind === 11) { // HK_WIN_WHEEL / HK_WIN_TOUCH_START
      if (typeof window === "undefined") return;
      const name = kind === 10 ? "wheel" : "touchstart";
      const fn = () => send(EMPTY);
      window.addEventListener(name, fn, { passive: true });
      entry.stop = () => window.removeEventListener(name, fn);
    } else if (kind === 12) { // HK_RAF
      const raf = getRaf();
      if (!raf) return;
      let prev = null, rid = null;
      const tick = (now) => {
        rid = null;
        if (entry.closed || !alive(gen)) return;
        const dt = prev === null ? 16.67 : Math.max(0, Math.min(100, now - prev));
        prev = now;
        const prevRaf = activeRafTs;
        activeRafTs = now;
        try { send(encodeFrame(now, dt)); } finally { activeRafTs = prevRaf; }
        if (!entry.closed && alive(gen)) {
          const nextRaf = getRaf();
          if (nextRaf) rid = nextRaf(tick);
        }
      };
      rid = raf(tick);
      entry.stop = () => { if (rid !== null) { getCaf()?.(rid); rid = null; } };
    } else if (kind === 13) { // HK_BROADCAST
      const topic = r.str();
      const bus = getBus();
      let delivered = false;
      const fn = (t, d) => {
        if (t !== topic) return;
        delivered = true;
        send(new W(4 + d.length * 3).str(d).done());
      };
      bus.listeners.add(fn);
      entry.stop = () => bus.listeners.delete(fn);
      if (bus.sticky.has(topic)) {
        const d = bus.sticky.get(topic);
        queueMicrotask(() => { if (!entry.closed && !delivered && alive(gen)) callBus(fn, topic, d); });
      }
    } else if (kind === 14) { // HK_BROADCAST_ALL
      const bus = getBus();
      let seen = bus.sticky.size ? new Set() : null;
      const fn = (t, d) => {
        if (seen) seen.add(t);
        send(new W(8 + (t.length + d.length) * 3).str(t).str(d).done());
      };
      bus.listeners.add(fn);
      entry.stop = () => bus.listeners.delete(fn);
      if (seen) {
        const snap = [...bus.sticky.entries()];
        queueMicrotask(() => {
          const skip = seen;
          seen = null;
          for (const [t, d] of snap) {
            if (entry.closed || !alive(gen)) break;
            if (!skip.has(t)) callBus(fn, t, d);
          }
        });
      }
    } else if (kind === 15) { // HK_PAGE_RESTORE
      if (typeof window === "undefined") return;
      const fn = (ev) => { if (ev?.persisted === true) send(EMPTY); };
      window.addEventListener("pageshow", fn);
      entry.stop = () => window.removeEventListener("pageshow", fn);
    } else if (kind === 16) { // HK_SOCKET
      const sockKey = r.str();
      const rawUrl = r.str();
      const nProto = r.u32();
      const protocols = [];
      for (let i = 0; i < nProto; i++) protocols.push(r.str());
      const reconnect = r.u8() === 1;
      const minMs = Math.max(100, r.u32());
      const maxMs = Math.max(minMs, r.u32());
      const maxQueue = r.u32();
      const emitErr = (msg) => send(new W(5 + msg.length * 3).u8(3).str(msg).done());
      const url = resolveWsUrl(rawUrl);
      const WS = typeof WebSocket === "function"
        ? WebSocket
        : (typeof window !== "undefined" && typeof window.WebSocket === "function" ? window.WebSocket : null);
      if (!url || !WS) {
        pendingWs.delete(sockKey);
        const msg = !url ? "invalid url" : "websocket unavailable";
        queueMicrotask(() => emitErr(msg));
        subs.set(id, entry);
        return;
      }
      let ws = null, timer = null, manualClose = false, overflowed = false, delay = minMs;
      const queue = [];
      const detach = (s) => { if (s) s.onopen = s.onmessage = s.onerror = s.onclose = null; };
      const enqueue = (frame) => {
        if (queue.length >= maxQueue) {
          if (!overflowed) {
            overflowed = true;
            queueMicrotask(() => emitErr("send queue full"));
          }
          return;
        }
        queue.push(frame);
      };
      const connect = () => {
        if (entry.closed || manualClose || !alive(gen)) return;
        let cur;
        try {
          cur = protocols.length ? new WS(url, protocols) : new WS(url);
          cur.binaryType = "arraybuffer";
        } catch {
          queueMicrotask(() => emitErr("connect failed"));
          return;
        }
        ws = cur;
        cur.onopen = () => {
          if (entry.closed || ws !== cur || !alive(gen)) return;
          delay = minMs;
          while (queue.length && cur.readyState === 1) {
            const f = queue.shift();
            try { cur.send(f); } catch { emitErr("socket error"); break; }
          }
          if (!queue.length) overflowed = false;
          const proto = typeof cur.protocol === "string" ? cur.protocol : "";
          send(new W(5 + proto.length * 3).u8(0).str(proto).done());
        };
        cur.onmessage = (ev) => {
          if (entry.closed || ws !== cur || !alive(gen)) return;
          const d = ev?.data;
          if (typeof d === "string") send(new W(5 + d.length * 3).u8(1).str(d).done());
          else if (d instanceof ArrayBuffer) {
            const u = new Uint8Array(d);
            send(new W(5 + u.byteLength).u8(2).bytes(u).done());
          }
        };
        cur.onerror = () => {
          if (entry.closed || ws !== cur || !alive(gen)) return;
          emitErr("socket error");
        };
        cur.onclose = (ev) => {
          if (entry.closed || ws !== cur || !alive(gen)) return;
          detach(cur);
          ws = null;
          const code = typeof ev?.code === "number" ? (ev.code & 0xffff) : 1006;
          const reason = typeof ev?.reason === "string" ? ev.reason : "";
          send(new W(8 + reason.length * 3).u8(4).u16(code).str(reason).u8(ev?.wasClean ? 1 : 0).done());
          if (reconnect && !entry.closed && !manualClose && alive(gen) && code !== 1000 && code !== 1008) {
            const wait = Math.min(delay, 0x7fffffff);
            delay = Math.min(maxMs, delay * 2);
            timer = setTimeout(() => { timer = null; connect(); }, wait);
          } else {
            queue.length = 0;
          }
        };
      };
      const sock = {
        send(frame) {
          if (entry.closed || manualClose) return;
          if (ws && ws.readyState === 1) {
            try { ws.send(frame); } catch { queueMicrotask(() => emitErr("socket error")); }
          } else if ((ws && ws.readyState === 0) || (reconnect && timer !== null)) {
            enqueue(frame);
          }
        },
        close(code, reason) {
          manualClose = true;
          queue.length = 0;
          if (timer !== null) { clearTimeout(timer); timer = null; }
          if (!ws) return;
          const safeCode = code === 1000 || (code >= 3000 && code <= 4999) ? code : 1000;
          const safeReason = truncUtf8(reason, 123);
          try { ws.close(safeCode, safeReason); } catch {}
        },
      };
      sockets.set(sockKey, sock);
      entry.stop = () => {
        entry.closed = true;
        queue.length = 0;
        if (timer !== null) { clearTimeout(timer); timer = null; }
        if (sockets.get(sockKey) === sock) sockets.delete(sockKey);
        const cur = ws;
        ws = null;
        if (cur) { detach(cur); try { cur.close(1000); } catch {} }
      };
      connect();
    } else {
      return;
    }
    subs.set(id, entry);
  }

  function exec(sub, data, gen) {
    if (!alive(gen)) return;
    const r = new R(data);
    switch (sub) {
      case 1: { const k = r.u8(), key = r.str(), spec = r.bytes(); setSub(k, key, spec, gen); break; }
      case 2: { const k = r.u8(), key = r.str(); delSub(k, key); break; }
      case 3: { // HC_DIALOG
        const el = host.nodeByKey(r.u64()), mode = r.u8(), rv = r.str();
        if (!el) break;
        try {
          if (mode === 0) { if (!el.open) el.showModal?.(); }
          else if (mode === 1) { if (!el.open) el.show?.(); }
          else if (rv) el.close?.(rv);
          else el.close?.();
        } catch {}
        break;
      }
      case 4: { // HC_POPOVER
        const el = host.nodeByKey(r.u64()), mode = r.u8();
        if (!el) break;
        try {
          if (mode === 0) el.showPopover?.();
          else if (mode === 1) el.hidePopover?.();
          else el.togglePopover?.();
        } catch {}
        break;
      }
      case 5: { // HC_SCROLL_INTO_VIEW
        const el = resolveTarget(r), block = ALIGN[r.u8()] || "nearest", inline = ALIGN[r.u8()] || "nearest", smooth = r.u8() === 1;
        el?.scrollIntoView?.({ block, inline, behavior: smooth ? "smooth" : "instant" });
        break;
      }
      case 6: { // HC_SCROLL_TO
        const x = r.f32(), y = r.f32(), smooth = r.u8() === 1;
        if (typeof window !== "undefined") window.scrollTo?.({ left: x, top: y, behavior: smooth ? "smooth" : "instant" });
        break;
      }
      case 7: { // HC_FOCUS
        const el = resolveTarget(r), flags = r.u8();
        if (!el) break;
        if ((flags & 2) && !el.hasAttribute?.("tabindex")) el.setAttribute?.("tabindex", "-1");
        el.focus?.((flags & 1) ? { preventScroll: true } : undefined);
        break;
      }
      case 8: { // HC_POINTER_CAPTURE
        const el = resolveTarget(r), pid = r.i32(), cap = r.u8() === 1;
        if (!el) break;
        try {
          if (cap) el.setPointerCapture?.(pid);
          else el.releasePointerCapture?.(pid);
        } catch {}
        break;
      }
      case 9: { // HC_DOC_ATTR
        const name = r.str(), set = r.u8() === 1, val = r.str();
        const de = typeof document !== "undefined" ? document.documentElement : null;
        if (!de || !isSafeAttrName(name)) break;
        applyAttr(de, name, set, val);
        break;
      }
      case 10: { // HC_DOC_STYLE
        const prop = r.str(), val = r.str();
        const st = typeof document !== "undefined" ? document.documentElement?.style : null;
        if (!st || !prop) break;
        if (val === "") st.removeProperty?.(prop);
        else st.setProperty?.(prop, val);
        break;
      }
      case 11: { // HC_TITLE
        const title = r.str();
        if (typeof document !== "undefined") document.title = title;
        break;
      }
      case 12: { // HC_MEASURE
        const key = r.str(), el = resolveTarget(r);
        const rc = el?.getBoundingClientRect?.();
        const pl = rc
          ? new W(17).u8(1).f32(rc.left || 0).f32(rc.top || 0).f32(rc.width || 0).f32(rc.height || 0).done()
          : new Uint8Array([0]);
        defer(gen, 32, key, pl);
        break;
      }
      case 13: { // HC_MEASURE_VIEWPORT
        const key = r.str();
        const win = typeof window !== "undefined" ? window : null;
        const de = typeof document !== "undefined" ? document.documentElement : null;
        const pl = new W(24)
          .f32(win?.innerWidth || 0).f32(win?.innerHeight || 0)
          .f32(win?.scrollX || 0).f32(win?.scrollY || 0)
          .f32(de?.scrollHeight || 0).f32(getDpr()).done();
        defer(gen, 33, key, pl);
        break;
      }
      case 14: { // HC_MEASURE_ALL
        const key = r.str(), sel = r.str(), isDoc = r.u8() === 1;
        const list = queryAll(sel, isDoc);
        const n = Math.min(list.length, MAX_MEASURED);
        const w = new W(4 + n * 24).u32(n);
        for (let i = 0; i < n; i++) {
          const el = list[i];
          const rc = el?.getBoundingClientRect?.();
          w.f32(rc?.left || 0).f32(rc?.top || 0).f32(rc?.width || 0).f32(rc?.height || 0).str(el?.id || "");
        }
        defer(gen, 34, key, w.done());
        break;
      }
      case 15: { // HC_STORAGE_GET
        const st = getStorage(r.u8()), key = r.str();
        let val = null;
        if (st) { try { val = st.getItem(key); } catch { val = null; } }
        const pl = val === null ? new Uint8Array([0]) : new W(5 + val.length * 3).u8(1).str(val).done();
        defer(gen, 35, key, pl);
        break;
      }
      case 16: { // HC_STORAGE_SET
        const st = getStorage(r.u8()), key = r.str(), val = r.str();
        if (st) { try { st.setItem(key, val); } catch {} }
        break;
      }
      case 17: { // HC_STORAGE_REMOVE
        const st = getStorage(r.u8()), key = r.str();
        if (st) { try { st.removeItem(key); } catch {} }
        break;
      }
      case 18: { // HC_CLIPBOARD_WRITE
        const replyKey = r.str(), text = r.str();
        const cb = typeof navigator !== "undefined" ? navigator.clipboard : null;
        const reply = (ok) => { if (replyKey && alive(gen)) host.sendHost(36, replyKey, new Uint8Array([ok ? 1 : 0])); };
        if (!cb || typeof cb.writeText !== "function") {
          if (replyKey) defer(gen, 36, replyKey, new Uint8Array([0]));
          break;
        }
        Promise.resolve().then(() => cb.writeText(text)).then(() => reply(true), () => reply(false));
        break;
      }
      case 19: { // HC_CLOCK
        const key = r.str();
        const d = new Date();
        const pl = new W(15)
          .i64(BigInt(d.getTime())).i16(d.getTimezoneOffset())
          .u8(d.getHours()).u8(d.getMinutes()).u8(d.getSeconds()).u16(d.getMilliseconds()).done();
        defer(gen, 37, key, pl);
        break;
      }
      case 20: { // HC_BROADCAST
        const topic = r.str(), msg = r.str(), sticky = r.u8() === 1;
        const bus = getBus();
        if (sticky) bus.sticky.set(topic, msg);
        queueMicrotask(() => emitBus(bus, topic, msg));
        break;
      }
      case 21: { // HC_BOOT_ISLAND
        const name = r.str(), topic = r.str(), msg = r.str();
        if (typeof document === "undefined") break;
        let target = null;
        const all = document.querySelectorAll?.("[data-bw-island]") || [];
        for (const el of all) {
          if (el.getAttribute?.("data-bw-island") === name) { target = el; break; }
        }
        if (!target) break;
        const bus = getBus();
        const fire = () => { if (topic) queueMicrotask(() => emitBus(bus, topic, msg)); };
        if (target.getAttribute?.("data-bw-hydrated") !== "1" && typeof window !== "undefined" && typeof window.__bwBoot === "function") {
          let p;
          try { p = Promise.resolve(window.__bwBoot(target)); } catch { p = Promise.resolve(); }
          p.catch(() => {}).then(fire);
        } else {
          fire();
        }
        break;
      }
      case 22: { // HC_SET_STYLE
        const el = resolveTarget(r), prop = r.str(), val = r.str();
        applyStyle(el, prop, val);
        break;
      }
      case 23: { // HC_SET_STYLE_ALL
        const sel = r.str(), isDoc = r.u8() === 1, prop = r.str(), val = r.str();
        if (!prop) break;
        for (const el of queryAll(sel, isDoc)) applyStyle(el, prop, val);
        break;
      }
      case 24: { // HC_SET_ATTR
        const el = resolveTarget(r), name = r.str(), set = r.u8() === 1, val = r.str();
        if (!isSafeAttrName(name) || (set && isUrlAttr(name) && !isSafeUrl(val))) break;
        applyAttr(el, name, set, val);
        break;
      }
      case 25: { // HC_SET_ATTR_ALL
        const sel = r.str(), isDoc = r.u8() === 1, name = r.str(), set = r.u8() === 1, val = r.str();
        if (!isSafeAttrName(name) || (set && isUrlAttr(name) && !isSafeUrl(val))) break;
        for (const el of queryAll(sel, isDoc)) applyAttr(el, name, set, val);
        break;
      }
      case 26: { // HC_STYLE_LINK
        const id = r.str(), load = r.u8() === 1, href = r.str();
        if (!id || typeof document === "undefined") break;
        const cur = document.getElementById?.(id) || null;
        if (!load) {
          if (cur && cur.tagName === "LINK") cur.remove?.();
          break;
        }
        if (!isSafeLoadUrl(href)) break;
        const clean = href.trim();
        if (cur) {
          if (cur.tagName === "LINK") {
            cur.setAttribute?.("rel", "stylesheet");
            cur.setAttribute?.("href", clean);
          }
          break;
        }
        const head = document.head;
        if (!head || typeof document.createElement !== "function") break;
        const link = document.createElement("link");
        link.id = id;
        link.setAttribute?.("rel", "stylesheet");
        link.setAttribute?.("href", clean);
        head.appendChild?.(link);
        break;
      }
      case 27: { // HC_TEXT_WORDS
        const key = r.str(), cmd = r.str();
        runTextWords(key, cmd, gen);
        break;
      }
      case 28: { // HC_RAF_ONCE
        const key = r.str();
        const raf = getRaf();
        if (!raf) break;
        const start = activeRafTs !== null
          ? activeRafTs
          : (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : null);
        let rid = null;
        rid = raf((now) => {
          if (rid !== null) onceRafs.delete(rid);
          if (!alive(gen)) return;
          const dt = start === null ? 16.67 : Math.max(0, Math.min(100, now - start));
          const prevRaf = activeRafTs;
          activeRafTs = now;
          try { host.sendHost(41, key, encodeFrame(now, dt)); } finally { activeRafTs = prevRaf; }
        });
        if (rid !== null && rid !== undefined) onceRafs.add(rid);
        break;
      }
      case 31: { // HC_READ_FILES
        const key = r.str(), el = resolveTarget(r), maxBytes = r.u64(), maxFiles = r.u32();
        const seq = (fileSeq.get(key) || 0) + 1;
        fileSeq.set(key, seq);
        const current = () => alive(gen) && fileSeq.get(key) === seq;
        const deferFile = (payload) => {
          queueMicrotask(() => {
            if (current()) host.sendHost(42, key, payload);
          });
        };
        const isFileInput = el
          && el.tagName === "INPUT"
          && String(el.type ?? el.getAttribute?.("type") ?? "").toLowerCase() === "file"
          && el.files != null
          && typeof el.files.length === "number";
        if (!isFileInput) {
          deferFile(new Uint8Array([1]));
          break;
        }
        const list = Array.from(el.files);
        if (list.length > maxFiles) {
          deferFile(new W(9).u8(3).u32(list.length).u32(maxFiles).done());
          break;
        }
        let total = 0n;
        let tooLarge = null;
        for (const f of list) {
          const sz = toU64(f?.size);
          const name = typeof f?.name === "string" ? f.name : "";
          if (sz > maxBytes) { tooLarge = [name, sz]; break; }
          total += sz;
          if (total > maxBytes) { tooLarge = [name, total]; break; }
        }
        if (tooLarge) {
          const [name, sz] = tooLarge;
          deferFile(new W(21 + name.length * 3).u8(2).str(name).u64(sz).u64(maxBytes).done());
          break;
        }
        (async () => {
          await Promise.resolve();
          if (!current()) return;
          let reply = null;
          try {
            const items = [];
            let actualTotal = 0n;
            let est = 5;
            for (const f of list) {
              if (!f || typeof f.arrayBuffer !== "function") throw new Error("unreadable file");
              const ab = await f.arrayBuffer();
              if (!current()) return;
              const u8 = new Uint8Array(ab);
              const sz = BigInt(u8.byteLength);
              const name = typeof f.name === "string" ? f.name : "";
              if (sz > maxBytes) {
                reply = new W(21 + name.length * 3).u8(2).str(name).u64(sz).u64(maxBytes).done();
                break;
              }
              actualTotal += sz;
              if (actualTotal > maxBytes) {
                reply = new W(21 + name.length * 3).u8(2).str(name).u64(actualTotal).u64(maxBytes).done();
                break;
              }
              if (u8.byteLength > 0xffffffff) throw new Error("file exceeds wire limit");
              const mime = typeof f.type === "string" ? f.type : "";
              const lm = toI64(f.lastModified);
              items.push({ name, mime, sz, lm, u8 });
              est += 28 + name.length * 3 + mime.length * 3 + u8.byteLength;
            }
            if (reply === null) {
              if (!current()) return;
              const w = new W(est).u8(0).u32(items.length);
              for (const it of items) {
                w.str(it.name).str(it.mime).u64(it.sz).i64(it.lm).bytes(it.u8);
              }
              reply = w.done();
            }
          } catch (err) {
            if (!current()) return;
            const msg = err && typeof err.message === "string" && err.message ? err.message : String(err ?? "read failed");
            reply = new W(5 + msg.length * 3).u8(4).str(msg).done();
          }
          if (reply !== null && current()) host.sendHost(42, key, reply);
        })();
        break;
      }
      case 32: { // HC_DOWNLOAD
        const filename = sanitizeFilename(r.str());
        const mime = sanitizeMime(r.str());
        const data = r.bytes();
        if (typeof document === "undefined" || typeof document.createElement !== "function") break;
        if (typeof Blob !== "function" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") break;
        let url = null;
        try {
          const blob = new Blob([data], { type: mime });
          url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          if (!("download" in a)) return;
          a.setAttribute("href", url);
          a.setAttribute("download", filename);
          a.setAttribute("rel", "noopener");
          a.click?.();
        } catch {} finally {
          if (url !== null && typeof URL.revokeObjectURL === "function") {
            const u = url;
            setTimeout(() => { try { URL.revokeObjectURL(u); } catch {} }, 40000);
          }
        }
        break;
      }
      case 33: { // HC_SANDBOX_HTML
        const el = resolveTarget(r), flags = r.u8(), html = r.str();
        if (!el || el.tagName !== "IFRAME") break;
        if (!host.root || (typeof host.root.contains === "function" && !host.root.contains(el))) break;
        const tokens = sandboxTokens(flags);
        try {
          el.setAttribute("sandbox", tokens);
          el.setAttribute("referrerpolicy", "no-referrer");
          el.srcdoc = html;
        } catch {}
        break;
      }
      case 34: { // HC_INTL
        const key = r.str();
        const count = Math.min(r.u32(), MAX_INTL_BATCH);
        const hasIntl = typeof Intl !== "undefined";
        let resLocale = "", resTz = "";
        if (hasIntl && typeof Intl.DateTimeFormat === "function") {
          try {
            const ro = new Intl.DateTimeFormat().resolvedOptions();
            resLocale = ro.locale || "";
            resTz = ro.timeZone || "";
          } catch {}
        }
        const vals = [];
        try {
          for (let i = 0; i < count; i++) {
            const s = formatIntlItem(r, hasIntl, resLocale, resTz);
            if (s === null) break;
            vals.push(s);
          }
        } catch {}
        while (vals.length < count) vals.push("");
        const w = new W(12 + resLocale.length * 3 + resTz.length * 3 + count * 16);
        w.str(resLocale).str(resTz).u32(vals.length);
        for (const s of vals) w.str(s);
        defer(gen, 43, key, w.done());
        break;
      }
      case 35: { // HC_IDB
        const rkBytes = idbTakeBytes(r);
        if (!rkBytes) break;
        const replyKey = td.decode(rkBytes);
        const send = (pl) => {
          if (!replyKey) return;
          defer(gen, 44, replyKey, pl);
        };
        const cmd = parseIdbCmd(r);
        if (!cmd) { send(IDB_INVALID); break; }
        execIdb(cmd, send);
        break;
      }
      case 29: { // HC_WS_SEND
        const key = r.str(), tag = r.u8();
        const frame = tag === 0 ? r.str() : (tag === 1 ? r.bytes().slice() : null);
        if (frame === null) break;
        // Cmds are emitted before emit_host_subs in the same commit; flush after DEL/SET settle.
        let q = pendingWs.get(key);
        if (!q) { q = []; pendingWs.set(key, q); }
        q.push({ frame, gen });
        if (!pendingWsFlush) {
          pendingWsFlush = true;
          queueMicrotask(flushPendingWs);
        }
        break;
      }
      case 30: { // HC_WS_CLOSE
        const key = r.str(), code = r.u16(), reason = r.str();
        const sock = sockets.get(key);
        const q = pendingWs.get(key);
        if (q) {
          pendingWs.delete(key);
          if (sock) {
            for (const item of q) {
              if (alive(item.gen)) sock.send(item.frame);
            }
          }
        }
        sock?.close(code, reason);
        break;
      }
    }
  }

  function stopSubs() {
    for (const entry of subs.values()) {
      entry.closed = true;
      entry.stop?.();
    }
    subs.clear();
    fileSeq.clear();
    sockets.clear();
    pendingWs.clear();
    pendingWsFlush = false;
    if (onceRafs.size) {
      const caf = getCaf();
      for (const rid of onceRafs) caf?.(rid);
      onceRafs.clear();
    }
  }

  function stop() {
    disposed = true;
    stopSubs();
    try { restoreWords(); } catch {}
  }

  return { exec, stopSubs, stop };
}
