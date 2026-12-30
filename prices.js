// 得意先ごとの単価。db.prices = [{ id, c: 得意先のid, p: 商品のid, price }]。得意先と商品の組に1件だけ
import { db, uid, num, filled } from './store.js';
import { custOf, keyOf, isSlip } from './slips.js';

// 商品は1件だけで、得意先ごとの単価を id でひも付ける。行は l.pid で商品を指し、ない行(以前の書類、手で打った行)だけ名前で探す
// 全角と半角、空白、大文字と小文字の違いでは別の商品にしない
export const nameKey = s => String(s ?? '').normalize('NFKC').replace(/\s/g, '').toLowerCase();
export const byName = name => { const k = nameKey(name); return k ? db.products.find(p => nameKey(p.name) === k) : undefined; };
export const prodOf = l => db.products.find(p => p.id === l.pid) || byName(l.name);
// 同じ名前で二重に登録されている商品。[[残す候補, 重複...], ...]
export const dups = () => { const m = new Map(); for (const p of db.products) { const k = nameKey(p.name); m.has(k) ? m.get(k).push(p) : m.set(k, [p]); } return [...m.values()].filter(v => v.length > 1); };
// gone を keep にまとめる。gone を買っていた得意先の単価は、その得意先の単価として残す。書類の品名と金額は変えない。戻り値は元に戻す手順
export function buyers(gone) { // 得意先ごとに、最後に買った行
  const m = new Map(); for (const d of [...db.docs].sort((a, b) => a.date.localeCompare(b.date) || a.updated - b.updated)) { if (d.status === 'draft') continue; const c = custOf(d.customer); if (c) for (const l of filled(d)) if (!l.discount && prodOf(l)?.id === gone.id) m.set(c.id, l); }
  return m;
}
export function merge(keep, gone) {
  const old = JSON.stringify([db.products, db.prices, db.docs]), last = buyers(gone), has = new Set(db.prices.filter(x => x.p === keep.id).map(x => x.c)), cs = new Set([...last.keys(), ...db.prices.filter(x => x.p === gone.id).map(x => x.c)]);
  for (const c of cs) if (!has.has(c)) { const own = db.prices.find(x => x.p === gone.id && x.c === c);
    if (own) own.p = keep.id; else if (!eq(gone.price, keep.price)) db.prices.push({ id: uid(), c, p: keep.id, price: gone.price }); }
  db.docs.forEach(d => d.lines.forEach(l => { if (!l.discount && prodOf(l)?.id === gone.id) l.pid = keep.id; }));
  db.prices = db.prices.filter(x => x.p !== gone.id); db.products = db.products.filter(p => p !== gone);
  return () => { [db.products, db.prices, db.docs] = JSON.parse(old); };
}
const own = (c, p) => db.prices.find(x => x.c === c && x.p === p);
export const eq = (a, b) => num(a) === num(b);
// この得意先に売る単価。own が false なら商品の「いつもの単価」
export function priceAt(cid, prod) { const r = cid && own(cid, prod.id); return r ? { price: r.price, own: true } : { price: prod.price, own: false }; }
export function setPrice(c, p, price) { const old = own(c, p); if (old) old.price = String(price); else db.prices.push({ id: uid(), c, p, price: String(price) }); }
export const clearPrice = (c, p) => { db.prices = db.prices.filter(x => !(x.c === c && x.p === p)); };
// 1つの商品を、同じ単価の得意先ごとにまとめる。単価から毎回求めるので、グループの登録はいらない。[{ price, usual: いつもの単価か, cs: [得意先...] }]。店の多い順
export function groups(prod, customers) {
  const mine = new Map(db.prices.filter(x => x.p === prod.id).map(x => [x.c, x.price])), m = new Map();
  for (const c of customers) { const price = mine.get(c.id) ?? prod.price, k = num(price); if (!m.has(k)) m.set(k, { price, usual: eq(price, prod.price), cs: [] }); m.get(k).cs.push(c); }
  return [...m.values()].sort((a, b) => b.cs.length - a.cs.length || num(a.price) - num(b.price));
}
// まとめて変える。いつもの単価と同じにするときは、店ごとの登録を消す
export const setPrices = (cs, prod, price) => cs.forEach(c => eq(price, prod.price) ? clearPrice(c.id, prod.id) : setPrice(c.id, prod.id, price));
// 元へ戻すための控え
export const snapshot = () => { const s = JSON.stringify(db.prices); return () => { db.prices = JSON.parse(s); }; };

// ---- 書類の行 ----
export function wantOf(doc, l) { const p = !l.discount && !l.slip && prodOf(l); return p ? priceAt(custOf(doc.customer)?.id, p) : null; }
// 単価表の値を行に入れる。l.mp は入れた値(手で変えていないかを見る)、l.std は「いつもの単価」だったか
export function putPrice(doc, l, w = wantOf(doc, l)) { if (!w) return false; const changed = !eq(l.price, w.price); l.price = w.price; l.mp = w.price; l.std = !w.own; return changed; }
// 単価表と違う行。asked は、一度「今回だけ」などと答えた組み合わせ
const mark = (l, w) => `${num(l.price)}|${num(w.price)}`;
export const differs = doc => filled(doc).map(l => ({ l, w: wantOf(doc, l) })).filter(({ l, w }) => w && !Number.isNaN(num(l.price)) && !eq(l.price, w.price) && l.asked !== mark(l, w));
export const keepPrice = (doc, l) => { const w = wantOf(doc, l); if (w) l.asked = mark(l, w); };
export function learn(doc, l) { const c = custOf(doc.customer), p = prodOf(l); if (!c || !p) return; setPrice(c.id, p.id, l.price); l.mp = l.price; l.std = false; }

// 前回の伝票
export const lastSlip = doc => doc.customer.name.trim() ? db.docs.filter(d => isSlip(d) && d.status !== 'draft' && d.id !== doc.id && keyOf(d) === keyOf(doc)).sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated)[0] : undefined;
export function repeat(doc, from) { // 前回の商品を今の単価で入れる。単価が変わった行の数を返す
  const ls = filled(from).map(({ slip, ref, src, taxOk, asked, ...l }) => ({ ...l, id: uid(), date: '' })); doc.lines.push(...ls);
  return ls.filter(l => putPrice(doc, l)).length;
}
