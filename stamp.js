// 屋号の印。文字から作る形と、写真から取り込む形がある。どちらも端末の中だけに保存する
// 印は { w, h, d, color }(文字) か { w, h, src }(写真)。w=1000 が、選んだ大きさの幅にあたる
import * as S from './store.js';
export const SIZES = { s: 130, m: 162, l: 195 }; // 紙の上の幅(pt)。約46、57、69mm
export const COLORS = { black: '#000000', red: '#c8161d', blue: '#1f3f94' };
const TALL = { a: .24, b: .32, c: .42 }, FONTS = ['kai', 'min'];
export const config = () => ({ use: 'on', kind: 'text', font: 'kai', color: 'black', frame: true, tall: 'c', size: 'm', art: null, photo: null, ...S.db.stamp });

// ---- 文字から作る ----
const box = new Map();
const bucket = (font, n) => { const u = `fonts/stamp/${font}/${n.toString(16)}.json`; if (!box.has(u)) box.set(u, fetch(u).then(r => { if (r.ok) return r.json(); if (r.status === 404) return {}; throw new Error(u); }).catch(e => { box.delete(u); throw e; })); return box.get(u); };
export class NoGlyph extends Error { }
const round = n => Math.round(n * 10) / 10;
// 字形(始点だけ絶対座標、続きは相対座標)を、拡大して動かす
function place(d, x, y, sx, sy) {
  return d.replace(/([Mlqcz])([^Mlqcz]*)/g, (_, c, v) => { const n = v.match(/-?\d+/g) || []; return c + n.map((a, i) => round(i % 2 ? a * sy + (c === 'M' ? y : 0) : a * sx + (c === 'M' ? x : 0))).join(' '); });
}
export async function make(text, { font, color, frame, tall }) {
  text = text.normalize('NFC').replace(/\s+/g, ' ').trim(); const cs = [...text]; if (!cs.length) return null;
  const gs = await Promise.all(cs.map(async c => c === ' ' ? [400, ''] : (await bucket(font, c.codePointAt(0) >> 7))[c]));
  const no = [...new Set(cs.filter((c, i) => !gs[i]))]; if (no.length) throw new NoGlyph(no.join(' '));
  const W = 1000, H = W * TALL[tall], sum = gs.reduce((a, g) => a + g[0], 0), n = cs.length;
  // 枠の高さに合わせ、長ければ幅を縮める。縮めた分は少し縦長にして、小さくなりすぎないようにする
  let sy = H * .74 / 950, sx = W * .88 / sum; if (sx > sy) sx = sy; else sy = Math.min(sy, sx * 1.35);
  const gap = n > 1 ? Math.max(0, Math.min((W * .88 / sx - sum) / n, 450)) : 0, tw = (sum + gap * (n - 1)) * sx, th = 1000 * sy;
  const x0 = frame ? (W - tw) / 2 : 0, y0 = frame ? (H - th) / 2 : 0; let x = x0, d = '';
  for (const [a, g] of gs) { d += place(g, x, y0, sx, sy); x += (a + gap) * sx; }
  if (frame) { const r = (a, b) => `M${a} ${a}l${b ? `0 ${H - 2 * a} ${W - 2 * a} 0 0 ${-(H - 2 * a)}` : `${W - 2 * a} 0 0 ${H - 2 * a} ${-(W - 2 * a)} 0`}z`; d = r(0) + r(12, 1) + d; }
  return { text, font, tall, frame, color, w: frame ? W : round(tw), h: round(frame ? H : th), d };
}
// いまの設定と屋号に合った印。まだできていなければ null
export function current() {
  const c = config(); if (c.kind === 'photo') return c.photo; const a = c.art, t = S.db.me.name.normalize('NFC').replace(/\s+/g, ' ').trim();
  return a && t && a.text === t && ['font', 'tall', 'frame', 'color'].every(k => a[k] === c[k]) ? a : null;
}
export async function ensure() { const a = current(); if (a || !S.db.me.name.trim()) return a; const c = config(); if (c.kind === 'photo') return null; const m = await make(S.db.me.name, c); S.db.stamp = { ...config(), art: m }; S.save(); return current(); }
// 写真の印は、屋号を変えても文字が変わらない
export const oldPhoto = () => { const c = config(); return c.kind === 'photo' && c.photo && c.photo.name !== S.db.me.name.trim() ? c.photo.name : null; };

// ---- 書類に付ける ---- doc.stamp は、true(書き終えるときに決まる)か { id, size }(決まった印。設定を変えても変わらない)
export function artOf(doc) { const s = doc.stamp; if (!s) return null; const a = s === true ? current() : S.db.arts[s.id]; return a && { ...a, k: SIZES[s === true ? config().size : s.size] / 1000 }; }
const idOf = a => { let h = 5381, g = 52711; for (const c of JSON.stringify(a)) { h = h * 33 ^ c.charCodeAt(0); g = g * 31 ^ c.charCodeAt(0); } return (h >>> 0).toString(36) + (g >>> 0).toString(36); };
export async function settle(doc) {
  if (doc.stamp !== true) return; const a = await ensure(); if (!a) throw new Error('印がない'); const id = idOf(a);
  const used = new Set(S.db.docs.flatMap(d => [d.stamp?.id, d.stampWas?.id])); for (const k in S.db.arts) if (!used.has(k)) delete S.db.arts[k];
  S.db.arts[id] = a; doc.stamp = { id, size: config().size }; S.save();
}
export function svg(a, cls = '') {
  return a.src ? `<svg class="${cls}" viewBox="0 0 ${a.w} ${a.h}" role="img" aria-label="印の見本"><image href="${a.src}" width="${a.w}" height="${a.h}"/></svg>`
    : `<svg class="${cls}" viewBox="0 0 ${a.w} ${a.h}" role="img" aria-label="印の見本"><path d="${a.d}" fill="${COLORS[a.color]}"/></svg>`;
}

