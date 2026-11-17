/* Global Quran in VR: the reader's verse as floating text in a room (WebXR, three.js). No build step.
   Browser preview (drag to look around) -> Immersive Web Emulator -> Meta Quest Browser (mixed reality: the text floats in your real room).
   Text comes from the Global Quran API; each verse is laid out by the browser itself (so Arabic joins and tajweed colours stay correct), drawn to a texture, and hung in space. */
import * as THREE from "./vendor/three.module.min.js";
import qrcode from "./vendor/qrcode.mjs";   // MIT, for the Share card
import * as OFFL from "./offline.js";   // offline mode: saved surahs read and play with no internet

const $ = s => document.querySelector(s);
const API = "https://api.globalquran.com", AUDIO = "https://audio.globalquran.com", ASSETS = "https://cdn.globalquran.com";   // ASSETS: the Mushaf page fonts and glyph data
const qs = new URLSearchParams(location.search);
const RTL = new Set(["ar", "fa", "ur", "he", "ps", "sd", "ug", "dv", "ku"]);
const TJC = { h: "#9aa3a0", s: "#9aa3a0", l: "#9aa3a0", n: "#e6c84a", p: "#ffa04a", m: "#ff4a4a", o: "#ff5c5c", q: "#5cc0ff", c: "#4cdc5c", f: "#4cdc5c", w: "#8c8cff", i: "#4cdc5c", a: "#8c8cff", u: "#8c8cff", d: "#8c8cff", b: "#8c8cff", g: "#4cdc5c" };
const TJ_CSS = Object.entries(TJC).map(([k, c]) => `.tj-${k}{color:${c}}`).join("");
const TJ_RULES = [["n", "Natural madd · 2"], ["p", "Permissible madd · 2/4/6"], ["o", "Obligatory madd · 4–5"], ["m", "Necessary madd · 6"], ["g", "Ghunnah"], ["q", "Qalqalah"], ["f", "Ikhfa"], ["c", "Ikhfa shafawi"], ["a", "Idgham with ghunnah"], ["u", "Idgham without ghunnah"], ["w", "Idgham shafawi"], ["i", "Iqlab"], ["d", "Idgham mutajanisayn"], ["b", "Idgham mutaqaribayn"], ["h", "Hamzat wasl"], ["l", "Lam shamsiyyah"], ["s", "Silent letter"]];   // as in the reader's tajweed key
const TJ_KEYCOL = { h: "h", s: "h", l: "h", n: "n", p: "p", m: "m", o: "m", q: "q", c: "c", f: "c", w: "c", i: "c", g: "c", a: "w", u: "w", d: "w", b: "w" };   // which colour each rule is drawn in (the reader's legend)
/* the words' own halo: a warm light glow around the letters (Glow slider, 0 = off) over a thin dark edge, so they stand out from a bright room or a dark one */
const glowCss = () => { const g = S.glow; return `text-shadow:${g > 0 ? `0 0 ${Math.round(6 + 12 * g)}px rgba(255,248,225,${(.95 * g).toFixed(2)}),0 0 ${Math.round(18 + 30 * g)}px rgba(255,222,140,${(.75 * g).toFixed(2)}),` : ""}0 0 ${Math.round(16 * (1 - .7 * g))}px rgba(0,0,0,${(.6 * (1 - .6 * g)).toFixed(2)}),0 0 3px rgba(0,0,0,.75)`; };
const S = { s: 1, a: 1, tr: "en.sahih", bg: "dark", page: "day", bgTest: false, dim: 0, shade: .55, glow: .3, tlit: true, ar: true, trRec: "auto", mode: "listen", view: "float", settings: false, share: false, autohide: true, wakeAt: 0, cur: null, recs: [], ctl: "look", font: "mushaf", tj: true, playing: false, reciter: "ar.alafasy", xr: "", surahs: [], trs: [] };
let tok = 0;
/* ---------- saved settings: what you chose is still chosen next time you open the app (the place you were reading is not saved, a shared link opens where it says) ---------- */
const SAVE_KEYS = ["tr", "page", "dim", "shade", "glow", "tlit", "ar", "trRec", "mode", "view", "autohide", "ctl", "font", "tj", "reciter"], LSK = "gq.settings.v1"; let saveOn = false, saveT = 0;
try { const o = JSON.parse(localStorage.getItem(LSK) || "{}"); for (const k of SAVE_KEYS) if (k in o && typeof o[k] === typeof S[k]) S[k] = o[k]; } catch (e) {}
function saveSettings() { if (!saveOn) return; clearTimeout(saveT); saveT = setTimeout(() => { try { const o = {}; for (const k of SAVE_KEYS) o[k] = S[k]; localStorage.setItem(LSK, JSON.stringify(o)); } catch (e) {} }, 300); }

/* ---------- small helpers ---------- */
const toastEl = $("#toast"); let toastT = 0;
const toast = m => { toastEl.textContent = m; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 2200); };
const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const tjHtml = t => esc(t).replace(/\[([a-z])(?::\d+)?\[/g, '<span class="tj-$1">').replace(/\]/g, "</span>").replace(/\[/g, "");   // the API's "[h:1[ٱ]" markup -> coloured runs
const meta = n => S.surahs[n - 1] || { n, en: "Surah " + n, c: 286, g: 1 };

/* ---------- data ---------- */
const cache = new Map();
const qcfCache = new Map();
async function loadQcf(n) {   // [ayah][word] = [glyph, uthmani, translation, transliteration, page, isEnd], the same data the reader uses
  if (qcfCache.has(n)) return qcfCache.get(n);
  const r = await OFFL.gfetch(`${ASSETS}/quran_data/qcf/${n}.json`); if (!r.ok) throw new Error("glyph data " + r.status);
  const d = await r.json(); qcfCache.set(n, d); return d;
}
async function loadSurah(n, tr, arabic) {
  const k = n + "|" + tr + "|" + arabic; if (cache.has(k)) return cache.get(k);
  const ids = [...(arabic ? ["quran-uthmani", "quran-tajweed"] : []), ...(tr ? [tr] : [])]; if (!ids.length) return {};   // no translation chosen and the glyph data is enough
  const r = await OFFL.gfetch(`${API}/v1/surah/${n}/${ids.map(encodeURIComponent).join("%7C")}`); if (!r.ok) throw new Error("API " + r.status);
  const d = await r.json(), out = {};
  for (const id of ids) out[id] = Object.values((d.quran || {})[id] || {}).sort((a, b) => a.ayah - b.ayah).map(v => v.verse);
  cache.set(k, out); return out;
}

/* ---------- text -> texture: the browser lays the HTML out, SVG carries it onto a canvas ---------- */
let fontB64 = "";
const b64cache = new Map();
async function b64(url) {   // a font file as base64, so it can travel inside the SVG that carries the text
  if (b64cache.has(url)) return b64cache.get(url);
  const u = new Uint8Array(await (await OFFL.gfetch(url)).arrayBuffer()); let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  const v = btoa(s); b64cache.set(url, v); return v;
}
async function amiriFace() { return { fam: ["AQ"], css: `@font-face{font-family:AQ;src:url(data:font/ttf;base64,${await b64("fonts/AmiriQuran-Regular.ttf")})}` }; }
/* the Madani mushaf: each word is one glyph in its own page's font (v4 = colour font with the tajweed colours, v2 = plain). The colour font bakes its black in, so on our light-on-dark text it is flipped
   (invert + hue-rotate keeps the hues), as the reader does at night. */
async function qcfFace(pages, tj, light) {
  let css = ""; const fam = [];
  for (const p of pages) {
    const v2 = await b64(`${ASSETS}/fonts/qcf/v2-p${p}.woff2`); css += `@font-face{font-family:QCF2P${p};src:url(data:font/woff2;base64,${v2}) format("woff2")}`; fam.push("QCF2P" + p);
    let v4 = ""; if (tj) { try { v4 = await b64(`${ASSETS}/fonts/qcf/v4-p${p}.woff2`); } catch (e) {} }
    if (v4) { css += `@font-face{font-family:QCF4P${p};src:url(data:font/woff2;base64,${v4}) format("woff2") tech(color-COLRv1)}`; fam.push("QCF4P" + p); }
    css += `.g.p${p}{font-family:${v4 ? `QCF4P${p},` : ""}QCF2P${p}}`;
  }
  return { fam, css: css + (tj && !light ? ".g{filter:invert(1) hue-rotate(180deg)}" : "") };   // light = dark ink on a pale page, no flip
}
async function htmlCanvas(inner, w, css, face, extra = 48) {
  const host = document.createElement("div"); host.style.cssText = "position:absolute;left:-99999px;top:0;visibility:hidden";
  host.innerHTML = `<div style="width:${w}px;box-sizing:border-box;${css}">${inner}</div>`; document.body.append(host);
  const box = host.firstChild, style = document.createElement("style"); style.textContent = (face ? face.css : "") + TJ_CSS; box.prepend(style);
  if (face) await Promise.all(face.fam.map(f => document.fonts.load("100px " + f, "\uFB51\u0628")));
  const h = Math.min(4096, Math.ceil(box.offsetHeight) + extra);   // a little extra: Arabic marks reach below the line box
  const bb = box.getBoundingClientRect(), rv = [...box.querySelectorAll("[data-rv]")].map(e => { const r = e.getBoundingClientRect(), g = +(e.dataset.rg || 0); return { x: r.left - bb.left - g, y: r.top - bb.top - g, w: r.width + 2 * g, h: r.height + 2 * g, d: +e.dataset.rv, u: +(e.dataset.ru || 700) }; });
  const xhtml = new XMLSerializer().serializeToString(box); host.remove();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}">${xhtml}</foreignObject></svg>`;
  const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); await img.decode();
  const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0); c.rv = rv; return c;
}

/* ---------- the scene ---------- */
const canvas = $("#gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType("local-floor"); renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, .05, 200); camera.position.set(0, 1.6, 0);
const world = new THREE.Group(); scene.add(world);        // backdrops
const verse = new THREE.Group(); scene.add(verse);        // the floating words and the control strip
verse.position.set(0, 0, -2.4);

function panel() { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })); m.renderOrder = 5; verse.add(m); return m; }
function setTex(mesh, cv, w) {
  if (mesh.material.map) mesh.material.map.dispose();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  mesh.material.map = t; mesh.material.needsUpdate = true; mesh.scale.set(w, w * cv.height / cv.width, 1); mesh.visible = true;
}
/* the verse arrives the way it does in the reader's Listen: each word rises a little and comes out of a blur, one after another (45 ms apart), the translation follows.
   One shader does it for the whole picture: a small "delay map" says, for every pixel, when its word starts; no per-frame uploads. */
const RV_FS = `uniform sampler2D map, dmap; uniform float uT, uOut, uRise, uBlur; varying vec2 vUv;
void main() { vec2 d = texture2D(dmap, vUv).rg * 2550.0; float tr = step(850.0, d.y);   // a translation (0.9 s) rises less and is not blurred; words (0.7 s) do both
  float p = clamp((uT - d.x) / max(d.y, 1.0), 0.0, 1.0), e = 1.0 - pow(1.0 - p, 3.0);   // the reader's easing: quick off the mark, a long soft settle
  float bt = clamp(uT / 500.0, 0.0, 1.0), eb = 1.0 - pow(1.0 - bt, 2.0), k = max(1.0 - eb, uOut);   // the whole verse also settles in (a little low and small to its place) and lifts away the same way
  vec2 uv = (vUv - 0.5) / (1.0 - 0.015 * k) + 0.5 + vec2(0.0, uRise * (mix(1.0, 0.5, tr) * (1.0 - e) + 0.62 * k));
  vec4 c = texture2D(map, uv, (1.0 - e) * uBlur * (1.0 - tr));
  gl_FragColor = vec4(c.rgb, c.a * e * eb * (1.0 - uOut));
  #include <colorspace_fragment>
}`;
const RV_VS = "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
function delayMap(cv) {
  const s = 4, w = Math.ceil(cv.width / s), h = Math.ceil(cv.height / s), c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
  g.fillStyle = "rgb(0,70,0)"; g.fillRect(0, 0, w, h);
  for (const r of cv.rv || []) { g.fillStyle = `rgb(${Math.min(255, Math.round(r.d / 10))},${Math.round(r.u / 10)},0)`; const x0 = Math.floor(r.x / s), y0 = Math.floor(r.y / s); g.fillRect(x0, y0, Math.ceil((r.x + r.w) / s) - x0, Math.ceil((r.y + r.h) / s) - y0); }
  const t = new THREE.CanvasTexture(c); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; return t;
}
function setReveal(mesh, cv, w, quiet, base = 0) {
  if (!mesh.userData.rvMat) { mesh.material.dispose(); mesh.userData.rvMat = mesh.material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: null }, dmap: { value: null }, uT: { value: 0 }, uOut: { value: 0 }, uRise: { value: 0 }, uBlur: { value: 3.2 } }, vertexShader: RV_VS, fragmentShader: RV_FS }); }
  const u = mesh.material.uniforms; if (u.map.value) u.map.value.dispose(); if (u.dmap.value) u.dmap.value.dispose();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  u.map.value = t; u.dmap.value = delayMap(cv); u.uRise.value = 20 / cv.height; u.uOut.value = 0;
  mesh.scale.set(w, w * cv.height / cv.width, 1); mesh.visible = true; mesh.userData.out = undefined; mesh.userData.t0 = performance.now() + (quiet ? -6000 : base);
}
let FO = 0;   // when the old verse began to fade out (0 = not fading)
function fadeOutOld() { const now = performance.now(); for (const k of FADE) { const m = P[k]; if (m.visible && m.userData.out === undefined) { m.userData.out = now; if (!FO) FO = now; } } }
function unfade() { FO = 0; for (const k of FADE) P[k].userData.out = undefined; }
const P = { ar: panel(), tl: panel(), tr: panel(), ref: panel(), key: panel(), card: panel(), stage: panel(), ctext: panel(), mark: panel() }; P.mark.renderOrder = 4; P.stage.renderOrder = 5.2; P.ctext.renderOrder = 5.4; Object.values(P).forEach(m => { m.visible = false; });
/* a soft shade behind the words (no edges, just a darker haze) so they stay readable over a bright wall or a window; the app cannot see the room, so this is how it protects legibility */
const shadeCv = document.createElement("canvas"); shadeCv.width = 512; shadeCv.height = 256;
{ const x = shadeCv.getContext("2d"); x.translate(256, 128); x.scale(1, .5); const g = x.createRadialGradient(0, 0, 0, 0, 0, 256); g.addColorStop(0, "rgba(0,0,0,.95)"); g.addColorStop(.55, "rgba(0,0,0,.6)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(-256, -256, 512, 512); }
const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadeCv), transparent: true, depthWrite: false, opacity: S.shade, toneMapped: false })); shade.renderOrder = 3; shade.position.z = -.03; verse.add(shade);
const setShade = v => { S.shade = v; shade.material.opacity = v; shade.visible = v > 0 && S.view === "float"; };
const BAR = { w: 3.2 }; const bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xd5b75b, transparent: true, opacity: .85, depthWrite: false })); bar.renderOrder = 6; verse.add(bar); bar.visible = false;

