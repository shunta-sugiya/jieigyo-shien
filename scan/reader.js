// 伝票の写真を読む。すべて端末の中で計算し、写真も文字も外部に送らない。
// 文字認識の型(PP-OCRv6 small, Apache-2.0)で文字の場所と読みを求め、登録済みの得意先・商品・単価に照らして決める。
// 写真は { data: RGBA, w, h }。det と rec は型を動かす関数で、画面(scan.js)と試験の両方から渡す。

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// (x, y) の色を、まわりの4点から求める
function sample(im, x, y, out, o, n) {
  x = clamp(x, 0, im.w - 1.001); y = clamp(y, 0, im.h - 1.001);
  const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = (yi * im.w + xi) * 4, r = i + im.w * 4, d = im.data;
  for (let c = 0; c < 3; c++) out[o + c * n] = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[r + c] * (1 - fx) + d[r + 4 + c] * fx) * fy;
}
// 縮めるときは、縮める前の点を平均してから拾う(細い線が消えないように)
function shrink(im, w, h) {
  const out = new Uint8ClampedArray(w * h * 4), sx = im.w / w, sy = im.h / h, k = Math.max(1, Math.round(Math.max(sx, sy))), t = new Float32Array(3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0, b = 0, c = 0;
    for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { sample(im, (x + (u + .5) / k) * sx - .5, (y + (v + .5) / k) * sy - .5, t, 0, 1); a += t[0]; b += t[1]; c += t[2]; }
    const o = (y * w + x) * 4, n = k * k; out[o] = a / n; out[o + 1] = b / n; out[o + 2] = c / n; out[o + 3] = 255;
  }
  return { data: out, w, h };
}

// ---- 文字の場所 ----
const DET = 1280;
export async function findText(im, det) {
  const s = Math.min(1, DET / Math.max(im.w, im.h)), w = Math.max(32, Math.round(im.w * s / 32) * 32), h = Math.max(32, Math.round(im.h * s / 32) * 32);
  const small = shrink(im, w, h), a = new Float32Array(3 * w * h), M = [.406, .456, .485], S = [.225, .224, .229];
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) a[c * w * h + i] = (small.data[i * 4 + 2 - c] / 255 - M[c]) / S[c];
  const p = await det(a, h, w), seen = new Uint8Array(w * h), st = new Int32Array(w * h), out = [];
  for (let i0 = 0; i0 < w * h; i0++) {
    if (seen[i0] || p[i0] < .3) continue;
    let n = 0, top = 0, sum = 0; st[top++] = i0; seen[i0] = 1; const px = [];
    while (top) { const i = st[--top], x = i % w; px.push(i); sum += p[i]; n++;
      for (const j of [x && i - 1, x < w - 1 && i + 1, i >= w && i - w, i < w * (h - 1) && i + w]) if (j !== false && j !== 0 && !seen[j] && p[j] >= .3) { seen[j] = 1; st[top++] = j; } }
    if (n < 12 || sum / n < .5) continue;
    let x0 = w, x1 = 0, mx = 0, my = 0; for (const i of px) { const x = i % w; if (x < x0) x0 = x; if (x > x1) x1 = x; mx += x; my += (i / w) | 0; }
    mx /= n; my /= n; let sxx = 0, sxy = 0; for (const i of px) { const x = i % w - mx; sxx += x * x; sxy += x * (((i / w) | 0) - my); }
    const long = x1 - x0 > 40, k = long ? clamp(sxy / sxx, -.2, .2) : null; out.push({ px, x0, x1, mx, k });
  }
  const ks = out.filter(b => b.k !== null).map(b => [b.k, b.x1 - b.x0]).sort((a, b) => a[0] - b[0]); let half = ks.reduce((a, b) => a + b[1], 0) / 2, slope = 0;
  for (const [k, l] of ks) { half -= l; if (half <= 0) { slope = k; break; } }
  return { slope, boxes: out.map(b => { // 傾きに沿った平行四辺形。y は x=0 での高さに直して、行をそろえる
    const k = b.k === null || Math.abs(b.k - slope) > .06 ? slope : b.k; let lo = 1e9, hi = -1e9; for (const i of b.px) { const y = ((i / w) | 0) - k * (i % w - b.mx); if (y < lo) lo = y; if (y > hi) hi = y; }
    const bw = b.x1 - b.x0 + 1, bh = hi - lo + 1, d = bw * bh * 1.7 / (2 * (bw + bh)), sx = im.w / w, sy = im.h / h;
    return { x0: (b.x0 - d) * sx, x1: (b.x1 + d) * sx, y0: (lo - d) * sy, y1: (hi + d) * sy, mx: b.mx * sx, k: k * sy / sx };
  }) };
}
const mid = b => (b.x0 + b.x1) / 2, tall = b => b.y1 - b.y0;
// 真ん中の高さ。写真の傾きを差し引く
const level = (b, slope) => (b.y0 + b.y1) / 2 + b.k * (mid(b) - b.mx) - slope * mid(b);

