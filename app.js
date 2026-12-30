import * as S from './store.js';
import * as L from './slips.js';
import { week } from './holiday.js';
import * as P from './prices.js';
import { ledger } from './ledger.js';
import { pricebook } from './pricebook.js';
import { telHyphen, zipHyphen } from './tel.js';
import { decode, parseCards, same, gaps, target, twin } from './vcf.js';
import * as B from './backup.js';
import * as T from './stamp.js';
import { stampSettings } from './stampset.js';
import { loadFonts, layout, toSVG, toPDF, missing } from './paper.js';
const $ = s => document.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const { KIND, yen, jpDate } = S;
const WORD = { ...KIND, slip: '伝票' }, listOf = d => d.kind === 'slip' ? '#/' : '#/docs';
// アプリの版。公開のたびに、sw.js の VERSION と一緒に上げる(違うと新しい版が取り込まれない)
const VERSION = 15, RELEASED = '2026-12-30';
let reg = null, stale = false, asked = false, checked = Date.now();
const I = { doc: '<path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4"/>', people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.700 3.500 5.500"/>', box: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  truck: '<path d="M3 6h11v11H3zM14 10h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>', yen: '<path d="M6 4l6 8 6-8M12 12v8M7 13h10M7 16.500h10"/>', more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>', ok: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>', fax: '<path d="M7 9V3h10v6M4 9h16v10H4zM8 13h4M8 16h4M16 13v3"/>', print: '<path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z"/>', save: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', plus: '<path d="M12 5v14M5 12h14"/>', next: '<path d="M9 5l7 7-7 7"/>', back: '<path d="M15 5l-7 7 7 7"/>', calc: '<path d="M5 3h14v18H5zM8 6.500h8v3H8zM8.500 13h.01M12 13h.01M15.500 13h.01M8.500 17h.01M12 17h.01M15.500 17h.01"/>', edit: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>', copy: '<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>', swap: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>', search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l5 5"/>' };
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const STATUS = { quote: { draft: '下書き', made: '作成済み', sent: '送付済み', done: '成約' }, invoice: { draft: '下書き', made: '作成済み', sent: '送付済み', done: '入金済み' } };
// 状態ごとの「次にすること」。[次の状態, ボタンの文字]。伝票と請求書の状態は ledger.js
const NEXT = { quote: { made: ['sent', '送付済みにする'], sent: ['done', '成約にする'] } };
const PREV = { made: 'draft', sent: 'made', done: 'sent' };
const badge = (d, inv) => { const [c, t] = d.kind === 'slip' ? L.slipState(d, inv) : L.cashInv(d) && d.status === 'done' ? ['done', 'その場で集金'] : [d.status, STATUS[d.kind][d.status]]; return `<span class="tag ${c}">${t}</span>`; };
const stateBox = d => { if (d.kind === 'slip') return led.slipBox(d); if (d.kind === 'invoice') return led.invoiceBox(d); const n = NEXT[d.kind][d.status], p = PREV[d.status];
  return `<div class="st"><span>いまの状態</span>${badge(d)}</div>${n ? `<button class="btn" data-s="${n[0]}">${n[1]}</button>` : ''}${p ? `<button class="btn ghost" data-s="${p}">「${STATUS[d.kind][p]}」に戻す</button>` : ''}`; };

let timer;
// お知らせは、メニューや下のボタンのすぐ上に出す。画面のほかの所を押すか、移るか、払うと、すぐ消える
let shownAt = 0;
function liftNotes() { const on = [$('#bar'), $('#selbar'), $('#tabs'), $('#calc').open ? null : dlg.open && dlg.querySelector('.dock')].filter(x => x?.getClientRects?.().length).map(x => x.getBoundingClientRect().top).filter(y => y > innerHeight * .3 && y < innerHeight);
  for (const x of ['#toast', '#undo']) $(x).style.bottom = on.length ? innerHeight - Math.min(...on) + 10 + 'px' : ''; }
const hideNotes = () => { $('#toast').classList.remove('on'); $('#undo').classList.remove('on'); clearTimeout(timer); clearTimeout(undoBar.t); };
const showNote = el => { shownAt = performance.now(); el.classList.add('on'); requestAnimationFrame(liftNotes); };
function toast(t) { const el = $('#toast'); el.textContent = t; try { el.hidePopover(); el.showPopover(); } catch { } // シートより手前に出す
  showNote(el); clearTimeout(timer); timer = setTimeout(() => $('#toast').classList.remove('on'), 2600); }
// 消した直後だけ「元に戻す」を出す
function undoBar(t, back, ms = 7000) { hideNotes(); const u = $('#undo'); u.innerHTML = `<span>${esc(t)}</span><button>元に戻す</button>`; u.style.transform = u.style.opacity = ''; showNote(u); undoBar.t = setTimeout(hideNotes, ms);
  u.onclick = e => { if (!e.target.closest('button')) return; hideNotes(); if (back()) { route(); toast('元に戻しました'); } }; }
// 押したときだけ消す。押した操作そのものは止めない。画面を送っただけでは消さない
{ let at = null; addEventListener('pointerdown', e => { at = e.isPrimary && !e.target.closest?.('#undo') ? { x: e.clientX, y: e.clientY } : null; }, true);
  addEventListener('pointerup', e => { if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) < 10) hideNotes(); at = null; }, true);
  const u = $('#undo'); let from = null; u.addEventListener('touchstart', e => { const t = e.touches[0]; from = { x: t.clientX, y: t.clientY }; }, { passive: true });
  u.addEventListener('touchmove', e => { if (!from) return; const t = e.touches[0], dx = t.clientX - from.x, dy = t.clientY - from.y; if (Math.hypot(dx, dy) > 40) { from = null; hideNotes(); } else u.style.transform = `translate(calc(-50% + ${dx}px),${dy}px)`; }, { passive: true });
  u.addEventListener('touchend', () => { from = null; u.style.transform = ''; }); }
function save() { if (!S.save()) toast('保存できませんでした。端末の空き容量を確認してください'); }
// 戻る操作で今の画面に戻ってこないように、履歴を置き換えて移る
const swap = h => { history.replaceState(null, '', h); route(); };
const go = h => { if (location.hash === h) route(); else location.hash = h; };

// 1行に入る文字数で並べ方を変える。iPhoneの文字サイズ、Safariの拡大、画面の幅のどれが変わっても効く
const probe = document.createElement('i'); probe.style.cssText = 'position:absolute;visibility:hidden;width:1em;height:1em'; document.body.append(probe);
function fitLayout() { const n = document.documentElement.clientWidth / (probe.getBoundingClientRect().width || 17); document.body.classList.toggle('lg', n < 19.5); document.body.classList.toggle('xl', n < 13); document.querySelectorAll('textarea').forEach(grow); }
const grow = t => { t.style.height = 'auto'; if (t.scrollHeight) t.style.height = t.scrollHeight + 'px'; };
// ボタンの文字は1行に収める。はみ出す分だけ小さくし、小さくなりすぎるときだけ折り返す
function fitButtons() { document.querySelectorAll('.btn,.new').forEach(b => { if (!b.offsetWidth) return; b.style.fontSize = ''; b.style.whiteSpace = 'nowrap'; const c = getComputedStyle(b), r = document.createRange(); r.selectNodeContents(b);
  const room = b.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), k = room / r.getBoundingClientRect().width; if (k < .56) b.style.whiteSpace = ''; else if (k < 1) b.style.fontSize = parseFloat(c.fontSize) * k * .985 + 'px'; }); }
// 固定した見出しの高さ。その下に固定する検索欄や、入力欄への移動に使う
new ResizeObserver(() => document.documentElement.style.setProperty('--hh', $('#top').offsetHeight + 'px')).observe($('#top'), { box: 'border-box' });
new MutationObserver(fitButtons).observe(document.body, { childList: true, subtree: true }); addEventListener('resize', fitButtons);
new ResizeObserver(() => { fitLayout(); fitButtons(); }).observe(probe); addEventListener('resize', fitLayout); fitLayout();