/* ---------- the book page: the reader's paper, golden frame, calligraphic title and ribbon, drawn the same way ----------
   The verse is laid out by the browser (so Arabic joins and tajweed colours stay right) onto a see-through picture; this puts it on the page: paper with its spine shade and grain, the eight slices of the
   golden frame (img/frame_*@4x.webp, cut exactly as app.css cuts them), and the ribbon bookmark. Day (pale paper) or night (dark), as in the reader. */
const PAGE = {
  day: { a: "#e6e6e2", b: "#f4f4f1", c: "#fbfbf9", ink: "#131313", tr: "#4c4c4c", cite: "#8a7027", gold: "#a58a3a", title: "#131313", name: "#b8932a", ref: "#a07f24", grain: .5, frame: 1, tj: { h: "#9aa3a0", n: "#c0a000", p: "#ff8000", m: "#c00000", o: "#e00000", q: "#20a0ff", c: "#00b000", w: "#4040e0" } },
  night: { a: "#192022", b: "#263032", c: "#2e383a", ink: "#efe9d6", tr: "#b9c1bf", cite: "#cfb35a", gold: "#a58a3a", title: "#f1e6c4", name: "#f6e4a6", ref: "#f3d98a", grain: .18, frame: .92, tj: { h: "#8c9896", n: "#e6c84a", p: "#ffa04a", m: "#ff4a4a", o: "#ff5c5c", q: "#5cc0ff", c: "#4cdc5c", w: "#8c8cff" } }
};
const tjBook = th => { const m = { h: "h", s: "h", l: "h", n: "n", p: "p", m: "m", o: "o", q: "q", c: "c", f: "c", w: "w", i: "c", a: "w", u: "w", d: "w", b: "w", g: "c" }; return Object.entries(m).map(([k, v]) => `.bk .tj-${k}{color:${th.tj[v]}}`).join(""); };
const FRAME = {}; let frameP = null;
const FRAME_DESIGN = { tl: [135, 270], tm: [45, 270], tr: [316, 270], ml: [135, 45], mr: [316, 45], bl: [135, 487], bm: [45, 487], br: [316, 487] };   // the pictures' sizes in app.css
function frameImgs() { return frameP || (frameP = Promise.all(Object.keys(FRAME_DESIGN).map(k => new Promise((res, rej) => { const im = new Image(); im.onload = () => { FRAME[k] = im; res(); }; im.onerror = rej; im.src = `img/frame_${k}@4x.webp`; })))); }
let grain = null;
async function grainTile() {   // the reader's own paper grain (the same fractal noise), drawn one noise-cell per pixel of the picture so it stays very fine
  if (grain) return grain;
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .35  0 0 0 0 .32  0 0 0 0 .27  0 0 0 .5 -.1'/></filter><rect width='180' height='180' filter='url(%23n)'/></svg>";
  const img = new Image(); img.src = "data:image/svg+xml;utf8," + svg; await img.decode();
  const c = document.createElement("canvas"); c.width = c.height = 180; c.getContext("2d").drawImage(img, 0, 0, 180, 180); return (grain = c);
}
async function bookCanvas(text, night) {
  await frameImgs(); const th = PAGE[night ? "night" : "day"], sc = 2.1, f = 24 * sc, ins = 10 * sc, pad = 14 * sc, rbw = 46 * sc, u = f / 30;
  const m = ins + f + pad, pw = text.width + 2 * m, ph = text.height + 2 * m, cw = pw, mx = 36 * sc, my = 40 * sc;
  const c = document.createElement("canvas"); c.width = Math.ceil(cw + 2 * mx); c.height = Math.ceil(ph + 2 * my); const x = c.getContext("2d"), ox = mx, oy = my;
  // the paper, with its shadow
  x.save(); x.shadowColor = "rgba(8,16,14,.5)"; x.shadowBlur = 46 * sc / 2; x.shadowOffsetY = 10 * sc; x.fillStyle = th.c; x.beginPath(); x.roundRect(ox, oy, pw, ph, 8 * sc); x.fill(); x.restore();
  x.save(); x.beginPath(); x.roundRect(ox, oy, pw, ph, 8 * sc); x.clip();
  const g = x.createLinearGradient(ox, 0, ox + pw, 0); g.addColorStop(0, th.a); g.addColorStop(.04, th.b); g.addColorStop(.14, th.c); g.addColorStop(1, th.c); x.fillStyle = g; x.fillRect(ox, oy, pw, ph);
  const sp = x.createLinearGradient(ox, 0, ox + 22 * sc, 0); sp.addColorStop(0, "rgba(0,0,0,.28)"); sp.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = sp; x.fillRect(ox, oy, 22 * sc, ph);   // the shade where the pages meet
  x.globalCompositeOperation = "multiply"; x.globalAlpha = th.grain; x.fillStyle = x.createPattern(await grainTile(), "repeat"); x.fillRect(ox, oy, pw, ph); x.restore();
  // the golden frame
  x.save(); if (night) x.filter = "brightness(.92)"; const x0 = ox + ins, y0 = oy + ins, x1 = ox + pw - ins, y1 = oy + ph - ins, ik = k => FRAME[k].naturalWidth / FRAME_DESIGN[k][0];
  const cut = (k, sx, sy, sw, sh, dx, dy, dw, dh) => x.drawImage(FRAME[k], sx, sy, sw, sh, dx, dy, dw, dh), W = k => FRAME[k].naturalWidth, H = k => FRAME[k].naturalHeight;
  { const k = ik("tl"); cut("tl", 0, 0, 30 * k, 30 * k, x0, y0, f, f); } { const k = ik("tr"); cut("tr", W("tr") - 30 * k, 0, 30 * k, 30 * k, x1 - f, y0, f, f); }
  { const k = ik("bl"); cut("bl", 0, H("bl") - 30 * k, 30 * k, 30 * k, x0, y1 - f, f, f); } { const k = ik("br"); cut("br", W("br") - 30 * k, H("br") - 30 * k, 30 * k, 30 * k, x1 - f, y1 - f, f, f); }
  const tileH = (key, top, xa, xb, ya) => { const k = ik(key), tw = 45 * u; for (let px = xa; px < xb; px += tw) { const w = Math.min(tw, xb - px); cut(key, 0, top ? 0 : H(key) - 30 * k, W(key) * w / tw, 30 * k, px, ya, w, f); } };
  const tileV = (key, left, ya, yb, xa) => { const k = ik(key), th2 = 45 * u; for (let py = ya; py < yb; py += th2) { const h = Math.min(th2, yb - py); cut(key, left ? 0 : W(key) - 30 * k, 0, 30 * k, H(key) * h / th2, xa, py, f, h); } };
  tileH("tm", true, x0 + f, x1 - f, y0); tileH("bm", false, x0 + f, x1 - f, y1 - f); tileV("ml", true, y0 + f, y1 - f, x0); tileV("mr", false, y0 + f, y1 - f, x1 - f); x.restore();
  return { base: c, iw: pw - 2 * (ins + f), ih: ph - 2 * (ins + f) };   // the paper and its frame; the animated stage and the words go on top, inside the frame
}