// ---- 文字の読み ----
export async function readBox(im, b, rec) {
  const h = 48, bh = Math.max(4, tall(b)), w = clamp(Math.round((b.x1 - b.x0) * h / bh), 24, 1600), a = new Float32Array(3 * h * w), n = w * h, t = new Float32Array(3), s = bh / h, k = Math.max(1, Math.round(s));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, l = 0;
    for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { const X = b.x0 + (x + (u + .5) / k) * (b.x1 - b.x0) / w; sample(im, X, b.y0 + (y + (v + .5) / k) * s + b.k * (X - b.mx), t, 0, 1); r += t[0]; g += t[1]; l += t[2]; }
    const i = y * w + x, q = k * k * 127.5; a[i] = l / q - 1; a[n + i] = g / q - 1; a[2 * n + i] = r / q - 1; }
  const { data, dims } = await rec(a, h, w); return new Reading(data, dims[1], dims[2]);
}
let CHARS, IDX; export function setChars(list) { CHARS = ['', ...list, ' ']; IDX = new Map(CHARS.map((c, i) => [c, i])); }
const lae = (a, b) => a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b));
class Reading {
  constructor(p, T, C) {
    this.T = T; this.p = p; this.C = C; this.cols = new Map(); let s = '', q = -1, best = 0;
    for (let t = 0; t < T; t++) { let m = 0, v = -1; for (let i = t * C, j = 0; j < C; j++) if (p[i + j] > v) { v = p[i + j]; m = j; } best += Math.log(v); if (m && m !== q) s += CHARS[m] ?? ''; q = m; }
    this.text = s; this.best = best;
  }
  col(i) { let c = this.cols.get(i); if (!c) { c = new Float32Array(this.T); for (let t = 0; t < this.T; t++) c[t] = Math.log(Math.max(this.p[t * this.C + i], 1e-6)); this.cols.set(i, c); } return c; }
  // 「text と書いてある」もっともらしさ(対数)
  score(text) {
    const L = [this.col(0)], id = [0]; for (const ch of text) { const i = IDX.get(ch); if (i === undefined) continue; L.push(this.col(i), this.col(0)); id.push(i, 0); }
    const n = L.length; if (n === 1 || (n - 1) / 2 > this.T) return -1e9;
    let a = new Float64Array(n).fill(-1e9); a[0] = L[0][0]; a[1] = L[1][0];
    for (let t = 1; t < this.T; t++) { const b = new Float64Array(n); for (let j = 0; j < n; j++) { let v = a[j]; if (j) v = lae(v, a[j - 1]); if (j > 1 && id[j] && id[j] !== id[j - 2]) v = lae(v, a[j - 2]); b[j] = v + L[j][t]; } a = b; }
    return lae(a[n - 1], a[n - 2]);
  }
  // 1文字あたり、いちばん素直な読みからどれだけ離れているか。0に近いほどよい
  gap(text) { return (this.score(text) - this.best) / Math.max(2, [...text].length); }
  // 数字とカンマだけで書いてあるとみなした読み。[数字の並び, もっともらしさ] をよい順に
  digits(top = 12) {
    if (this.dg) return this.dg; const set = [...'0123456789,.'].map(c => [c, this.col(IDX.get(c))]), bl = this.col(0); let beam = new Map([['', [0, -1e9]]]);
    for (let t = 0; t < this.T; t++) { const nx = new Map(), add = (k, i, v) => { let e = nx.get(k); if (!e) nx.set(k, e = [-1e9, -1e9]); e[i] = lae(e[i], v); };
      for (const [k, [b, nb]] of beam) { const all = lae(b, nb), last = k.at(-1); add(k, 0, all + bl[t]);
        for (const [c, l] of set) { const v = l[t]; if (c === last) { add(k, 1, nb + v); add(k + c, 1, b + v); } else add(k + c, 1, all + v); } }
      beam = new Map([...nx].sort((x, y) => lae(...y[1]) - lae(...x[1])).slice(0, 24)); }
    const m = new Map(); for (const [k, v] of beam) { const s = k.replace(/[.,]/g, ''); if (s && !/^0/.test(s) && s.length < 8) m.set(s, lae(m.get(s) ?? -1e9, lae(...v))); }
    return this.dg = [...m].sort((a, b) => b[1] - a[1]).slice(0, top);
  }
  num(n) { const s = String(n); if (s.length < 4) return this.score(s); const c = n.toLocaleString('en-US'); return Math.max(this.score(s), this.score(c), this.score(c.replace(/,/g, '.'))); }
}

