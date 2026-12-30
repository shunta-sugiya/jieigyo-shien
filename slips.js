// 伝票・入金・売上の計算。画面は ledger.js、保存は store.js
import { db, uid, ymd, addDays, num, totals, filled, newDoc, nextNo, dueOf, problems, billedBy } from './store.js';
import { bankDay } from './holiday.js';

export const CLOSE = [['end', '月末'], ...[5, 10, 15, 20, 25].map(n => [String(n), `毎月${n}日`])];
export const isSlip = d => d.kind === 'slip', isCash = d => isSlip(d) && d.pay === 'cash';
const live = d => d.status !== 'draft';

// 得意先。登録があればその id、なければ名前でまとめる。登録名を変えても、前の書類と切れない
export const custOf = c => db.customers.find(x => x.id === c.cid) || db.customers.find(x => x.name.trim() === c.name.trim());
export const keyOf = d => custOf(d.customer)?.id || 'n:' + d.customer.name.trim();
const nameOf = d => custOf(d.customer)?.name || d.customer.name;
// 売り方の初期値。得意先で決めてあればそれ、なければ前回の伝票と同じ
export function payOf(c) {
  const known = custOf(c); if (known?.pay) return known.pay;
  const last = db.docs.filter(d => isSlip(d) && live(d) && d.customer.name.trim() === c.name.trim()).sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated)[0];
  return last?.pay || 'credit';
}

// 請求書に入っている伝票は、請求書の行(l.slip)からたどる。別に印を持たないので、請求書を消せば未請求に戻る
export function billedMap() {
  const m = new Map(); for (const d of db.docs) if (d.kind === 'invoice') for (const l of d.lines) if (l.slip) m.set(l.slip, d); return m;
}
// まだどの請求書にも入っていない掛売りの伝票。古い順
export const unbilled = key => { const m = billedMap(); return db.docs.filter(d => isSlip(d) && live(d) && !isCash(d) && !m.has(d.id) && (!key || keyOf(d) === key)).sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no)); };
// 伝票の今の状態。[見た目, 文字]
export function slipState(d, inv = billedBy(d)) {
  if (d.status === 'draft') return ['draft', '下書き'];
  if (isCash(d)) return ['done', 'その場で集金'];
  if (!inv) return ['sent', '掛・未請求'];
  return inv.status === 'done' ? ['done', '掛・入金済み'] : live(inv) ? ['made', '掛・請求済み'] : ['made', '掛・請求書作成中'];
}

const asLines = s => filled(s).map(l => ({ ...l, id: uid(), src: l.id, slip: s.id, ref: s.no, date: s.date }));
// 伝票の行を納品日の順に前へ、手で入れた行をその後ろへ
export function addSlips(inv, slips) {
  const all = [...inv.lines, ...slips.flatMap(asLines)], from = all.filter(l => l.slip).sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref));
  inv.lines = [...from, ...all.filter(l => !l.slip)];
}
export function invoiceFrom(slips, date, span) {
  const last = slips.at(-1).customer, known = custOf(last), n = newDoc('invoice');
  let c = { ...last }; if (known) { const { id, ...k } = known; c = { ...k, cid: id }; }
  Object.assign(n, { date, no: nextNo('invoice', date), customer: c, span }); addSlips(n, slips); n.due = dueBy(n);
  db.docs.push(n); if (!problems(n).length) n.status = 'made';
  return n;
}
// 得意先の決まりで決まる支払期限。伝票から作った請求書は締めの日、ほかは発行日から数える
export const dueBy = d => dueOf(d.kind, (d.kind === 'invoice' && d.span && spanOf(d)?.to) || d.date, custOf(d.customer)?.term);
// 期限切れ。期限が銀行の休みなら、次に開く日までは待つ
export const overdue = (d, today = ymd()) => !!d.due && d.kind === 'invoice' && d.status === 'sent' && bankDay(d.due) < today && restOf(d) > 0;
// 手で入力した行と同じ内容の伝票。両方あると売上を二重に数えるので、伝票から入れた形に置き換えられるようにする
const same = (l, x) => !l.discount && l.name.trim() === x.name.trim() && num(l.qty) === num(x.qty) && num(l.price) === num(x.price);
export function twins(inv) {
  const mine = filled(inv).filter(l => !l.slip); if (!mine.length || !inv.customer.name.trim()) return [];
  const m = billedMap(), key = keyOf(inv), has = inv.lines.some(l => l.slip);
  return db.docs.filter(s => isSlip(s) && live(s) && !m.has(s.id) && keyOf(s) === key && (!has || isCash(s) === cashInv(inv)) && mine.some(l => (l.date || inv.date) === s.date && filled(s).some(x => same(l, x))));
}
export function useTwins(inv) {
  const all = twins(inv), t = all.filter(s => isCash(s) === isCash(all[0]));
  inv.lines = inv.lines.filter(l => l.slip || !t.some(s => (l.date || inv.date) === s.date && filled(s).some(x => same(l, x))));
  addSlips(inv, t); inv.pay = isCash(t[0]) ? 'cash' : 'credit';
}
// 請求書の側で税率を直したら、元の伝票もそろえる
export function syncTax(inv) {
  for (const l of inv.lines) if (l.slip) { const o = db.docs.find(d => d.id === l.slip)?.lines.find(x => x.id === l.src); if (o) { o.tax = l.tax; if (l.taxOk) o.taxOk = l.taxOk; } }
}