const SERIF = "'Iowan Old Style','Palatino Linotype',Palatino,Georgia,'Noto Serif',serif";   // translations are set in a book serif, as in the reader
const pad3 = n => String(n).padStart(3, "0");
async function snCss() { return `@font-face{font-family:SurahNames;src:url(data:font/woff2;base64,${await b64("fonts/sura_names.woff2")}) format("woff2")}`; }
const rule = (flip, k = 1) => `<i style="position:relative;flex:0 1 ${Math.round(220 * k)}px;height:${Math.max(1.5, 2 * k)}px;background:linear-gradient(${flip ? 270 : 90}deg,transparent,#d5b75b)"><b style="position:absolute;top:${-6 * k}px;${flip ? "left" : "right"}:${-2 * k}px;width:${13 * k}px;height:${13 * k}px;transform:rotate(45deg);background:#d5b75b"></b></i>`;
const ST = { cv: null, g: null, motes: [], phase: 0, last: 0 }, P2 = Math.PI * 2;
function stageSize(iw, ih) {   // the animated layer inside the frame
  const w = 768, h = Math.max(200, Math.min(2048, Math.round(w * ih / iw)));
  if (!ST.cv || ST.cv.width !== w || ST.cv.height !== h) {
    ST.cv = document.createElement("canvas"); ST.cv.width = w; ST.cv.height = h; ST.g = ST.cv.getContext("2d");
    const t = new THREE.CanvasTexture(ST.cv); t.colorSpace = THREE.SRGBColorSpace; if (P.stage.material.map) P.stage.material.map.dispose(); P.stage.material.map = t; P.stage.material.needsUpdate = true;
    ST.motes = Array.from({ length: Math.round(w * h / 12000) + 16 }, () => ({ x: Math.random(), y: Math.random(), r: .5 + Math.random() * 1.7, v: .00002 + Math.random() * .00005, p: Math.random() * 6.28, tw: Math.random() < .25 }));
  }
}
function stageDraw(dt) {   // the reader's Listen "Ripples" (its default look), drawn the same way
  const pu = Math.max(0, 1 - (performance.now() - (ST.pulseAt || -1e9)) / 1500), g = ST.g, w = ST.cv.width, h = ST.cv.height, night = S.page === "night", col = night ? "222,190,96" : "150,122,40", cx = w / 2, cy = h / 2, R = Math.min(w, h) * .5, u = Math.max(1, w / 800), ph = ST.phase, a = amp + pu * pu * .45;   // a new verse: the light swells and a ring goes out
  g.clearRect(0, 0, w, h);
  { const br = .5 + .5 * Math.sin(ph * .0012), hal = ((night ? .17 : .13) + br * .05 + a * .3) * 1.1, gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * (1.05 + a * .25));   // the breathing halo
    gr.addColorStop(0, `rgba(${col},${hal.toFixed(3)})`); gr.addColorStop(.45, `rgba(${col},${(((night ? .06 : .045) + a * .05) * 1.1).toFixed(3)})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  if (document.fonts && document.fonts.check("20px SurahNames")) { g.save(); g.font = `${Math.round(R * .9)}px SurahNames`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = `rgba(${col},${((night ? .1 : .085) + a * .05).toFixed(3)})`; g.fillText(pad3(S.s), cx, cy); g.restore(); }   // the surah's name
  g.lineJoin = "round"; g.lineCap = "round";
  for (let k = 0; k < 8; k++) {   // rings of light spreading out
    const f = ((ph * .000045 + k / 8) % 1), r = R * .14 + f * Math.max(w, h) * .5 * (1 + a * .12), al = Math.pow(1 - f, 1.3) * (night ? .5 : .4) * (.6 + a * 1.1);
    g.lineWidth = (1.4 + (1 - f) * 1.6) * u; g.strokeStyle = `rgba(${col},${al.toFixed(3)})`; g.beginPath(); g.arc(cx, cy, r, 0, P2); g.stroke();
  }
  if (pu > 0) { const f = 1 - pu, r = R * .2 + f * Math.max(w, h) * .62; g.lineWidth = (2 + pu * 5) * u; g.strokeStyle = `rgba(${col},${(pu * pu * (night ? .8 : .65)).toFixed(3)})`; g.beginPath(); g.arc(cx, cy, r, 0, P2); g.stroke(); }
  const N = 128, base = R * (.3 + .02 * Math.sin(ph * .0012)), buf = S.playing && AN && AN.buf;   // the lobed ring that follows the voice's waveform
  for (let pass = 0; pass < 2; pass++) {
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      const t = (i % N) / N, an = t * P2 - Math.PI / 2, s = buf ? (buf[Math.floor(t * (buf.length - 1))] - 128) / 128 : Math.sin(t * P2 * 8 + ph * .003) * .12 * (.4 + a) + Math.sin(t * P2 * 16 - ph * .002) * .06 * a;
      const r = base * (1 + pass * .16) + s * R * (.22 - pass * .08) * (.5 + a); i ? g.lineTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r) : g.moveTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r);
    }
    g.closePath(); g.lineWidth = (pass ? 1 : 2) * u; g.strokeStyle = `rgba(${col},${((night ? .6 : .5) * (pass ? .55 : 1) * (.6 + a * .9)).toFixed(3)})`; g.stroke();
  }
  for (const m of ST.motes) {   // motes drifting up, a few twinkling
    m.y -= m.v * dt; if (m.y < -.02) { m.y = 1.02; m.x = Math.random(); }
    const tw = m.tw ? Math.max(0, Math.sin(ph * .004 + m.p)) ** 6 : 0, al = ((.22 + .5 * (.5 + .5 * Math.sin(ph * .002 + m.p))) * (night ? .9 : .6) + tw * .6 + a * .2) * .6;
    g.fillStyle = `rgba(${col},${Math.min(1, al).toFixed(3)})`; g.beginPath(); g.arc(m.x * w, m.y * h, m.r * u * (1 + tw * 1.5), 0, P2); g.fill();
  }
  P.stage.material.map.needsUpdate = true;
}
function stageTick(now) { const dt = now - ST.last; if (dt < 33) return; ST.last = now; const sp = S.playing ? 1 : .3; ST.phase += Math.min(64, dt) * sp; stageDraw(Math.min(64, dt) * sp); }   // slow when idle, fuller while it plays
const FADE = ["ar", "tl", "tr", "ref", "ctext"];
function appear(k, delay, quiet) { const m = P[k]; m.userData.out = undefined; m.userData.t0 = performance.now() + (quiet ? -1000 : delay); m.material.opacity = quiet ? 1 : 0; }   // the verse settles in, a part after another
const arOn = () => S.ar || (!S.tr && !S.tlit);   // something must show: with nothing chosen the Arabic does
async function show(quiet) {
  const my = ++tok, m = meta(S.s), book = S.view === "book"; if (!quiet) fadeOutOld();
  const i = S.a - 1; let q = null, qw = null, d;
  if (S.font === "mushaf" || S.tlit) { try { qw = (await loadQcf(S.s))[i]; } catch (e) { qw = null; if (S.font === "mushaf") toast("Couldn't load the mushaf font; showing Amiri Quran"); } }
  if (S.font === "mushaf") q = qw;
  try { d = await loadSurah(S.s, S.tr, !q); } catch (e) { toast("Couldn't load the verse. Check your connection."); unfade(); return; }
  if (my !== tok) return;
  const ar = q ? q.filter(w => !w[5]).map(w => w[1]).join(" ") : d["quran-uthmani"][i] || "", tjv = q ? "" : d["quran-tajweed"][i] || ar, tr = S.tr ? ((d[S.tr] || [])[i] || "") : "", len = ar.length;
  const tl = S.tlit && qw ? qw.filter(w => !w[5]).map(w => w[3] || "").join(" ") : "";   // the Latin letters of each word, from the same glyph data
  S.cur = { s: S.s, a: S.a, ar, tr }; if (S.share) shDraw();   // what the Share card is about
  const gp = book ? 0 : Math.round(36 * S.glow);   // room for the halo inside each picture
  const fs = len <= 40 ? 150 : len <= 90 ? 120 : len <= 200 ? 92 : len <= 400 ? 70 : 56;
  const rtl = RTL.has((S.trs.find(t => t.id === S.tr) || {}).lang);
  let arHtml, arFace, arCss;
  if (q) { const pages = [...new Set(q.map(w => w[4]))]; arFace = await qcfFace(pages, S.tj, book && S.page === "day"); arHtml = q.map((w, k) => `<span class="g p${w[4]}" data-rv="${Math.min(k, 40) * 45}" data-rg="${gp}">${w[0]}</span>`).join(" "); arCss = `font-size:${Math.round(fs * 1.02)}px;line-height:2.1;word-spacing:.18em`; }
  else { arFace = await amiriFace(); arHtml = S.tj ? `<span data-rv="0" data-rg="${gp}">${tjHtml(tjv)}</span>` : esc(ar).split(" ").map((w, k) => `<span data-rv="${Math.min(k, 40) * 45}" data-rg="${gp}">${w}</span>`).join(" "); arCss = `font-family:AQ,serif;font-size:${fs}px;line-height:1.9`; }
  if (my !== tok) return;
  const refTxt = `${esc(m.en.toUpperCase())} · ${S.s}:${S.a}`;
  let cAr, cTl, cTr, cRef, cBook, cText;
  if (book) {   // the reader's page: paper, golden frame, calligraphic title, the verse, ribbon
    try { await document.fonts.load("200px SurahNames", pad3(S.s)); } catch (e) {}   // for the surah name drawn on the animated page
    const night = S.page === "night", th = PAGE[S.page], gold = th.gold, cname = (S.trs.find(t => t.id === S.tr) || {}).name || "", face = { fam: [...arFace.fam, "SurahNames"], css: arFace.css + await snCss() };
    const style = `<style>${tjBook(th)}.scal{display:flex;align-items:center;justify-content:center;gap:34px;margin:6px 0 0}.scal .sn{font-family:SurahNames,serif;font-size:150px;line-height:1.15;color:${th.title};white-space:nowrap${night ? ";text-shadow:0 0 24px rgba(213,183,91,.3)" : ""}}`
      + `.scal i{position:relative;flex:0 1 300px;height:2px;background:linear-gradient(90deg,transparent,${gold})}.scal i:last-child{background:linear-gradient(90deg,${gold},transparent)}.scal i::after{content:"";position:absolute;top:-6px;width:14px;height:14px;transform:rotate(45deg);background:${gold}}.scal i:first-child::after{right:-2px}.scal i:last-child::after{left:-2px}</style>`;
    const head = `<div data-rv="0" style="text-align:center;font-family:SurahNames,serif;font-size:134px;line-height:1.1;color:${th.name}${night ? ";text-shadow:0 0 24px rgba(213,183,91,.3)" : ""}">${pad3(S.s)}</div><div data-rv="120" style="display:flex;align-items:center;justify-content:center;gap:23px;margin:4px 0 30px;font-family:system-ui,sans-serif;font-size:34px;line-height:1;letter-spacing:.16em;color:${th.ref}">${rule(false, .67)}<span>${refTxt}</span>${rule(true, .67)}</div>`;   // the same two lines as on the floating words
    const tlHtml = tl ? `<div data-rv="350" style="font-family:${SERIF};font-style:italic;font-size:54px;line-height:1.45;text-align:center;color:${th.cite};margin-top:24px">${esc(tl)}</div>` : "";
    const trHtml = tr ? `<div data-rv="350" data-ru="900" style="font-family:${SERIF};font-size:62px;line-height:1.65;text-align:center;direction:${rtl ? "rtl" : "ltr"};color:${th.tr};margin-top:26px">${esc(tr)}</div>` + (cname ? `<div data-rv="450" data-ru="900" style="font:600 34px/1 system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:${th.cite};text-align:center;margin-top:22px">${esc(cname)}</div>` : "") : "";
    const text = await htmlCanvas(`${style}<div class="bk">${head}${arOn() ? `<div style="${arCss};text-align:center;direction:rtl;color:${th.ink}">${arHtml}</div>` : ""}${tlHtml}${trHtml}</div>`, 2200, `color:${th.ink};padding:0 20px 24px`, face, 0);
    cBook = await bookCanvas(text, night); cText = text;
  } else {
    try { await document.fonts.load("200px SurahNames", pad3(S.s)); } catch (e) {}
    const snFace = { fam: ["SurahNames"], css: await snCss() };
    [cAr, cTl, cTr, cRef] = await Promise.all([
      arOn() ? htmlCanvas(arHtml, 2400, `${arCss};text-align:center;direction:rtl;color:#fff;padding:${24 + gp}px 60px ${40 + gp}px;${glowCss()}`, arFace) : Promise.resolve(null),
      tl ? htmlCanvas(esc(tl), 2300, `font-family:${SERIF};font-style:italic;font-size:54px;line-height:1.4;text-align:center;color:#f6ebc8;padding:${10 + gp}px 40px;${glowCss()}`) : Promise.resolve(null),
      tr ? htmlCanvas(`<div data-rv="350" data-ru="900" data-rg="${gp}">${esc(tr)}</div>`, 2100, `font-family:${SERIF};font-size:62px;line-height:1.55;text-align:center;direction:${rtl ? "rtl" : "ltr"};color:#fff;padding:${14 + gp}px 40px;${glowCss()}`) : Promise.resolve(null),
      htmlCanvas(`<div style="font-family:SurahNames,serif;font-size:200px;line-height:1.1;letter-spacing:0;color:#f6e4a6">${pad3(S.s)}</div><div style="display:flex;align-items:center;justify-content:center;gap:34px;margin-top:6px">${rule(false)}<span>${refTxt}</span>${rule(true)}</div>`, 1900, `text-align:center;font-family:system-ui,sans-serif;font-size:50px;letter-spacing:.16em;color:#f3d98a;padding:${10 + gp}px;${glowCss()}`, snFace)
    ]);
  }
  if (my !== tok) return;
  if (FO) { const rem = 330 - (performance.now() - FO); if (rem > 0) { await new Promise(r => setTimeout(r, rem)); if (my !== tok) return; } FO = 0; }
  for (const k of ["ar", "tl", "tr", "ref", "card", "stage", "ctext", "mark"]) P[k].visible = false; bookGlow.visible = false;
  shade.visible = !book && S.shade > 0;
  let bot;
  if (book) {
    const cw = cBook.base.width / 667; setTex(P.card, cBook.base, cw); const h = P.card.scale.y, y = Math.max(1.7, .25 + h / 2); P.card.position.set(0, y, 0); P.card.material.opacity = 1;
    setReveal(P.ctext, cText, cText.width / 667, quiet); P.ctext.position.set(0, y, .006); if (!quiet) ST.pulseAt = performance.now();
    stageSize(cBook.iw, cBook.ih); P.stage.scale.set(cBook.iw / 667, cBook.ih / 667, 1); P.stage.position.set(0, y, .003); P.stage.visible = true;
    bar.position.y = y - h / 2 + .27; BAR.w = cBook.iw / 667 * .62; bot = y - h / 2 + .12; bookGlow.position.set(0, y, -.1); bookGlow.scale.set(cw * 1.7, h * 1.5, 1);
  } else {
    if (cAr) setReveal(P.ar, cAr, 3.6, quiet, 120); setTex(P.ref, cRef, 1.9); if (cTr) setReveal(P.tr, cTr, 3.0, quiet, 0); P.tr.visible = !!cTr; appear("ref", 0, quiet);
    const y0 = 1.65, hA = cAr ? P.ar.scale.y : 0;
    P.ar.position.set(0, y0, 0); P.ref.position.set(0, y0 + hA / 2 + .1 + P.ref.scale.y / 2, 0);
    let low = y0 - hA / 2;   // the lines below the Arabic stack downwards: transliteration, then translation
    if (cTl) { setTex(P.tl, cTl, 2.8); P.tl.visible = true; P.tl.position.set(0, low - .04 - P.tl.scale.y / 2, 0); low = P.tl.position.y - P.tl.scale.y / 2; appear("tl", 420, quiet); }
    if (cTr) { P.tr.position.set(0, low - .06 - P.tr.scale.y / 2, 0); low = P.tr.position.y - P.tr.scale.y / 2; }
    bar.position.y = low - .12; BAR.w = 3.2;   // at the bottom of the words, as on the book card
    const top = P.ref.position.y + P.ref.scale.y / 2; bot = low; shade.position.y = (top + bot) / 2; shade.scale.set(5.6, (top - bot) * 1.5 + 1.0, 1);
  }
  strip.position.y = Math.max(.4, Math.min(1.0, bot - .5));   // the controls stay below a long verse
}

