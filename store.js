// データはこの端末のブラウザ内(localStorage)だけに保存する。外部には送らない。
const KEY = 'jieigyo-shien-v1';
const blank = () => ({
  v: 1,
  me: { name: '', person: '', regNo: '', zip: '', address: '', tel: '', fax: '', email: '', bank: '',
        round: 'floor' },
  customers: [], products: [], docs: [], lastBackup: '',
});

export const pad = n => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const jpDate = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return `${y}年${m}月${d}日`; };
export const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
export const endOfNextMonth = s => { const [y, m] = s.split('-').map(Number); return ymd(new Date(y, m + 1, 0)); };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const yen = n => (n < 0 ? '-' : '') + '¥' + Math.abs(n).toLocaleString('ja-JP');
export const KIND = { quote: '見積書', invoice: '請求書' };

export let db = load();
function load() {
  try { const s = localStorage.getItem(KEY); return s ? normalize(JSON.parse(s)) : blank(); }
  catch (e) { return blank(); }
}
export function reload() { db = load(); }
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch (e) { return false; }
}
export function normalize(x) {
  const b = blank();
  if (!x || typeof x !== 'object' || !Array.isArray(x.docs) || !Array.isArray(x.customers) || !Array.isArray(x.products))
    throw new Error('このアプリのバックアップファイルではありません');
  return { ...b, ...x, me: { ...b.me, ...(x.me || {}) } };
}
export function replaceAll(x) { const next = normalize(x), old = db; db = next; if (!save()) { db = old; return false; } return true; }

export function nextNo(kind, date) {
  const y = date.slice(0, 4);
  const used = db.docs.filter(d => d.kind === kind).map(d => (d.no || '').match(new RegExp(`^${y}-(\\d+)$`))).filter(Boolean).map(m => +m[1]);
  return `${y}-${String(Math.max(0, ...used) + 1).padStart(3, '0')}`;
}
export const newLine = (date = '') => ({ id: uid(), date, name: '', qty: '1', unit: 'kg', price: '', tax: 8, discount: false });
export function newDoc(kind) {
  const t = ymd();
  return { id: uid(), kind, no: nextNo(kind, t), date: t, due: kind === 'quote' ? addDays(t, 30) : endOfNextMonth(t),
    customer: { name: '', honor: '御中', zip: '', address: '', tel: '', fax: '', email: '' },
    lines: [], note: '', status: 'draft', updated: Date.now() };
}

// 全角数字・カンマも受け付ける
export const num = s => {
  const t = String(s ?? '').replace(/[０-９．－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[,，、\s¥￥円]/g, '');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
};
const rounders = { floor: Math.trunc, round: n => Math.sign(n) * Math.round(Math.abs(n)), ceil: n => Math.sign(n) * Math.ceil(Math.abs(n)) };
// 数量は小数第3位、単価は小数第2位まで。整数にそろえてから割り、誤差を避ける
export function lineAmount(l, round = 'floor') {
  const q = num(l.qty), p = num(l.price);
  if (Number.isNaN(q) || Number.isNaN(p)) return 0;
  return (l.discount ? -1 : 1) * rounders[round](Math.round(q * 1000) * Math.round(p * 100) / 100000);
}
// 消費税の端数処理は、1枚の書類につき税率ごとに1回だけ行う
export function totals(doc, round = 'floor') {
  const g = { 8: 0, 10: 0 };
  for (const l of filled(doc)) g[l.tax] += lineAmount(l, round);
  const rates = [8, 10].filter(r => filled(doc).some(l => l.tax === r)).map(r => ({ rate: r, base: g[r], tax: rounders[round](g[r] * r / 100) }));
  const sub = rates.reduce((a, r) => a + r.base, 0), tax = rates.reduce((a, r) => a + r.tax, 0);
  return { rates, sub, tax, total: sub + tax };
}
export const filled = doc => doc.lines.filter(l => l.name.trim() || String(l.price).trim());

export function problems(doc) {
  const p = [];
  if (!db.me.name.trim()) p.push(['me', '「設定」で自分の屋号（または氏名）を入れてください']);
  if (!doc.customer.name.trim()) p.push(['customer', '宛先の名前を入れてください']);
  if (!doc.no.trim()) p.push(['no', '番号を入れてください']);
  if (!doc.date) p.push(['date', '発行日を入れてください']);
  const ls = filled(doc);
  if (!ls.length) p.push(['lines', '商品を1つ以上入れてください']);
  ls.forEach((l, i) => {
    const w = l.name.trim() || `${i + 1}行目`;
    if (!l.name.trim()) p.push(['lines', `${i + 1}行目の品名を入れてください`]);
    if (Number.isNaN(num(l.qty))) p.push(['lines', `「${w}」の数量を数字で入れてください`]);
    if (Number.isNaN(num(l.price))) p.push(['lines', `「${w}」の単価を数字で入れてください`]);
    if (doc.kind === 'invoice' && !l.date) p.push(['lines', `「${w}」の納品日を入れてください`]);
  });
  if (db.docs.some(d => d.id !== doc.id && d.kind === doc.kind && d.no === doc.no)) p.push(['no', `番号 ${doc.no} は別の${KIND[doc.kind]}で使われています`]);
  return p;
}
// 例: 20261229_株式会社山田_54000_請求書_2026-001.pdf (日付・取引先・金額で探せる名前)
export function fileName(doc) {
  const c = s => s.replace(/[\\/:*?"<>|\s\u3000.]+/g, '');
  return `${doc.date.replace(/-/g, '')}_${c(doc.customer.name)}_${totals(doc, db.me.round).total}_${KIND[doc.kind]}_${c(doc.no)}.pdf`;
}
