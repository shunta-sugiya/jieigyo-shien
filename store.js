// データはこの端末のブラウザ内(localStorage)だけに保存する。外部には送らない。
const KEY = 'jieigyo-shien-v1';
const blank = () => ({
  v: 1,
  me: { name: '', person: '', regNo: '', zip: '', address: '', tel: '', fax: '', email: '', bank: '',
        round: 'floor' },
  customers: [], products: [], docs: [], lastBackup: '',
  prices: [], // 得意先ごとの単価。形は prices.js
  editing: null, // 入力中の書類 { id, isNew, before }。before は直す前の内容。アプリが閉じても残し、続きや「破棄」に使う
  gone: [], // 削除した書類の番号('invoice|2026-003')。同じ番号を次の書類に使わないために残す
  backupMark: '', backupLater: 0, // 前回のバックアップの中身の印と、「あとで」のお知らせを出さない期限(backup.js)
  stamp: null, arts: {}, // 印の設定と、書類に載せた印(stamp.js)。doc.stamp が arts を指す
  custSort: 'kana', // 得意先の並び順。'kana' ふりがな順、'name' 宛先名順
  taxRule: null, // 食品の税率の期間を「設定」で変えたときだけ入る。null なら下の FOOD_TAX を使う
});

export const pad = n => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const jpDate = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return `${y}年${m}月${d}日`; };
export const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
// 支払期日の決まり '月-日'。月は 0 当月、1 翌月、2 翌々月。日は 'end' か 5〜30。その日がない月は末日
export const TERM = '1-end', TERMS = [[TERM, '翌月末'], ...[5, 10, 15, 20, 25, 30].map(n => [`1-${n}`, `翌月${n}日`]), ['0-end', '当月末'], ['2-end', '翌々月末'], ...[5, 10, 15, 20, 25, 30].map(n => [`2-${n}`, `翌々月${n}日`])];
export const termDate = (s, term) => { const [y, m] = s.split('-').map(Number), [a, d] = (term || TERM).split('-'), end = new Date(y, m + +a, 0).getDate(); return ymd(new Date(y, m - 1 + +a, d === 'end' ? end : Math.min(end, +d))); };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const yen = n => (n < 0 ? '-' : '') + '¥' + Math.abs(n).toLocaleString('ja-JP');
export const KIND = { quote: '見積書', invoice: '請求書', slip: '納品書' };
// 書類に載せる名前。その場で集金した伝票は、領収書を兼ねる
export const docName = d => d.kind === 'slip' && d.pay === 'cash' ? '納品書 兼 領収書' : KIND[d.kind];
// この伝票が入っている請求書
export const billedBy = d => d.kind === 'slip' ? db.docs.find(x => x.kind === 'invoice' && x.lines.some(l => l.slip === d.id)) : undefined;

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
  if (!Array.isArray(x.prices)) x = { ...x, prices: [] };
  return { ...b, ...x, me: { ...b.me, ...(x.me || {}) } };
}
export function replaceAll(x) { const next = normalize(x), old = db; db = next; if (!save()) { db = old; return false; } return true; }

export function nextNo(kind, date) {
  const y = (kind === 'slip' ? 'D' : '') + date.slice(0, 4);
  const used = [...db.docs.filter(d => d.kind === kind).map(d => d.no || ''), ...db.gone.filter(g => g.startsWith(kind + '|')).map(g => g.slice(kind.length + 1))].map(no => no.match(new RegExp(`^${y}-(\\d+)$`))).filter(Boolean).map(m => +m[1]);
  return `${y}-${String(Math.max(0, ...used) + 1).padStart(3, '0')}`;
}
export const newLine = (date = '') => ({ id: uid(), date, name: '', qty: '1', unit: 'kg', price: '', tax: FOOD_BASE, auto: true, discount: false });
export const dueOf = (kind, date, term) => kind === 'quote' ? addDays(date, 30) : termDate(date, term);
export function newDoc(kind) {
  const t = ymd();
  return { id: uid(), kind, no: nextNo(kind, t), date: t, due: kind === 'slip' ? '' : dueOf(kind, t), ...(kind !== 'quote' && { pay: 'credit' }),
    customer: { name: '', honor: '御中', zip: '', address: '', tel: '', fax: '', email: '' },
    lines: [], note: '', stamp: (db.stamp?.use ?? 'on') === 'on', status: 'draft', updated: Date.now() };
}