// ---- 部品 ----
const field = (label, key, val, o = {}) => { const ph = o.ph || o.hint || '', calc = o.calc ? `<button type="button" class="cal" data-calc="${key}" aria-label="${label}を電卓で計算">${ic('calc')}</button>` : ''; return `<label${o.area ? ' class="tall"' : ''}><span>${label.replace(/いつもの|単価|（税抜）/g, '<span class="nw">$&</span>')}${o.hint ? `<small class="hint">${esc(o.hint)}</small>` : ''}</span>${
  o.opts ? `<select data-k="${key}">${o.opts.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${calc}`
  : o.area ? `<textarea data-k="${key}" rows="${o.area}"${o.hint ? ' data-hint' : ''} placeholder="${esc(ph)}">${esc(val)}</textarea>`
  : o.one ? `<textarea class="one" data-k="${key}" rows="1" enterkeyhint="done"${o.mode ? ` inputmode="${o.mode}" autocapitalize="off" spellcheck="false"` : ''}${o.hint ? ' data-hint' : ''} placeholder="${esc(ph)}">${esc(val)}</textarea>`
  : `<input data-k="${key}" value="${esc(val)}" type="${o.type || 'text'}"${o.mode ? ` inputmode="${o.mode}"` : ''}${o.list ? ` list="${o.list}"` : ''} autocomplete="off"${o.hint ? ' data-hint' : ''}${o.hy ? ' data-hy' : ''} placeholder="${esc(ph)}">${o.hy ? '<button type="button" class="hy" tabindex="-1" aria-label="ハイフンを入れる">-</button>' : ''}${calc}`}</label>`; };
// ふだんは使わない項目をたたんでおく。空欄のままでも使える
const fold = (label, html) => `<details class="fold"><summary><span>くわしく<small>${esc(label)}</small></span>${ic('next')}</summary>${html}</details>`;
const form = (...x) => `<div class="form">${x.join('')}</div>`;
const contact = (o, p = '') => form(field('郵便番号', p + 'zip', zipHyphen(o.zip), { mode: 'numeric', hy: 1 }), field('住所', p + 'address', o.address, { area: 2 }), field('電話', p + 'tel', telHyphen(o.tel), { type: 'tel', hy: 1 }), field('FAX', p + 'fax', telHyphen(o.fax), { type: 'tel', hy: 1 }), field('メール', p + 'email', o.email, { one: 1, mode: 'email' }));
const HONOR = [['御中', '御中（会社・お店）'], ['様', '様（個人）']];
// 「食品（自動）」は納品日で税率が決まる。ほかを選んだ行は、手で変えるまでそのまま
const taxField = (o, auto) => field('消費税', 'tax', o.auto ? 'auto' : o.tax, { opts: [['auto', auto], ...[...new Set([1, S.taxRule().rate, 8, 10, o.tax])].sort((a, b) => a - b).map(r => [r, `${r}%${r === 10 ? '（器具・送料）' : '（食品）'}`])] });
const autoLabel = l => `食品 ${l.auto ? l.tax + '%' : ''}（自動）`;
const jpSpan = r => `${jpDate(r.from)}〜${jpDate(r.to)}`;
// 税率が期間と合わない行を知らせる。直すかどうかは本人が決める
function taxNote(d) {
  if (!S.isOpen(d)) return '';
  const is = S.taxIssues(d), ch = S.taxChange(d), by = d.kind !== 'quote' ? '納品日' : d.deliver ? '納品予定日' : '発行日';
  return (is.length ? `<div class="note warn"><b>税率を確かめてください</b><ul>${is.map(({ l, want }) => `<li>「${esc(l.name || '品名なし')}」は${l.tax}%ですが、${by}（${jpDate(S.taxDate(d, l))}）の食品の税率は${want}%です</li>`).join('')}</ul><button class="btn" data-tax="fix">${by}の税率に直す</button><button class="btn ghost" data-tax="keep">このままでよい</button></div>` : '')
    + (ch ? `<div class="note warn"><b>納品はいつごろですか？</b><p>食品の税率は、${jpDate(ch)}の納品から${S.foodRate(ch)}%に変わります。いまは発行日の税率で計算しています。${jpDate(ch)}以降に納品するなら、納品予定日を入れてください。</p><label class="btn pick">納品予定日を入れる<input type="date" data-deliver aria-label="納品予定日"></label></div>` : '');
}
function taxAct(b, d) { for (const { l, want } of S.taxIssues(d)) { if (b.dataset.tax === 'fix') l.tax = want; else l.taxOk = `${l.tax}-${want}`; } L.syncTax(d); d.updated = Date.now(); save(); }
const setDeliver = (d, v) => { d.deliver = v; d.lines.forEach(l => S.autoTax(d, l)); d.updated = Date.now(); save(); };
// 数量はよく使う数から選ぶ。一覧にない数は、入っている値をそのまま選択肢に足して見せる
const OTHER = 'other', QTY = ['0.5', '1', '1.5', '2', '2.5', ...Array.from({ length: 18 }, (_, i) => String(i + 3)), '25', '30', '40', '50', '60', '80', '100'];
const qtyField = v => { v = String(v ?? ''); const xs = QTY.includes(v) ? QTY : [...QTY, v].sort((a, b) => (S.num(a) || 0) - (S.num(b) || 0));
  return field('数量', 'qty', v, { calc: 1, opts: [[OTHER, 'ほかの数を入れる'], ...xs.map(x => [x, x || '（未入力）'])] }); };
// 単位もよく使うものから選ぶ。前に使った単位と、いま入っている単位も候補に出す
const UNITS = ['kg', 'g', '袋', '個', '箱', 'ケース', '本', '枚', 'パック', '缶', '杯', 'セット', 'L', 'ml', '台', '回', '式'];
const unitField = v => { v = String(v ?? ''); const used = [...S.db.products, ...S.db.docs.flatMap(d => d.lines)].map(x => String(x.unit ?? '').trim()).filter(Boolean);
  return field('単位', 'unit', v, { opts: [[OTHER, 'ほかの単位を入れる'], ...[...new Set([...UNITS, ...used, v])].map(x => [x, x || '（なし）'])] }); };
// 「ほかの〜を入れる」を選んだら、その場で入力欄に変える。打つまでは元の値のまま
function otherInput(e, o) { const s = e.target; if (s.tagName !== 'SELECT' || s.value !== OTHER) return;
  const i = document.createElement('input'); i.dataset.k = s.dataset.k; if (s.dataset.k === 'qty') i.inputMode = 'decimal'; i.autocomplete = 'off'; i.value = o[s.dataset.k] ?? ''; s.replaceWith(i); i.focus(); i.select(); }
// 数字がそろったらハイフンを入れる。すでにハイフンがあるときと、消している途中は触らない
const HY = { zip: zipHyphen, tel: telHyphen, fax: telHyphen };
function hyphen(t) { const v = HY[t.dataset.k.split('.').pop()](t.value); if (v !== t.value) { const end = t.selectionStart === t.value.length; t.value = v; if (end && document.activeElement === t) t.setSelectionRange(v.length, v.length); } }
// iPhoneの数字用キーボードには「-」がないので、入力中だけ欄の右に「-」ボタンを出す
document.addEventListener('pointerdown', e => { if (e.target.closest?.('.hy')) e.preventDefault(); });
document.addEventListener('mousedown', e => { if (e.target.closest?.('.hy')) e.preventDefault(); });
document.addEventListener('click', e => { const b = e.target.closest?.('.hy'); if (!b) return; e.preventDefault(); const t = b.previousElementSibling; t.focus(); t.setRangeText('-', t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' })); });
document.addEventListener('compositionend', e => { if (e.target.matches?.('[data-hy]')) { hyphen(e.target); e.target.dispatchEvent(new Event('input', { bubbles: true })); } });
function bind(root, get, after) {
  root.querySelectorAll('textarea').forEach(grow); root.querySelectorAll('details').forEach(d => { d.ontoggle = () => d.querySelectorAll('textarea').forEach(grow); });
  root.oninput = e => { const k = e.target.dataset?.k; if (!k) return; const t = e.target; if (t.value === OTHER && t.tagName === 'SELECT') return; if ('hy' in t.dataset && !e.isComposing && !e.inputType?.startsWith('delete')) hyphen(t); if (t.className === 'one' && t.value.includes('\n')) t.value = t.value.replace(/\n/g, ''); if (t.matches('textarea')) grow(t); const path = k.split('.'), last = path.pop(); const o = path.reduce((a, b) => a[b], get());
    if (last === 'tax') { o.auto = t.value === 'auto'; if (!o.auto) o.tax = +t.value; } else o[last] = t.value; after?.(k); };
}
// 番号や日付が行の途中で切れないようにする
const nb = t => `<span class="nw">${esc(t)}</span>`;
let parent = ''; // 「その他」の中の画面から戻る先
function head(title, back = parent) { $('#top').innerHTML = (back ? `<button data-back="${back}" aria-label="戻る">${ic('back')}</button>` : '') + `<h1>${title.split(' ').map(nb).join(' ')}</h1>`; document.title = title; }
function modal(html, on = {}, end = '閉じる') {
  dlg.innerHTML = '<div class="grab"></div>' + html + (end ? `<button class="btn ghost" data-x="close">${end}</button>` : ''); dlg.onclose = null; dlg.oninput = dlg.onchange = null; dlg.leave = null; dlg.style.transform = '';
  // 主なボタンは下に固定し、入力項目だけが後ろで動くようにする。消すボタンなどは固定しない
  const mainBtn = [...dlg.querySelectorAll('.btn.main')].pop(); if (mainBtn) { const k = document.createElement('div'); k.className = 'dock'; mainBtn.replaceWith(k); const no = dlg.querySelector('.btn.cancel'); if (no) k.append(no); k.append(mainBtn); }
  dlg.onclick = async e => { const b = e.target.closest('[data-x]'); if (!b) return; const f = on[b.dataset.x]; if (!f) return dismiss(); if (await f(b) !== false) dlg.close(); };
  dlg.tabIndex = -1; dlg.autofocus = true; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
}
// 「決定」以外の閉じ方(下へのスワイプ、閉じる、Esc)。dlg.leave が false を返したら閉じない
function dismiss() { if (dlg.leave?.() === false) return false; dlg.close(); }
dlg.addEventListener('cancel', e => { e.preventDefault(); dismiss(); });
// キーボードが出たら、シートをその上に載せる。入力中の欄は見える所まで動かす
const vv = window.visualViewport;
function fitKeyboard() { const kb = vv.scale > 1.05 ? 0 : Math.max(0, Math.round(innerHeight - vv.offsetTop - vv.height)), up = kb > 100;
  dlg.classList.toggle('kb', up); dlg.style.marginBottom = up ? kb + 'px' : ''; dlg.style.maxHeight = up ? vv.height - 12 + 'px' : '';
  if (up && dlg.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' }); }
vv?.addEventListener('resize', fitKeyboard); vv?.addEventListener('scroll', fitKeyboard);
// 下へのスワイプで閉じる。中身が一番上のとき、またはつまみから始めたときだけ。途中まで送ってあるときは普通に中身が動く
function swipeable(dlg, dismiss) {
let drag = null;
dlg.addEventListener('touchstart', e => { const t = e.touches[0]; drag = e.touches.length > 1 || (visualViewport?.scale || 1) > 1.05 ? null : { x: t.clientX, y: t.clientY, at: e.timeStamp, ok: dlg.scrollTop <= 0 || !!e.target.closest('.grab'), on: false, dy: 0 }; if (!drag) settle(); }, { passive: true });
dlg.addEventListener('touchmove', e => { if (!drag) return; const t = e.touches[0], dx = t.clientX - drag.x, dy = t.clientY - drag.y;
  if (!drag.on) { if (!drag.ok || !e.cancelable || dy < 0 || Math.abs(dx) > dy) { if (Math.hypot(dx, dy) > 6 || !drag.ok) drag = null; return; } if (dy < 6) { if (dy > 0) e.preventDefault(); return; } drag.on = true; dlg.style.transition = 'none'; }
  e.preventDefault(); drag.dy = Math.max(0, dy); dlg.style.transform = `translateY(${drag.dy}px)`; }, { passive: false });
const settle = () => { dlg.style.transition = 'transform .2s ease-out'; dlg.style.transform = ''; };
dlg.addEventListener('touchcancel', () => { drag = null; settle(); });
dlg.addEventListener('touchend', e => { const d = drag; drag = null; if (!d?.on) return;
  if (d.dy < Math.min(120, dlg.offsetHeight * .3) && !(d.dy > 40 && d.dy / (e.timeStamp - d.at) > .5)) return settle();
  dlg.style.transition = 'transform .18s ease-in'; dlg.style.transform = 'translateY(100%)'; document.activeElement?.blur?.();
  setTimeout(() => { dismiss(); dlg.style.transition = dlg.style.transform = ''; }, 180); });
}
swipeable(dlg, dismiss);
// ---- 電卓 ---- 入力画面の上に重ねて開き、答えをその欄に入れる
const calc = $('#calc'); swipeable(calc, () => calc.close());
// 掛け算と割り算を先に計算する。途中の式(最後が + など)は、そこまでの答えを出す
function calcValue(s) {
  const t = s.replace(/[+−×÷.]+$/, '').match(/\d*\.?\d+|\d+\.|[+−×÷]/g); if (!t) return NaN;
  const neg = t[0] === '−'; if (neg) t.shift(); const st = [neg ? -t[0] : +t[0]];
  for (let i = 1; i < t.length; i += 2) { const n = +t[i + 1]; if (t[i] === '×') st.push(st.pop() * n); else if (t[i] === '÷') st.push(st.pop() / n); else st.push(t[i] === '−' ? -n : n); }
  return +st.reduce((a, b) => a + b, 0).toPrecision(12);
}
function openCalc(key, label, now, put) {
  const dp = key === 'qty' ? 3 : 2; let s = Number.isNaN(S.num(now)) ? '' : String(S.num(now)), fresh = true;
  const fmt = n => n.toLocaleString('ja-JP', { maximumFractionDigits: 10 });
  const answer = () => { const v = calcValue(s); return Number.isFinite(v) && v >= 0 ? Math.round(v * 10 ** dp + 1e-7) / 10 ** dp : NaN; };
  calc.innerHTML = `<div class="grab"></div><h2>${label}の計算</h2><div class="lcd" aria-live="polite"><span class="sub"></span><strong></strong></div><div class="keys">${['C', '消', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '=', '0', '00', '.'].map(k => `<button type="button" data-n="${k}"${{ C: ' aria-label="全部消す"', '消': ' aria-label="1文字消す"' }[k] || ''} class="${/[\d.]/.test(k) ? '' : k === '=' ? 'eq' : 'op'}">${k}</button>`).join('')}</div><div class="dock"><button class="btn main" data-put></button></div>`;
  const show = () => { const a = answer(), v = calcValue(s), e = s.replace(/\d+(\.\d*)?/g, m => { const [i, f] = m.split('.'); return (+i).toLocaleString('ja-JP') + (f === undefined ? '' : '.' + f); }), r = Number.isFinite(v) ? fmt(v) : s ? '計算できません' : '0', one = !/[+−×÷]/.test(s.slice(1));
    calc.querySelector('.lcd .sub').textContent = one ? '' : e; const b = calc.querySelector('.lcd strong'); b.textContent = one && s ? e : r; b.style.setProperty('--n', b.textContent.length);
    const p = calc.querySelector('[data-put]'); p.disabled = Number.isNaN(a); p.textContent = Number.isNaN(a) ? '入れられません' : `${fmt(a)} を入れる`; };
  const press = k => { const last = s.at(-1), op = /[+−×÷]/;
    if (k === 'C') s = ''; else if (k === '消') s = s.slice(0, -1); else if (k === '=') { const v = calcValue(s); s = Number.isFinite(v) ? String(v).replace('-', '−') : ''; if (/e/.test(s)) s = ''; fresh = true; return show(); }
    else if (op.test(k)) { if (!s) return; s = (op.test(last) ? s.slice(0, -1) : s) + k; }
    else { if (fresh && !op.test(last || '')) s = ''; const cur = s.split(op).pop(); if (k === '.') { if (cur.includes('.')) return; s += cur ? '.' : '0.'; } else if (cur.replace('.', '').length + k.length > 10) return; else s = cur === '0' ? s.slice(0, -1) + (k === '00' ? '0' : k) : s + (k === '00' && !cur ? '0' : k); }
    fresh = false; show(); };
  calc.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.n) press(b.dataset.n); else { put(String(answer())); calc.close(); } };
  calc.onkeydown = e => { const k = { '*': '×', '/': '÷', '-': '−', Enter: '=', Backspace: '消', Delete: 'C' }[e.key] || e.key; if (/^[\d.+−×÷=C消]$/.test(k) && !(e.key === 'Enter' && e.target.closest('[data-put]'))) { e.preventDefault(); press(k); } };
  show(); calc.showModal(); calc.scrollTop = 0;
}
dlg.addEventListener('click', e => { const b = e.target.closest('[data-calc]'); if (!b) return; const k = b.dataset.calc, el = dlg.querySelector(`[data-k=${k}]`); document.activeElement?.blur?.();
  openCalc(k, k === 'qty' ? '数量' : '金額', el.value === OTHER ? '' : el.value, v => { if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) el.add(new Option(v, v)); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }); });

// ---- 登録した宛先・商品から選ぶ ----
const RECENT = 5, meta = (kind, o) => kind === 'customers' ? esc([telHyphen(o.tel), o.address].filter(Boolean).join('　')) : `${(S.num(rowPrice ? rowPrice(o) : o.price) || 0).toLocaleString('ja-JP')}円／${esc(o.unit)}`;
let rowPrice = null; // 書類の入力中は、選ぶ一覧にその得意先の単価を出す
const finder = (id, ph) => `<label class="find">${ic('search')}<input id="${id}" type="search" aria-label="${ph}" placeholder="${ph}" autocomplete="off"></label>`;
// 得意先が増えたら、見出しと、見出しへ飛ぶボタンを出す。漢字で始まる名前は読みがわからないので、最初の漢字ごとにまとめる
const GROUP = 20, HEADS = [...'あかさたなはまやらわ英漢'], HEAD = { 英: '英字・数字', 漢: '漢字' };
const collate = new Intl.Collator('ja', { numeric: true });
function sections(kind, items) { if (kind !== 'customers' || S.db.customers.length <= GROUP) return null;
  const g = new Map(HEADS.map(h => [h, []])); for (const o of items) { const k = S.sortKey(o, S.db.custSort === 'name'); g.get(S.sortHead(k)).push([k, o]); }
  for (const v of g.values()) v.sort((a, b) => collate.compare(a[0], b[0]) || collate.compare(a[1].name, b[1].name)); return g; }
function rowsHTML(kind, items, row) { const g = sections(kind, items); if (!g) return items.map(row).join('');
  const hd = (h, t) => `<li class="hd" data-h="${esc(h)}">${esc(t)}</li>`, rows = v => v.map(([, o]) => row(o)).join('');
  return [...g].filter(([, v]) => v.length).map(([h, v]) => { if (h !== '漢') return hd(h, HEAD[h] || h) + rows(v);
    const by = new Map(); for (const x of v) { const c = [...x[0]][0]; by.has(c) ? by.get(c).push(x) : by.set(c, [x]); }
    return hd(h, HEAD[h]) + (by.size > 5 ? `<li class="jump kj">${[...by.keys()].map(c => `<button type="button" data-j="漢${c}">${c}</button>`).join('')}</li>` : '') + [...by].map(([c, v]) => hd('漢' + c, c) + rows(v)).join(''); }).join(''); }
const sortBar = kind => kind === 'customers' && S.db.customers.length > GROUP ? `<div class="seg sort">${[['kana', 'ふりがな順'], ['name', '宛先名順']].map(([v, t]) => `<button type="button" data-sort="${v}" aria-pressed="${S.db.custSort === v}">${t}</button>`).join('')}</div>` : '';
const indexBar = (id, kind) => `${sortBar(kind)}<div class="idx">${finder(id, '名前でさがす')}${sortBar(kind) && `<div class="jump">${HEADS.map(h => `<button type="button" data-j="${h}">${h === '英' ? '英数' : HEAD[h] || h}</button>`).join('')}</div>`}</div>`;
// 検索欄と見出しのボタンを、一覧(ul)につなぐ
function wireIndex(id, ulSel, kind, items, row) {
  const inp = $('#' + id), bar = inp.closest('.idx'), ul = $(ulSel), sort = bar.previousElementSibling?.matches('.sort') && bar.previousElementSibling;
  const draw = () => { const w = S.plain(inp.value); ul.innerHTML = rowsHTML(kind, items.filter(o => match(o, w)), row) || '<li class="row sub">見つかりませんでした</li>'; bar.classList.toggle('q', !!w);
    bar.querySelectorAll('[data-j]').forEach(b => { b.disabled = !ul.querySelector(`[data-h="${b.dataset.j}"]`); }); };
  inp.oninput = e => { e.stopPropagation(); draw(); };
  const jump = e => { const h = e.target.closest('[data-j]')?.dataset.j; if (!h) return; e.stopPropagation(); const el = [...ul.querySelectorAll('.hd')].find(x => x.dataset.h === h), y = el.getBoundingClientRect().top - bar.offsetHeight, top = parseFloat(getComputedStyle(bar).top) || 0;
    if (dlg.contains(ul)) dlg.scrollTop += y - dlg.getBoundingClientRect().top - top; else scrollBy(0, y - top); };
  bar.onclick = ul.onclick = jump;
  if (sort) sort.onclick = e => { const v = e.target.closest('[data-sort]')?.dataset.sort; if (!v) return; e.stopPropagation(); S.db.custSort = v; save(); sort.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.sort === v)); draw(); };
  draw();
}
const match = (o, q) => !q || S.plain([o.name, o.kana, o.address, o.tel, o.fax].filter(Boolean).join('|')).includes(q);
// 全件の一覧を最前面に出す。閉じると、元の入力画面(back)に戻る
function pickAll(kind, pick, back, pen = () => '', fix) {
  const all = S.byRecent(kind), word = kind === 'customers' ? '得意先' : '商品';
  modal(`<h2>${word}を選ぶ</h2>${indexBar('pq', kind)}<ul class="list" id="pl"></ul>`, { c: b => { pick(all.find(o => o.id === b.dataset.id)); return false; }, fix: b => fix(b.dataset.id, () => pickAll(kind, pick, back, pen, fix)) }, '戻る');
  wireIndex('pq', '#pl', kind, all, o => `<li><button class="row" data-x="c" data-id="${o.id}"><b>${esc(o.name)}</b><span class="sub">${meta(kind, o)}</span></button>${pen(o)}</li>`); dlg.leave = () => { back(); return false; };
}
const allBtn = (kind, x = 'all') => S.db[kind].length > RECENT ? `<button class="btn" data-x="${x}">すべてから選ぶ（${S.db[kind].length}件）</button>` : '';
const hero = (t, n) => `<section class="hero"><span>${t}</span><strong style="--n:${yen(n).length}">${yen(n)}</strong></section>`;
const CANCEL = '<button class="btn cancel" data-x="cancel">キャンセル</button>';
// 入力や変更があるときに「キャンセル」を押したら確かめる
const askDrop = (drop, back) => { modal('<h2>入力した内容を破棄しますか？</h2><button class="btn danger" data-x="y">破棄する</button>', { y: () => { drop(); } }, '入力に戻る'); dlg.leave = () => { back(); return false; }; };
const ask = (t, yes, fn) => modal(`<h2>${esc(t)}</h2><button class="btn danger" data-x="yes">${esc(yes)}</button>`, { yes: () => { fn(); } });
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('コピーしました'); } catch { toast('コピーできませんでした。長押しで選んでください'); } }

