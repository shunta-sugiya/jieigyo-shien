// A4の紙面を1か所で組み、画面の見本(SVG)とPDFの両方に同じ配置で描く
import { db, totals, lineAmount, filled, jpDate, yen, docName, num, isReduced } from './store.js';
import { spanOf } from './slips.js';
import { week } from './holiday.js';
import { artOf, COLORS } from './stamp.js';
import { telHyphen, zipHyphen } from './tel.js';
const W = 595.28, H = 841.89, L = 45, R = W - 45;
let fonts, loading;
export function loadFonts() {
  return loading ||= Promise.all(['Regular', 'Bold'].map(async w => {
    const r = await fetch(`fonts/BIZUDPGothic-${w}.ttf`); if (!r.ok) throw new Error('文字データを読み込めませんでした');
    const bytes = await r.arrayBuffer(); return { bytes, font: fontkit.create(new Uint8Array(bytes)) };
  })).then(([r, b]) => (fonts = { r, b })).catch(e => { loading = null; throw e; });
}
const width = (t, s, f = 'r') => { const F = fonts[f].font; let w = 0; for (const c of t) w += F.glyphForCodePoint(c.codePointAt(0)).advanceWidth; return w / F.unitsPerEm * s; };
const safe = t => [...String(t ?? '').normalize('NFC').replace(/\t/g, ' ')].map(c => fonts.r.font.hasGlyphForCodePoint(c.codePointAt(0)) ? c : '〓').join('');
export const missing = t => [...new Set([...String(t ?? '').normalize('NFC')].filter(c => c >= ' ' && !fonts.r.font.hasGlyphForCodePoint(c.codePointAt(0))))];
function wrap(t, s, max, f = 'r') {
  const out = [];
  for (const para of String(t ?? '').normalize('NFC').split(/\r?\n/)) {
    let line = '';
    for (const c of safe(para)) { if (line && width(line + c, s, f) > max) { out.push(line); line = c; } else line += c; }
    out.push(line);
  }
  return out;
}