/* ---------- audio, and the level of the voice ---------- */
const au = $("#au"); let AN = null, amp = 0;
function anInit() {
  if (AN !== null) return;
  try { const C = window.AudioContext || window.webkitAudioContext, ctx = new C(), src = ctx.createMediaElementSource(au), an = ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = .72; src.connect(an); an.connect(ctx.destination); AN = { ctx, an, buf: new Uint8Array(an.fftSize) }; } catch (e) { AN = false; }
}
function level() {
  if (!AN || au.paused || AN.ctx.state !== "running") return au.paused ? 0 : .2 + .12 * Math.sin(performance.now() * .003);
  AN.an.getByteTimeDomainData(AN.buf); let sum = 0; for (let i = 0; i < AN.buf.length; i += 2) { const v = (AN.buf[i] - 128) / 128; sum += v * v; }
  return Math.min(1, Math.sqrt(sum / (AN.buf.length / 2)) * 3.4);
}
/* each verse plays up to two voices, one after the other: the Arabic reciter (can be off) and a translation voice (off, auto = the translation's language, or a chosen one). Both off plays the default reciter. */
const REC = new Map(); S.trRecs = [];
const recUrl = (id, gl) => `${AUDIO}/${id}/mp3/${REC.get(id) || "128"}kbs/${gl}.mp3`;
const trLang = () => (S.trs.find(t => t.id === S.tr) || {}).lang || "";
function trVoice() { if (S.trRec === "auto") { const l = trLang(); return l ? (S.trRecs.find(r => r.lang === l) || {}).id || "" : ""; } return S.trRec || ""; }
function voices() { const gl = meta(S.s).g + S.a - 1, out = []; if (S.reciter) out.push(recUrl(S.reciter, gl)); const t = trVoice(); if (t) out.push(recUrl(t, gl)); if (!out.length) out.push(recUrl("ar.alafasy", gl)); return out; }
const audioUrl = () => voices()[0];
async function loadRecs() {   // the reciters that have an mp3 (best bitrate first), as the reader lists them
  try {
    const d = (await (await OFFL.gfetch(`${API}/v2/list/recitor`, { net: true })).json()).list || {}, rank = ["mp3-128", "mp3-192", "mp3-64", "mp3-48", "mp3-40", "mp3-32"], bad = ["inactive", "disabled"];
    const all = Object.entries(d).map(([id, v]) => { const k = rank.find(r => v.media && v.media[r] && !bad.includes(v.media[r].status)); return k ? { id, lang: v.language_code, name: v.english_name || v.name || id, kbs: k.split("-")[1] } : null; }).filter(Boolean);
    all.forEach(r => REC.set(r.id, r.kbs));
    S.recs = all.filter(r => r.lang === "ar").sort((a, b) => (a.id === "ar.alafasy" ? -1 : b.id === "ar.alafasy" ? 1 : a.name.localeCompare(b.name)));
    S.trRecs = all.filter(r => r.lang !== "ar").sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
    $("#selR").innerHTML = `<option value="">Off</option>` + S.recs.map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join(""); $("#selR").value = S.reciter;
    $("#selTR").innerHTML = `<option value="">Off</option><option value="auto">Auto (the translation's language)</option>` + S.trRecs.map(r => `<option value="${r.id}">${r.lang.toUpperCase()} · ${esc(r.name)}</option>`).join(""); $("#selTR").value = S.trRec;
  } catch (e) {}
}
const recName = id => id === "" ? "Off" : id === "auto" ? "Auto" + (trVoice() ? ": " + ((S.trRecs.find(r => r.id === trVoice()) || {}).name || "") : " (needs a translation with a voice)") : (S.recs.concat(S.trRecs).find(r => r.id === id) || {}).name || id;
function setReciter(id) { saveSettings(); S.reciter = id; $("#selR").value = id; if (S.playing) playNow(); toast("Reciter: " + recName(id)); }
function setTrRec(id) { saveSettings(); S.trRec = id; $("#selTR").value = id; if (S.playing) playNow(); toast("Translation voice: " + recName(id)); }
let playTok = 0;
async function playNow() {
  anInit(); if (AN && AN.ctx.state !== "running") AN.ctx.resume().catch(() => {});
  const my = ++playTok; S.queue = voices(); S.seg = 0; S.playing = true; draw(); const src = await OFFL.audioSrc(S.queue[0]); if (my !== playTok) return; au.src = src;   // a saved recitation plays from the headset
  try { await au.play(); } catch (e) { S.playing = false; draw(); toast(e && e.name === "NotAllowedError" ? "Tap play to start the recitation" : "Couldn't play this recitation"); }
}
function pause() { playTok++; S.playing = false; au.pause(); draw(); }
const nextVoice = () => { if (S.seg + 1 < (S.queue || []).length) { const my = ++playTok, i = ++S.seg; OFFL.audioSrc(S.queue[i]).then(src => { if (my !== playTok) return; au.src = src; au.play().catch(() => {}); }); return true; } return false; };
au.addEventListener("ended", () => { if (S.playing && !nextVoice()) step(1, true); });
au.addEventListener("error", () => { if (S.playing && nextVoice()) return; if (S.playing) { S.playing = false; draw(); toast("This recitation file isn't available"); } });

async function go(s, a, play) {
  s = Math.max(1, Math.min(114, s)); a = Math.max(1, Math.min(meta(s).c, a)); S.s = s; S.a = a; syncHud();
  const p = show(); if (play === true || (play !== false && S.playing)) playNow(); await p;
}
function step(dir, play) {
  let s = S.s, a = S.a + dir;
  if (a > meta(s).c) { if (s === 114) { pause(); return; } s++; a = 1; } else if (a < 1) { if (s === 1) return; s--; a = meta(s).c; }
  go(s, a, play ? true : undefined);
}
const toggle = () => { if (S.playing) pause(); else playNow(); };

/* ---------- backdrops ---------- */
const glowCv = document.createElement("canvas"); glowCv.width = glowCv.height = 256;
const bookGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCv), transparent: true, depthWrite: false, toneMapped: false })); bookGlow.renderOrder = 2; bookGlow.visible = false; verse.add(bookGlow);
function pageBack() {   // the reader's page background: a soft gradient with the faint lattice of overlapping circles, and a glow under the book
  const g = new THREE.Group(), gc = document.createElement("canvas"); gc.width = 16; gc.height = 256;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), side: THREE.BackSide, depthWrite: false, toneMapped: false }));
  const lc = document.createElement("canvas"); lc.width = lc.height = 224; const lt = new THREE.CanvasTexture(lc); lt.wrapS = lt.wrapT = THREE.RepeatWrapping; lt.repeat.set(73, 15); lt.anisotropy = 4;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 9, 72, 1, true), new THREE.MeshBasicMaterial({ map: lt, transparent: true, side: THREE.BackSide, depthWrite: false, toneMapped: false })); wall.position.y = 3;
  dome.material.map.colorSpace = lt.colorSpace = bookGlow.material.map.colorSpace = THREE.SRGBColorSpace; g.add(dome, wall);
  g.userData.paint = night => {
    const x = gc.getContext("2d"), gr = x.createLinearGradient(0, 0, 0, 256); (night ? [[0, "#1d2a2d"], [.45, "#141e20"], [1, "#0d1516"]] : [[0, "#6f8584"], [.4, "#a3b3ab"], [1, "#ced8ce"]]).forEach(([o, c]) => gr.addColorStop(o, c)); x.fillStyle = gr; x.fillRect(0, 0, 16, 256);
    const y = lc.getContext("2d"); y.clearRect(0, 0, 224, 224); y.strokeStyle = night ? "rgba(222,190,96,.08)" : "rgba(255,255,255,.14)"; y.lineWidth = 1.8;
    for (const [cx, cy, r] of [[112, 112, 68], [0, 0, 68], [224, 0, 68], [0, 224, 68], [224, 224, 68], [112, 112, 12]]) { y.beginPath(); y.arc(cx, cy, r, 0, 7); y.stroke(); }
    dome.material.map.needsUpdate = true; lt.needsUpdate = true;
    const q = glowCv.getContext("2d"), rg = q.createRadialGradient(128, 128, 0, 128, 128, 128); rg.addColorStop(0, night ? "rgba(213,183,91,.16)" : "rgba(255,243,205,.5)"); rg.addColorStop(.68, "rgba(255,243,205,0)"); q.clearRect(0, 0, 256, 256); q.fillStyle = rg; q.fillRect(0, 0, 256, 256); bookGlow.material.map.needsUpdate = true;
  };
  g.userData.paint(S.page === "night"); return g;
}
const dimmer = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false })); dimmer.position.y = 1.6; dimmer.renderOrder = 1; dimmer.visible = false; scene.add(dimmer);   // darkens the room behind the words (it dims your real room in mixed reality too)
const setDim = v => { S.dim = v; dimmer.material.opacity = v; dimmer.visible = v > 0 && S.bg === "passthrough"; };   // it dims your own room (mixed reality)
const BACK = { dark: { g: new THREE.Group(), bg: 0x06080b }, page: { g: pageBack(), bg: S.page === "night" ? 0x141e20 : 0xa3b3ab }, passthrough: { g: new THREE.Group(), bg: null } };   // your own room (nothing drawn into it), plain dark if a headset has no passthrough, the reader's page in the browser preview
Object.values(BACK).forEach(b => { b.g.visible = false; world.add(b.g); });
function autoBg() { if (S.bgTest) return; setBg(S.xr ? "passthrough" : "dark"); }   // (the flat browser preview has a dark page behind it)   // your own room in mixed reality (floating words and the book card alike: nothing around them); plain dark in a closed VR headset
function setPage(p) {
  S.page = p; BACK.page.g.userData.paint(p === "night"); BACK.page.bg = p === "night" ? 0x141e20 : 0xa3b3ab; if (S.bg === "page") scene.background = new THREE.Color(BACK.page.bg); syncAll(); if (S.settings) spDraw(); show(); toast(p === "night" ? "Night theme" : "Day theme");
}
function setBg(id) {
  if (!BACK[id]) id = "dark"; S.bg = id; setDim(S.dim); Object.entries(BACK).forEach(([k, b]) => { b.g.visible = k === id; });
  scene.background = BACK[id].bg === null ? null : new THREE.Color(BACK[id].bg); draw();
}

/* ---------- the floating control strip (look down in a headset, or click it in the browser) ---------- */
const stripCv = document.createElement("canvas"); stripCv.width = 1500; stripCv.height = 260;
const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5 * 260 / 1500), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(stripCv), transparent: true, depthWrite: false, toneMapped: false })); strip.renderOrder = 8;
strip.position.set(0, 1.0, 1.0); strip.rotation.x = -.5; strip.scale.setScalar(.8); verse.add(strip);
strip.add(P.key);
const BTN = ["prev", "play", "next", "mode", "view", "share", "gear"];   // previous, play, next, Listen / Read, floating words / book card, share, settings
/* The strip tucks away after IDLE ms without a touch on it (Settings > Display > Hide the controls when idle, on by default) and leaves a small chevron where it was; a tap on the
   chevron, a press on a button, a key, a squeeze or a long press brings it back, and so does looking down again (in "look down" mode). A plain tap on the verse does not (it turns the verse).
   Open Settings or Share keep it up. */
const IDLE = 6000, wake = () => { S.wakeAt = performance.now(); };
const hCv = document.createElement("canvas"); hCv.width = 320; hCv.height = 110;
{ const x = hCv.getContext("2d"); x.fillStyle = "rgba(30,28,25,.78)"; x.beginPath(); x.roundRect(6, 6, 308, 98, 49); x.fill(); x.strokeStyle = "rgba(255,255,255,.35)"; x.lineWidth = 4; x.stroke();
  x.strokeStyle = "#d5b75b"; x.lineWidth = 9; x.lineCap = "round"; x.lineJoin = "round"; x.beginPath(); x.moveTo(125, 68); x.lineTo(160, 40); x.lineTo(195, 68); x.stroke(); }
const handle = new THREE.Mesh(new THREE.PlaneGeometry(.26, .26 * 110 / 320), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hCv), transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
handle.renderOrder = 8; handle.position.set(0, 1.0, 1.0); handle.rotation.x = -.5; handle.visible = false; verse.add(handle); handle.material.map.colorSpace = THREE.SRGBColorSpace;
function draw() {
  const x = stripCv.getContext("2d"), W = 1500, H = 260; x.clearRect(0, 0, W, H);
  x.fillStyle = "rgba(30,28,25,.78)"; x.beginPath(); x.roundRect(8, 8, W - 16, H - 16, 120); x.fill(); x.strokeStyle = "rgba(255,255,255,.35)"; x.lineWidth = 4; x.stroke();
  BTN.forEach((b, i) => {
    const cx = (i + .5) * W / BTN.length, cy = H / 2, r = 66, on = b === "play" || (b === "view" && S.view === "book") || (b === "share" && S.share) || (b === "gear" && S.settings);
    x.fillStyle = b === "play" ? "#d5b75b" : "rgba(255,255,255,.14)"; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); if (on && b !== "play") { x.strokeStyle = "#d5b75b"; x.lineWidth = 6; x.stroke(); }
    x.fillStyle = b === "play" ? "#26200f" : "#f1ece0"; x.strokeStyle = x.fillStyle; x.lineWidth = 8; x.lineCap = "round"; x.lineJoin = "round";
    if (b === "prev" || b === "next") { const d = b === "prev" ? -1 : 1; x.beginPath(); x.moveTo(cx - d * 22, cy - 30); x.lineTo(cx + d * 22, cy); x.lineTo(cx - d * 22, cy + 30); x.closePath(); x.fill(); x.fillRect(cx + d * 30 - 5, cy - 30, 10, 60); }
    if (b === "play") { if (S.playing) { x.fillRect(cx - 24, cy - 32, 16, 64); x.fillRect(cx + 8, cy - 32, 16, 64); } else { x.beginPath(); x.moveTo(cx - 18, cy - 34); x.lineTo(cx + 34, cy); x.lineTo(cx - 18, cy + 34); x.closePath(); x.fill(); } }
    if (b === "mode") {   // a tap: a pointing hand with ripples at the fingertip; the badge says what the tap does (next verse, or play / pause)
      x.save(); x.translate(cx - 4, cy + 6); x.scale(.82, .82); x.lineWidth = 8;
      x.beginPath(); x.moveTo(-20, 8); x.lineTo(-20, -26); x.arc(-12, -26, 8, Math.PI, 0); x.lineTo(-4, -6);
      x.arc(3, -6, 7, Math.PI, 0); x.arc(17, -6, 7, Math.PI, 0); x.lineTo(24, 14); x.quadraticCurveTo(24, 36, 6, 36); x.lineTo(-4, 36); x.quadraticCurveTo(-14, 36, -22, 24); x.lineTo(-30, 8); x.quadraticCurveTo(-26, 2, -20, 8); x.stroke();
      x.lineWidth = 6; [18, 31].forEach(r => { x.beginPath(); x.arc(-12, -34, r, -Math.PI * .83, -Math.PI * .17); x.stroke(); });   // the ripples
      x.restore();
      const bx = cx + 40, by = cy + 38; x.fillStyle = "#d5b75b"; x.beginPath(); x.arc(bx, by, 25, 0, 7); x.fill(); x.fillStyle = x.strokeStyle = "#26200f"; x.lineWidth = 7;
      if (S.mode === "listen") { x.beginPath(); x.moveTo(bx - 14, by - 11); x.lineTo(bx - 2, by); x.lineTo(bx - 14, by + 11); x.closePath(); x.fill(); x.fillRect(bx + 4, by - 11, 5, 22); x.fillRect(bx + 12, by - 11, 5, 22); }
      else { x.beginPath(); x.moveTo(bx - 8, by - 13); x.lineTo(bx + 7, by); x.lineTo(bx - 8, by + 13); x.stroke(); }
    }
    if (b === "view") {
      if (S.view === "book") { x.beginPath(); x.roundRect(cx - 38, cy - 30, 76, 60, 10); x.stroke(); x.lineWidth = 6; [-12, 2, 16].forEach(dy => { x.beginPath(); x.moveTo(cx - 22, cy + dy); x.lineTo(cx + 22, cy + dy); x.stroke(); }); }
      else { x.setLineDash([11, 9]); x.beginPath(); x.roundRect(cx - 38, cy - 30, 76, 60, 10); x.stroke(); x.setLineDash([]); x.fillRect(cx - 18, cy - 4, 36, 8); }
    }
    if (b === "share") { x.save(); x.translate(cx - 38, cy - 38); x.scale(3.2, 3.2); x.lineWidth = 2.4; x.stroke(new Path2D("M20.5 11.5L13.5 5v3.5C8 9 4.8 12.4 3.8 18.8c2.6-3.3 5.8-4.6 9.7-4.6v3.5z")); x.restore(); }   // the reader's curved Share arrow
    if (b === "gear") { x.beginPath(); x.arc(cx, cy, 17, 0, 7); x.stroke(); x.lineWidth = 11; for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4; x.beginPath(); x.moveTo(cx + Math.cos(t) * 27, cy + Math.sin(t) * 27); x.lineTo(cx + Math.cos(t) * 38, cy + Math.sin(t) * 38); x.stroke(); } }
  });
  strip.material.map.needsUpdate = true;
}
/* what a tap does: by default it plays / pauses (user decision, 10 Nov 2026); the mode button can make a tap turn to the next verse instead (previous: the strip, a hand flick, the controller, the arrow keys). */
const MODES = [["read", "A tap turns to the next verse"], ["listen", "A tap plays or pauses"]];
function setMode(m) {
  S.mode = m; saveSettings(); if (m !== "listen" && S.playing) pause(); $("#selM").value = m; draw();
  toast(MODES.find(x => x[0] === m)[1]);
}
function tapVerse() { if (S.mode === "listen") toggle(); else step(1); }   // by default a tap plays / pauses (user decision, 10 Nov 2026); the mode button can make a tap turn to the next verse instead
function tapAnywhere() { if (S.mode === "listen") toggle(); else step(1); }
function press(b) {
  wake();
  if (b === "prev") step(-1); else if (b === "next") step(1); else if (b === "play") toggle();   else if (b === "mode") setMode(MODES[(MODES.findIndex(x => x[0] === S.mode) + 1) % MODES.length][0]);
  else if (b === "view") setView(S.view === "float" ? "book" : "float");
  else if (b === "share") toggleShare();
  else if (b === "gear") toggleSettings();
}
/* ---------- the settings panel: floats to the right of the verse (open it with the cog on the strip); pinch or click its buttons ----------
   Surah, verse, translation (or none), reciter, look, font and tajweed, and, for floating words, the glow, the shade and the dim. Previous / play / next stay on the strip. */