// 書類を消す。確かめてから消し、直後なら戻せる
const keepLaw = ds => ds.some(d => d.kind === 'invoice' && !S.isOpen(d)) && S.db.me.regNo.trim() ? '<p>インボイスの登録をしている場合、お客さまに渡した請求書の控えは7年間残す決まりです。</p>' : '';
function askDelete(d, after) {
  if (led.locked(d)) return;
  const slips = new Set(d.lines.map(l => l.slip).filter(Boolean)).size;
  const law = keepLaw([d]) + (slips ? `<p>入っている伝票${slips}枚は「未請求」に戻ります。</p>` : '') + (d.payments?.length ? '<p>入金の記録も消えます。</p>' : '');
  modal(`<h2>この${WORD[d.kind]}を削除しますか？</h2><p><b>${esc(d.customer.name || '得意先が未入力')}</b><br>${esc(d.no)}　${yen(S.totals(d, S.db.me.round).total)}</p>${law}<button class="btn danger" data-x="yes">削除する</button>`,
    { yes: () => { const back = S.removeDoc(d); after(); undoBar(`${WORD[d.kind]} ${d.no} を削除しました`, back); } }, 'やめる');
}
function askDeleteDocs(ds, after) { if (ds.length === 1) return askDelete(ds[0], () => { picked = null; after(); });
  // 請求済みの伝票は残す。消すと請求書の中身と合わなくなる
  const w = ds[0].kind === 'slip' ? '伝票' : '書類', keep = ds.filter(d => S.billedBy(d)).length, xs = ds.filter(d => !S.billedBy(d)), n = xs.length;
  if (!n) return modal('<h2>請求済みの伝票は削除できません</h2><p>削除するときは、先に請求書から外してください。</p>');
  const slips = new Set(xs.flatMap(d => d.lines.map(l => l.slip)).filter(Boolean)).size;
  modal(`<h2>${w}${n}件を削除しますか？</h2>${nameList(xs.map(d => `${d.customer.name || '得意先が未入力'}　${WORD[d.kind]} ${d.no}`))}${keep ? `<p>請求済みの伝票${keep}件は、削除せずに残します。</p>` : ''}${keepLaw(xs)}${slips ? `<p>入っている伝票${slips}枚は「未請求」に戻ります。</p>` : ''}${xs.some(d => d.payments?.length) ? '<p>入金の記録も消えます。</p>' : ''}<button class="btn danger" data-x="yes">${n}件を削除する</button>`,
    { yes: () => { const backs = xs.map(d => S.removeDoc(d)); picked = null; after(); undoBar(`${w}${n}件を削除しました`, undoAll(backs)); } }, 'やめる'); }

// 一覧の行を左にスワイプすると「削除」ボタンを出す。スワイプだけでは消さない。ほかの消し方(「選択」でまとめて、書類の画面から)も残す
let openRow = null;
const closeRow = () => { const li = openRow; openRow = null; if (!li) return; const r = li.firstElementChild; r.style.transition = 'transform .2s'; r.style.transform = ''; setTimeout(() => { if (openRow !== li) li.querySelector('.swdel')?.remove(); }, 200); };
function swipeRows(sel, del) {
  const ul = $(sel); if (!ul) return; openRow = null; let t0 = null;
  ul.addEventListener('touchstart', e => { const t = e.touches[0], li = e.target.closest('li'); if (openRow && openRow !== li) closeRow();
    t0 = picked || e.touches.length > 1 || !li || !li.querySelector('.row[data-id],.row[data-e]') || e.target.closest('.swdel') || t.clientX < 24 ? null : { x: t.clientX, y: t.clientY, li, base: openRow === li ? 1 : 0, on: false }; }, { passive: true });
  ul.addEventListener('touchmove', e => { if (!t0) return; const t = e.touches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y, { li } = t0;
    if (!t0.on) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; if (Math.abs(dx) < Math.abs(dy) * 1.3 || (dx > 0 && !t0.base) || !e.cancelable) { t0 = null; return; } t0.on = true;
      if (!li.querySelector('.swdel')) { const b = document.createElement('button'); b.className = 'swdel'; b.textContent = '削除'; li.append(b); } li.classList.add('swiping'); t0.w = li.querySelector('.swdel').offsetWidth; li.firstElementChild.style.transition = 'none'; }
    e.preventDefault(); t0.pos = Math.max(-t0.w * 1.15, Math.min(0, dx - t0.base * t0.w)); li.firstElementChild.style.transform = `translateX(${t0.pos}px)`; }, { passive: false });
  const end = () => { const s = t0; t0 = null; if (!s?.on) return; openRow = s.li; if (s.pos < -s.w * (s.base ? .7 : .4)) { const r = s.li.firstElementChild; r.style.transition = 'transform .2s'; r.style.transform = `translateX(${-s.w}px)`; } else closeRow(); };
  ul.addEventListener('touchend', end); ul.addEventListener('touchcancel', end);
  // 開いているときに行を押したら、閉じるだけで中には進まない
  ul.addEventListener('click', e => { if (e.target.closest('.swdel')) { e.preventDefault(); e.stopPropagation(); const li = e.target.closest('li'); closeRow(); return del(li); } if (openRow) { e.preventDefault(); e.stopPropagation(); closeRow(); } }, true);
}