export function layout(doc) {
  const me = db.me, pages = []; let ops, y;
  const inv = doc.kind === 'invoice', T = totals(doc, me.round), slip = doc.kind === 'slip', cash = slip && doc.pay === 'cash', plain = slip && !cash;
  const text = (t, x, yy, s, o = {}) => { t = safe(t); if (!t) return; const f = o.b ? 'b' : 'r';
    if (o.fit) while (s > 5 && width(t, s, f) > o.fit) s -= .25;
    const w = width(t, s, f); ops.push({ t: 'text', s: t, x: o.a === 'r' ? x - w : o.a === 'c' ? x - w / 2 : x, y: yy, size: s, f, c: o.c || '#111' }); };
  const line = (x1, y1, x2, y2, w = .5, c = '#444') => ops.push({ t: 'line', x1, y1, x2, y2, w, c });
  const rect = (x, yy, w, h, c) => ops.push({ t: 'rect', x, y: yy, w, h, c });
  const page = () => { ops = []; pages.push(ops); y = 50; };
  page();

  // 見出し
  text(docName(doc), W / 2, 66, 22, { b: 1, a: 'c' });
  text(`${slip ? '伝票番号' : inv ? '請求番号' : '見積番号'}  ${doc.no}`, R, 92, 9.5, { a: 'r' });
  text(`${slip ? '納品日' : '発行日'}  ${jpDate(doc.date)}`, R, 106, 9.5, { a: 'r' });

  // 宛先
  const c = doc.customer; let ly = 126;
  for (const s of wrap(`${c.name} ${c.honor}`, 14, 255, 'b')) { text(s, L, ly, 14, { b: 1 }); ly += 18; }
  line(L, ly - 11, L + 260, ly - 11, .8, '#111'); ly += 3;
  for (const s of [c.zip && `〒${zipHyphen(c.zip).replace(/^〒/, '')}`, ...(c.address ? wrap(c.address, 9.5, 255) : [])].filter(Boolean)) { text(s, L, ly, 9.5); ly += 13; }
  if (c.tel || c.fax) { text([c.tel && `TEL ${telHyphen(c.tel)}`, c.fax && `FAX ${telHyphen(c.fax)}`].filter(Boolean).join('　'), L, ly, 9, { fit: 255 }); ly += 13; }

  // 発行者
  const rx = 345, rw = R - rx; let ry = 130;
  // 印を載せるときは、印字の屋号の代わりにする
  const st = artOf(doc);
  if (st) { ops.push(st.src ? { t: 'img', src: st.src, x: rx, y: ry - 11, w: st.w * st.k, h: st.h * st.k } : { t: 'path', d: st.d, x: rx, y: ry - 11, k: st.k, c: COLORS[st.color] }); ry += st.h * st.k + 5; }
  else for (const s of wrap(me.name, 12, rw, 'b')) { text(s, rx, ry, 12, { b: 1 }); ry += 16; }
  const mine = [me.person, me.zip && `〒${zipHyphen(me.zip).replace(/^〒/, '')}`, me.address, me.tel && `TEL ${telHyphen(me.tel)}`, me.fax && `FAX ${telHyphen(me.fax)}`, me.email, me.regNo && `登録番号 ${me.regNo}`].filter(Boolean);
  for (const m of mine) for (const s of wrap(m, 9.5, rw)) { text(s, rx, ry, 9.5); ry += 13; }

  // 合計
  y = Math.max(ly, ry) + 14;
  text(cash ? '下記のとおり納品し、代金を領収いたしました。' : slip ? '下記のとおり納品いたしました。' : inv ? '下記のとおりご請求申し上げます。' : '下記のとおりお見積り申し上げます。', L, y, 10);
  const span = doc.span && spanOf(doc); if (span) text(`ご請求期間  ${jpDate(span.from)}〜${jpDate(span.to)}`, R - 4, y, 9.5, { a: 'r' }); y += 12;
  line(L, y, R, y, 1.4, '#111'); line(L, y + 36, R, y + 36, 1.4, '#111');
  text(cash ? '領収金額（税込）' : slip ? '合計金額（税抜）' : inv ? 'ご請求金額（税込）' : 'お見積金額（税込）', L + 4, y + 23, 11, { b: 1 });
  text(`${yen(plain ? T.sub : T.total)} -`, L + 285, y + 25, 19, { b: 1, a: 'r' });
  if (slip) text(cash ? '代金領収済み' : 'お支払い  掛売り（後日ご請求）', R - 4, y + 23, 10.5, { a: 'r', b: 1 });
  else if (inv && doc.pay === 'cash') text('代金領収済み', R - 4, y + 23, 10.5, { a: 'r', b: 1 });
  else if (doc.due) text(`${inv ? 'お支払期限' : '有効期限'}  ${jpDate(doc.due)}${inv ? week(doc.due) : ''}`, R - 4, y + 23, 10.5, { a: 'r', b: 1 });
  y += 54;

  // 明細
  const cols = inv ? { date: L + 4, name: L + 58 } : { name: L + 4 };
  const X = { qty: 350, unit: 356, price: 455, amt: R - 4 }, nameW = X.qty - 48 - cols.name;
  const head = () => {
    line(L, y, R, y, .9, '#111'); line(L, y + 20, R, y + 20, .9, '#111'); const h = (t, x, a) => text(t, x, y + 13.5, 9.5, { a, b: 1 });
    if (inv) h('納品日', cols.date); h('品名', cols.name); h('数量', X.qty + 4, 'r'); h('単位', X.unit + 6); h('単価（税抜）', X.price, 'r'); h('金額（税抜）', X.amt, 'r'); y += 20;
  };
  const room = h => { if (y + h > H - 60) { page(); head(); return true; } };
  head();
  let ref = '';
  for (const l of filled(doc)) {
    // 伝票から作った請求書は、どの納品書の分かが分かるように番号を挟む
    if (inv && (l.ref || '') !== ref) { ref = l.ref || ''; room(48); text(ref ? `伝票番号 ${ref}` : 'そのほか', cols.date, y + 14, 9, { b: 1 }); y += 20; line(L, y, R, y, .4, '#999'); }
    const nm = wrap(l.name + (isReduced(l.tax) ? ' ※' : ''), 10, nameW), h = 10 + nm.length * 13; room(h);
    const b = y + 15;
    if (inv && l.date) { const [, m, d] = l.date.split('-').map(Number); text(`${m}月${d}日`, cols.date, b, 9.5); }
    nm.forEach((s, i) => text(s, cols.name, b + i * 13, 10));
    const q = num(l.qty), p = num(l.price), dec = { maximumFractionDigits: 3 };
    text(Number.isNaN(q) ? '' : q.toLocaleString('ja-JP', dec), X.qty, b, 10, { a: 'r', fit: 44 });
    text(l.unit, X.unit, b, 10, { fit: 34 });
    text(Number.isNaN(p) ? '' : (l.discount ? '-' : '') + p.toLocaleString('ja-JP', dec), X.price, b, 10, { a: 'r', fit: 60 });
    text(lineAmount(l, me.round).toLocaleString('ja-JP'), X.amt, b, 10, { a: 'r', fit: 88 });
    y += h; line(L, y, R, y, .4, '#999');
  }

  // 集計
  // 掛売りの納品書には税額を載せない。税は請求書1枚につき1回だけ計算する(両方で端数処理すると合わなくなる)
  const sums = plain ? [['合計（税抜）', T.sub]] : [['小計（税抜）', T.sub], ...T.rates.flatMap(r => [[`${r.rate}%対象${isReduced(r.rate) ? '（軽減税率）' : ''}`, r.base], [`　消費税（${r.rate}%）`, r.tax]]), ['合計（税込）', T.total]];
  const sh = 14 + sums.length * 17; if (y + sh > H - 60) page(); y += 12;
  const sy = y;
  sums.forEach(([k, v], i) => { const last = i === sums.length - 1; if (last) line(330, y - 1, R, y - 1, .8, '#111');
    text(k, 334, y + 12, last ? 11 : 10, { b: last }); text(yen(v), R - 4, y + 12, last ? 12 : 10, { a: 'r', b: last }); y += 17; });
  const low = T.rates.filter(r => isReduced(r.rate)).map(r => r.rate + '%');
  if (low.length) text(`※は軽減税率（${low.join('・')}）対象`, L, sy + 12, 9.5);
  y += 16;

  if (plain) { if (y + 114 > H - 50) page(); text('消費税は、ご請求書でまとめて計算いたします。', L, y + 12, 9.5); y += 24; const x = R - 70;
    for (const [x1, y1, x2, y2] of [[x, y, R, y], [x, y + 18, R, y + 18], [x, y + 70, R, y + 70], [x, y, x, y + 70], [R, y, R, y + 70]]) line(x1, y1, x2, y2, .6);
    text('受領印', R - 35, y + 13, 9, { a: 'c' }); y += 84; }

  // 振込先・備考
  for (const [t, body] of [[inv && doc.pay !== 'cash' && 'お振込先', me.bank], ['備考', doc.note]]) {
    if (!t || !body.trim()) continue;
    const ls = wrap(body.trim(), 10, R - L - 20);
    if (y + 32 + Math.min(ls.length, 3) * 14 > H - 50) page();
    text(t, L, y + 10, 10.5, { b: 1 }); line(L, y + 15, R, y + 15, .6, '#111'); y += 30;
    for (const s of ls) { if (y > H - 50) { page(); y += 10; } text(s, L + 6, y, 10); y += 14; }
    y += 12;
  }
  if (pages.length > 1) pages.forEach((p, i) => { ops = p; text(`${i + 1} / ${pages.length}`, W / 2, H - 28, 9, { a: 'c' }); });
  return pages;
}