const SW = 1300, SH = 1040, spCv = document.createElement("canvas"); spCv.width = SW; spCv.height = SH;
const sp = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3 * SH / SW), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(spCv), transparent: true, depthWrite: false, toneMapped: false }));
sp.renderOrder = 9; sp.position.set(1.45, 1.3, 1.1); sp.rotation.y = -.72; sp.visible = false; verse.add(sp); sp.material.map.colorSpace = THREE.SRGBColorSpace;
const SPS = { page: "main", tab: "read", pg: 0, lang: "" }; let HIT = [], glowT = 0;
/* ---------- Offline tab: save a surah or the whole Qur'an on the headset (offline.js does the work) ---------- */
const OFFCTX = { meta, recUrl, API, ASSETS }, OS = { scope: "surah", rec: true, sure: 0 }, OF = OFFL.OFF;
const offNs = () => OS.scope === "whole" ? Array.from({ length: 114 }, (_, i) => i + 1) : [S.s];
const offOpts = () => { const ar = OS.rec ? (S.reciter || (trVoice() ? "" : "ar.alafasy")) : "", tv = OS.rec ? trVoice() : ""; return { tr: S.tr, tj: S.tj && S.font === "mushaf", arabicVoice: ar, transVoice: tv, voices: [ar, tv].filter(Boolean) }; };
async function offEst() {   // the size, worked out on a few real files, before anything is saved
  const o = offOpts(), key = [OS.scope, S.s, OS.rec, o.arabicVoice, o.transVoice, o.tr, o.tj].join("|"); if (OF.estFor === key) return; OF.estFor = key; OF.est = null;
  let b = 0; try { b = await OFFL.estimate(OFFCTX, offNs(), o); } catch (e) {}
  if (OF.estFor === key) { OF.est = b; if (S.settings && SPS.tab === "offline" && SPS.page === "main") spDraw(); }
}
OF.onChange = () => { if (S.settings && SPS.tab === "offline" && SPS.page === "main") spDraw(); };
const offStart = () => OFFL.start(OFFCTX, OFFL.plan(OFFCTX, offNs(), offOpts()));
const langName = c => { try { return new Intl.DisplayNames(["en"], { type: "language" }).of(c) || c; } catch (e) { return c; } };
const trName = () => { const t = S.trs.find(x => x.id === S.tr); return S.tr ? (t ? `${langName(t.lang)} · ${t.name}` : S.tr) : "None"; };
function syncAll() {
  saveSettings(); syncHud(); const set = (id, v) => { const e = $(id); if (e) e.value = v; };
  set("#selT", S.tr); set("#selF", S.font); set("#selV", S.view); set("#selR", S.reciter); set("#selPg", S.page); set("#selTR", S.trRec); $("#cTl").checked = S.tlit; $("#cAr").checked = S.ar; $("#cAh").checked = S.autohide; set("#selM", S.mode); set("#selC", S.ctl);
  set("#rGlow", Math.round(S.glow * 100)); set("#rShade", Math.round(S.shade * 100)); set("#rDim", Math.round(S.dim * 100)); $("#cTj").checked = S.tj;
}
function setView(v) { S.view = v; autoBg(); setShade(S.shade); syncAll(); draw(); if (S.settings) spDraw(); show(); toast(v === "book" ? "Book card" : "Floating words"); }
function toggleSettings(on = !S.settings) {
  S.settings = on; sp.visible = on; if (on && S.share) toggleShare(false); wake(); draw();
  if (!on) { if (!S.ar && !S.tr && !S.tlit) { S.ar = true; syncAll(); show(); } return; }   // closed with nothing chosen to show: the Arabic comes back
  SPS.page = "main"; spDraw();
  if (!renderer.xr.isPresenting) { yaw = -.5; pitch = 0; }   // in the browser, turn to face it
}
function pickerDef() {
  const done = (f) => () => { f(); SPS.page = "main"; spDraw(); };
  switch (SPS.page) {
    case "surah": return { title: "Surah", cols: 3, rows: 7, items: S.surahs.map(s => ({ l: `${s.n}. ${s.en}`, sel: s.n === S.s, f: done(() => go(s.n, 1)) })) };
    case "verse": return { title: `Verse (1 to ${meta(S.s).c})`, cols: 6, rows: 6, items: Array.from({ length: meta(S.s).c }, (_, k) => ({ l: String(k + 1), sel: k + 1 === S.a, f: done(() => go(S.s, k + 1)) })) };
    case "trlang": {
      const langs = [...new Set(S.trs.map(t => t.lang))].sort((a, b) => langName(a).localeCompare(langName(b))), cur = (S.trs.find(t => t.id === S.tr) || {}).lang;
      return { title: "Translation: choose a language", cols: 3, rows: 7, items: [{ l: "None", sel: !S.tr, f: done(() => { S.tr = ""; syncAll(); show(); }) }, ...langs.map(c => ({ l: langName(c), sel: c === cur, f: () => { SPS.page = "tr"; SPS.lang = c; SPS.pg = -1; spDraw(); } }))] };
    }
    case "tr": return { title: langName(SPS.lang), back: "trlang", cols: 1, rows: 7, items: S.trs.filter(t => t.lang === SPS.lang).map(t => ({ l: t.name, sel: t.id === S.tr, f: done(() => { S.tr = t.id; syncAll(); show(); }) })) };
    case "tjkey": { const pal = PAGE[S.view === "book" ? S.page : "night"].tj; return { title: "Tajweed colour key", cols: 2, rows: 9, flat: true, items: TJ_RULES.map(([k, n]) => ({ l: n, dot: pal[TJ_KEYCOL[k]], f: () => {} })) }; }
    case "rec": return { title: "Arabic reciter", cols: 2, rows: 7, items: [{ l: "Off (translation voice only)", sel: !S.reciter, f: done(() => setReciter("")) }, ...S.recs.map(r => ({ l: r.name, sel: r.id === S.reciter, f: done(() => setReciter(r.id)) }))] };
    case "trrec": return { title: "Translation voice", cols: 2, rows: 7, items: [{ l: "Off", sel: !S.trRec, f: done(() => setTrRec("")) }, { l: "Auto (the translation's language)", sel: S.trRec === "auto", f: done(() => setTrRec("auto")) }, ...S.trRecs.map(r => ({ l: `${langName(r.lang)} · ${r.name}`, sel: r.id === S.trRec, f: done(() => setTrRec(r.id)) }))] };
  }
  return null;
}
function spDraw() {
  const x = spCv.getContext("2d"); HIT = []; x.clearRect(0, 0, SW, SH);
  x.fillStyle = "rgba(28,26,23,.9)"; x.beginPath(); x.roundRect(8, 8, SW - 16, SH - 16, 56); x.fill(); x.strokeStyle = "rgba(255,255,255,.35)"; x.lineWidth = 4; x.stroke(); x.textBaseline = "middle";
  const SANS = "system-ui, sans-serif";
  const txt = (s, X, Y, font, col, al = "left", maxw = 0) => { x.font = font; x.fillStyle = col; x.textAlign = al; let t = String(s); if (maxw) while (t.length > 1 && x.measureText(t).width > maxw) t = t.slice(0, -2) + "…"; x.fillText(t, X, Y); };
  const btn = (X, Y, W, H, label, fn, o = {}) => {
    if (!o.flat) { x.fillStyle = o.on ? "rgba(213,183,91,.3)" : "rgba(255,255,255,.12)"; x.beginPath(); x.roundRect(X, Y, W, H, Math.min(30, H / 2.4)); x.fill(); if (o.on) { x.strokeStyle = "#d5b75b"; x.lineWidth = 4; x.stroke(); } }
    if (o.dot) { x.fillStyle = o.dot; x.beginPath(); x.arc(X + 34, Y + H / 2, 17, 0, 7); x.fill(); }
    txt(label, o.dot ? X + 72 : o.left ? X + 26 : X + W / 2, Y + H / 2 + 2, o.font || "500 31px " + SANS, o.on ? "#f6e3a6" : "#f1ece0", o.left || o.dot ? "left" : "center", W - (o.dot ? 90 : 52)); HIT.push({ X, Y, W, H, fn });
  };
  const pk = pickerDef();
  if (pk) {   // a list to choose from
    const per = pk.cols * pk.rows, pages = Math.max(1, Math.ceil(pk.items.length / per));
    if (SPS.pg < 0) { const k = pk.items.findIndex(i => i.sel); SPS.pg = k < 0 ? 0 : Math.floor(k / per); } SPS.pg = Math.max(0, Math.min(pages - 1, SPS.pg));
    btn(40, 24, 190, 70, "‹ Back", () => { SPS.page = pk.back || "main"; SPS.pg = pk.back ? -1 : 0; spDraw(); }); txt(pk.title, SW / 2 + 90, 60, "700 38px " + SANS, "#d5b75b", "center", 900);
    const gap = 14, cw = (SW - 80 - gap * (pk.cols - 1)) / pk.cols, ch = (SH - 130 - 150 - gap * (pk.rows - 1)) / pk.rows;
    pk.items.slice(SP_PAGE(pk), SP_PAGE(pk) + per).forEach((it, k) => { const c = k % pk.cols, r = Math.floor(k / pk.cols); btn(40 + c * (cw + gap), 130 + r * (ch + gap), cw, ch, it.l, it.f, { on: it.sel, left: pk.cols < 6, dot: it.dot, flat: pk.flat, font: `500 ${pk.cols >= 6 ? 34 : 29}px ${SANS}` }); });
    if (pk.flat) return;
    btn(40, SH - 112, 300, 76, "◀ Previous", () => { SPS.pg = Math.max(0, SPS.pg - 1); spDraw(); }); btn(SW - 340, SH - 112, 300, 76, "Next ▶", () => { SPS.pg = Math.min(pages - 1, SPS.pg + 1); spDraw(); });
    txt(`${SPS.pg + 1} of ${pages}`, SW / 2, SH - 74, "500 30px " + SANS, "#cfc8b6", "center"); return;
  }
  txt("Settings", 60, 60, "700 44px " + SANS, "#d5b75b"); btn(SW - 230, 24, 190, 70, "Close", () => toggleSettings(false));
  const TABS = [["read", "Reading"], ["text", "Text"], ["audio", "Audio"], ["look", "Display"], ["offline", "Offline"]]; if (SUPPORT_ON && IAP.state === "ready") TABS.push(["support", "Support"]);   // HIDDEN on purpose (SUPPORT_ON = false): no donation UI and no store call until it is switched back on, maybe as a Pro later
  if (SPS.tab === "support" && !(SUPPORT_ON && IAP.state === "ready")) SPS.tab = "read";
  const tw = (SW - 80 - (TABS.length - 1) * 14) / TABS.length;   // each tab holds one kind of choice
  TABS.forEach(([k, l], i) => btn(40 + i * (tw + 14), 112, tw, 76, l, () => { SPS.tab = k; if (k === "support") iapLoad(); spDraw(); }, { on: SPS.tab === k, font: "600 29px " + SANS }));
  const LB = "500 29px " + SANS; let Y = 230; const BH = 84, PITCH = 118;
  const head = s => { Y += 14; txt(s.toUpperCase(), 60, Y + 14, "600 24px " + SANS, "#d5b75b"); const w = x.measureText(s.toUpperCase()).width; x.fillStyle = "rgba(213,183,91,.3)"; x.fillRect(60 + w + 24, Y + 13, SW - 120 - w - 24, 2); Y += 58; };
  const row = lab => { const y = Y; if (lab) txt(lab, 60, y + BH / 2 + 2, LB, "#cfc8b6"); Y += PITCH; return y; };
  const hint = s => { txt(s, 60, Y - 16, "400 27px " + SANS, "#9a9484"); Y += 30; };
  const seg = (y, opts) => { const n = opts.length, gap = 14, w = (910 - gap * (n - 1)) / n; opts.forEach(([l, on, fn], k) => btn(330 + k * (w + gap), y, w, BH, l, fn, { on })); };
  const drill = (lab, val, page) => { const y = row(lab); btn(330, y, 910, BH, val + "   ›", () => { SPS.page = page; SPS.pg = -1; spDraw(); }, { left: true }); };
  const slider = (label, val, set) => {
    const y = row(label), X0 = 330, X1 = 1130; x.fillStyle = "rgba(255,255,255,.18)"; x.beginPath(); x.roundRect(X0, y + BH / 2 - 6, X1 - X0, 12, 6); x.fill();
    x.fillStyle = "#d5b75b"; x.beginPath(); x.roundRect(X0, y + BH / 2 - 6, Math.max(12, (X1 - X0) * val), 12, 6); x.fill(); x.beginPath(); x.arc(X0 + (X1 - X0) * val, y + BH / 2, 21, 0, 7); x.fill();
    txt(Math.round(val * 100) + "%", 1240, y + BH / 2 + 2, "500 30px " + SANS, "#f1ece0", "right"); HIT.push({ X: X0 - 26, Y: y, W: X1 - X0 + 52, H: BH, fn: px => set(Math.max(0, Math.min(1, (px - X0) / (X1 - X0)))) });
  };
  if (SPS.tab === "read") {
    head("Go to");
    drill("Surah", `${S.s}. ${meta(S.s).en}`, "surah");
    { const y = row("Verse"); btn(330, y, 150, BH, "◀", () => step(-1)); btn(500, y, 560, BH, `${S.a} of ${meta(S.s).c}   ›`, () => { SPS.page = "verse"; SPS.pg = -1; spDraw(); }); btn(1080, y, 160, BH, "▶", () => step(1)); }
    head("A tap on the verse");
    seg(row(""), [["Turns to the next verse", S.mode !== "listen", () => { setMode("read"); spDraw(); }], ["Plays or pauses", S.mode === "listen", () => { setMode("listen"); spDraw(); }]]);
  } else if (SPS.tab === "text") {
    head("What to show");
    seg(row("Show"), [["Arabic text", S.ar, () => { S.ar = !S.ar; syncAll(); spDraw(); show(); }], ["Transliteration", S.tlit, () => { S.tlit = !S.tlit; syncAll(); spDraw(); show(); }]]);
    drill("Translation", trName(), "trlang");
    hint("At least one of the three always shows.");
    head("Arabic style");
    seg(row("Font"), [["Mushaf (Madani)", S.font === "mushaf", () => { S.font = "mushaf"; syncAll(); spDraw(); show(); }], ["Amiri Quran", S.font !== "mushaf", () => { S.font = "amiri"; syncAll(); spDraw(); show(); }]]);
    seg(row("Tajweed"), [["Colours on", S.tj, () => { S.tj = true; syncAll(); spDraw(); show(); }], ["Colours off", !S.tj, () => { S.tj = false; syncAll(); spDraw(); show(); }]]);
    drill("Colour key", "What each colour means", "tjkey");
  } else if (SPS.tab === "audio") {
    head("Voices");
    drill("Arabic reciter", recName(S.reciter), "rec");
    drill("Translation voice", recName(S.trRec), "trrec");
    hint("Each verse plays the Arabic first, then the translation voice.");
  } else if (SPS.tab === "offline") {
    const pct = OF.total ? Math.min(1, OF.done / OF.total) : 0, busy = OF.state === "saving", mid = OF.state === "paused", est = OF.est, o = offOpts();
    head("Save for offline");
    seg(row("Save"), [[`This surah · ${meta(S.s).en}`, OS.scope === "surah", () => { if (!busy && !mid) { OS.scope = "surah"; spDraw(); } }], ["The whole Qur'an", OS.scope === "whole", () => { if (!busy && !mid) { OS.scope = "whole"; spDraw(); } }]]);
    seg(row("Recitation"), [["With the chosen voices", OS.rec, () => { if (!busy && !mid) { OS.rec = true; spDraw(); } }], ["Text only", !OS.rec, () => { if (!busy && !mid) { OS.rec = false; spDraw(); } }]]);
    const y0 = Y - 34 + 22;   // just under the two rows
    if (!OF.supported) txt("Saving isn't available in this browser.", 60, y0 + 18, "400 27px " + SANS, "#f6e3a6");
    else if (busy || mid) { x.fillStyle = "rgba(255,255,255,.18)"; x.beginPath(); x.roundRect(60, y0 + 4, SW - 120, 14, 7); x.fill(); x.fillStyle = "#d5b75b"; x.beginPath(); x.roundRect(60, y0 + 4, Math.max(14, (SW - 120) * pct), 14, 7); x.fill(); txt(`${busy ? "Saving" : "Paused"} · ${Math.round(pct * 100)}%   ${OFFL.fmt(OF.bytes)} saved so far`, 60, y0 + 40, "400 27px " + SANS, "#cfc8b6"); }
    else txt(est === null ? "Working out the size…" : `About ${OFFL.fmt(est)}${OF.free ? "  ·  " + OFFL.fmt(OF.free) + " free on this headset" : ""}${OS.scope === "whole" ? "  ·  best on Wi-Fi" : ""}`, 60, y0 + 18, "400 27px " + SANS, est !== null && OF.free && est > OF.free * .9 ? "#f6a6a6" : "#9a9484");
    const by = y0 + 62;
    if (busy) { btn(60, by, 580, BH, "Pause", () => OFFL.pause()); btn(660, by, 580, BH, "Stop", () => OFFL.cancel()); }
    else if (mid) { btn(60, by, 580, BH, "Resume", () => { offStart(); }, { on: true }); btn(660, by, 580, BH, "Stop", () => OFFL.cancel()); }
    else btn(60, by, SW - 120, BH, OF.supported ? `Save for offline${est ? "  ·  about " + OFFL.fmt(est) : ""}` : "Not available", () => { if (OF.supported) offStart(); }, { on: OF.supported && est !== null, font: "700 33px " + SANS });
    if (OF.msg) txt(OF.msg, 60, by + BH + 32, "500 26px " + SANS, "#f6e3a6", "left", SW - 120);
    Y = by + BH + 64;
    head("Saved on this headset");
    const ns = Object.keys(OF.saved).map(Number).sort((a, b) => a - b), nm = ns.slice(0, 5).map(n => meta(n).en).join(", ") + (ns.length > 5 ? ` and ${ns.length - 5} more` : "");
    txt(ns.length ? `${ns.length === 114 ? "The whole Qur'an" : ns.length + (ns.length === 1 ? " surah" : " surahs")} · ${OFFL.fmt(OFFL.savedBytes())}` : "Nothing saved yet. Saved surahs open and play with no internet.", 60, Y, "500 28px " + SANS, "#f1ece0", "left", SW - 120);
    if (ns.length) { txt(nm, 60, Y + 38, "400 25px " + SANS, "#9a9484", "left", SW - 120);
      const bw = (SW - 120 - 20) / 2, ry = Y + 68, sure = OS.sure > performance.now();
      btn(60, ry, bw, BH - 8, OF.saved[S.s] ? `Remove ${meta(S.s).en}` : "Remove this surah", async () => { if (OF.saved[S.s]) { await OFFL.remove(OFFCTX, [S.s]); OF.msg = "Removed."; spDraw(); } }, { font: "500 28px " + SANS });
      btn(60 + bw + 20, ry, bw, BH - 8, sure ? "Tap again to remove all" : "Remove all saved", async () => { if (sure) { OS.sure = 0; await OFFL.removeAll(); spDraw(); } else { OS.sure = performance.now() + 4000; spDraw(); setTimeout(() => { if (S.settings && SPS.tab === "offline") spDraw(); }, 4100); } }, { font: "500 28px " + SANS, on: sure }); }
    offEst();
  } else if (SPS.tab === "support") {   // what we are asking first (a heart, a title, two quiet lines, four amounts), then a verse about giving below it
    const cx = SW / 2, wrap = (s, font, maxw) => { x.font = font; const out = []; let line = ""; for (const w of String(s).split(" ")) { const t = line ? line + " " + w : w; if (line && x.measureText(t).width > maxw) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; };
    x.fillStyle = "#d5b75b"; x.save(); x.translate(cx, 262); x.scale(1.05, 1.05); x.beginPath(); x.moveTo(0, 28); x.bezierCurveTo(-62, -8, -38, -54, 0, -22); x.bezierCurveTo(38, -54, 62, -8, 0, 28); x.fill(); x.restore();
    txt("Support the Quran Project", cx, 328, "700 44px " + SANS, "#f1ece0", "center");
    let y = 378; const para = (s, col, font, lh) => { wrap(s, font, 1130).forEach(l => { txt(l, cx, y, font, col, "center"); y += lh; }); };
    para("Our Quran experience is completely free, and we hope to keep it that way.", "#9a9484", "400 26px " + SANS, 36); y += 4;
    para("If you find it beneficial, you can optionally support its ongoing development and improvement.", "#f1ece0", "400 26px " + SANS, 36); y += 14;
    const gw = (SW - 80 - 3 * 16) / 4, ready = IAP.state === "ready" && !IAP.busy;
    IAP.skus.forEach((sku, i) => btn(40 + i * (gw + 16), y, gw, 96, IAP.price(i), () => iapBuy(sku), { on: ready, font: "700 40px " + SANS })); y += 96 + 34;
    const note = IAP.busy ? "Waiting for Meta Horizon…" : IAP.msg || (IAP.state === "loading" ? "Checking the store…" : IAP.state === "none" ? "Contributions open when Global Quran VR is installed from the Meta Horizon Store." : "");
    if (note) txt(note, cx, y, "500 27px " + SANS, IAP.msg && !IAP.busy ? "#f6e3a6" : "#9a9484", "center", 1150); y += 40;
    para("Your contribution is entirely optional. All features remain free whether or not you contribute.", "#9a9484", "400 24px " + SANS, 32); y += 12;
    x.fillStyle = "rgba(213,183,91,.3)"; x.fillRect(60, y, SW - 120, 2); y += 44;
    const vf = `italic 29px ${SERIF}`; wrap("The example of those who spend their wealth in the way of Allah is like a seed [of grain] which grows seven spikes; in each spike is a hundred grains. And Allah multiplies [His reward] for whom He wills.", vf, 1080).forEach(l => { txt(l, cx, y, vf, "#e9e2cf", "center"); y += 41; });
    txt("AL-BAQARA · 2:261", cx, y + 14, "600 22px " + SANS, "#d5b75b", "center");
  } else {
    head("Page");
    seg(row("View"), [["Floating words", S.view !== "book", () => setView("float")], ["Book card", S.view === "book", () => setView("book")]]);
    if (S.view === "book") seg(row("Theme"), [["Day", S.page !== "night", () => setPage("day")], ["Night", S.page === "night", () => setPage("night")]]);
    else { head("Light"); slider("Glow", S.glow, v => { S.glow = v; syncAll(); spDraw(); clearTimeout(glowT); glowT = setTimeout(() => show(true), 220); }); slider("Shade", S.shade, v => { setShade(v); syncAll(); spDraw(); }); }
    if (S.bg === "passthrough") slider("Dim the room", S.dim / .8, v => { setDim(v * .8); syncAll(); spDraw(); });
    seg(row("Controls"), [["Look down", S.ctl === "look", () => { S.ctl = "look"; syncAll(); spDraw(); }], ["Always", S.ctl === "always", () => { S.ctl = "always"; syncAll(); spDraw(); }]]);
    seg(row("Auto-hide"), [["After 6 s idle", S.autohide, () => { S.autohide = true; wake(); syncAll(); spDraw(); }], ["Never", !S.autohide, () => { S.autohide = false; syncAll(); spDraw(); }]]);
  }
  sp.material.map.needsUpdate = true;
}
const SP_PAGE = pk => SPS.pg * pk.cols * pk.rows;
function spTap(px, py) { for (let k = HIT.length - 1; k >= 0; k--) { const h = HIT[k]; if (px >= h.X && px <= h.X + h.W && py >= h.Y && py <= h.Y + h.H) { h.fn(px, py); sp.material.map.needsUpdate = true; return; } } }

/* ---------- optional contributions: Meta's in-app purchase, through the browser's Digital Goods API (WebXR apps installed from the Horizon Store) ----------
   Four consumable add-ons (SKUs below, created in the Developer Dashboard); nothing is unlocked by giving. The payment, the price in each country and the payout are Meta's.
   Outside the store (a browser, the emulator, a sideloaded build) the service is missing: the amounts show greyed with a note. ?iap=demo pretends a store (for testing the screen only). */
const SUPPORT_ON = false;   // the Support (contributions) feature is dropped for now; flip to true to bring it back (needs the add-ons published and the DUC In-app purchases approved)
const IAP = { skus: ["support_299", "support_999", "support_2499", "support_4999"], fallback: ["$2.99", "$9.99", "$24.99", "$49.99"], url: "https://quest.meta.com/billing", state: "idle", svc: null, items: {}, busy: false, msg: "", demo: false,
  price(i) { const d = IAP.items[IAP.skus[i]]; if (d && d.price) { try { return new Intl.NumberFormat("en", { style: "currency", currency: d.price.currency }).format(+d.price.value); } catch (e) {} } return IAP.fallback[i]; } };
async function iapLoad() {
  if (!SUPPORT_ON || IAP.state !== "idle") return; IAP.state = "loading";
  try {
    if (IAP.demo) { IAP.svc = { consume: async () => {}, listPurchases: async () => [] }; IAP.skus.forEach((k, i) => { IAP.items[k] = { itemId: k, price: { currency: "USD", value: IAP.fallback[i].slice(1) } }; }); }
    else { if (!("getDigitalGoodsService" in window)) throw new Error("no store"); IAP.svc = await window.getDigitalGoodsService(IAP.url); for (const d of await IAP.svc.getDetails(IAP.skus)) IAP.items[d.itemId] = d; }
    IAP.state = Object.keys(IAP.items).length ? "ready" : "none";
    try { for (const p of await IAP.svc.listPurchases()) if (p.purchaseToken && IAP.svc.consume) await IAP.svc.consume(p.purchaseToken); } catch (e) {}   // a gift whose consume failed last time must not block the next one
  } catch (e) { IAP.state = "none"; }
  if (S.settings && SPS.tab === "support") spDraw();
}
async function iapBuy(sku) {
  if (IAP.busy) return; if (IAP.state !== "ready") { toast(IAP.state === "loading" ? "Checking the store…" : "Contributions open when the app is installed from the Meta Horizon Store"); return; }
  IAP.busy = true; IAP.msg = ""; spDraw();
  try {
    if (IAP.demo) await new Promise(r => setTimeout(r, 700));
    else {
      const res = await new PaymentRequest([{ supportedMethods: IAP.url, data: { sku } }], { total: { label: "Total", amount: { currency: "USD", value: "0" } } }).show();   // the amounts here are not used by Meta
      const token = res.details && res.details.purchaseToken; await res.complete("success");   // always complete, or Chromium can hold input until it times out
      if (token && IAP.svc.consume) { try { await IAP.svc.consume(token); } catch (e) {} }
    }
    IAP.msg = "Thank you. May Allah reward you.";
  } catch (e) { IAP.msg = e && e.name === "AbortError" ? "" : "That didn't go through. Nothing was charged."; }
  IAP.busy = false; if (S.settings && SPS.tab === "support") spDraw();
}
/* ---------- Share: a card beside the verse with a QR code to point a phone at (a headset cannot send a message), the link, and Copy link / Share where the browser offers them ----------
   The link is the reader's own verse link on globalquran.com, with the translation: https://globalquran.com/2:255?t=en.sahih&m=both */
const SHW = 1100, SHH = 860, shCv = document.createElement("canvas"); shCv.width = SHW; shCv.height = SHH; let SHIT = [];
const shp = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1 * SHH / SHW), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCv), transparent: true, depthWrite: false, toneMapped: false }));
shp.renderOrder = 9; shp.position.set(1.4, 1.25, 1.1); shp.rotation.y = -.72; shp.visible = false; verse.add(shp); shp.material.map.colorSpace = THREE.SRGBColorSpace;
const shareLink = () => "https://globalquran.com/" + S.s + ":" + S.a + "?" + (S.tr ? "t=" + encodeURIComponent(S.tr) + "&" : "") + "m=both";
const shareText = () => { const c = S.cur || {}; return [c.ar, c.tr, `— ${meta(S.s).en} ${S.s}:${S.a}`].filter(Boolean).join("\n"); };
function toggleShare(on = !S.share) {
  S.share = on; shp.visible = on; if (on && S.settings) toggleSettings(false); wake(); draw();
  if (on) { shDraw(); if (!renderer.xr.isPresenting) { yaw = -.5; pitch = 0; } }
}
function shDraw() {
  const x = shCv.getContext("2d"); SHIT = []; x.clearRect(0, 0, SHW, SHH); x.textBaseline = "middle"; const SANS = "system-ui, sans-serif";
  x.fillStyle = "rgba(28,26,23,.92)"; x.beginPath(); x.roundRect(8, 8, SHW - 16, SHH - 16, 56); x.fill(); x.strokeStyle = "rgba(255,255,255,.35)"; x.lineWidth = 4; x.stroke();
  const txt = (s, X, Y, font, col, al = "left") => { x.font = font; x.fillStyle = col; x.textAlign = al; x.fillText(s, X, Y); };
  const btn = (X, Y, W, H, label, fn) => { x.fillStyle = "rgba(255,255,255,.12)"; x.beginPath(); x.roundRect(X, Y, W, H, Math.min(30, H / 2.4)); x.fill(); txt(label, X + W / 2, Y + H / 2 + 2, "500 31px " + SANS, "#f1ece0", "center"); SHIT.push({ X, Y, W, H, fn }); };
  txt("Share this verse", 60, 62, "700 44px " + SANS, "#d5b75b"); btn(SHW - 230, 28, 190, 70, "Close", () => toggleShare(false));
  txt(`${meta(S.s).en.toUpperCase()} · ${S.s}:${S.a}`, 60, 150, "600 28px " + SANS, "#d5b75b");
  const c = S.cur || {}, tr = c.s === S.s && c.a === S.a ? c.tr || "" : "", sf = `italic 30px ${SERIF}`; x.font = sf; x.fillStyle = "#e9e2cf"; x.textAlign = "left";
  const lines = []; { let line = ""; for (const w of tr.split(" ")) { const t = line ? line + " " + w : w; if (line && x.measureText(t).width > 500) { lines.push(line); line = w; } else line = t; } if (line) lines.push(line); }
  const show = lines.slice(0, 7); if (lines.length > 7) show[6] = show[6].replace(/[ ,.;:]*$/, "") + " …"; show.forEach((l, i) => x.fillText(l, 60, 205 + i * 42));
  const url = shareLink(), q = qrcode(0, "M"); q.addData(url); q.make(); const n = q.getModuleCount(), QX = 590, QY = 150, QS = 430, cell = QS / (n + 8);   // 4 modules of quiet zone each side
  x.fillStyle = "#ffffff"; x.beginPath(); x.roundRect(QX, QY, QS, QS, 28); x.fill(); x.fillStyle = "#15110a";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) { const px = Math.floor(QX + (k + 4) * cell), py = Math.floor(QY + (r + 4) * cell); x.fillRect(px, py, Math.ceil(cell), Math.ceil(cell)); }
  txt("Scan with your phone", QX + QS / 2, QY + QS + 48, "600 30px " + SANS, "#f1ece0", "center"); txt(url.replace("https://", "").replace(/\?.*$/, ""), QX + QS / 2, QY + QS + 92, "500 28px " + SANS, "#d5b75b", "center");
  const canShare = !!navigator.share, by = SHH - (canShare ? 250 : 160);
  btn(60, by, 500, 84, "Copy link", async () => { try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch (e) { toast("Scan the code with your phone"); } });
  if (canShare) btn(60, by + 104, 500, 84, "Share…", async () => { try { await navigator.share({ title: `${meta(S.s).en} ${S.s}:${S.a}`, text: shareText(), url }); } catch (e) {} });
  shp.material.map.needsUpdate = true;
}
function shTap(px, py) { for (let k = SHIT.length - 1; k >= 0; k--) { const h = SHIT[k]; if (px >= h.X && px <= h.X + h.W && py >= h.Y && py <= h.Y + h.H) { h.fn(px, py); shp.material.map.needsUpdate = true; return; } } }