// 「選択」を押すと、行を押して選び(複数可)、下の「削除」でまとめて消せる。「完了」で元に戻る。選んでいないときは picked が null
let picked = null;
const selectBtn = (title, n) => n ? `<div class="h2row"><h2>${title}</h2><button class="tidy" data-sel>選択</button></div>` : '';
function selectable(sel, idOf, ask) {
  const ul = $(sel), btn = $('[data-sel]'); if (!ul || !btn) return void document.body.classList.remove('selecting');
  const rows = () => [...ul.querySelectorAll('.row')].filter(idOf);
  const show = () => { document.body.classList.toggle('selecting', !!picked); btn.textContent = picked ? '完了' : '選択';
    rows().forEach(r => { r.classList.toggle('picked', !!picked?.has(idOf(r))); if (picked) r.setAttribute('aria-pressed', picked.has(idOf(r))); else r.removeAttribute('aria-pressed'); });
    let bar = $('#selbar'); if (!picked) return bar?.remove(); if (!bar) { bar = document.createElement('div'); bar.id = 'selbar'; bar.className = 'glass'; bar.innerHTML = '<button class="btn" data-pick="all"></button><button class="btn danger" data-pick="del"></button>'; main.append(bar); }
    const n = picked.size, all = rows().every(r => picked.has(idOf(r))); bar.firstChild.textContent = all && n ? '選択を解除' : 'すべて選択'; bar.lastChild.textContent = n ? `削除（${n}件）` : '削除'; bar.lastChild.disabled = !n;
    bar.onclick = e => { const k = e.target.closest('[data-pick]')?.dataset.pick; if (!k) return; e.stopPropagation(); if (k === 'all') { rows().forEach(r => all ? picked.delete(idOf(r)) : picked.add(idOf(r))); show(); } else ask([...picked]); }; };
  btn.onclick = e => { e.stopPropagation(); closeRow(); const y = ul.getBoundingClientRect().top; picked = picked ? null : new Set(); show(); scrollBy(0, ul.getBoundingClientRect().top - y); };
  ul.addEventListener('click', e => { if (!picked) return; const r = e.target.closest('.row'), id = r && idOf(r); if (!id) return; e.preventDefault(); e.stopPropagation(); if (!picked.delete(id)) picked.add(id); show(); }, true);
  // 検索や並べ替えで行が描き直されたら、印を付け直す
  new MutationObserver(show).observe(ul, { childList: true }); show();
}
// まとめて消す前の確認に出す名前。多いときは5件まで
const nameList = xs => `<ul class="names">${xs.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('')}${xs.length > 5 ? `<li>ほか${xs.length - 5}件</li>` : ''}</ul>`;
// まとめて消したものは、まとめて戻す。逆の順に戻すと、元の並びになる
const undoAll = backs => () => backs.reverse().map(f => f()).every(Boolean);

// ---- 書類の一覧 ----
let filter = 'all', query = '', slips = null;
function home(sl = slips) {
  if (sl !== slips) { slips = sl; filter = 'all'; query = ''; }
  const n = S.db.docs.length;
  S.db.docs = S.db.docs.filter(d => !(d.status === 'draft' && !d.kept && !d.customer.name.trim() && !S.filled(d).length && !d.note.trim()));
  if (n !== S.db.docs.length) save();
  head(sl ? '伝票' : '請求書・見積書'); const pool = S.db.docs.filter(d => (d.kind === 'slip') === sl), bills = L.billedMap();
  const stale = B.due();
  const odd = pool.filter(d => S.isOpen(d) && S.taxIssues(d).length);
  const unpaid = L.waiting(), open = L.unbilled();
  main.innerHTML = `${isIOS && !standalone ? `<div class="note warn"><b>最初にホーム画面へ追加してください</b><ol><li>Safariの「…」を押し、「共有」を選ぶ（「…」がなければ、四角から上向き矢印のボタンを押す）</li><li>「ホーム画面に追加」を選ぶ（見当たらなければ、上に動かして「その他」を押す）</li><li>ホーム画面の「請求書」から開き直す</li></ol><p class="sub">このまま入力した内容は、ホーム画面のアプリには引き継がれません。</p></div>` : ''}
  ${!S.db.me.name.trim() ? `<div class="note"><p><b>はじめに、自分の情報を入れてください。</b><br>屋号・住所・振込先が、書類に自動で入ります。</p><a class="btn main" href="#/settings">自分の情報を入れる</a></div>` : ''}
  ${sl ? open.length ? hero(`まだ請求していない掛売り　${nb(open.length + '枚')}`, [...new Set(open.map(L.keyOf))].reduce((a, k) => a + L.sumOf(open.filter(d => L.keyOf(d) === k)), 0)) : '' : unpaid.length ? hero(`入金待ち　${unpaid.length}件`, unpaid.reduce((a, d) => a + L.restOf(d), 0)) : ''}
  <div class="make">${sl ? `<button class="new" data-new="slip">${ic('plus')}伝票を書く</button>` : `<button class="new" data-inv>${ic('plus')}請求書を作る</button><button class="new alt" data-new="quote">${ic('plus')}見積書を作る</button>`}</div>
  ${stale ? `<div class="note" id="bknote"><b>バックアップを保存しましょう</b><p>${stale.first ? 'まだ一度も保存していません。' : `前回から${stale.days}日たち、そのあとに変わった内容があります。`}iPhoneが壊れたり、なくしたりすると、書類も一緒になくなります。</p><button class="btn main" data-bk="now">保存する</button><button class="btn ghost" data-bk="later">あとで</button></div>` : ''}
  ${odd.length ? `<div class="note warn"><b>税率を確かめてほしい書類があります</b><ul>${odd.map(d => `<li><a href="#/edit/${d.id}">${esc(d.customer.name || '得意先が未入力')}（${WORD[d.kind]} ${esc(d.no)}）</a></li>`).join('')}</ul></div>` : ''}
  ${pool.length ? `${selectBtn(sl ? '書いた伝票' : '作った書類', pool.length)}<div class="seg">${(sl ? [['all', 'すべて'], ['open', '未請求'], ['cash', '集金済み']] : [['all', 'すべて'], ['invoice', '請求書'], ['quote', '見積書']]).map(([k, t]) => `<button data-f="${k}" aria-pressed="${filter === k}">${t}</button>`).join('')}</div>
  <label class="find">${ic('search')}<input id="q" type="search" aria-label="得意先・番号・金額でさがす" placeholder="${document.body.classList.contains('lg') ? 'さがす' : '得意先・番号・金額でさがす'}" value="${esc(query)}"></label><ul class="list" id="docs"></ul>` : `<p class="sub">${sl ? '書いた伝票' : '作った書類'}は、ここに並びます。</p>`}`;
  const draw = () => {
    const el = $('#docs'); if (!el) return; const q = query.normalize('NFKC').toLowerCase().replace(/[,\s]/g, '');
    const ds = pool.filter(d => (filter === 'all' || (filter === 'open' ? open.includes(d) : filter === 'cash' ? L.isCash(d) && d.status !== 'draft' : d.kind === filter)) && (!q || `${d.customer.name}|${d.no}|${d.date}|${jpDate(d.date)}|${S.totals(d, S.db.me.round).total}`.normalize('NFKC').toLowerCase().replace(/\s/g, '').includes(q)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated);
    el.innerHTML = ds.map(d => `<li><a class="row doc" href="#/${d.status === 'draft' ? 'edit' : 'view'}/${d.id}" data-id="${d.id}"><span class="ava ${d.kind}">${ic(sl ? 'truck' : 'doc')}</span><span class="g"><b>${esc(d.customer.name || '（得意先が未入力）')}</b><span class="sub">${sl ? '' : KIND[d.kind] + '・'}${nb(jpDate(d.date).replace(/^\d+年/, ''))}</span></span><span class="e"><span class="amt">${yen(S.totals(d, S.db.me.round).total)}</span>${badge(d, bills.get(d.id))}</span></a></li>`).join('') || '<li class="row sub">見つかりませんでした</li>';
  };
  const delRow = id => askDelete(S.db.docs.find(d => d.id === id), () => again());
  const again = () => { const y = scrollY; home(); scrollTo(0, y); };
  draw(); swipeRows('#docs', li => delRow(li.firstElementChild.dataset.id)); selectable('#docs', r => r.dataset.id, ids => askDeleteDocs(ids.map(id => S.db.docs.find(d => d.id === id)), again));
  main.oninput = e => { if (e.target.id === 'q') { query = e.target.value; draw(); } };
  main.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.bk === 'now') return backupSheet(home); if (b.dataset.bk === 'later') { B.later(); $('#bknote').remove(); return toast(`${B.LATER}日後にまたお知らせします`); }
    const make = kind => { const d = S.newDoc(kind); S.db.docs.push(d); S.startEdit(d, true); save(); go('#/edit/' + d.id); };
    if ('inv' in b.dataset) led.chooseInvoice(() => make('invoice'));
    if (b.dataset.new) make(b.dataset.new);
    if (b.dataset.f) { filter = b.dataset.f; home(); } };
}