// ---- 写真から取り込む ----
const MAX = 1100, OUT = 560;
export async function openPhoto(file) {
  const u = URL.createObjectURL(file); try { const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, MAX / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c; } finally { URL.revokeObjectURL(u); }
}
export function turn(src, deg) {
  const r = deg * Math.PI / 180, cs = Math.abs(Math.cos(r)), sn = Math.abs(Math.sin(r)), c = document.createElement('canvas'); c.width = Math.round(src.width * cs + src.height * sn); c.height = Math.round(src.width * sn + src.height * cs);
  const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(r); g.drawImage(src, -src.width / 2, -src.height / 2); return c;
}
// 紙の色(場所ごとの一番明るい色)で割って影を消し、紙より濃いところだけを残す。力(1〜9)が大きいほど、薄いところも残す
function ink(src, power) {
  const w = src.width, h = src.height, im = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h), p = im.data, G = Math.max(16, Math.round(Math.max(w, h) / 14)), gw = Math.ceil(w / G) + 1, gh = Math.ceil(h / G) + 1;
  const bg = new Float32Array(gw * gh * 3);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const v = [[], [], []], x1 = Math.min(w, (gx + 1) * G), y1 = Math.min(h, (gy + 1) * G);
    for (let y = Math.max(0, (gy - 1) * G); y < y1; y += 3) for (let x = Math.max(0, (gx - 1) * G); x < x1; x += 3) { const i = (y * w + x) * 4; if (p[i + 3] < 250) continue; v[0].push(p[i]); v[1].push(p[i + 1]); v[2].push(p[i + 2]); }
    for (let k = 0; k < 3; k++) { v[k].sort((a, b) => a - b); bg[(gy * gw + gx) * 3 + k] = Math.max(40, v[k][Math.floor(v[k].length * .85)] ?? 255); } }
  const lo = .34 - power * .03, hi = lo + .22, A = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const fy = y / G, y0 = fy | 0, ty = fy - y0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (p[i + 3] < 250) { p[i + 3] = 0; continue; } const fx = x / G, x0 = fx | 0, tx = fx - x0, q = []; let m = 1;
    for (let k = 0; k < 3; k++) { const b = (X, Y) => bg[(Math.min(gh - 1, Y) * gw + Math.min(gw - 1, X)) * 3 + k], B = (b(x0, y0) * (1 - tx) + b(x0 + 1, y0) * tx) * (1 - ty) + (b(x0, y0 + 1) * (1 - tx) + b(x0 + 1, y0 + 1) * tx) * ty; q[k] = Math.min(1, p[i + k] / B); m = Math.min(m, q[k]); }
    const a = Math.max(0, Math.min(1, (1 - m - lo) / (hi - lo))); A[y * w + x] = a; for (let k = 0; k < 3; k++) p[i + k] = q[k] * 255; p[i + 3] = a * 255; } }
  return { im, A, w, h };
}
// 印のある範囲を探す。小さな汚れは数えない
function bounds({ A, w, h }) {
  const line = (n, m, at) => { const v = []; for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < m; j++) if (A[at(i, j)] > .5) s++; v.push(s); } const need = Math.max(2, m * .006); let a = v.findIndex(s => s >= need), b = v.findLastIndex ? v.findLastIndex(s => s >= need) : n - 1 - [...v].reverse().findIndex(s => s >= need); return a < 0 ? null : [a, b + 1]; };
  const x = line(w, h, (i, j) => j * w + i), y = line(h, w, (i, j) => i * w + j); return x && y ? { x: x[0], y: y[0], w: x[1] - x[0], h: y[1] - y[0] } : null;
}
// 選んだ範囲(area)から印を切り抜く。見つからなければ null
export function cut(src, area, power, name) {
  const part = document.createElement('canvas'), r = area || { x: 0, y: 0, w: src.width, h: src.height }; part.width = Math.max(8, Math.round(r.w)); part.height = Math.max(8, Math.round(r.h)); part.getContext('2d').drawImage(src, -Math.round(r.x), -Math.round(r.y));
  const k = ink(part, power), b = bounds(k); if (!b || b.w < 12 || b.h < 12) return null;
  const mid = document.createElement('canvas'); mid.width = k.w; mid.height = k.h; mid.getContext('2d').putImageData(k.im, 0, 0);
  const pad = 2, s = Math.min(1, OUT / Math.max(b.w, b.h)), out = document.createElement('canvas'); out.width = Math.round((b.w + pad * 2) * s); out.height = Math.round((b.h + pad * 2) * s); const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(mid, b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, 0, 0, out.width, out.height);
  // 似た色をまとめて、画像を小さくする
  const im = g.getImageData(0, 0, out.width, out.height), p = im.data; for (let i = 0; i < p.length; i += 4) { const a = Math.round(p[i + 3] / 17) * 17; p[i + 3] = a; for (let j = 0; j < 3; j++) p[i + j] = a ? Math.round(p[i + j] / 17) * 17 : 0; } g.putImageData(im, 0, 0);
  // 横長は幅いっぱい、角印や丸印は高さをおさえる
  const q = out.height / out.width, w = Math.min(1000, 420 / q); return { src: out.toDataURL('image/png'), name, w: round(w), h: round(w * q) };
}