// まだ送っていない書類
// 伝票は、請求書に入ったらもう直せない
export const isOpen = d => (d.status === 'draft' || d.status === 'made') && !billedBy(d);
// 写して作った書類(copied)は、手を加えていなくても「変えた」とみなし、黙って消さない
export function startEdit(doc, isNew = false, copied = false) { db.editing = { id: doc.id, isNew, before: copied ? null : JSON.parse(JSON.stringify(doc)) }; }
export function endEdit() { db.editing = null; }
export function edited() {
  const e = db.editing, d = e && db.docs.find(x => x.id === e.id); if (!d) return false;
  const c = x => JSON.stringify({ ...x, updated: 0, lines: x.lines.map(l => ({ ...l, id: 0 })) }); return !e.before || c(d) !== c(e.before);
}
// 書類を消す。戻り値を呼ぶと元に戻る。書き終えていた書類の番号は、送った可能性があるので次に使わない
export function removeDoc(doc, keep = !problems(doc).length || doc.status !== 'draft') {
  const i = db.docs.indexOf(doc), key = `${doc.kind}|${doc.no}`;
  db.docs.splice(i, 1); if (keep) db.gone.push(key); save();
  return () => { db.docs.splice(Math.min(i, db.docs.length), 0, doc); if (keep) { const g = db.gone.lastIndexOf(key); if (g >= 0) db.gone.splice(g, 1); } return save(); };
}
// 登録した宛先・商品を、最近使った順に並べる。使ったことのないものは後ろ
export function byRecent(kind) {
  const t = new Map(), seen = (n, u) => { n = n.trim(); if (!(t.get(n) >= u)) t.set(n, u); };
  for (const d of db.docs) { if (kind === 'customers') seen(d.customer.name, d.updated); else for (const l of d.lines) seen(l.name, d.updated); }
  return db[kind].map((o, i) => ({ o, i, u: t.get(o.name.trim()) || 0 })).sort((a, b) => b.u - a.u || b.i - a.i).map(x => x.o);
}
// 検索用。全角と半角、ひらがなとカタカナ、空白の違いを無視する
export const plain = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s・,-]/g, '').replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));