// ---- 書類の作成 ----
function edit(id) {
  const d = S.db.docs.find(x => x.id === id); if (!d) return go('#/');
  if (d.kind === 'slip' && S.billedBy(d)) return swap('#/view/' + id);
  const inv = d.kind === 'invoice', slip = d.kind === 'slip', quote = d.kind === 'quote', LIST = listOf(d), r = S.db.me.round; head(WORD[d.kind], LIST); document.body.classList.add('editing');
  if (S.db.editing?.id !== id) { S.startEdit(d); save(); }
  const frozen = S.db.editing.before?.stamp?.id && S.db.editing.before.stamp; // 作ったときの印
  const isNew = S.db.editing.isNew, draft = d.status === 'draft';
  // 途中で戻るとき。変えていなければそのまま戻り、変えていれば選んでもらう
  const discard = () => { const e = S.db.editing; S.endEdit(); guard = null; if (e.isNew) { const back = S.removeDoc(d, false); swap(LIST); undoBar('入力を破棄しました', back, 4000); } else { S.db.docs[S.db.docs.indexOf(d)] = e.before; save(); swap(draft ? LIST : '#/view/' + id); toast('直す前の内容に戻しました'); } };
  const keep = () => { d.kept = true; S.endEdit(); save(); guard = null; toast('下書きに保存しました'); };
  const leave = to => { if (!S.edited()) { const e = S.db.editing; S.endEdit(); guard = null; if (e?.isNew) S.removeDoc(d, false); save(); return swap(to); }
    modal(`<h2>${draft ? '入力の途中です' : '変更を保存しますか？'}</h2><p>${draft ? '下書きに保存すると、あとで続きから入力できます。' : '破棄すると、直す前の内容に戻ります。'}</p><button class="btn main" data-x="save">${draft ? '下書き保存' : '変更を保存'}</button><button class="btn danger" data-x="drop">${isNew ? '破棄する' : '変更を破棄'}</button>`, {
      save: () => { if (draft) { keep(); swap(to); } else { dlg.close(); finish(); return false; } }, drop: () => { discard(); } }, '入力を続ける'); };
  guard = { hash: '#/edit/' + id, leave };
  const touch = () => { d.updated = Date.now(); save(); };
  const dueMsg = () => !slip && !L.cashInv(d) && d.due && d.date && d.due < d.date ? `${inv ? 'お支払期限' : '有効期限'}が発行日より前になっています。` : '';
  const dueDay = () => inv && !L.cashInv(d) && d.due ? `お支払期限は${jpDate(d.due).replace(/^\d+年/, '')}${week(d.due)}です。` : '';
  // 期限を手で直していなければ、得意先の決まりに合わせ直す
  const followDue = was => { if (slip || d.due !== was || !d.date) return; d.due = L.dueBy(d); const el = $('[data-k=due]'); if (el) el.value = d.due; };
  const draw = () => {
    const t = S.totals(d, r), c = d.customer, info = [c.address, c.tel && 'TEL ' + telHyphen(c.tel), c.fax && 'FAX ' + telHyphen(c.fax), c.email].filter(Boolean).map(x => `<span class="${/^(TEL|FAX)/.test(x) ? 'nb' : 'it'}">${esc(x)}</span>`).join(' ');
    main.innerHTML = `<div id="errs"></div><h2>得意先</h2><ul class="list"><li><button class="row go" data-a="cust"><span class="g"><b${c.name ? '' : ' class="ph"'}>${esc(c.name ? c.name + ' ' + c.honor : '得意先を入れる')}</b>${info ? `<span class="sub">${info}</span>` : ''}</span>${ic('next')}</button></li></ul>${inv ? led.slipNote(d) : slip && !d.lines.length ? led.lastNote(d) : ''}
      ${slip || (inv && !d.payments?.length && !d.lines.some(l => l.slip)) ? `<h2>売り方</h2><div class="seg two-way" role="group" aria-label="売り方">${[['credit', '掛売り'], ['cash', 'その場で集金']].map(([k, t]) => `<button data-a="pay" data-v="${k}" aria-pressed="${(d.pay || 'credit') === k}">${t}</button>`).join('')}</div><p class="sub foot">${d.pay === 'cash' ? slip ? '代金を受け取った伝票です。納品書が領収書を兼ねます。' : '代金を受け取り済みとして記録します。' : slip ? 'あとで請求書にまとめます。' : 'あとで代金を受け取ります。'}</p>` : ''}
      <h2>商品</h2><ul class="list">${d.lines.map((l, i) => `<li><button class="row go wrap" data-a="line" data-i="${i}"><span class="g"><b>${esc(l.name || '（品名なし）')}</b><span class="sub">${[l.ref && '伝票 ' + esc(l.ref), inv && l.date && jpDate(l.date).replace(/^\d+年/, ''), `${esc(l.qty)}${esc(l.unit)} × ${(S.num(l.price) || 0).toLocaleString('ja-JP')}円`, `税${l.tax}%`, l.std && !l.discount && P.eq(l.price, l.mp) && 'いつもの単価'].filter(Boolean).map(x => `<span class="nb">${x}</span>`).join('')}</span></span><span class="amt">${yen(S.lineAmount(l, r))}</span></button></li>`).join('')}
      <li><button class="row add" data-a="add">${ic('plus')}商品を足す</button></li>${d.lines.length ? `<li><button class="row add" data-a="disc">${ic('plus')}値引きを足す</button></li>` : ''}</ul>
      ${d.lines.length ? `<div class="card">${t.rates.map(x => `<p class="sum"><span>${x.rate}%対象</span><span>${yen(x.base)}</span></p><p class="sum"><span>消費税（${x.rate}%）</span><span>${yen(x.tax)}</span></p>`).join('')}</div>` : ''}
      ${taxNote(d)}
      <h2>日付と番号</h2>${form(field(slip ? '納品日' : '発行日', 'date', d.date, { type: 'date' }), slip || L.cashInv(d) ? '' : field(inv ? 'お支払期限' : '有効期限', 'due', d.due, { type: 'date' }), !quote ? '' : field('納品予定日', 'deliver', d.deliver || '', { type: 'date' }), field(slip ? '伝票番号' : inv ? '請求番号' : '見積番号', 'no', d.no))}<p class="sub foot" id="dueday" role="status">${dueDay()}</p><p class="foot red" id="duemsg" role="status">${dueMsg()}</p>${!quote ? '' : '<p class="sub foot">納品予定日は、食品の税率を決めるために使います。書類には載りません。</p>'}
      ${T.config().use || d.stamp ? form(field('屋号の印', 'stamp', d.stamp?.id ? 'keep' : d.stamp ? 'new' : '', { opts: [...(frozen ? [['keep', '載せる（作ったときの印）'], ['new', 'いまの印に替えて載せる']] : [['new', '載せる']]), ['', '載せない']] })) : ''}
      <h2>備考</h2>${form(field('書類に載せる備考', 'note', d.note, { area: 3, hint: 'なくても大丈夫です' }))}
      <button class="btn danger" data-a="del">${isNew ? '入力を破棄する' : `この${WORD[d.kind]}を削除する`}</button>
      <div id="bar" class="glass"><div class="tot"><span class="sub">合計（税込${slip && d.pay !== 'cash' ? 'の目安' : ''}）</span><strong>${yen(t.total)}</strong></div><button class="btn main" data-a="done">${draft ? '作成する' : '変更を保存'}</button></div>`;
  };
  // 見積書の日付を変えたら、「自動」の行の税率を決め直す。入力欄を作り直さないよう、離れてから描く
  let base = L.dueBy(d);
  draw(); bind(main, () => d, k => { if (k === 'stamp') d.stamp = { keep: frozen, new: true }[d.stamp] || false; if (k === 'date' && d.date && !slip) { followDue(base); base = L.dueBy(d); } if (!slip && (k === 'date' || k === 'due')) { $('#duemsg').textContent = dueMsg(); $('#dueday').textContent = dueDay(); } if (!inv && (k === 'date' || k === 'deliver')) d.lines.forEach(l => S.autoTax(d, l)); touch(); });
  main.onchange = e => { if (e.target.matches('[data-deliver]')) { setDeliver(d, e.target.value); draw(); } else if (['date', 'deliver'].includes(e.target.dataset.k)) e.target.onblur = () => setTimeout(() => { if (location.hash === '#/edit/' + id && !dlg.open && !document.activeElement?.dataset?.k) draw(); }); };
  const custUse = ({ id, ...c }) => { const was = d.customer.name.trim(); base = L.dueBy(d); d.customer = { ...c, cid: id }; if (draft) followDue(base); base = L.dueBy(d); if (!d.payPicked) { if (slip) d.pay = L.payOf(d.customer); else if (inv && draft && !d.lines.some(l => l.slip)) d.pay = L.custOf(d.customer)?.pay === 'cash' ? 'cash' : 'credit'; } touch(); draw(); dlg.close(); if (d.lines.length && was !== c.name.trim()) book2.askCustomer(d, () => { touch(); draw(); }); return false; };
  const pen = c => `<button class="pen" data-x="fix" data-id="${c.id}" aria-label="${esc(c.name)}を直す・消す">${ic('edit')}</button>`;
  const fixCust = (id, back) => { bookForm('customers', S.db.customers.find(c => c.id === id), back, back); return false; };
  const custPick = () => S.db.customers.length ? modal(`<h2>得意先を選ぶ</h2>${S.db.customers.length > RECENT ? '<p class="sub">最近使った得意先</p>' : ''}<ul class="list">${S.byRecent('customers').slice(0, RECENT).map(c => `<li><button class="row" data-x="c" data-id="${c.id}"><b>${esc(c.name)}</b><span class="sub">${esc(c.address)}</span></button>${pen(c)}</li>`).join('')}</ul>${allBtn('customers')}<button class="btn" data-x="new">新しい得意先を登録する</button>`, {
    fix: b => fixCust(b.dataset.id, custPick),
    c: b => custUse(S.db.customers.find(c => c.id === b.dataset.id)), all: () => { pickAll('customers', custUse, custPick, pen, fixCust); return false; },
    new: () => { bookForm('customers', null, custUse, custPick); return false; } }) : custForm();
  const custForm = (start = JSON.stringify(d.customer)) => { const c = d.customer; modal(`<h2>得意先</h2>${c.name && S.db.customers.some(x => x.name.trim() !== c.name.trim()) ? '<button class="btn" data-x="other">ほかの得意先に変える</button>' : ''}${form(field('名前', 'name', c.name, { one: 1, ph: '入力' }))}${fold('住所・電話など', form(field('敬称', 'honor', c.honor, { opts: HONOR })) + contact(c))}${CANCEL}<button class="btn main" data-x="ok">決定</button>`, { ok: () => { }, cancel: () => { if (JSON.stringify(d.customer) === start) return; askDrop(() => { d.customer = JSON.parse(start); touch(); draw(); }, () => custForm(start)); return false; }, other: () => { custPick(); return false; } }, '');
    bind(dlg, () => d.customer, k => { if (k === 'name') delete d.customer.cid; touch(); }); dlg.onclose = draw; };
  const lineForm = (l, start = JSON.stringify(l), isNew = false) => {
    const again = () => { rowPrice = null; lineForm(l, start, isNew); };
    modal(`<h2>${l.discount ? '値引き' : '商品'}</h2>${!l.discount && !l.name && S.db.products.length ? `<div class="chips">${S.byRecent('products').slice(0, RECENT).map(p => `<button class="chip" data-x="p" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>${allBtn('products')}` : ''}
      ${form(field(l.discount ? '内容' : '商品名', 'name', l.name, { one: 1, ph: '入力' }), qtyField(l.qty), unitField(l.unit), field(l.discount ? '値引き額（税抜）' : '単価（税抜）', 'price', l.price, { mode: 'decimal', ph: '0', calc: 1 }), taxField(l, autoLabel(l)), inv ? field('納品日', 'date', l.date, { type: 'date' }) : '')}
      <p class="sub foot" id="pm" role="status">${book2.hint(d, l)}</p><p class="sum t"><span>金額</span><span id="la">${yen(S.lineAmount(l, r))}</span></p>${CANCEL}<button class="btn main" data-x="ok">決定</button>${isNew ? '' : '<button class="btn danger" data-x="rm">この行を消す</button>'}`, {
      ok: () => { },
      cancel: () => { const drop = () => { if (isNew) d.lines = d.lines.filter(x => x !== l); else { for (const k in l) delete l[k]; Object.assign(l, JSON.parse(start)); } touch(); draw(); };
        if (JSON.stringify(l) === start) { if (isNew) drop(); return; } askDrop(drop, again); return false; },
      rm: () => { const rm = () => { d.lines = d.lines.filter(x => x !== l); touch(); draw(); }; if (!l.name.trim() && !String(l.price).trim()) { rm(); return; }
        ask(`「${l.name || '品名なし'}」の行を消しますか？`, '消す', rm); dlg.onclose = draw; return false; },
      all: () => { rowPrice = p => P.priceAt(L.custOf(d.customer)?.id, p).price; pickAll('products', use, again); return false; },
      p: b => { use(S.db.products.find(p => p.id === b.dataset.id)); return false; } }, '');
    const use = ({ id, ...p }) => { Object.assign(l, p, { pid: id, auto: S.isReduced(p.tax) && p.auto !== false }); P.putPrice(d, l); S.autoTax(d, l); touch(); again(); };
    bind(dlg, () => l, k => { if (k === 'name') delete l.pid; if (k === 'tax' || k === 'date') { S.autoTax(d, l); dlg.querySelector('[data-k=tax] option').textContent = autoLabel(l); } $('#pm').textContent = book2.hint(d, l); touch(); $('#la').textContent = yen(S.lineAmount(l, r)); });
    dlg.onchange = e => otherInput(e, l);
    dlg.onclose = () => { d.lines = S.filled(d).filter(x => !(x.discount && x.name === 'お値引き' && !String(x.price).trim())); touch(); draw(); };
  };
  const add = o => { const l = { ...S.newLine(inv ? d.lines.findLast(l => !l.slip)?.date || d.date : ''), ...o }; S.autoTax(d, l); d.lines.push(l); lineForm(l, undefined, true); };
  function finish(asked2) { const ps = S.problems(d);
      if (ps.length) { $('#errs').innerHTML = `<div class="note warn"><b>あと少しです</b><ul>${ps.map(p => `<li>${esc(p[1])}</li>`).join('')}</ul>${ps[0][0] === 'me' ? '<button class="btn" data-a="me">設定を開く</button>' : ''}</div>`; scrollTo(0, 0); return; }
      if (draft) d.status = 'made'; remember(d); if (!asked2 && book2.askLearn(d, draft ? null : S.db.editing?.before, () => finish(true))) { if (draft) d.status = 'draft'; return save(); } if (inv) { L.settle(d); L.syncTax(d); } S.endEdit(); save(); guard = null; swap('#/view/' + d.id); }
  main.onclick = e => { const x = e.target.closest('[data-tax]'); if (x) { taxAct(x, d); return draw(); } const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'del') return isNew ? ask('入力を破棄しますか？', '破棄する', discard) : askDelete(d, () => { S.endEdit(); save(); guard = null; swap(LIST); });
    if (a === 'pay') { d.pay = b.dataset.v; d.payPicked = true; touch(); return draw(); }
    if (a === 'again') { const n = P.repeat(d, P.lastSlip(d)); d.lines.forEach(l => S.autoTax(d, l)); touch(); draw(); return toast(n ? `前回の商品を入れました。${n}件は今の単価に直しました` : '前回の商品を入れました'); }
    if (a === 'twins') { L.useTwins(d); touch(); return draw(); }
    if (a === 'slips') { L.addSlips(d, L.unbilled(L.keyOf(d))); touch(); return draw(); }
    if (a === 'line' && d.lines[+b.dataset.i].slip) return led.slipLine(d, d.lines[+b.dataset.i], () => { touch(); draw(); });
    if (a === 'me') { if (draft) keep(); return go('#/settings'); }
    if (a === 'add') add({});
    if (a === 'disc') add({ name: 'お値引き', unit: '式', discount: true });
    if (a === 'line') lineForm(d.lines[+b.dataset.i]);
    if (a === 'cust') { if (d.customer.name || !S.db.customers.length) return custForm();
custPick(); }
    if (a === 'done') finish(); };
}
// 初めての得意先・商品は自動で登録し、次から選べるようにする
function remember(d) {
  const known = S.db.customers.find(c => c.name.trim() === d.customer.name.trim());
  if (!S.db.customers.some(c => c.id === d.customer.cid)) d.customer.cid = known?.id || S.uid();
  if (!known && !S.db.customers.some(c => c.id === d.customer.cid)) { const { cid, ...c } = d.customer; S.db.customers.push({ ...c, id: cid }); }
  else if (known) for (const k of ['zip', 'address', 'tel', 'fax', 'email']) known[k] ||= d.customer[k];
  for (const l of S.filled(d)) { if (l.discount) continue; const p = P.prodOf(l); if (p) { l.pid = p.id; continue; } l.pid = S.uid(); S.db.products.push({ id: l.pid, name: l.name, unit: l.unit, price: l.price, tax: S.isReduced(l.tax) ? S.FOOD_BASE : l.tax, auto: S.isReduced(l.tax) }); }
  save();
}

// ---- できあがり・送る ----
async function view(id) {
  const d = S.db.docs.find(x => x.id === id); if (!d) return go('#/');
  if (d.status === 'draft' || S.problems(d).length) return swap('#/edit/' + id);
  const slip = d.kind === 'slip', name = S.docName(d);
  head(`${WORD[d.kind]} ${d.no}`, listOf(d)); main.className = 'wide';
  const act = (a, i, t) => `<button class="act" data-a="${a}" disabled>${ic(i)}<span>${t}</span></button>`, li = (a, i, t, c = '') => `<li><button class="row go ${c}" data-a="${a}">${ic(i)}<b class="g">${t}</b></button></li>`;
  main.innerHTML = `${taxNote(d)}<div class="view"><div class="side">${hero(`${esc(d.customer.name)} ${esc(d.customer.honor)}${slip && !L.isCash(d) ? '<br>税込の目安' : ''}`, S.totals(d, S.db.me.round).total)}
    <div class="acts">${act('mail', 'send', '送る')}${act('fax', 'fax', 'FAX')}${act('print', 'print', '印刷')}${act('file', 'save', '保存')}</div>
    <section class="card state" id="state" aria-live="polite">${stateBox(d)}</section></div>
    <div id="pages"><p class="sub">紙面を準備しています…</p></div>
    <ul class="list more">${li('edit', 'edit', '内容を直す')}${d.kind === 'quote' ? li('toslip', 'truck', 'この見積りから伝票を作る') + li('toinv', 'swap', 'この見積りから請求書を作る') : ''}${li('dup', 'copy', '写して新しく作る')}${li('del', 'trash', '削除する', 'red')}</ul></div>`;
  main.onchange = e => { if (e.target.matches('[data-deliver]')) { setDeliver(d, e.target.value); view(id); } };
  let file;
  // 下書きに戻して、続きを入力する画面へ。番号も中身もそのまま。伝票から入った行(l.slip)も残すので、その伝票がほかの請求書に入ることはない
  const toDraft = () => { if (led.locked(d) || d.status !== 'made' || d.payments?.length) return; d.status = 'draft'; d.kept = true; save(); swap('#/edit/' + id); toast('「下書き」に戻しました'); };
  const setStatus = s => { if (slip) return; if (s !== 'done') d.closed = false; d.status = s; save(); $('#state').innerHTML = stateBox(d); };
  const copyDoc = kind => { const n = S.newDoc(kind); const lines = S.filled(d).map(({ taxOk, slip, ref, src, ...l }) => ({ ...l, id: S.uid(), date: kind === 'invoice' ? n.date : '', auto: S.isReduced(l.tax) && l.auto !== false })); lines.forEach(l => S.autoTax(n, l));
    if (kind === 'slip') lines.forEach(l => P.putPrice({ ...n, customer: d.customer }, l));
    S.db.docs.push({ ...n, customer: { ...d.customer }, ...(kind === 'invoice' && { due: L.dueBy({ ...n, customer: d.customer }) }), lines, note: d.kind === kind ? d.note : '', ...(kind === 'slip' && { pay: d.pay || L.payOf(d.customer) }), ...(kind === d.kind && d.pay && { pay: d.pay }) }); S.startEdit(S.db.docs.at(-1), true, true); save(); go('#/edit/' + n.id); };
  const canShare = () => { try { return !!file && !!navigator.canShare?.({ files: [file] }); } catch { return false; } };
  const share = async extra => { try { await navigator.share({ files: [file], ...extra }); return true; } catch (e) { if (e.name !== 'AbortError') toast('送る画面を開けませんでした。もう一度押してください'); return false; } };
  const download = () => { const a = document.createElement('a'), u = URL.createObjectURL(file); a.href = u; a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); toast('PDFを保存しました'); };
  const sent = () => { if (slip || !S.isOpen(d)) return dlg.close(); modal('<h2>送り終わりましたか？</h2><button class="btn main" data-x="y">送付済みにする</button>', { y: () => setStatus('sent') }); };
  const subject = `${name}のご送付（${S.db.me.name}）`;
  const body = `${d.customer.name} ${d.customer.honor}\n\nいつもお世話になっております。${S.db.me.name}です。\n${name}（${d.no}）をお送りします。\nご確認のほど、よろしくお願いいたします。\n\n${[S.db.me.name, S.db.me.person, S.db.me.tel && 'TEL ' + telHyphen(S.db.me.tel)].filter(Boolean).join('\n')}`;
  const airprint = '<p>次の画面を下に進めて<b>「プリント」</b>を選びます。iPhoneと同じWi-Fiにある、AirPrint対応のプリンターで印刷できます。</p>';
  const printOut = async () => { if (isIOS && canShare()) await share(); else window.print(); };
  const none = t => `<p class="note">${t}が登録されていません。「内容を直す」の得意先で入れると、ここに出ます。</p>`;
  main.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (led.boxClick(b, d, () => { if (slip) view(id); else $('#state').innerHTML = stateBox(d); })) return; if (b.dataset.tax) { taxAct(b, d); return view(id); } if (b.dataset.s === 'draft') return toDraft(); if (b.dataset.s) { setStatus(b.dataset.s); return toast(`「${STATUS[d.kind][d.status]}」にしました`); } const a = b.dataset.a;
    if (a === 'edit' && !led.locked(d)) go('#/edit/' + id);
    if (a === 'stamp' || a === 'nostamp') { if (a === 'stamp') d.stamp = d.stampWas && S.db.arts[d.stampWas.id] ? d.stampWas : true; else d.stampWas = d.stamp; if (a === 'nostamp') d.stamp = false; else delete d.stampWas; d.updated = Date.now(); save(); const y = scrollY; view(id).then(() => scrollTo(0, y)); return toast(a === 'stamp' ? '印を載せました' : '印を外しました'); }
    if (a === 'dup') copyDoc(d.kind);
    if (a === 'toinv') copyDoc('invoice');
    if (a === 'toslip') copyDoc('slip');
    if (a === 'del') askDelete(d, () => go(listOf(d)));
    if (a === 'file') { if (isIOS && canShare()) modal('<h2>PDFを保存する</h2><p>次の画面で<b>「“ファイル”に保存」</b>を選んでください。</p><button class="btn main" data-x="go">次へ</button>', { go: async () => { await share(); } }); else download(); }
    if (a === 'print') { if (isIOS && canShare()) modal(`<h2>印刷する</h2>${airprint}<button class="btn main" data-x="go">次へ</button>`, { go: async () => { await printOut(); } }); else printOut(); }
    if (a === 'mail') { const to = d.customer.email.trim(), addr = to ? `<p>送り先のメールアドレス</p><p class="big">${esc(to)}</p><button class="btn" data-x="cp">アドレスをコピー</button>` : none('メールアドレス');
      if (canShare()) modal(`<h2>メールなどで送る</h2>${addr}<p>次の画面で<b>「メール」や「LINE」</b>を選ぶと、PDFが付いた状態で開きます。</p><button class="btn main" data-x="go">次へ</button>`, { cp: () => { copy(to); return false; }, go: async () => { if (await share({ title: subject, text: body })) { sent(); return false; } } });
      else modal(`<h2>メールで送る</h2>${addr}<ol><li>PDFを保存する</li><li>メールを開き、保存したPDFを添付する</li></ol><button class="btn" data-x="dl">1　PDFを保存</button><a class="btn main" href="mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}">2　メールを開く</a><button class="btn" data-x="ok">送り終わった</button>`, { cp: () => { copy(to); return false; }, dl: () => { download(); return false; }, ok: () => { if (S.isOpen(d)) setStatus('sent'); } }); }
    if (a === 'fax') { const no = telHyphen(d.customer.fax.trim());
      modal(`<h2>FAXで送る</h2>${no ? `<p class="sub">送り先のFAX番号</p><p class="big one" style="--n:${no.length}">${esc(no)}</p>` : none('FAX番号')}<ol class="steps"><li>この書類を印刷する${isIOS ? '（次の画面で「プリント」を選ぶ）' : ''}</li><li>固定電話のFAXに紙を入れる</li><li>${no ? '上の番号' : '相手の番号'}を押して送る</li></ol>
      <button class="btn main" data-x="pr">1　印刷する</button><button class="btn" data-x="ok">送り終わった</button>`, { pr: async () => { await printOut(); return false; }, ok: () => { if (S.isOpen(d)) setStatus('sent'); } }); } };
  try {
    await loadFonts(); let noStamp = ''; if (d.stamp === true) try { await T.settle(d); } catch (e) { console.warn(e.message); noStamp = e instanceof T.NoGlyph ? `印の書体に「${e.message}」がないため` : T.config().kind === 'photo' ? '印の写真がまだないため' : '印の文字を読み込めなかったため'; }
    if (!location.hash.endsWith(id)) return;
    const pages = layout(d), bad = missing([d.customer.name, d.customer.address, d.note, S.db.me.name, S.db.me.person, S.db.me.address, S.db.me.bank, ...d.lines.map(l => l.name)].join(''));
    $('#pages').replaceChildren(...toSVG(pages)); $('#print').replaceChildren(...toSVG(pages));
    // 印は、直す画面を開かなくても、ここで載せたり外したりできる
    if (T.config().use || d.stamp) $('#pages').insertAdjacentHTML('afterbegin', T.artOf(d) ? '<button class="btn ghost" data-a="nostamp">屋号の印を外す</button>' : noStamp ? '' : '<button class="btn" data-a="stamp">屋号の印を載せる</button>');
    if (noStamp) $('#pages').insertAdjacentHTML('afterbegin', `<p class="note warn">${esc(noStamp)}、屋号を文字で載せています。</p>`);
    if (bad.length) $('#pages').insertAdjacentHTML('afterbegin', `<p class="note warn">表示できない文字があります（${esc(bad.join(' '))}）。書類では「〓」になります。</p>`);
    file = new File([await toPDF(d, pages)], S.fileName(d), { type: 'application/pdf' });
    main.querySelectorAll('.act:disabled').forEach(b => b.disabled = false);
  } catch (e) { console.error(e); const p = $('#pages'); if (p) p.innerHTML = '<p class="note warn">紙面を作れませんでした。電波のよい所で、もう一度開いてください。</p>'; }
}

// ---- 得意先・商品 ----
const foodAuto = p => S.isReduced(p.tax) && p.auto !== false;
function book(kind, id, sub) {
  if (id) return book2.item(kind, id, sub);
  const cust = kind === 'customers', list = S.byRecent(kind), word = cust ? '得意先' : '商品'; head(word);
  main.innerHTML = `<button class="btn main" data-e="">${word}を登録する</button>${cust ? '' : book2.dupNote()}${cust ? '<button class="btn" id="vcf">連絡先から取り込む</button>' : ''}${list.length ? `<p class="sub">押すと、${cust ? 'この店の単価' : '店ごとの単価'}を見られます。左にスワイプすると消せます。</p>` : ''}${selectBtn('一覧', list.length)}${list.length > RECENT ? indexBar('bq', kind) : ''}${list.length ? `<ul class="list" id="bl"></ul>` : `<p class="sub">書類を作ると、使った${word}が自動でここに入ります。</p>`}`;
  const row = o => `<li data-n="${o.id}"><button class="row go" data-e="${o.id}"><span class="g"><b>${esc(o.name)}</b><span class="sub">${cust ? esc([telHyphen(o.tel), o.address].filter(Boolean).join('　')) : `いつもの単価 ${nb(`${(S.num(o.price) || 0).toLocaleString('ja-JP')}円／${o.unit}`)}${foodAuto(o) ? '' : `　税${o.tax}%`}`}</span></span>${ic('next')}</button></li>`;
  main.oninput = null; if (list.length > RECENT) wireIndex('bq', '#bl', kind, list, row); else if (list.length) $('#bl').innerHTML = rowsHTML(kind, list, row);
  main.onclick = e => { const b = e.target.closest('[data-e]'); if (!b) return; if (b.dataset.e) return go(`#/${kind}/${encodeURIComponent(b.dataset.e)}`); bookForm(kind, null, () => { dlg.close(); book(kind); toast('登録しました'); }, () => dlg.close()); };
  swipeRows('#bl', li => { const o = list.find(o => o.id === li.dataset.n); askRemove(kind, o, back => { dlg.close(); book(kind); undoBar(`${word}を消しました`, back); }); });
  selectable('#bl', r => r.dataset.e, ids => { const xs = ids.map(id => list.find(o => o.id === id)), n = xs.length, done = back => { dlg.close(); picked = null; book(kind); undoBar(n > 1 ? `${word}${n}件を消しました` : `${word}を消しました`, back); };
    if (n === 1) return askRemove(kind, xs[0], done);
    modal(`<h2>${word}${n}件を消しますか？</h2>${nameList(xs.map(o => o.name))}<p>作った書類の${cust ? '得意先' : '商品'}は変わりません。</p><button class="btn danger" data-x="y">${n}件を消す</button>`, { y: () => { const old = [...S.db[kind]]; S.db[kind] = old.filter(o => !xs.includes(o)); save(); done(() => { S.db[kind] = old; return S.save(); }); return false; } }, 'やめる'); });
  if ($('#dup')) $('#dup').onclick = () => book2.mergeDup(() => book(kind));
  if (cust) $('#vcf').onclick = () => importGuide();
}
// 得意先・商品を消す。確かめてから消す。done には元に戻す手順を渡す
function askRemove(kind, old, done, cancel) {
  modal(`<h2>「${esc(old.name)}」を消しますか？</h2><p>作った書類の${kind === 'customers' ? '得意先' : '商品'}は変わりません。</p><button class="btn danger" data-x="y">消す</button>`, { y: () => { const i = S.db[kind].indexOf(old); S.db[kind].splice(i, 1); save(); done(() => { S.db[kind].splice(i, 0, old); return S.save(); }); return false; } }, 'やめる');
  if (cancel) dlg.leave = () => { cancel(); return false; };
}
// ---- iPhoneの連絡先の取り込み ----
function importGuide() {
  modal(`<h2>iPhoneの連絡先から取り込む</h2><p>まず「連絡先」アプリでファイルに書き出し、次にここで選びます。</p>
    <b>まとめて書き出す</b><ol class="steps"><li>「連絡先」アプリを開き、左上の「リスト」を押す</li><li>「すべての連絡先」などのリストを長く押し、「書き出す」を選ぶ</li><li>項目を選ぶ画面が出たら、そのまま「完了」を押す</li><li>「“ファイル”に保存」を選び、「保存」を押す</li></ol>
    <b>1人だけ書き出す</b><ol class="steps"><li>「連絡先」アプリでその人を開く</li><li>下の方の「連絡先を送信」（または「連絡先を共有」）を押す</li><li>「“ファイル”に保存」を選び、「保存」を押す</li></ol>
    <p class="sub">取り込む人は次の画面で選べます。読み込んだ内容は、このiPhoneの外には送りません。</p>
    <button class="btn main" data-x="pick">書き出したファイルを選ぶ</button><input type="file" id="vf" accept=".vcf,text/vcard,text/x-vcard,text/directory" multiple hidden>`, { pick: () => { $('#vf').click(); return false; } });
  $('#vf').onchange = async e => { const xs = []; try { for (const f of e.target.files) xs.push(...parseCards(decode(await f.arrayBuffer()))); } catch (x) { console.error(x); }
    const cards = xs.filter(c => c.name); if (!cards.length) { toast('連絡先が見つかりませんでした。「連絡先」から書き出したファイルを選んでください'); e.target.value = ''; return; }
    importList(cards.map((c, i) => ({ ...c, id: 'v' + i, on: cards.length <= 5 })), xs.length - cards.length); };
}
function importList(cards, skipped, top = 0, word = '') {
  const back = () => importList(cards, skipped, 0, $('#vq')?.value || word);
  // 名前が違って電話番号などが同じ相手は、知らせて選んでもらう。同じファイルの中どうしなら、はじめは別の相手にする
  const tw = new Map(twin(S.db.customers, cards).map((t, i) => [cards[i], t])); for (const [c, t] of tw) if (t?.why) c.sep ??= t.file;
  const state = c => { const t = tw.get(c); if (t?.why) return `${t.file ? '' : '登録済みの'}「${esc(t.o.name)}」と${t.why}が同じです`; if (t) return `「${esc(t.o.name)}」が2件あります。1件にまとめます`; const o = same(S.db.customers, c); return !o ? '' : Object.keys(gaps(o, c)).length ? `登録済みの「${esc(o.name)}」の空いている項目に足します` : `「${esc(o.name)}」として登録済みです`; };
  modal(`<h2>取り込む人を選ぶ</h2>${skipped ? `<p class="sub">名前のない${skipped}件は除きました。</p>` : ''}${cards.length > RECENT ? finder('vq', '名前でさがす') : ''}<button class="btn" data-x="all"></button><ul class="list" id="vl">${cards.map(c => `<li data-n="${c.id}"${tw.get(c)?.why ? ' class="tw"' : ''}><label class="row pickrow"><input type="checkbox" data-c="${c.id}"${c.on ? ' checked' : ''}><span class="g"><b>${esc(c.name)} ${esc(c.honor)}</b><span class="sub">${meta('customers', c) || '電話と住所はありません'}</span>${state(c) ? `<span class="sub was">${state(c)}</span>` : ''}</span></label><button class="pen" data-x="fix" data-id="${c.id}" aria-label="${esc(c.name)}を直す">${ic('edit')}</button>${tw.get(c)?.why ? `<label class="row pickrow sepr"><input type="checkbox" data-s="${c.id}"${c.sep ? ' checked' : ''}><span class="g">別の相手として登録する<span class="sub">外すと「${esc(tw.get(c).o.name)}」にまとめます</span></span></label>` : ''}</li>`).join('')}</ul>
    ${CANCEL}<button class="btn main" data-x="ok"></button>`, {
    all: () => { const vis = shown(), on = vis.some(c => !c.on); vis.forEach(c => { c.on = on; dlg.querySelector(`[data-c="${c.id}"]`).checked = on; }); count(); return false; },
    fix: b => { importEdit(cards.find(c => c.id === b.dataset.id), back); return false; },
    cancel: () => { }, ok: () => { const before = JSON.stringify(S.db.customers); let add = 0, fill = 0;
      for (const c of cards.filter(c => c.on)) { const o = target(S.db.customers, c), { name, kana, honor, zip, address, tel, fax, email } = c;
        if (o) { const g = gaps(o, c); if (Object.keys(g).length) { Object.assign(o, g); fill++; } } else { S.db.customers.push({ id: S.uid(), name, kana, honor, zip, address, tel, fax, email }); add++; } }
      save(); book('customers'); undoBar(add || fill ? [add && `${add}件を登録`, fill && `${fill}件に足りない項目を追加`].filter(Boolean).join('、') + 'しました' : '新しく足す内容はありませんでした', () => { S.db.customers = JSON.parse(before); return S.save(); }); } }, '');
  const shown = () => { const w = S.plain($('#vq')?.value); return cards.filter(c => match(c, w)); };
  const count = () => { const n = cards.filter(c => c.on).length, b = dlg.querySelector('[data-x=ok]'), v = shown(); b.textContent = n ? `${n}件を登録` : '登録する'; b.disabled = !n; dlg.querySelector('[data-x=all]').textContent = v.every(c => c.on) ? 'すべて外す' : `すべて選ぶ（${v.length}件）`; };
  dlg.onchange = e => { const c = cards.find(c => c.id === e.target.dataset.c); if (c) { c.on = e.target.checked; count(); } const s = cards.find(c => c.id === e.target.dataset.s); if (s) s.sep = e.target.checked; };
  const draw = () => { const v = new Set(shown().map(c => c.id)); dlg.querySelectorAll('#vl li').forEach(li => { li.hidden = !v.has(li.dataset.n); }); count(); };
  if ($('#vq')) { $('#vq').value = word; $('#vq').oninput = draw; } draw(); dlg.scrollTop = top;
}
// 取り込む前に直す。会社名と個人名のどちらを宛先にするかも選べる
function importEdit(c, back) {
  const top = dlg.scrollTop, w = $('#vq')?.value || ''; const ret = () => { back(); dlg.scrollTop = top; if ($('#vq')) { $('#vq').value = w; $('#vq').dispatchEvent(new Event('input')); } };
  const start = JSON.stringify(c);
  const open = () => { modal(`<h2>取り込む内容</h2>${c.org && c.person ? `<button class="btn" data-x="swap">${c.name === c.org ? '個人名' : '会社名'}を得意先の名前にする</button>` : ''}${form(field('名前', 'name', c.name, { one: 1, ph: '入力' }), field('ふりがな', 'kana', c.kana, { one: 1, hint: '五十音順に並べるため' }), field('敬称', 'honor', c.honor, { opts: HONOR }))}${contact(c)}${CANCEL}<button class="btn main" data-x="ok">決定</button>`, {
    swap: () => { const p = c.name === c.org; c.name = p ? c.person : c.org; c.kana = p ? c.personKana : c.orgKana; c.honor = p ? '様' : '御中'; open(); return false; },
    ok: () => { if (!c.name.trim()) { toast('名前を入れてください'); return false; } c.on = true; ret(); return false; }, cancel: () => { if (JSON.stringify(c) === start) { ret(); return false; } askDrop(() => { }, open); dlg.onclick = drop; return false; } }, '');
    bind(dlg, () => c); dlg.leave = () => { if (c.name.trim()) ret(); else toast('名前を入れてください'); return false; }; };
  const drop = e => { const x = e.target.closest('[data-x]')?.dataset.x; if (x === 'y') { Object.assign(c, JSON.parse(start)); ret(); } else if (x) open(); };
  open();
}
// 登録と修正。書類の宛先を選ぶ画面からも使う。done は保存か削除のあと、back は変えずに閉じるとき
function bookForm(kind, old, done, back, removed) {
  const cust = kind === 'customers', word = cust ? '得意先' : '商品';
  const o = { ...(old || (cust ? { id: S.uid(), name: '', kana: '', honor: '御中', zip: '', address: '', tel: '', fax: '', email: '' } : { id: S.uid(), name: '', unit: 'kg', price: '', tax: S.FOOD_BASE })) }; if (cust) { o.kana ??= ''; o.term ??= S.TERM; } else o.auto = foodAuto(o); const start = JSON.stringify(o);
  const ok = () => { if (!o.name.trim()) { toast('名前を入れてください'); return false; } if (!cust && Number.isNaN(S.num(o.price))) { toast('単価を数字で入れてください'); return false; } if (!cust && S.db.products.some(p => p.id !== o.id && P.nameKey(p.name) === P.nameKey(o.name)) && P.nameKey(old?.name) !== P.nameKey(o.name)) { toast('同じ名前の商品がもうあります。店によって単価が違うときは、その商品を開いて直せます'); return false; } if (cust && !old && S.db.customers.some(c => P.nameKey(c.name) === P.nameKey(o.name))) { toast('同じ名前の得意先がもうあります'); return false; } old ? Object.assign(old, o) : S.db[kind].push(o); save(); done(o); return false; };
  const rm = () => { askRemove(kind, old, back => { done(null); removed?.(back); }, open); return false; };
  // 入力の途中で閉じようとしたら、黙って捨てずに聞く
  const leave = () => { if (JSON.stringify(o) === start) { back(); return false; }
    modal(`<h2>入力の途中です</h2><button class="btn main" data-x="y">${old ? '保存する' : '登録する'}</button><button class="btn danger" data-x="n">${old ? '変更を破棄' : '破棄する'}</button>`, { y: () => { if (!o.name.trim() || (!cust && Number.isNaN(S.num(o.price)))) open(); return ok(); }, n: () => { back(); return false; } }, '入力に戻る'); dlg.leave = () => { open(); return false; }; return false; };
  const open = () => {
    modal(`<h2>${old ? word : `新しい${word}`}</h2>${form(field(cust ? '名前' : '商品名', 'name', o.name, { one: 1, ph: '入力' }), cust ? '' : field('いつもの単価（税抜）', 'price', o.price, { mode: 'decimal', ph: '0', calc: 1 }))}
      ${fold(cust ? '支払期日・住所・電話など' : `単位（${o.unit}）・消費税`, cust ? form(field('支払期日', 'term', o.term, { opts: S.TERMS }), field('敬称', 'honor', o.honor, { opts: HONOR }), field('ふりがな', 'kana', o.kana, { one: 1, hint: '五十音順に並べるため' })) + contact(o) : form(unitField(o.unit), taxField(o, '食品（自動）')) + (old && !guard && S.db.products.length > 1 ? '<button class="btn" data-x="merge">ほかの商品と1件にまとめる</button>' : ''))}
      ${CANCEL}<button class="btn main" data-x="ok">${old ? '保存する' : '登録する'}</button>${old ? `<button class="btn danger" data-x="rm">この${word}を消す</button>` : ''}`, { ok, rm, merge: () => { if (JSON.stringify(o) !== start) { toast('先に変更を保存してください'); return false; } book2.mergeWith(old, () => { }, open); return false; }, cancel: leave }, '');
    bind(dlg, () => o, () => { if (!cust && o.auto) o.tax = S.FOOD_BASE; }); dlg.onchange = e => otherInput(e, o); dlg.leave = leave;
  };
  open();
}

// ---- 設定 ----
function backupSheet(done) {
  modal(`<h2>バックアップを保存</h2>${B.guide}<button class="btn main" data-x="ok">保存先を選ぶ</button>`, { ok: async () => { try { if (!await B.backup()) return false; } catch (e) { console.warn(e); toast('保存できませんでした。もう一度押してください'); return false; } dlg.close(); done(); toast('バックアップを保存しました'); return false; } }, 'やめる');
}
function settings() {
  const me = S.db.me; head('設定');
  main.innerHTML = `<h2>自分の情報</h2>${form(field('屋号', 'name', me.name, { one: 1, hint: 'なければ氏名' }), field('氏名', 'person', me.person, { one: 1, hint: '屋号と並べて載せるとき' }))}${contact(me)}
    <h2>請求書に載せる内容</h2>${form(field('登録番号', 'regNo', me.regNo, { ph: 'T1234567890123' }), field('振込先', 'bank', me.bank, { area: 3, ph: '〇〇銀行 〇〇支店\n普通 1234567\nカブシキガイシャ〇〇' }), field('1円未満の端数', 'round', me.round, { opts: [['floor', '切り捨て'], ['round', '四捨五入'], ['ceil', '切り上げ']] }))}<p class="sub foot" id="reg"></p>
    <h2>印</h2><div id="stamp"></div>
    <h2>食品の消費税</h2><div id="rule"></div>
    <h2>バックアップ</h2><div class="card"><p>書類のデータは、この端末の中だけにあります。機種変更や故障に備えて、ときどき保存してください。</p><p class="sub">前回の保存：${S.db.lastBackup ? jpDate(S.db.lastBackup) : 'まだありません'}</p><button class="btn main" data-a="bk">バックアップを保存</button><label class="btn">バックアップから戻す<input type="file" id="rs" accept=".json,application/json" hidden></label></div>
    <h2>アプリの版</h2><div class="card"><p>いまの版：${VERSION}（${jpDate(RELEASED)}）</p><p class="sub" id="ver">${newer() ? '新しい版があります。' : ''}</p><button class="btn" id="chk">${newer() ? '更新する' : '更新を確認する'}</button></div>`;
  $('#chk').onclick = checkUpdate; let stampTimer; const drawStamp = stampSettings($('#stamp'), { form, field, esc, toast, save, modal, CANCEL, dlg });
  const rule = () => { const r = S.taxRule(), own = !!S.db.taxRule, n = S.db.docs.filter(d => S.isOpen(d) && S.taxIssues(d).length).length;
    $('#rule').innerHTML = `${form(field('期間中の税率', 'rate', r.rate, { opts: [...Array(9).keys()].map(x => [x, x + '%']) }), field('始まる日', 'from', r.from, { type: 'date' }), field('終わる日', 'to', r.to, { type: 'date' })).replaceAll('data-k=', 'data-r=')}<p class="sub foot" id="rulemsg">${jpSpan(r)}に納品する食品は${r.rate}%、その前後は${S.FOOD_BASE}%で計算します。${own ? '期間を手で変えています。' : '制度が変わったときは、アプリの更新でも直ります。'}作った書類の税率は変わりません。</p>${own ? `<button class="btn" id="rule0">元の期間に戻す</button>` : ''}${n ? `<div class="note warn"><b>送る前の書類${n}件で、税率がこの期間と合いません</b><a class="btn" href="#/">書類を確かめる</a></div>` : ''}`; };
  rule();
  $('#rule').onclick = e => { if (e.target.id === 'rule0') { S.setTaxRule(null); save(); rule(); toast('元に戻しました'); } };
  $('#rule').onchange = () => { const v = k => $(`[data-r=${k}]`).value, r = { from: v('from'), to: v('to'), rate: +v('rate') };
    if (!r.from || !r.to || r.from > r.to) { $('#rulemsg').textContent = '始まる日と終わる日を確かめてください。正しい期間になるまで、前の設定のまま計算します。'; return; }
    S.setTaxRule(r); save(); const at = document.activeElement?.dataset?.r; if (at && at !== 'rate') document.activeElement.onblur = rule; else rule(); };
  const reg = () => { const v = me.regNo.trim(); $('#reg').textContent = v && !/^T\d{13}$/.test(v.normalize('NFKC')) ? '登録番号は「T」と数字13桁です。ご確認ください。' : '登録番号は、インボイスの登録をしている場合だけ入れてください。'; }; reg();
  bind(main, () => me, k => { if (k === 'name') { clearTimeout(stampTimer); stampTimer = setTimeout(() => $('#stamp') && !dlg.open && drawStamp(), 600); } if (k === 'regNo') { me.regNo = me.regNo.normalize('NFKC').trim(); reg(); } save(); });
  main.onclick = e => { if (e.target.closest('[data-a=bk]')) backupSheet(settings); };
  $('#rs').onchange = async e => { const f = e.target.files[0]; if (!f) return; e.target.value = '';
    try { const x = S.normalize(JSON.parse(await f.text())); ask(`いまのデータを、バックアップ（書類${x.docs.length}件）に置き換えますか？`, '置き換える', () => { toast(S.replaceAll(x) ? '戻しました' : '保存できませんでした'); settings(); }); }
    catch { toast('このファイルは読み込めませんでした'); } };
}

// ---- 画面の切り替え ----
const TABS = [['#/', '伝票', 'truck'], ['#/docs', '請求書<br>見積書', 'doc'], ['#/money', 'お金', 'yen'], ['#/more', 'その他', 'more']];
const led = ledger({ $, main, esc, nb, ic, field, form, fold, bind, modal, ask, toast, save, go, swap, head, hero, route, CANCEL, badge });
const book2 = pricebook({ $, main, esc, nb, ic, field, form, bind, modal, ask, toast, save, head, go, swap, bookForm, CANCEL, undoBar, indexBar, wireIndex, pickAll });
// 書類の入力中に、戻るボタンや画面の端からのスワイプで離れようとしたら、いったん元の画面に戻して確かめる
let guard = null;
function route() {
  if (guard && location.hash !== guard.hash) { const to = location.hash || '#/'; history.pushState(null, '', guard.hash);
    if (calc.open) return calc.close(); if (dlg.open) return void dismiss(); return guard.leave(to); }
  guard = null;
  const h = location.hash || '#/', [, p, id, id2] = h.split('/'); rowPrice = null; dlg.onclose = null; if (calc.open) calc.close(); if (dlg.open) dlg.close(); picked = null; document.body.classList.remove('selecting'); if (performance.now() - shownAt > 400) hideNotes(); main.className = ''; document.body.classList.remove('editing'); main.oninput = main.onclick = main.onchange = null; $('#print').replaceChildren();
  const sub = ['customers', 'products', 'settings'].includes(p), of = p === 'edit' || p === 'view' ? S.db.docs.find(d => d.id === id) : null; parent = sub ? '#/more' : '';
  const cur = sub || p === 'more' ? '#/more' : p === 'money' || p === 'acct' ? '#/money' : p === 'docs' || p === 'bill' || (of && of.kind !== 'slip') ? '#/docs' : '#/';
  $('#tabs').innerHTML = TABS.map(([u, t, i]) => `<a href="${u}"${u === cur ? ' aria-current="page"' : ''}>${ic(i)}<span>${t}</span></a>`).join('');
  p === 'edit' ? edit(id) : p === 'view' ? view(id) : p === 'customers' || p === 'products' ? book(p, decodeURIComponent(id || ''), id2) : p === 'settings' ? settings() : p === 'bill' ? led.bill(decodeURIComponent(id || '')) : p === 'acct' ? led.account(decodeURIComponent(id || '')) : p === 'money' ? led.money() : p === 'more' ? led.more() : home(p !== 'docs');
  scrollTo(0, 0); requestAnimationFrame(liftNotes);
}
$('#top').onclick = e => { const b = e.target.closest('[data-back]'); if (b) guard ? guard.leave(b.dataset.back) : go(b.dataset.back); };
addEventListener('hashchange', route);
addEventListener('storage', () => { S.reload(); if (!location.hash.startsWith('#/edit')) route(); });
navigator.storage?.persist?.().catch(() => { });
// 入力中にアプリが閉じていたら、続きから開く
if (S.edited() && (location.hash || '#/') === '#/') { history.replaceState(null, '', '#/edit/' + S.db.editing.id); route(); toast('入力の続きから開きました'); } else route();
// 印の形を先に作っておき、電波のない所でも書類に載せられるようにする
if (T.config().use) T.ensure().catch(() => { });
// ---- アプリの更新 ---- 新しい版は裏で取り込んでおき、「更新する」を押したときだけ切り替える
function newer() { return stale || !!(reg?.waiting && navigator.serviceWorker.controller); }
function showUpdate() { const u = $('#upd'); if (newer() && !u.innerHTML) { u.innerHTML = '<b>新しい版があります</b><button class="btn main">更新する</button>'; u.firstElementChild.nextSibling.onclick = applyUpdate; }
  if ($('#chk') && newer()) { $('#ver').textContent = '新しい版があります。'; $('#chk').textContent = '更新する'; } }
// 入力した内容は打つたびに保存しているので、読み込み直しても残る
function applyUpdate() { if (!S.save()) return toast('保存できませんでした。端末の空き容量を確認してください'); asked = true; if (reg?.waiting) reg.waiting.postMessage('update'); else location.reload(); }
async function checkUpdate() { if (newer()) return applyUpdate(); const b = $('#chk'), say = t => { if ($('#ver')) $('#ver').textContent = t; };
  if (!reg) return say('このブラウザでは確認できません。開き直すと新しい版になります。');
  b.disabled = true; say('確認しています…'); try { await reg.update(); const w = reg.installing; if (w) { say('新しい版を準備しています…'); await new Promise(r => { const f = () => w.state !== 'installing' && r(); w.addEventListener('statechange', f); f(); }); if (w.state === 'redundant') throw 0; }
    if (newer()) showUpdate(); else say('いまの版が最新です。'); } catch { say('確認できませんでした。電波のよい所で、少し待ってからもう一度押してください。'); } b.disabled = false; }
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker, had = !!sw.controller;
  // 別の画面で更新されたときは、勝手に読み込み直さずに知らせる
  sw.addEventListener('controllerchange', () => { if (asked) location.reload(); else if (had) { stale = true; showUpdate(); } });
  sw.register('sw.js', { updateViaCache: 'none' }).then(r => { reg = r; showUpdate(); const watch = w => w?.addEventListener('statechange', showUpdate); watch(r.installing); r.addEventListener('updatefound', () => watch(r.installing)); }).catch(() => { });
  // 開いたままでも、戻ってきたときに確かめる
  const back = () => { if (document.visibilityState === 'visible' && reg && Date.now() - checked > 60000) { checked = Date.now(); reg.update().catch(() => { }); } };
  document.addEventListener('visibilitychange', back); addEventListener('pageshow', back);
}