// 締め日。その日を含む期間の最後の日
export function closeEnd(date, close = 'end') {
  let [y, m, d] = date.split('-').map(Number); if (close === 'end') return ymd(new Date(y, m, 0));
  if (d > +close) m++; return ymd(new Date(y, m - 1, +close));
}
// 締めの前の締めの日
const before = (end, close) => { const [y, m] = end.split('-').map(Number); return close === 'end' ? ymd(new Date(y, m - 1, 0)) : ymd(new Date(y, m - 2, +close)); };
// 伝票から作った請求書の、対象の期間。あとから足した伝票の日付も含める。伝票が入っていなければ null
export function spanOf(d) {
  const ds = d.kind === 'invoice' && !cashInv(d) ? d.lines.filter(l => l.slip && l.date).map(l => l.date) : []; if (!ds.length) return null;
  const xs = [...ds, d.span?.from, d.span?.to].filter(Boolean).sort(); return { from: xs[0], to: xs.at(-1) };
}
// これまでの締め。新しい順。請求書から毎回求めるので、請求書を消すか下書きに戻せば、前回の締めも戻る
export const closings = key => db.docs.filter(d => live(d) && keyOf(d) === key).map(d => ({ d, span: spanOf(d) })).filter(x => x.span).sort((a, b) => b.span.to.localeCompare(a.span.to) || b.d.date.localeCompare(a.d.date));
export const lastClose = key => closings(key)[0]?.span.to || '';
// 締めの日 end で請求するときの始まりの日。前回の締めの翌日。初めてなら、いちばん古い伝票の期間の始まり
export function startOf(end, slips, close, last) {
  if (last && last < end) return addDays(last, 1);
  const a = addDays(before(end, close), 1); if (last || !slips.length) return a;
  const b = addDays(before(closeEnd(slips[0].date, close), close), 1); return b < a ? b : a;
}
// 選べる締めの日。未請求の伝票がある期間と、今の期間。新しい順
export const closeEnds = (slips, close, today = ymd()) => [...new Set([today, ...slips.map(s => s.date)].map(d => closeEnd(d, close)))].sort().reverse();
// はじめに選ぶ締め: もう締まった期間に請求していない伝票があればその中の新しいもの、なければ最初に伝票がある期間。前回の締めより前の漏れは、別に知らせる
export function firstEnd(slips, close, last = '', today = ymd()) {
  const fresh = slips.filter(s => s.date > last), e = [...new Set((fresh.length ? fresh : slips).map(s => closeEnd(s.date, close)))].sort();
  return e.filter(x => x <= today).at(-1) || e[0] || closeEnd(today, close);
}
// 締め日が過ぎたのに、まだ請求していない伝票があるか
export const isLate = (slips, close, today = ymd()) => slips.some(s => closeEnd(s.date, close) < today);
// 書きかけ(下書き)の掛売りの伝票
export const drafts = key => db.docs.filter(d => isSlip(d) && !live(d) && !isCash(d) && d.customer.name.trim() && (!key || keyOf(d) === key)).sort((a, b) => a.date.localeCompare(b.date));