const ray = new THREE.Raycaster();
function pick(origin, dir) {
  ray.set(origin, dir);
  if (handle.material.opacity >= .4) { const h = ray.intersectObject(handle)[0]; if (h) { wake(); return true; } }   // the chevron brings the strip back
  if (strip.material.opacity >= .4) { const h = ray.intersectObject(strip)[0]; if (h && h.uv && h.uv.y >= .1 && h.uv.y <= .9) { press(BTN[Math.min(BTN.length - 1, Math.floor(h.uv.x * BTN.length))]); return true; } }
  if (S.share && shp.visible) { const h = ray.intersectObject(shp)[0]; if (h && h.uv) { wake(); shTap(h.uv.x * SHW, (1 - h.uv.y) * SHH); return true; } }
  if (S.settings && sp.visible) { const h = ray.intersectObject(sp)[0]; if (h && h.uv) { wake(); spTap(h.uv.x * SW, (1 - h.uv.y) * SH); return true; } }
  const v = ray.intersectObjects([P.ar, P.tr, P.ref, P.card].filter(m => m.visible))[0]; if (v && v.uv) { tapVerse(); return true; }
  return false;
}

/* ---------- looking around in the browser (a headset takes over the camera) ---------- */
let yaw = 0, pitch = 0, down = null;
canvas.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", e => { if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.abs(dx) + Math.abs(dy) > 4) down.moved = true; if (down.moved) { yaw -= dx * .004; pitch = Math.max(-1.2, Math.min(1.2, pitch - dy * .004)); down.x = e.clientX; down.y = e.clientY; hideHint(); } });
canvas.addEventListener("pointerup", e => {
  if (down && !down.moved) { const r = canvas.getBoundingClientRect(), v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(v, camera); pick(ray.ray.origin, ray.ray.direction); }
  down = null;
});
let hintGone = false; const hideHint = () => { if (!hintGone) { hintGone = true; $("#hint").classList.add("gone"); } }; setTimeout(hideHint, 9000);