// 得意先の並び順に使う文字。byName なら宛先名だけ、そうでなければふりがな(なければ宛先名)。「株式会社」などは除く。漢字の読みは推測しない
export function sortKey(o, byName) {
  const k = s => { const t = plain(s); return t.replace(/^(株式会社|有限会社|合同会社|合資会社|一般社団法人|\((株|有|同|資)\)|カブシキガイシャ|ユウゲンガイシャ|ゴウドウガイシャ)+/, '') || t; };
  return (!byName && k(o.kana)) || k(o.name);
}
// 見出し。かなは「あ〜わ」、英字・数字・記号は「英」、それ以外(漢字)は「漢」
export function sortHead(key) {
  if (/^[\p{Script=Han}々〆]/u.test(key)) return '漢';
  const c = (key[0] || '').normalize('NFD')[0]?.replace(/[ァィゥェォッャュョヮヵヶ]/, x => ({ ヵ: 'カ', ヶ: 'ケ' })[x] || String.fromCharCode(x.charCodeAt(0) + 1)), i = ['アイウエオ', 'カキクケコ', 'サシスセソ', 'タチツテト', 'ナニヌネノ', 'ハヒフヘホ', 'マミムメモ', 'ヤユヨ', 'ラリルレロ', 'ワヰヱヲン'].findIndex(r => c && r.includes(c));
  return i < 0 ? '英' : 'あかさたなはまやらわ'[i];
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
// 食品の税率を一時的に下げる期間。制度が変わったら、ここだけを直す(国税庁「飲食料品に係る２年間の消費税率引下げに関するＱ＆Ａ」)
// どの税率になるかは納品日で決まる。期間の外は8%。
export const FOOD_TAX = { from: '2027-04-01', to: '2029-03-31', rate: 1 };
export const FOOD_BASE = 8, isReduced = r => r < 10;
export const taxRule = () => db.taxRule || FOOD_TAX;
export function setTaxRule(r) { db.taxRule = r && ['from', 'to', 'rate'].some(k => r[k] !== FOOD_TAX[k]) ? { from: r.from, to: r.to, rate: r.rate } : null; }
export const foodRate = date => { const r = taxRule(); return date && date >= r.from && date <= r.to ? r.rate : FOOD_BASE; };
// 税率を決める日。見積書には行ごとの納品日がないので、納品予定日、なければ発行日
export const taxDate = (doc, l) => (doc.kind === 'invoice' ? l.date : doc.deliver) || doc.date;
// l.auto が true の行だけ、日付に合わせて税率を決め直す。手で選んだ行と、この仕組みより前の行はそのまま
export const autoTax = (doc, l) => { if (l.auto) l.tax = foodRate(taxDate(doc, l)); };
// 食品の税率が、いまの期間と合わない行。「このままでよい」とした組み合わせは除く
export const taxIssues = doc => filled(doc).map(l => ({ l, want: foodRate(taxDate(doc, l)) })).filter(({ l, want }) => isReduced(l.tax) && l.tax !== want && l.taxOk !== `${l.tax}-${want}`);
// 納品予定日のない見積書で、発行から90日(または有効期限)までに食品の税率が変わるなら、その日を返す
export function taxChange(doc) {
  if (doc.kind !== 'quote' || doc.deliver || !doc.date || !filled(doc).some(l => isReduced(l.tax))) return '';
  const r = taxRule(), end = [addDays(doc.date, 90), doc.due].sort().at(-1);
  return r.rate === FOOD_BASE ? '' : [r.from, addDays(r.to, 1)].find(b => b > doc.date && b <= end) || '';
}
// 消費税の端数処理は、1枚の書類につき税率ごとに1回だけ行う
export function totals(doc, round = 'floor') {
  const g = {};
  for (const l of filled(doc)) g[l.tax] = (g[l.tax] || 0) + lineAmount(l, round);
  const rates = Object.keys(g).map(Number).sort((a, b) => a - b).map(r => ({ rate: r, base: g[r], tax: rounders[round](g[r] * r / 100) }));
  const sub = rates.reduce((a, r) => a + r.base, 0), tax = rates.reduce((a, r) => a + r.tax, 0);
  return { rates, sub, tax, total: sub + tax };
}
// 何も入れていない行は数えない
export const filled = doc => doc.lines.filter(l => l.name.trim() || String(l.price).trim() || !['', '1'].includes(String(l.qty).trim()));

export function problems(doc) {
  const p = [];
  if (!db.me.name.trim()) p.push(['me', '「設定」で自分の屋号（または氏名）を入れてください']);
  if (!doc.customer.name.trim()) p.push(['customer', '得意先の名前を入れてください']);
  if (!doc.no.trim()) p.push(['no', '番号を入れてください']);
  if (!doc.date) p.push(['date', `${doc.kind === 'slip' ? '納品日' : '発行日'}を入れてください`]);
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
  const t = totals(doc, db.me.round), sum = doc.kind === 'slip' && doc.pay !== 'cash' ? t.sub : t.total;
  return `${doc.date.replace(/-/g, '')}_${c(doc.customer.name)}_${sum}_${c(docName(doc))}_${c(doc.no)}.pdf`;
}