// ---- 伝票として読む ----
const NAME_OK = -3.2; // これより離れていたら、その名前とはみなさない
// 名前の候補をよい順に。後ろの「様」などが一緒に写っていてもよい
const names = (r, list, tails = ['']) => list.map(o => ({ o, s: Math.max(...tails.map(t => r.gap(o.name.trim() + t))) })).sort((a, b) => b.s - a.s);
export async function readSlip(im, { det, rec }, { customers, products, priceOf, today }, onStep = () => {}) {
  onStep(0); const { slope, boxes } = await findText(im, det);
  let i = 0; for (const b of boxes) { onStep(++i / (boxes.length + 1)); b.y = level(b, slope); b.r = await readBox(im, b, rec); b.t = b.r.text.replace(/\s/g, '').replace(/单/g, '単').replace(/数里/g, '数量'); }
  const H = boxes.map(tall).sort((a, b) => a - b)[boxes.length >> 1] || 1, near = (a, b, k = .8) => Math.abs(a.y - b.y) < k * Math.max(H, Math.min(tall(a), tall(b)));
  // 表の見出し
  const head = re => boxes.filter(b => re.test(b.t)).sort((a, b) => a.y - b.y)[0], hq = head(/^数量?$|数量/), hp = head(/単価/), ha = head(/金額/), hn = head(/品名|商品名/), top = [hq, hp, ha, hn].filter(Boolean).map(b => b.y).sort((a, b) => a - b)[0] ?? -1e9;
  const printed = b => /^(品名|数量|単位|単価|金額|備考|摘要|合計|小計|消費税.*|納品書|伝票|年|月|日|様|御中)$/.test(b.t) || /下記|通り|いたしました/.test(b.t);
  const body = boxes.filter(b => !printed(b)), isNum = b => /^[\d,.\-¥￥oOlI|]+$/.test(b.t);
  // 商品: 表の中で、登録した商品のどれかに近い行
  const rows = [];
  if (products.length) for (const b of body) if (b.y > top && !isNum(b) && (!hq || b.x0 < hq.x0)) { const c = names(b.r, products); if (c[0].s > NAME_OK || (hn && b.x1 - b.x0 > 2 * H && b.t.length > 1)) rows.push({ b, c }); }
  const lines = []; for (const r of rows.sort((a, b) => b.c[0].s - a.c[0].s)) if (!lines.some(l => near(l.b, r.b, .6))) lines.push(r);
  lines.sort((a, b) => a.b.y - b.b.y);
  // 得意先: 商品より上で、いちばん近い名前
  const first = lines[0]?.b.y ?? 1e9; let cust = null;
  if (customers.length) for (const b of body) if (b.y < Math.max(top, -1e8) || (top < -1e8 && b.y < first - H * .5)) { if (isNum(b)) continue; const c = names(b.r, customers, ['', '様', '御中', ' 様', ' 御中']); if (!cust || c[0].s > cust.c[0].s) cust = { b, c }; }
  const cid = cust && cust.c[0].s > NAME_OK ? cust.c[0].o : null;
  // 行ごとの数。数量×単価=金額 が成り立つ組を選ぶ。登録した単価は少し優先する
  const out = lines.map(({ b, c }) => {
    const cells = body.filter(x => x !== b && x.x0 > b.x0 + H && near(x, b, 1) && x.x0 > (hq ? hq.x0 - H * 1.6 : b.x1 - H)).sort((p, q) => p.x0 - q.x0);
    const at = (h, no) => { if (!h) return null; const l = cells.filter(x => !no.includes(x) && Math.abs(mid(x) - mid(h)) < H * 2.6).sort((p, q) => Math.abs(mid(p) - mid(h)) - Math.abs(mid(q) - mid(h))); return l[0] || null; };
    let q = at(hq, []), p = at(hp, [q]), a = at(ha, [q, p]);
    // 数が3つ並ぶ行は、並び順のほうが見出しの位置より確か(写真がゆがむと、下の行ほど見出しからずれる)
    const n = cells.filter(x => x.r.digits().length && x.r.digits()[0][1] - x.r.best > -6);
    if (n.length === 3) [q, p, a] = n; else if (!hq && !hp && !ha) { [q, p, a] = n.length > 2 ? [n[0], n.at(-2), n.at(-1)] : n.length === 2 ? [n[0], n[1], null] : [n[0], null, null]; }
    const prod = c[0].s > NAME_OK ? c[0].o : null, known = prod ? priceOf(cid, prod) : NaN;
    const cand = (x, more) => x ? [...new Set([...x.r.digits().map(d => +d[0]), ...more])] : more, rel = (x, n) => x ? Math.max(-14, x.r.num(n) - x.r.best) : 0;
    const Q = cand(q, []).filter(n => n > 0 && n < 1000), P = cand(p, known > 0 ? [known] : []).filter(n => n > 0); if (!Q.length) Q.push(0); if (!P.length) P.push(0);
    if (a && p) for (const [d] of a.r.digits(6)) for (const x of [...P].slice(0, 12)) if (x && d % x === 0 && d / x < 200 && !Q.includes(d / x)) Q.push(d / x);
    const all = []; for (const n of Q) for (const m of P) { const s = (n ? rel(q, n) : -8) + (m ? rel(p, m) : -8) + (a && n && m ? rel(a, n * m) : 0) + (m === known ? 1.5 : 0); all.push({ n, m, s }); }
    all.sort((x, y) => y.s - x.s); const w = all[0], other = f => (all.find(x => x[f] !== w[f])?.s ?? -99) - w.s;
    const fits = a && w.n && w.m ? rel(a, w.n * w.m) > -5 : null;
    return { b, box: { q, p, a }, prod, others: c.slice(0, 4).map(x => x.o), qty: w.n || null, price: w.m || (known > 0 ? known : null), known, text: b.t, fits,
      sure: { name: !!prod && c[0].s > -2.2 && c[0].s - (c[1]?.s ?? -99) > .5, qty: !!w.n && w.s > -12 && other('n') < -3 && (fits === true || rel(q, w.n) > -1.5), price: !!w.m && w.s > -12 && (other('m') < -3 || w.m === known) } };
  });
  // 合計。行の合計と合えば、全体の読みが正しい見込みが高い
  const sum = out.reduce((s, l) => s + (l.qty || 0) * (l.price || 0), 0), below = lines.at(-1)?.b.y ?? 0; let total = null;
  for (const b of body) if (sum && b.y > below + H * .8 && b.r.digits().length) { const s = b.r.num(sum) - b.r.best; if (s > -4) total = sum; }
  return { customer: cid, custBox: cust?.b, custSure: !!cid && cust.c[0].s > -2.2 && cust.c[0].s - (cust.c[1]?.s ?? -99) > .5, custOthers: cust?.c.slice(0, 4).map(x => x.o) || [], lines: out, sum, totalOk: total !== null, ...await readDate(im, boxes, H, rec, today, Math.min(first, top > 0 ? top : 1e9) - H * .3), boxes, slope };
}
// 日付: 「年」「月」「日」や区切りのある行を1本の帯として読み直し、今日から前の1年と少しの日付の中で、いちばん近いものを選ぶ
async function readDate(im, all, H, rec, today, end) {
  const boxes = all.filter(b => b.y < end);
  const seeds = boxes.filter(b => /[年月日]|\d[\/.\-]\d/.test(b.t) && !/[^\d年月日令和平成\/.\-\s,発行納品付:：RoOlI|]/.test(b.t)); if (!seeds.length) return { date: null, dateSure: false };
  let best = null; const [Y, M, D] = today.split('-').map(Number);
  for (const s of [...seeds].sort((a, b) => a.y - b.y).slice(0, 2)) {
    const row = boxes.filter(b => Math.abs(b.y - s.y) < H * 1.1 && (b === s || /[年月日]/.test(b.t) || /^[\d年月日令和\/.\-,oOlI|]*$/.test(b.t) || b.t.length <= 2) && Math.abs(mid(b) - mid(s)) < H * 14), x0 = Math.min(...row.map(b => b.x0)), x1 = Math.max(...row.map(b => b.x1));
    const at = (b, y) => y + b.k * ((x0 + x1) / 2 - b.mx), r = await readBox(im, { x0, x1, y0: Math.min(...row.map(b => at(b, b.y0))), y1: Math.max(...row.map(b => at(b, b.y1))), mx: (x0 + x1) / 2, k: s.k }, rec);
    for (let i = -3; i < 400; i++) { const d = new Date(Y, M - 1, D - i), y = d.getFullYear(), m = d.getMonth() + 1, a = d.getDate();
      const f = /[\/.\-]/.test(r.text) && !/[年月]/.test(r.text) ? [`${m}/${a}`, `${y % 100}/${m}/${a}`, `${y - 2018}/${m}/${a}`, `${y}/${m}/${a}`, `${y - 2018}.${m}.${a}`, `${y}.${m}.${a}`] : [`${y - 2018}年${m}月${a}日`, `${y % 100}年${m}月${a}日`, `${y}年${m}月${a}日`, `令和${y - 2018}年${m}月${a}日`, `${m}月${a}日`];
      const v = Math.max(...f.map(t => r.score(t))) - r.best - i * .002; if (!best || v > best.v) best = { v, second: best && best.v, y, m, a, text: r.text, box: s }; else if (best.second === null || v > best.second) best.second = v; }
  }
  const p = n => String(n).padStart(2, '0'); return best.v > -25 ? { date: `${best.y}-${p(best.m)}-${p(best.a)}`, dateSure: best.v > -8 && best.v - best.second > 1.5, dateText: best.text, dateBox: best.box } : { date: null, dateSure: false, dateText: best.text };
}
