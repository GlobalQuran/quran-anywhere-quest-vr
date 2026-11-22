/* Offline mode: save a surah (or the whole Qur'an) on the headset, so it reads and plays with no internet.
   It saves exactly what the reader asks the network for: the glyph data, the text and translation, the Mushaf page fonts, and (if chosen) the Arabic recitation and the translation voice, in one
   Cache Storage bucket ("gqvr-offline") that the service worker never wipes. Reading code asks `gfetch` (saved copy first, then the network) and playing code asks `audioSrc`.
   Saving can be paused and resumed: files already saved are skipped, so it carries on from where it stopped. Nothing leaves the headset. */
const NAME = "gqvr-offline", LS = "gq.offline.v1", STOP = new Error("stop");
const store = () => caches.open(NAME);
const ok = typeof caches !== "undefined";
const loadSaved = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };

export const OFF = {
  supported: ok, saved: loadSaved(),          // saved[n] = { tr, ar, a: reciter id or "", v: translation voice id or "", pg: [pages], b: bytes }
  state: "idle",                              // idle | saving | paused | error
  done: 0, total: 0, bytes: 0, msg: "", plan: null, est: null, estFor: "", free: null, paused: false, cancel: false,
  onChange: () => {}, ctx: null,
};
const note = () => { try { OFF.onChange(); } catch (e) {} };
const persist = () => { try { localStorage.setItem(LS, JSON.stringify(OFF.saved)); } catch (e) {} };
export const savedCount = () => Object.keys(OFF.saved).length;
export const savedBytes = () => Object.values(OFF.saved).reduce((s, r) => s + (r.b || 0), 0);

/* The Quest app's own API key, sent to the Global Quran API (X-API-Key) so the admin usage pages count this app apart from the website and the other apps.
   An identification key, not a secret. Only requests to the API carry it (audio and fonts come from other hosts). */
const API_KEY = "gq_quest_c1fab42918ac3eca3337c1dbdcd36bed";
const netFetch = (url, init = {}) => String(url).startsWith("https://api.globalquran.com/") ? fetch(url, { ...init, headers: { ...(init.headers || {}), "X-API-Key": API_KEY } }) : fetch(url, init);

/* ---------- reading: the saved copy first, then the network ---------- */
export async function gfetch(url, opt = {}) {
  if (ok && !opt.net) { try { const m = await (await store()).match(url); if (m) return m; } catch (e) {} }
  if (opt.net) {   // a list that can change: the network first (and keep a copy for offline), the saved copy when there is no network
    try { const r = await netFetch(url); if (r.ok && ok) { try { (await store()).put(url, r.clone()); } catch (e) {} } return r; }
    catch (e) { if (ok) { const m = await (await store()).match(url); if (m) return m; } throw e; }
  }
  return netFetch(url);
}
let blobUrl = "";
export async function audioSrc(url) {   // a saved recitation plays from the headset; anything else streams
  if (!ok || !savedCount()) return url;
  try { const m = await (await store()).match(url); if (!m) return url; const b = await m.blob(); if (blobUrl) URL.revokeObjectURL(blobUrl); blobUrl = URL.createObjectURL(b); return blobUrl; } catch (e) { return url; }
}

/* ---------- what a save would hold ---------- */
const pagesOf = (ctx, n) => { const a = ctx.meta(n).p, b = n < 114 ? ctx.meta(n + 1).p : 604; return { from: a, to: Math.max(a, b) }; };
const ayahs = (ctx, ns) => ns.reduce((s, n) => s + ctx.meta(n).c, 0);
async function headSize(url) { try { const r = await netFetch(url, { method: "HEAD" }); return +r.headers.get("content-length") || 0; } catch (e) { return 0; } }
export async function estimate(ctx, ns, o) {   // bytes, about (audio is measured on a few real files, the rest is a typical size)
  let pages = 0; for (const n of ns) { const p = pagesOf(ctx, n); pages += p.to - p.from + 1; }
  let bytes = pages * (o.tj ? 270e3 : 190e3) + ayahs(ctx, ns) * 2600 + ns.length * 20e3;
  for (const id of o.voices) {
    const total = ayahs(ctx, ns), gl = [];
    for (const f of [0, .25, .5, .75, 1]) { const n = ns[Math.min(ns.length - 1, Math.floor(f * (ns.length - 1)))], m = ctx.meta(n); gl.push(m.g + Math.min(m.c - 1, Math.floor(f * (m.c - 1)))); }
    const sizes = (await Promise.all(gl.map(g => headSize(ctx.recUrl(id, g))))).filter(Boolean);
    bytes += total * (sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 90e3);
  }
  try { const e = await navigator.storage.estimate(); OFF.free = e.quota - e.usage; } catch (e) { OFF.free = null; }
  return bytes;
}
export const fmt = b => b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : b >= 1e6 ? Math.round(b / 1e6) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB";