/* ---------- headset sessions ---------- */
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), pads = new WeakMap(), pinching = new Set(), HOLD = 600; let place = false;
function recentre() {
  const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera; cam.getWorldPosition(tmp); cam.getWorldDirection(tmp2); tmp2.y = 0; if (tmp2.lengthSq() < 1e-4) tmp2.set(0, 0, -1); tmp2.normalize();
  verse.position.set(tmp.x + tmp2.x * 2.4, 0, tmp.z + tmp2.z * 2.4); verse.rotation.y = Math.atan2(-tmp2.x, -tmp2.z);
}
/* nothing the page does may leave the headset frozen: stray errors become a quiet note, a lost graphics context is restored */
let errT = 0; const softErr = e => { console.warn("page error", e); const n = performance.now(); if (n - errT > 8000) { errT = n; toast("Something went wrong, carrying on"); } };
addEventListener("error", e => softErr(e.error || e.message)); addEventListener("unhandledrejection", e => { softErr(e.reason); e.preventDefault(); });
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); console.warn("graphics context lost"); });
canvas.addEventListener("webglcontextrestored", () => { try { show(true); } catch (e) {} });

/* the app launches straight into the room (mixed reality, else VR). A page may need a tap before it can start a session, so if that is refused a big Start card waits: the app is never a blank page. It also returns when you leave the headset. */
const startCard = $("#start"); let autoTried = false;
const startBtns = () => { startCard.hidden = false; };
function wireStart() { $("#sAR").onclick = () => { startCard.hidden = true; enter(); }; }
async function setupXR() {
  const xr = navigator.xr, note = $("#xrNote");
  if (!xr) { note.textContent = "Browser preview. Open this page in the Meta Quest Browser, or use the Immersive Web Emulator, for VR."; return; }
  let ok = false; try { ok = await xr.isSessionSupported("immersive-ar"); } catch (e) {}
  if (!ok) { note.textContent = "Mixed reality (your own room) isn't available here: browser preview."; return; }
  $("#bAR").hidden = false; $("#bAR").onclick = () => enter(); wireStart(); S.sup = true;
  if (qs.get("start") === "0") return;   // (tests: stay in the page)
  startBtns();   // the card is there at once, so the page never looks empty while the session starts
  if (!autoTried) { autoTried = true; if (await enter(true)) startCard.hidden = true; }
}
async function enter(auto) {
  const mode = "immersive-ar";   // the app is your own room: no virtual backdrops, no closed-VR mode
  try {
    const session = await navigator.xr.requestSession(mode, { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] });
    anInit(); au.muted = true; au.src = audioUrl(); au.play().then(() => { au.pause(); au.muted = false; }).catch(() => { au.muted = false; });   // the click that starts the session also unlocks sound
    await renderer.xr.setSession(session); S.xr = mode; $("#hud").hidden = true; $("#hint").hidden = true; place = true;
    autoBg();
    if (!S.playing) playNow();   // the recitation starts by itself when the app opens (the click that entered VR unlocked the sound)
    session.addEventListener("end", () => { pause(); toggleSettings(false); if (S.share) toggleShare(false); S.xr = ""; autoBg();   /* leaving VR closes everything: the voice stops and the panels shut */ $("#hud").hidden = false; verse.position.set(0, 0, -2.4); verse.rotation.y = 0; recentre(); if (S.sup) startBtns(); });
    return true;
  } catch (e) { console.warn(e); if (!auto) { toast("Couldn't start the headset session"); if (S.sup) startBtns(); } return false; }
}
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i); scene.add(c);
  c.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -2)]), new THREE.LineBasicMaterial({ color: 0xd5b75b, transparent: true, opacity: .6 })));
  /* a pinch (hands) or the trigger (controller) is a tap; holding it for HOLD ms turns the recitation on or off from any mode, whatever it points at */
  c.addEventListener("selectstart", e => { c.userData.down = performance.now(); c.userData.fired = false; if (e.data) pinching.add(e.data); });
  c.addEventListener("selectend", e => { c.userData.down = 0; if (e.data) pinching.delete(e.data); });
  c.addEventListener("select", () => {
    if (c.userData.fired) { c.userData.fired = false; return; }   // that was a hold, not a tap
    const o = new THREE.Vector3(), d = new THREE.Vector3(0, 0, -1); c.getWorldPosition(o); d.transformDirection(c.matrixWorld); if (!pick(o, d)) tapAnywhere();
  });
  c.addEventListener("squeeze", () => { recentre(); wake(); });
}