// 入金。請求書ごとに d.payments = [{ id, date, amount, how }]。記録のない「入金済み」(以前のデータ)は全額受け取ったとみなす
export const totalOf = d => totals(d, db.me.round).total;
export const paidOf = d => (d.payments || []).reduce((a, p) => a + p.amount, 0);
export const restOf = d => d.status === 'done' ? 0 : totalOf(d) - paidOf(d);
export const cashInv = d => d.kind === 'invoice' && d.pay === 'cash'; // その場で代金を受け取った請求書
export function settle(d) { // 金額か入金が変わったあと、状態を合わせる
  if (cashInv(d)) { d.status = 'done'; d.paidOnSpot = true; return; }
  if (d.paidOnSpot) { delete d.paidOnSpot; if (!d.payments?.length) d.status = 'made'; }
  if (d.closed) return; const had = d.payments?.length;
  if (had) d.status = totalOf(d) - paidOf(d) <= 0 ? 'done' : 'sent';
}
export function pay(invs, { date, amount, how }) { // 古い請求書から順に当てる
  for (const d of [...invs].sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no))) {
    const x = Math.min(amount, restOf(d)); if (x <= 0) continue;
    (d.payments ||= []).push({ id: uid(), date, amount: x, how }); amount -= x; settle(d);
  }
}
export function unpay(d, id) { d.payments = d.payments.filter(p => p.id !== id); d.closed = false; d.status = 'sent'; settle(d); }
export const waiting = () => db.docs.filter(d => d.kind === 'invoice' && d.status === 'sent');

// 得意先ごとの残り。未請求の税は、請求書と同じく得意先ごとにまとめて計算する
export const sumOf = docs => totals({ lines: docs.flatMap(d => d.lines) }, db.me.round).total;
export function balances() {
  const m = new Map(), at = d => { const k = keyOf(d); if (!m.has(k)) m.set(k, { key: k, name: nameOf(d), wait: 0, slips: [], made: 0 }); return m.get(k); };
  const by = billedMap();
  for (const d of db.docs) {
    if (d.kind === 'invoice' && d.status === 'sent') at(d).wait += restOf(d);
    if (d.kind === 'invoice' && d.status === 'made') at(d).made += totalOf(d);
    if (isSlip(d) && live(d) && !isCash(d) && (!by.has(d.id) || !live(by.get(d.id)))) at(d).slips.push(d);
  }
  return [...m.values()].map(b => { const next = b.made + sumOf(b.slips); return { ...b, next, total: b.wait + next }; }).filter(b => b.wait || b.next).sort((a, b) => b.total - a.total);
}
// 月ごとの売上(税抜)。納品日の月に入れる。伝票から作った行は、伝票の側で数えたので請求書では数えない
export function sales() {
  const m = new Map(), add = (date, k, v) => { const y = (date || '').slice(0, 7); if (!y) return; if (!m.has(y)) m.set(y, { month: y, credit: 0, cash: 0 }); m.get(y)[k] += v; };
  for (const d of db.docs) { if (!live(d)) continue;
    if (isSlip(d)) add(d.date, isCash(d) ? 'cash' : 'credit', totals(d, db.me.round).sub);
    if (d.kind === 'invoice') for (const l of filled(d)) if (!l.slip) add(l.date || d.date, cashInv(d) ? 'cash' : 'credit', totals({ lines: [l] }, db.me.round).sub); }
  return [...m.values()].sort((a, b) => b.month.localeCompare(a.month));
}