const NS = 'http://www.w3.org/2000/svg';
export function toSVG(pages) {
  return pages.map((ops, i) => {
    const mk = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const s = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'paper', role: 'img', 'aria-label': `${i + 1}ページ目の見本` });
    for (const o of ops) {
      if (o.t === 'rect') s.append(mk('rect', { x: o.x, y: o.y, width: o.w, height: o.h, fill: o.c }));
      else if (o.t === 'line') s.append(mk('line', { x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, stroke: o.c, 'stroke-width': o.w }));
      else if (o.t === 'path') s.append(mk('path', { d: o.d, transform: `translate(${o.x} ${o.y}) scale(${o.k})`, fill: o.c }));
      else if (o.t === 'img') s.append(mk('image', { href: o.src, x: o.x, y: o.y, width: o.w, height: o.h }));
      else { const e = mk('text', { x: o.x, y: o.y, 'font-size': o.size, 'font-weight': o.f === 'b' ? 700 : 400, fill: o.c }); e.textContent = o.s; s.append(e); }
    }
    return s;
  });
}
// fontkit 1.1.1 は、奇数長の字形があると抜き出したフォントの位置表がずれて字が欠ける。4バイト単位にそろえて防ぐ
const kit = { create(...a) {
  const font = fontkit.create(...a), make = font.createSubset.bind(font);
  font.createSubset = () => {
    const sub = make(), add = sub._addGlyph;
    sub._addGlyph = function (g) {
      const i = add.call(this, g), o = this.glyf[i], over = o.length % 4;
      if (over) { const p = o.constructor.alloc ? o.constructor.alloc(o.length + 4 - over) : new Uint8Array(o.length + 4 - over); p.set(o); this.glyf[i] = p; this.offset += 4 - over; }
      return i;
    };
    return sub;
  };
  return font;
} };
export async function toPDF(doc, pages = layout(doc)) {
  const { PDFDocument, rgb } = PDFLib, pdf = await PDFDocument.create(); pdf.registerFontkit(kit);
  const opt = { subset: true, features: { liga: false, kern: false, palt: false, calt: false, ccmp: false, locl: false } };
  const F = { r: await pdf.embedFont(fonts.r.bytes, opt), b: await pdf.embedFont(fonts.b.bytes, opt) };
  const col = h => { if (h.length === 4) h = '#' + [...h.slice(1)].map(x => x + x).join(''); const n = parseInt(h.slice(1), 16); return rgb((n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
  pdf.setTitle(`${docName(doc)} ${doc.no}`); pdf.setAuthor(db.me.name); pdf.setLanguage('ja');
  for (const ops of pages) {
    const p = pdf.addPage([W, H]);
    for (const o of ops) {
      if (o.t === 'rect') p.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, color: col(o.c) });
      else if (o.t === 'line') p.drawLine({ start: { x: o.x1, y: H - o.y1 }, end: { x: o.x2, y: H - o.y2 }, thickness: o.w, color: col(o.c) });
      else if (o.t === 'path') p.drawSvgPath(o.d, { x: o.x, y: H - o.y, scale: o.k, color: col(o.c), borderWidth: 0 });
      else if (o.t === 'img') p.drawImage(await pdf.embedPng(o.src), { x: o.x, y: H - o.y - o.h, width: o.w, height: o.h });
      else p.drawText(o.s, { x: o.x, y: H - o.y, size: o.size, font: F[o.f], color: col(o.c) });
    }
  }
  return pdf.save();
}