/* ---------- saving ---------- */
async function put(url, retries = 2) {   // saves one file unless it is already saved; returns its size
  const c = await store();
  if (await c.match(url)) return 0;
  for (let t = 0; ; t++) {
    if (OFF.paused || OFF.cancel) throw STOP;
    try { const r = await netFetch(url); if (!r.ok) throw new Error("HTTP " + r.status); const n = +r.headers.get("content-length") || 0; await c.put(url, r); return n; }
    catch (e) { if (e === STOP) throw e; if (t >= retries) throw e; await new Promise(res => setTimeout(res, 600 * (t + 1))); }
  }
}
const apiUrl = (ctx, n, tr, arabic) => { const ids = [...(arabic ? ["quran-uthmani", "quran-tajweed"] : []), ...(tr ? [tr] : [])]; return ids.length ? `${ctx.API}/v1/surah/${n}/${ids.map(encodeURIComponent).join("%7C")}` : ""; };
async function saveSurah(ctx, p, n) {
  const m = ctx.meta(n); let bytes = 0;
  const qcf = `${ctx.ASSETS}/quran_data/qcf/${n}.json`; bytes += await put(qcf);
  const data = await (await (await store()).match(qcf)).json(), pages = [...new Set(Object.values(data).flatMap(ws => ws.map(w => w[4])))].sort((a, b) => a - b);
  for (const arabic of [false, true]) { const u = apiUrl(ctx, n, p.tr, arabic); if (u) bytes += await put(u); }
  for (const pg of pages) { bytes += await put(`${ctx.ASSETS}/fonts/qcf/v2-p${pg}.woff2`); if (p.tj) { try { bytes += await put(`${ctx.ASSETS}/fonts/qcf/v4-p${pg}.woff2`); } catch (e) { if (e === STOP) throw e; } } }
  OFF.done++; OFF.bytes += bytes; note();
  const ids = p.voices, jobs = [];
  for (let a = 1; a <= m.c; a++) for (const id of ids) jobs.push(ctx.recUrl(id, m.g + a - 1));
  let k = 0; const worker = async () => { while (k < jobs.length) { const u = jobs[k++]; const b = await put(u); bytes += b; OFF.bytes += b; OFF.done++; if (OFF.done % 4 === 0) note(); } };
  await Promise.all([worker(), worker(), worker()]);
  const prev = OFF.saved[n] || {}, uni = (x, y) => [...new Set([...(x || []), ...(y ? [y] : [])])];
  OFF.saved[n] = { trs: uni(prev.trs, p.tr), au: uni(uni(prev.au, p.arabicVoice), p.transVoice), pg: pages, b: Math.max(prev.b || 0, bytes), tj: p.tj ? 1 : 0 };
  persist();
}
export function plan(ctx, ns, o) {   // o: { tr, tj, arabicVoice, transVoice }
  const voices = [o.arabicVoice, o.transVoice].filter(Boolean);
  return { ns, tr: o.tr, tj: o.tj, voices, arabicVoice: o.arabicVoice || "", transVoice: o.transVoice || "", total: ns.reduce((s, n) => s + 1 + ctx.meta(n).c * voices.length, 0) };
}
export async function start(ctx, p) {
  if (!ok || OFF.state === "saving") return;
  const resume = OFF.state === "paused" && OFF.plan && OFF.plan.total === p.total;   // carrying on: the files already saved are skipped
  OFF.plan = p; OFF.ctx = ctx; OFF.state = "saving"; OFF.paused = false; OFF.cancel = false; OFF.msg = ""; OFF.total = p.total; if (!resume) { OFF.done = 0; OFF.bytes = 0; } else { OFF.done = 0; } note();
  try { await (navigator.storage && navigator.storage.persist && navigator.storage.persist()); } catch (e) {}
  try {
    for (const n of p.ns) await saveSurah(ctx, p, n);
    OFF.state = "idle"; OFF.msg = "Saved. This now works without internet."; OFF.plan = null;
  } catch (e) {
    if (e === STOP) { OFF.state = OFF.cancel ? "idle" : "paused"; OFF.msg = OFF.cancel ? "Stopped." : "Paused. Resume to carry on where it stopped."; if (OFF.cancel) OFF.plan = null; }
    else { OFF.state = "paused"; OFF.msg = "No connection. Resume when you are online; it carries on where it stopped."; }
  }
  note();
}
export const pause = () => { if (OFF.state === "saving") OFF.paused = true; };
export const cancel = () => { if (OFF.state === "saving") { OFF.cancel = true; OFF.paused = true; } else { OFF.state = "idle"; OFF.plan = null; OFF.msg = ""; note(); } };

/* ---------- removing ---------- */
export async function remove(ctx, ns) {   // ns: surah numbers; the page fonts another saved surah still uses stay
  if (!ok) return; const c = await store();
  const keep = new Set(); for (const [n, r] of Object.entries(OFF.saved)) if (!ns.includes(+n)) (r.pg || []).forEach(p => keep.add(p));
  for (const n of ns) {
    const r = OFF.saved[n], m = ctx.meta(n); if (!r) continue;
    await c.delete(`${ctx.ASSETS}/quran_data/qcf/${n}.json`);
    for (const tr of r.trs || []) for (const ar of [false, true]) { const u = apiUrl(ctx, n, tr, ar); if (u) await c.delete(u); }
    for (const pg of r.pg || []) if (!keep.has(pg)) { await c.delete(`${ctx.ASSETS}/fonts/qcf/v2-p${pg}.woff2`); await c.delete(`${ctx.ASSETS}/fonts/qcf/v4-p${pg}.woff2`); }
    for (let a = 1; a <= m.c; a++) for (const id of r.au || []) await c.delete(ctx.recUrl(id, m.g + a - 1));
    delete OFF.saved[n];
  }
  persist(); note();
}
export async function removeAll() { if (!ok) return; await caches.delete(NAME); OFF.saved = {}; persist(); OFF.state = "idle"; OFF.plan = null; OFF.msg = "Everything saved was removed."; note(); }