/* ---------- the page controls ---------- */
function syncHud() { $("#selS").value = S.s; $("#inA").max = meta(S.s).c; $("#inA").value = S.a; const u = new URL(location.href); ["s", "a", "bg", "t", "font"].forEach(k => u.searchParams.delete(k)); history.replaceState(null, "", u); }
function buildHud() {
  $("#selS").innerHTML = S.surahs.map(s => `<option value="${s.n}">${s.n}. ${esc(s.en)}</option>`).join("");
  $("#selM").onchange = e => setMode(e.target.value); $("#selV").onchange = e => setView(e.target.value); $("#selPg").onchange = e => setPage(e.target.value); $("#selR").onchange = e => setReciter(e.target.value); $("#selTR").onchange = e => setTrRec(e.target.value); $("#cAr").onchange = e => { S.ar = e.target.checked; if (!S.ar && !S.tr && !S.tlit) { S.ar = true; syncAll(); } show(); if (S.settings) spDraw(); }; $("#cTl").onchange = e => { S.tlit = e.target.checked; show(); if (S.settings) spDraw(); }; $("#selC").onchange = e => { S.ctl = e.target.value; };
  $("#rDim").oninput = e => { setDim(+e.target.value / 100); if (S.settings) spDraw(); }; $("#rShade").oninput = e => { setShade(+e.target.value / 100); if (S.settings) spDraw(); };
  $("#rGlow").oninput = e => { S.glow = +e.target.value / 100; clearTimeout(glowT); glowT = setTimeout(() => show(true), 200); };   // the halo is drawn into the pictures, so they are made again
  $("#selS").onchange = e => go(+e.target.value, 1); $("#inA").onchange = e => go(S.s, +e.target.value || 1);
  $("#selT").onchange = e => { S.tr = e.target.value; show(); if (S.settings) spDraw(); }; $("#selF").onchange = e => { S.font = e.target.value; show(); };
  $("#bHide").onclick = () => { $("#hud").classList.add("min"); $("#bShow").hidden = false; }; $("#bShow").onclick = () => { $("#hud").classList.remove("min"); $("#bShow").hidden = true; };
  $("#bShare").onclick = () => toggleShare(); $("#cAh").onchange = e => { S.autohide = e.target.checked; wake(); draw(); if (S.settings) spDraw(); };
  $("#bPrev").onclick = () => step(-1); $("#bNext").onclick = () => step(1); $("#bPlay").onclick = toggle; $("#cTj").onchange = e => { S.tj = e.target.checked; draw(); show(); if (S.settings) spDraw(); };
  window.addEventListener("keydown", () => wake());
  window.addEventListener("keydown", e => { if (/INPUT|SELECT/.test(e.target.tagName)) return; if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1); else if (e.key === " ") { e.preventDefault(); toggle(); } });
  for (const ev of ["play", "pause", "ended"]) au.addEventListener(ev, () => { $("#bPlay").textContent = au.paused ? "▶ Play" : "⏸ Pause"; });
}
async function loadTrList() {
  try {
    const d = await (await OFFL.gfetch(`${API}/v2/list/translation`, { net: true })).json(), list = Object.entries(d.list || {}).filter(([, v]) => v.type === "translation" && v.format === "text").map(([id, v]) => ({ id, lang: v.language_code, name: v.name || v.english_name || id }));
    S.trs = list; list.sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
    $("#selT").innerHTML = `<option value="">None</option>` + list.map(t => `<option value="${t.id}">${t.lang.toUpperCase()} · ${esc(t.name)}</option>`).join(""); $("#selT").value = S.tr; if (S.settings) spDraw();
  } catch (e) {}
}

/* ---------- the loop ---------- */
function resize() {
  const w = innerWidth, h = innerHeight; if (renderer.xr.isPresenting) return; renderer.setSize(w, h, false); camera.aspect = w / h;
  const wide = 2 * Math.atan(Math.tan(31 * Math.PI / 180) * camera.aspect), want = 72 * Math.PI / 180;   // a narrow window (a phone) still shows the whole verse
  camera.fov = wide >= want ? 62 : 2 * Math.atan(Math.tan(want / 2) / camera.aspect) * 180 / Math.PI; camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
/* flick a hand sideways to turn the verse: right = next, left = previous. Fed with the wrist's position in the head's frame (metres: x to the right, y up, z backwards)
   and the time in ms. It needs a quick, mostly sideways stroke of at least 12 cm, by a raised hand in front of you that is not pinching; then it waits 0.8 s so the swing back
   does not turn the verse again. Returns 1 (next), -1 (previous) or 0. */
const FLICK = { speed: 1.2, reach: .12, wait: 800, window: 160 }; const flk = new Map(); let flkAt = 0;
function flickDetect(key, px, py, pz, t) {
  const h = flk.get(key) || []; flk.set(key, h); h.push([t, px, py, pz]); while (h.length && t - h[0][0] > FLICK.window) h.shift();
  if (h.length < 3 || t < flkAt + FLICK.wait) return 0;
  if (py < -.55 || pz > -.15 || pz < -.95) return 0;   // a raised hand, in front of the body
  const [t0, x0, y0, z0] = h[0], dt = (t - t0) / 1000; if (dt < .06) return 0;
  const dx = px - x0, vx = dx / dt, vo = Math.hypot(py - y0, pz - z0) / dt;
  if (Math.abs(dx) < FLICK.reach || Math.abs(vx) < FLICK.speed || Math.abs(vx) < vo * 1.6) return 0;
  flkAt = t; h.length = 0; return vx > 0 ? 1 : -1;
}
function holdCheck(now) {   // a pinch (or trigger) held for HOLD ms turns the recitation on or off
  for (const i of [0, 1]) { const c = renderer.xr.getController(i); if (c.userData.down && !c.userData.fired && now - c.userData.down > HOLD) { c.userData.fired = true; wake(); toggle(); toast(S.playing ? "Recitation on" : "Recitation off"); } }
}
let wasDown = false;
const jp = new THREE.Vector3(), jsc = new THREE.Vector3(), jq = new THREE.Quaternion();
/* three.js asks for the next frame only AFTER this function returns, so one thrown error would stop every later frame and the app would look frozen. Each part is guarded: a failure is logged (not repeated) and the next frame still comes. */
let loopErr = 0;
const loopBody = (t, frame) => {
  if (place && renderer.xr.isPresenting) { const c = renderer.xr.getCamera(); c.getWorldPosition(tmp); if (tmp.lengthSq() > 0) { recentre(); place = false; } }
  if (!renderer.xr.isPresenting) { camera.rotation.set(pitch, yaw, 0, "YXZ"); }
  const target = level(); amp += (target - amp) * (target > amp ? .35 : .08); if (amp < .002) amp = 0;
  const b = BACK[S.bg]; if (b && b.g.userData.update) b.g.userData.update(t, amp);
  const dur = au.duration, p = S.playing && dur > 0 ? ((S.seg || 0) + au.currentTime / dur) / Math.max(1, (S.queue || []).length) : 0;
  const sess = renderer.xr.isPresenting && renderer.xr.getSession();   // controller buttons: A / X next, B / Y previous, a flick of the stick right = next, left = previous, like the hand flick
  if (sess) for (const src of sess.inputSources) {
    const gp = src.gamepad; if (!gp) continue; const st = pads.get(src) || {}; pads.set(src, st);
    const a = !!(gp.buttons[4] && gp.buttons[4].pressed), b2 = !!(gp.buttons[5] && gp.buttons[5].pressed), ax = gp.axes[2] || 0;
    if (a && !st.a) step(1); if (b2 && !st.b) step(-1); st.a = a; st.b = b2;
    if (Math.abs(ax) > .7 && !st.s) { st.s = true; step(ax > 0 ? 1 : -1); } if (Math.abs(ax) < .3) st.s = false;
  }
  holdCheck(performance.now());
  if (sess && frame) {   // hand flicks
    const ref = renderer.xr.getReferenceSpace(), cam0 = renderer.xr.getCamera(); cam0.matrixWorld.decompose(jp, jq, jsc);
    const inv = jq.clone().invert();
    for (const src of sess.inputSources) {
      if (!src.hand || pinching.has(src) || !ref || !frame.getJointPose) continue;
      const w = src.hand.get("wrist"), pose = w && frame.getJointPose(w, ref); if (!pose) continue;
      tmp.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z).sub(jp).applyQuaternion(inv);
      const d = flickDetect(src.handedness || "h", tmp.x, tmp.y, tmp.z, t); if (d) step(d);
    }
  }
  bar.visible = S.playing && (P.ref.visible || P.card.visible); if (bar.visible) { const w = BAR.w * p; bar.scale.set(Math.max(.001, w), .012, 1); bar.position.x = BAR.w / 2 - w / 2; }
  const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera; cam.getWorldDirection(tmp2);
  const lookDown = tmp2.y < -.35, base = renderer.xr.isPresenting && S.ctl === "look" ? (lookDown ? 1 : 0) : 1; if (lookDown && !wasDown && renderer.xr.isPresenting && S.ctl === "look") wake(); wasDown = lookDown;   // looking down is what brings it back in "look down" mode
  const awake = !S.autohide || S.settings || S.share || performance.now() - S.wakeAt < IDLE, want = base && awake ? 1 : 0, wantH = base && !awake ? 1 : 0;   // idle: the strip tucks away, a chevron stays
  strip.material.opacity += (want - strip.material.opacity) * .15; strip.visible = strip.material.opacity > .02; handle.material.opacity += (wantH - handle.material.opacity) * .15; handle.visible = handle.material.opacity > .02;
  { const now = performance.now(); for (const k of FADE) { const m = P[k]; if (!m.visible || m.userData.t0 === undefined) continue; const o = m.userData.out === undefined ? 0 : Math.max(0, Math.min(1, (now - m.userData.out) / 320));
      if (m.userData.rvMat && m.material === m.userData.rvMat) { m.material.uniforms.uT.value = now - m.userData.t0; m.material.uniforms.uOut.value = o; } else { const f = Math.max(0, Math.min(1, (now - m.userData.t0) / 520)); m.material.opacity = (1 - Math.pow(1 - f, 3)) * (1 - o); } }
    P.mark.material.opacity = P.mark.visible ? .1 + amp * .07 : 0; if (P.stage.visible && ST.cv) stageTick(now); }   // the verse settles in; the surah's name breathes with the voice
  renderer.render(scene, camera);   // in a headset the XR manager swaps in each eye's camera
};
renderer.setAnimationLoop((t, frame) => {
  try { loopBody(t, frame); } catch (e) {
    if (loopErr++ < 3) console.warn("frame error", e);
    try { renderer.render(scene, camera); } catch (e2) {}   // at least keep drawing what is there
  }
});

/* ---------- start ---------- */
(async function init() {
  resize(); draw();
  try { S.surahs = (await (await fetch("data/surahs.json")).json()).surahs; } catch (e) { S.surahs = Array.from({ length: 114 }, (_, i) => ({ n: i + 1, en: "Surah " + (i + 1), c: 286, g: 1 })); toast("Couldn't load the surah list"); }
  const n = parseInt(qs.get("s"), 10), a = parseInt(qs.get("a"), 10); S.s = n >= 1 && n <= 114 ? n : 1; S.a = a >= 1 ? a : 1; S.tr = qs.get("t") === "none" ? "" : (qs.get("t") || S.tr); if (qs.get("view") === "book") S.view = "book"; if (qs.has("rec")) S.reciter = qs.get("rec") === "off" ? "" : qs.get("rec"); if (qs.has("trrec")) S.trRec = qs.get("trrec") === "off" ? "" : qs.get("trrec"); if (qs.get("tl") === "1") S.tlit = true; if (qs.get("font") === "amiri") S.font = "amiri"; $("#selF").value = S.font;
  buildHud(); setShade(S.shade); $("#rShade").value = Math.round(S.shade * 100); loadTrList(); loadRecs(); if (qs.get("theme") === "night" || qs.get("page") === "night") { S.page = "night"; BACK.page.g.userData.paint(true); BACK.page.bg = 0x141e20; } if (qs.get("bg")) { S.bgTest = true; setBg(qs.get("bg")); } else autoBg(); if (["listen", "read"].includes(qs.get("mode"))) { S.mode = qs.get("mode"); $("#selM").value = S.mode; draw(); } if (qs.get("ctl") === "always") { S.ctl = "always"; $("#selC").value = "always"; }
  if (qs.get("glow") != null) { S.glow = Math.min(1, Math.max(0, +qs.get("glow") || 0)); $("#rGlow").value = Math.round(S.glow * 100); }
  if (qs.get("shade") != null) { setShade(Math.min(1, Math.max(0, +qs.get("shade") || 0))); $("#rShade").value = Math.round(S.shade * 100); }
  if (qs.get("dim")) { setDim(Math.min(.8, +qs.get("dim") || 0)); $("#rDim").value = Math.round(S.dim * 100); } if (qs.get("autohide") === "0") S.autohide = false; if (qs.get("iap") === "demo") IAP.demo = true; wake();
  setupXR(); iapLoad(); syncAll(); draw(); await show(); saveOn = true; if (qs.get("settings")) { if (qs.get("tab")) SPS.tab = qs.get("tab"); toggleSettings(true); if (SPS.tab === "support") iapLoad(); } if (qs.get("share")) toggleShare(true);
  window.__vr = { OFFL, OS, offStart, offNs, offOpts, offEst, S, press, go, setBg, recentre, BACK, verse, scene, camera, strip, flickDetect, FLICK, toggle, holdCheck, toggleSettings, spTap, setView, sp, P, voices, IAP, iapLoad, iapBuy, toggleShare, shDraw, shTap, shareLink, wake, handle, SPS, spDraw, IDLE, shp, look: (y, p) => { yaw = y; pitch = p; }, pick };   // for testing from the console
})();
