import * as S from './store.js';
import { telHyphen, zipHyphen } from './tel.js';
import { loadFonts, layout, toSVG, toPDF, missing } from './paper.js';
const $ = s => document.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const { KIND, yen, jpDate } = S;
const I = { doc: '<path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4"/>', people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.700 3.500 5.500"/>', box: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>', fax: '<path d="M7 9V3h10v6M4 9h16v10H4zM8 13h4M8 16h4M16 13v3"/>', print: '<path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z"/>', save: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', plus: '<path d="M12 5v14M5 12h14"/>', next: '<path d="M9 5l7 7-7 7"/>', back: '<path d="M15 5l-7 7 7 7"/>', edit: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>', copy: '<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>', swap: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>', search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l5 5"/>' };
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const STATUS = { quote: { draft: '作成中', sent: '送付済み', done: '成約' }, invoice: { draft: '作成中', sent: '送付済み', done: '入金済み' } };

let timer;
function toast(t) { $('#toast').textContent = t; $('#toast').classList.add('on'); clearTimeout(timer); timer = setTimeout(() => $('#toast').classList.remove('on'), 2600); }
function save() { if (!S.save()) toast('保存できませんでした。端末の空き容量を確認してください'); }
const go = h => { if (location.hash === h) route(); else location.hash = h; };

// 1行に入る文字数で並べ方を変える。iPhoneの文字サイズ、Safariの拡大、画面の幅のどれが変わっても効く
const probe = document.createElement('i'); probe.style.cssText = 'position:absolute;visibility:hidden;width:1em;height:1em'; document.body.append(probe);
function fitLayout() { const n = document.documentElement.clientWidth / (probe.getBoundingClientRect().width || 17); document.body.classList.toggle('lg', n < 19.5); document.body.classList.toggle('xl', n < 13); document.querySelectorAll('textarea').forEach(grow); }
const grow = t => { t.style.height = 'auto'; if (t.scrollHeight) t.style.height = t.scrollHeight + 'px'; };
new ResizeObserver(fitLayout).observe(probe); addEventListener('resize', fitLayout); fitLayout();

// ---- 部品 ----
const field = (label, key, val, o = {}) => { const ph = o.ph || o.hint || ''; return `<label${o.area ? ' class="tall"' : ''}><span>${label}${o.hint ? `<small class="hint">${esc(o.hint)}</small>` : ''}</span>${
  o.opts ? `<select data-k="${key}">${o.opts.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`
  : o.area ? `<textarea data-k="${key}" rows="${o.area}"${o.hint ? ' data-hint' : ''} placeholder="${esc(ph)}">${esc(val)}</textarea>`
  : o.one ? `<textarea class="one" data-k="${key}" rows="1" enterkeyhint="done"${o.mode ? ` inputmode="${o.mode}" autocapitalize="off" spellcheck="false"` : ''}${o.hint ? ' data-hint' : ''} placeholder="${esc(ph)}">${esc(val)}</textarea>`
  : `<input data-k="${key}" value="${esc(val)}" type="${o.type || 'text'}"${o.mode ? ` inputmode="${o.mode}"` : ''}${o.list ? ` list="${o.list}"` : ''} autocomplete="off"${o.hint ? ' data-hint' : ''}${o.hy ? ' data-hy' : ''} placeholder="${esc(ph)}">${o.hy ? '<button type="button" class="hy" tabindex="-1" aria-label="ハイフンを入れる">-</button>' : ''}`}</label>`; };
const form = (...x) => `<div class="form">${x.join('')}</div>`;
const contact = (o, p = '') => form(field('郵便番号', p + 'zip', zipHyphen(o.zip), { mode: 'numeric', hy: 1 }), field('住所', p + 'address', o.address, { area: 2 }), field('電話', p + 'tel', telHyphen(o.tel), { type: 'tel', hy: 1 }), field('FAX', p + 'fax', telHyphen(o.fax), { type: 'tel', hy: 1 }), field('メール', p + 'email', o.email, { one: 1, mode: 'email' }));
const HONOR = [['御中', '御中（会社・お店）'], ['様', '様（個人）']];
// 「食品（自動）」は納品日で税率が決まる。ほかを選んだ行は、手で変えるまでそのまま
const taxField = (o, auto) => field('消費税', 'tax', o.auto ? 'auto' : o.tax, { opts: [['auto', auto], ...[...new Set([1, S.taxRule().rate, 8, 10, o.tax])].sort((a, b) => a - b).map(r => [r, `${r}%${r === 10 ? '（器具・送料）' : '（食品）'}`])] });
const autoLabel = l => `食品 ${l.auto ? l.tax + '%' : ''}（自動）`;
const jpSpan = r => `${jpDate(r.from)}〜${jpDate(r.to)}`;
// 税率が期間と合わない行を知らせる。直すかどうかは本人が決める
function taxNote(d) {
  if (d.status !== 'draft') return '';
  const is = S.taxIssues(d), ch = S.taxChange(d), by = d.kind === 'invoice' ? '納品日' : d.deliver ? '納品予定日' : '発行日';
  return (is.length ? `<div class="note warn"><b>税率を確かめてください</b><ul>${is.map(({ l, want }) => `<li>「${esc(l.name || '品名なし')}」は${l.tax}%ですが、${by}（${jpDate(S.taxDate(d, l))}）の食品の税率は${want}%です</li>`).join('')}</ul><button class="btn" data-tax="fix">${by}の税率に直す</button><button class="btn ghost" data-tax="keep">このままでよい</button></div>` : '')
    + (ch ? `<div class="note warn"><b>納品はいつごろですか？</b><p>食品の税率は、${jpDate(ch)}の納品から${S.foodRate(ch)}%に変わります。いまは発行日の税率で計算しています。${jpDate(ch)}以降に納品するなら、納品予定日を入れてください。</p><label class="btn pick">納品予定日を入れる<input type="date" data-deliver aria-label="納品予定日"></label></div>` : '');
}
function taxAct(b, d) { for (const { l, want } of S.taxIssues(d)) { if (b.dataset.tax === 'fix') l.tax = want; else l.taxOk = `${l.tax}-${want}`; } d.updated = Date.now(); save(); }
const setDeliver = (d, v) => { d.deliver = v; d.lines.forEach(l => S.autoTax(d, l)); d.updated = Date.now(); save(); };
// 数量はよく使う数から選ぶ。一覧にない数は、入っている値をそのまま選択肢に足して見せる
const OTHER = 'other', QTY = ['0.5', '1', '1.5', '2', '2.5', ...Array.from({ length: 18 }, (_, i) => String(i + 3)), '25', '30', '40', '50', '60', '80', '100'];
const qtyField = v => { v = String(v ?? ''); const xs = QTY.includes(v) ? QTY : [...QTY, v].sort((a, b) => (S.num(a) || 0) - (S.num(b) || 0));
  return field('数量', 'qty', v, { opts: [[OTHER, 'ほかの数を入れる'], ...xs.map(x => [x, x || '（未入力）'])] }); };
const units = '<datalist id="units">' + ['kg', 'g', '袋', '個', '箱', '本', '式'].map(u => `<option value="${u}">`).join('') + '</datalist>';
// 数字がそろったらハイフンを入れる。すでにハイフンがあるときと、消している途中は触らない
const HY = { zip: zipHyphen, tel: telHyphen, fax: telHyphen };
function hyphen(t) { const v = HY[t.dataset.k.split('.').pop()](t.value); if (v !== t.value) { const end = t.selectionStart === t.value.length; t.value = v; if (end && document.activeElement === t) t.setSelectionRange(v.length, v.length); } }
// iPhoneの数字用キーボードには「-」がないので、入力中だけ欄の右に「-」ボタンを出す
document.addEventListener('pointerdown', e => { if (e.target.closest?.('.hy')) e.preventDefault(); });
document.addEventListener('mousedown', e => { if (e.target.closest?.('.hy')) e.preventDefault(); });
document.addEventListener('click', e => { const b = e.target.closest?.('.hy'); if (!b) return; e.preventDefault(); const t = b.previousElementSibling; t.focus(); t.setRangeText('-', t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' })); });
document.addEventListener('compositionend', e => { if (e.target.matches?.('[data-hy]')) { hyphen(e.target); e.target.dispatchEvent(new Event('input', { bubbles: true })); } });
function bind(root, get, after) {
  root.querySelectorAll('textarea').forEach(grow);
  root.oninput = e => { const k = e.target.dataset?.k; if (!k) return; const t = e.target; if (t.value === OTHER && t.tagName === 'SELECT') return; if ('hy' in t.dataset && !e.isComposing && !e.inputType?.startsWith('delete')) hyphen(t); if (t.className === 'one' && t.value.includes('\n')) t.value = t.value.replace(/\n/g, ''); if (t.matches('textarea')) grow(t); const path = k.split('.'), last = path.pop(); const o = path.reduce((a, b) => a[b], get());
    if (last === 'tax') { o.auto = t.value === 'auto'; if (!o.auto) o.tax = +t.value; } else o[last] = t.value; after?.(k); };
}
// 番号や日付が行の途中で切れないようにする
const nb = t => `<span class="nw">${esc(t)}</span>`;
function head(title, back) { $('#top').innerHTML = (back ? `<button data-back="${back}" aria-label="戻る">${ic('back')}</button>` : '') + `<h1>${title.split(' ').map(nb).join(' ')}</h1>`; document.title = title; }
function modal(html, on = {}, end = '閉じる') {
  dlg.innerHTML = '<div class="grab"></div>' + html + (end ? `<button class="btn ghost" data-x="close">${end}</button>` : ''); dlg.onclose = null; dlg.oninput = dlg.onchange = null; dlg.leave = null; dlg.style.transform = '';
  // 主なボタンは下に固定し、入力項目だけが後ろで動くようにする。消すボタンなどは固定しない
  const mainBtn = [...dlg.querySelectorAll('.btn.main')].pop(); if (mainBtn) { const k = document.createElement('div'); k.className = 'dock'; mainBtn.replaceWith(k); k.append(mainBtn); }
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
const hero = (t, n) => `<section class="hero"><span>${t}</span><strong style="--n:${yen(n).length}">${yen(n)}</strong></section>`;
const ask = (t, yes, fn) => modal(`<h2>${esc(t)}</h2><button class="btn danger" data-x="yes">${esc(yes)}</button>`, { yes: () => { fn(); } });
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('コピーしました'); } catch { toast('コピーできませんでした。長押しで選んでください'); } }

// ---- 書類の一覧 ----
let filter = 'all', query = '';
function home() {
  const n = S.db.docs.length;
  S.db.docs = S.db.docs.filter(d => !(d.status === 'draft' && !d.customer.name.trim() && !S.filled(d).length && !d.note.trim()));
  if (n !== S.db.docs.length) save();
  head('請求書・見積書');
  const stale = S.db.docs.length && (Date.now() - (Date.parse(S.db.lastBackup) || Math.min(...S.db.docs.map(d => d.updated)))) > 30 * 864e5;
  const odd = S.db.docs.filter(d => d.status === 'draft' && S.taxIssues(d).length);
  const unpaid = S.db.docs.filter(d => d.kind === 'invoice' && d.status === 'sent');
  main.innerHTML = `${isIOS && !standalone ? `<div class="note warn"><b>最初にホーム画面へ追加してください</b><ol><li>Safariの「…」を押し、「共有」を選ぶ（「…」がなければ、四角から上向き矢印のボタンを押す）</li><li>「ホーム画面に追加」を選ぶ（見当たらなければ、上に動かして「その他」を押す）</li><li>ホーム画面の「請求書」から開き直す</li></ol><p class="sub">このまま入力した内容は、ホーム画面のアプリには引き継がれません。</p></div>` : ''}
  ${!S.db.me.name.trim() ? `<div class="note"><p><b>はじめに、自分の情報を入れてください。</b><br>屋号・住所・振込先が、書類に自動で入ります。</p><a class="btn main" href="#/settings">自分の情報を入れる</a></div>` : ''}
  ${unpaid.length ? hero(`入金待ち　${unpaid.length}件`, unpaid.reduce((a, d) => a + S.totals(d, S.db.me.round).total, 0)) : ''}
  <div class="two make"><button class="new" data-new="invoice">${ic('plus')}請求書を作る</button><button class="new alt" data-new="quote">${ic('plus')}見積書を作る</button></div>
  ${stale ? '<div class="note"><p>控え（バックアップ）を30日以上とっていません。</p><a class="btn" href="#/settings">設定でバックアップする</a></div>' : ''}
  ${odd.length ? `<div class="note warn"><b>税率を確かめてほしい書類があります</b><ul>${odd.map(d => `<li><a href="#/edit/${d.id}">${esc(d.customer.name || '宛先未入力')}（${KIND[d.kind]} ${esc(d.no)}）</a></li>`).join('')}</ul></div>` : ''}
  ${S.db.docs.length ? `<h2>作った書類</h2><div class="seg">${[['all', 'すべて'], ['quote', '見積書'], ['invoice', '請求書']].map(([k, t]) => `<button data-f="${k}" aria-pressed="${filter === k}">${t}</button>`).join('')}</div>
  <label class="find">${ic('search')}<input id="q" type="search" aria-label="宛先・番号・金額でさがす" placeholder="${document.body.classList.contains('lg') ? 'さがす' : '宛先・番号・金額でさがす'}" value="${esc(query)}"></label><ul class="list" id="docs"></ul>` : '<p class="sub">作った書類は、ここに並びます。</p>'}`;
  const draw = () => {
    const el = $('#docs'); if (!el) return; const q = query.normalize('NFKC').toLowerCase().replace(/[,\s]/g, '');
    const ds = S.db.docs.filter(d => (filter === 'all' || d.kind === filter) && (!q || `${d.customer.name}|${d.no}|${d.date}|${jpDate(d.date)}|${S.totals(d, S.db.me.round).total}`.normalize('NFKC').toLowerCase().replace(/\s/g, '').includes(q)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated);
    el.innerHTML = ds.map(d => `<li><a class="row doc" href="#/view/${d.id}"><span class="ava ${d.kind}">${ic('doc')}</span><span class="g"><b>${esc(d.customer.name || '（宛先未入力）')}</b><span class="sub">${KIND[d.kind]}・${nb(jpDate(d.date).replace(/^\d+年/, ''))}</span></span><span class="e"><span class="amt">${yen(S.totals(d, S.db.me.round).total)}</span><span class="tag ${d.status}">${STATUS[d.kind][d.status]}</span></span></a></li>`).join('') || '<li class="row sub">見つかりませんでした</li>';
  };
  draw();
  main.oninput = e => { if (e.target.id === 'q') { query = e.target.value; draw(); } };
  main.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.new) { const d = S.newDoc(b.dataset.new); S.db.docs.push(d); save(); go('#/edit/' + d.id); }
    if (b.dataset.f) { filter = b.dataset.f; home(); } };
}

// ---- 書類の作成 ----
function edit(id) {
  const d = S.db.docs.find(x => x.id === id); if (!d) return go('#/');
  const inv = d.kind === 'invoice', r = S.db.me.round; head(KIND[d.kind], '#/'); document.body.classList.add('editing');
  const touch = () => { d.updated = Date.now(); save(); };
  const dueMsg = () => d.due && d.date && d.due < d.date ? `${inv ? 'お支払期限' : '有効期限'}が発行日より前になっています。` : '';
  const draw = () => {
    const t = S.totals(d, r), c = d.customer, info = [c.address, c.tel && 'TEL ' + telHyphen(c.tel), c.fax && 'FAX ' + telHyphen(c.fax), c.email].filter(Boolean).map(x => `<span class="${/^(TEL|FAX)/.test(x) ? 'nb' : 'it'}">${esc(x)}</span>`).join(' ');
    main.innerHTML = `<div id="errs"></div><h2>宛先</h2><ul class="list"><li><button class="row go" data-a="cust"><span class="g"><b${c.name ? '' : ' class="ph"'}>${esc(c.name ? c.name + ' ' + c.honor : '宛先を入れる')}</b>${info ? `<span class="sub">${info}</span>` : ''}</span>${ic('next')}</button></li></ul>
      <h2>商品</h2><ul class="list">${d.lines.map((l, i) => `<li><button class="row go wrap" data-a="line" data-i="${i}"><span class="g"><b>${esc(l.name || '（品名なし）')}</b><span class="sub">${[inv && l.date && jpDate(l.date).replace(/^\d+年/, ''), `${esc(l.qty)}${esc(l.unit)} × ${(S.num(l.price) || 0).toLocaleString('ja-JP')}円`, `税${l.tax}%`].filter(Boolean).map(x => `<span class="nb">${x}</span>`).join('')}</span></span><span class="amt">${yen(S.lineAmount(l, r))}</span></button></li>`).join('')}
      <li><button class="row add" data-a="add">${ic('plus')}商品を足す</button></li>${d.lines.length ? `<li><button class="row add" data-a="disc">${ic('plus')}値引きを足す</button></li>` : ''}</ul>
      ${d.lines.length ? `<div class="card">${t.rates.map(x => `<p class="sum"><span>${x.rate}%対象</span><span>${yen(x.base)}</span></p><p class="sum"><span>消費税（${x.rate}%）</span><span>${yen(x.tax)}</span></p>`).join('')}</div>` : ''}
      ${taxNote(d)}
      <h2>日付と番号</h2>${form(field('発行日', 'date', d.date, { type: 'date' }), field(inv ? 'お支払期限' : '有効期限', 'due', d.due, { type: 'date' }), inv ? '' : field('納品予定日', 'deliver', d.deliver || '', { type: 'date' }), field(inv ? '請求番号' : '見積番号', 'no', d.no))}<p class="foot red" id="duemsg" role="status">${dueMsg()}</p>${inv ? '' : '<p class="sub foot">納品予定日は、食品の税率を決めるために使います。書類には載りません。</p>'}
      <h2>備考</h2>${form(field('書類に載せる備考', 'note', d.note, { area: 3, hint: 'なくても大丈夫です' }))}
      <div id="bar" class="glass"><div class="tot"><span class="sub">合計（税込）</span><strong>${yen(t.total)}</strong></div><button class="btn main" data-a="done">できあがりを見る</button></div>`;
  };
  // 見積書の日付を変えたら、「自動」の行の税率を決め直す。入力欄を作り直さないよう、離れてから描く
  let base = d.date;
  draw(); bind(main, () => d, k => { if (k === 'date' && d.date) { if (base && d.due === S.dueOf(d.kind, base)) { d.due = S.dueOf(d.kind, d.date); $('[data-k=due]').value = d.due; } base = d.date; } if (k === 'date' || k === 'due') $('#duemsg').textContent = dueMsg(); if (!inv && (k === 'date' || k === 'deliver')) d.lines.forEach(l => S.autoTax(d, l)); touch(); });
  main.onchange = e => { if (e.target.matches('[data-deliver]')) { setDeliver(d, e.target.value); draw(); } else if (['date', 'deliver'].includes(e.target.dataset.k)) e.target.onblur = () => setTimeout(() => { if (location.hash.endsWith(id) && !dlg.open && !document.activeElement?.dataset?.k) draw(); }); };
  const custForm = () => { const c = d.customer; modal(`<h2>宛先</h2>${form(field('名前', 'name', c.name, { one: 1, ph: '株式会社〇〇' }), field('敬称', 'honor', c.honor, { opts: HONOR }))}${contact(c)}<button class="btn main" data-x="ok">決定</button>`, { ok: () => { } }, '');
    bind(dlg, () => d.customer, touch); dlg.onclose = draw; };
  const lineForm = l => {
    modal(`${units}<h2>${l.discount ? '値引き' : '商品'}</h2>${!l.discount && !l.name && S.db.products.length ? `<div class="chips">${S.db.products.map(p => `<button class="chip" data-x="p" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>` : ''}
      ${form(field(l.discount ? '内容' : '品名', 'name', l.name, { one: 1, ph: '入力' }), qtyField(l.qty), field('単位', 'unit', l.unit, { list: 'units' }), field(l.discount ? '値引き額（税抜）' : '単価（税抜）', 'price', l.price, { mode: 'decimal', ph: '0' }), taxField(l, autoLabel(l)), inv ? field('納品日', 'date', l.date, { type: 'date' }) : '')}
      <p class="sum t"><span>金額</span><span id="la">${yen(S.lineAmount(l, r))}</span></p><button class="btn main" data-x="ok">決定</button><button class="btn danger" data-x="rm">この行を消す</button>`, {
      ok: () => { },
      rm: () => { const rm = () => { d.lines = d.lines.filter(x => x !== l); touch(); draw(); }; if (!l.name.trim() && !String(l.price).trim()) { rm(); return; }
        ask(`「${l.name || '品名なし'}」の行を消しますか？`, '消す', rm); dlg.onclose = draw; return false; },
      p: b => { const { id, ...p } = S.db.products.find(p => p.id === b.dataset.id); Object.assign(l, p, { auto: S.isReduced(p.tax) && p.auto !== false }); S.autoTax(d, l); touch(); lineForm(l); return false; } }, '');
    bind(dlg, () => l, k => { if (k === 'tax' || k === 'date') { S.autoTax(d, l); dlg.querySelector('[data-k=tax] option').textContent = autoLabel(l); } touch(); $('#la').textContent = yen(S.lineAmount(l, r)); });
    // 「ほかの数を入れる」を選んだら、その場で入力欄に変える。打つまでは元の数のまま
    dlg.onchange = e => { const s = e.target; if (s.dataset.k !== 'qty' || s.value !== OTHER) return;
      const i = document.createElement('input'); i.dataset.k = 'qty'; i.inputMode = 'decimal'; i.autocomplete = 'off'; i.value = l.qty; s.replaceWith(i); i.focus(); i.select(); };
    dlg.onclose = () => { d.lines = S.filled(d).filter(x => !(x.discount && x.name === 'お値引き' && !String(x.price).trim())); touch(); draw(); };
  };
  const add = o => { const l = { ...S.newLine(inv ? d.lines.at(-1)?.date || d.date : ''), ...o }; S.autoTax(d, l); d.lines.push(l); lineForm(l); };
  main.onclick = e => { const x = e.target.closest('[data-tax]'); if (x) { taxAct(x, d); return draw(); } const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'add') add({});
    if (a === 'disc') add({ name: 'お値引き', unit: '式', discount: true });
    if (a === 'line') lineForm(d.lines[+b.dataset.i]);
    if (a === 'cust') { if (d.customer.name || !S.db.customers.length) return custForm();
      modal(`<h2>宛先を選ぶ</h2><ul class="list">${S.db.customers.map(c => `<li><button class="row" data-x="c" data-id="${c.id}"><b>${esc(c.name)}</b><span class="sub">${esc(c.address)}</span></button></li>`).join('')}</ul><button class="btn" data-x="new">新しい宛先を入れる</button>`,
        { c: b => { const { id, ...c } = S.db.customers.find(c => c.id === b.dataset.id); d.customer = c; touch(); draw(); }, new: () => { custForm(); return false; } }); }
    if (a === 'done') { const ps = S.problems(d);
      if (ps.length) { $('#errs').innerHTML = `<div class="note warn"><b>あと少しです</b><ul>${ps.map(p => `<li>${esc(p[1])}</li>`).join('')}</ul>${ps[0][0] === 'me' ? '<a class="btn" href="#/settings">設定を開く</a>' : ''}</div>`; scrollTo(0, 0); return; }
      remember(d); go('#/view/' + d.id); } };
}
// 初めての得意先・商品は自動で登録し、次から選べるようにする
function remember(d) {
  const known = S.db.customers.find(c => c.name.trim() === d.customer.name.trim());
  if (!known) S.db.customers.push({ id: S.uid(), ...d.customer });
  else for (const k of ['zip', 'address', 'tel', 'fax', 'email']) known[k] ||= d.customer[k];
  for (const l of S.filled(d)) if (!l.discount && !S.db.products.some(p => p.name.trim() === l.name.trim())) S.db.products.push({ id: S.uid(), name: l.name, unit: l.unit, price: l.price, tax: S.isReduced(l.tax) ? S.FOOD_BASE : l.tax, auto: S.isReduced(l.tax) });
  save();
}

// ---- できあがり・送る ----
async function view(id) {
  const d = S.db.docs.find(x => x.id === id); if (!d) return go('#/');
  if (S.problems(d).length) return go('#/edit/' + id);
  head(`${KIND[d.kind]} ${d.no}`, '#/'); main.className = 'wide';
  const act = (a, i, t) => `<button class="act" data-a="${a}" disabled>${ic(i)}<span>${t}</span></button>`, li = (a, i, t, c = '') => `<li><button class="row go ${c}" data-a="${a}">${ic(i)}<b class="g">${t}</b></button></li>`;
  main.innerHTML = `${taxNote(d)}<div class="view"><div class="side">${hero(`${esc(d.customer.name)} ${esc(d.customer.honor)}`, S.totals(d, S.db.me.round).total)}
    <div class="acts">${act('mail', 'send', '送る')}${act('fax', 'fax', 'FAX')}${act('print', 'print', '印刷')}${act('file', 'save', '保存')}</div>
    <div class="seg" role="group" aria-label="いまの状態">${Object.entries(STATUS[d.kind]).map(([k, t]) => `<button data-s="${k}" aria-pressed="${d.status === k}">${t}</button>`).join('')}</div></div>
    <div id="pages"><p class="sub">紙面を準備しています…</p></div>
    <ul class="list more">${li('edit', 'edit', '内容を直す')}${d.kind === 'quote' ? li('toinv', 'swap', 'この見積りから請求書を作る') : ''}${li('dup', 'copy', '写して新しく作る')}${li('del', 'trash', '削除する', 'red')}</ul></div>`;
  main.onchange = e => { if (e.target.matches('[data-deliver]')) { setDeliver(d, e.target.value); view(id); } };
  let file;
  const setStatus = s => { d.status = s; save(); main.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === s)); };
  const copyDoc = kind => { const n = S.newDoc(kind); const lines = S.filled(d).map(({ taxOk, ...l }) => ({ ...l, id: S.uid(), date: kind === 'invoice' ? n.date : '', auto: S.isReduced(l.tax) && l.auto !== false })); lines.forEach(l => S.autoTax(n, l));
    S.db.docs.push({ ...n, customer: { ...d.customer }, lines, note: d.kind === kind ? d.note : '' }); save(); go('#/edit/' + n.id); };
  const canShare = () => { try { return !!file && !!navigator.canShare?.({ files: [file] }); } catch { return false; } };
  const share = async extra => { try { await navigator.share({ files: [file], ...extra }); return true; } catch (e) { if (e.name !== 'AbortError') toast('送る画面を開けませんでした。もう一度押してください'); return false; } };
  const download = () => { const a = document.createElement('a'), u = URL.createObjectURL(file); a.href = u; a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); toast('PDFを保存しました'); };
  const sent = () => { if (d.status !== 'draft') return dlg.close(); modal('<h2>送り終わりましたか？</h2><button class="btn main" data-x="y">送付済みにする</button>', { y: () => setStatus('sent') }); };
  const subject = `${KIND[d.kind]}のご送付（${S.db.me.name}）`;
  const body = `${d.customer.name} ${d.customer.honor}\n\nいつもお世話になっております。${S.db.me.name}です。\n${KIND[d.kind]}（${d.no}）をお送りします。\nご確認のほど、よろしくお願いいたします。\n\n${[S.db.me.name, S.db.me.person, S.db.me.tel && 'TEL ' + telHyphen(S.db.me.tel)].filter(Boolean).join('\n')}`;
  const airprint = '<p>次の画面を下に進めて<b>「プリント」</b>を選びます。iPhoneと同じWi-Fiにある、AirPrint対応のプリンターで印刷できます。</p>';
  const printOut = async () => { if (isIOS && canShare()) await share(); else window.print(); };
  const none = t => `<p class="note">${t}が登録されていません。「内容を直す」の宛先で入れると、ここに出ます。</p>`;
  main.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tax) { taxAct(b, d); return view(id); } if (b.dataset.s) return setStatus(b.dataset.s); const a = b.dataset.a;
    if (a === 'edit') go('#/edit/' + id);
    if (a === 'dup') copyDoc(d.kind);
    if (a === 'toinv') copyDoc('invoice');
    if (a === 'del') ask(`${KIND[d.kind]} ${d.no} を削除しますか？ 元に戻せません。`, '削除する', () => { S.db.docs = S.db.docs.filter(x => x.id !== id); save(); go('#/'); });
    if (a === 'file') { if (isIOS && canShare()) modal('<h2>PDFを保存する</h2><p>次の画面で<b>「“ファイル”に保存」</b>を選んでください。</p><button class="btn main" data-x="go">次へ</button>', { go: async () => { await share(); } }); else download(); }
    if (a === 'print') { if (isIOS && canShare()) modal(`<h2>印刷する</h2>${airprint}<button class="btn main" data-x="go">次へ</button>`, { go: async () => { await printOut(); } }); else printOut(); }
    if (a === 'mail') { const to = d.customer.email.trim(), addr = to ? `<p>送り先のメールアドレス</p><p class="big">${esc(to)}</p><button class="btn" data-x="cp">アドレスをコピー</button>` : none('メールアドレス');
      if (canShare()) modal(`<h2>メールなどで送る</h2>${addr}<p>次の画面で<b>「メール」や「LINE」</b>を選ぶと、PDFが付いた状態で開きます。</p><button class="btn main" data-x="go">次へ</button>`, { cp: () => { copy(to); return false; }, go: async () => { if (await share({ title: subject, text: body })) { sent(); return false; } } });
      else modal(`<h2>メールで送る</h2>${addr}<ol><li>PDFを保存する</li><li>メールを開き、保存したPDFを添付する</li></ol><button class="btn" data-x="dl">1　PDFを保存</button><a class="btn main" href="mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}">2　メールを開く</a><button class="btn" data-x="ok">送り終わった</button>`, { cp: () => { copy(to); return false; }, dl: () => { download(); return false; }, ok: () => { setStatus('sent'); } }); }
    if (a === 'fax') { const no = telHyphen(d.customer.fax.trim());
      modal(`<h2>FAXで送る</h2>${no ? `<p class="sub">送り先のFAX番号</p><p class="big one" style="--n:${no.length}">${esc(no)}</p>` : none('FAX番号')}<ol class="steps"><li>この書類を印刷する${isIOS ? '（次の画面で「プリント」を選ぶ）' : ''}</li><li>固定電話のFAXに紙を入れる</li><li>${no ? '上の番号' : '相手の番号'}を押して送る</li></ol>
      <button class="btn main" data-x="pr">1　印刷する</button><button class="btn" data-x="ok">送り終わった</button>`, { pr: async () => { await printOut(); return false; }, ok: () => { if (d.status === 'draft') setStatus('sent'); } }); } };
  try {
    await loadFonts(); if (!location.hash.endsWith(id)) return;
    const pages = layout(d), bad = missing([d.customer.name, d.customer.address, d.note, S.db.me.name, S.db.me.person, S.db.me.address, S.db.me.bank, ...d.lines.map(l => l.name)].join(''));
    $('#pages').replaceChildren(...toSVG(pages)); $('#print').replaceChildren(...toSVG(pages));
    if (bad.length) $('#pages').insertAdjacentHTML('afterbegin', `<p class="note warn">表示できない文字があります（${esc(bad.join(' '))}）。書類では「〓」になります。</p>`);
    file = new File([await toPDF(d, pages)], S.fileName(d), { type: 'application/pdf' });
    main.querySelectorAll('.act:disabled').forEach(b => b.disabled = false);
  } catch (e) { console.error(e); const p = $('#pages'); if (p) p.innerHTML = '<p class="note warn">紙面を作れませんでした。電波のよい所で、もう一度開いてください。</p>'; }
}

// ---- 得意先・商品 ----
const foodAuto = p => S.isReduced(p.tax) && p.auto !== false;
function book(kind) {
  const cust = kind === 'customers', list = S.db[kind], word = cust ? '得意先' : '商品'; head(word);
  main.innerHTML = `<button class="btn main" data-e="">${word}を登録する</button>${list.length ? `<ul class="list">${list.map(o => `<li><button class="row" data-e="${o.id}"><b>${esc(o.name)}</b><span class="sub">${cust ? esc([telHyphen(o.tel), o.address].filter(Boolean).join('　')) : `${(S.num(o.price) || 0).toLocaleString('ja-JP')}円／${esc(o.unit)}　${foodAuto(o) ? '食品（税率は自動）' : `税${o.tax}%`}`}</span></button></li>`).join('')}</ul>` : `<p class="sub">書類を作ると、使った${word}が自動でここに入ります。</p>`}`;
  main.oninput = null;
  main.onclick = e => { const b = e.target.closest('[data-e]'); if (!b) return; const old = list.find(o => o.id === b.dataset.e);
    const o = { ...(old || (cust ? { id: S.uid(), name: '', honor: '御中', zip: '', address: '', tel: '', fax: '', email: '' } : { id: S.uid(), name: '', unit: 'kg', price: '', tax: S.FOOD_BASE })) }; if (!cust) o.auto = foodAuto(o); const start = JSON.stringify(o);
    const ok = () => { if (!o.name.trim()) { toast('名前を入れてください'); return false; } if (!cust && Number.isNaN(S.num(o.price))) { toast('単価を数字で入れてください'); return false; } old ? Object.assign(old, o) : list.push(o); save(); book(kind); };
    const open = () => {
      modal(`${units}<h2>${word}</h2>${form(field(cust ? '名前' : '品名', 'name', o.name, { one: 1, ph: '入力' }), ...(cust ? [field('敬称', 'honor', o.honor, { opts: HONOR })] : [field('単価（税抜）', 'price', o.price, { mode: 'decimal', ph: '0' }), field('単位', 'unit', o.unit, { list: 'units' }), taxField(o, '食品（自動）')]))}${cust ? contact(o) : ''}
      <button class="btn main" data-x="ok">保存する</button>${old ? '<button class="btn danger" data-x="rm">消す</button>' : ''}`, { ok,
        rm: () => { ask(`「${o.name}」を消しますか？`, '消す', () => { S.db[kind] = list.filter(x => x.id !== o.id); save(); book(kind); }); return false; } });
      bind(dlg, () => o, () => { if (!cust && o.auto) o.tax = S.FOOD_BASE; }); dlg.leave = () => { if (JSON.stringify(o) === start) return true; confirmLeave(); return false; };
    };
    // 入力の途中で閉じようとしたら、黙って捨てずに聞く
    const confirmLeave = () => { modal('<h2>入力した内容を保存しますか？</h2><button class="btn main" data-x="y">保存する</button><button class="btn danger" data-x="n">保存しない</button>', {
      y: () => { if (ok() === false) { open(); return false; } }, n: () => { } }, '入力に戻る'); dlg.leave = () => { open(); return false; }; };
    open(); };
}

// ---- 設定 ----
function settings() {
  const me = S.db.me; head('設定');
  main.innerHTML = `<h2>自分の情報</h2>${form(field('屋号', 'name', me.name, { one: 1, hint: 'なければ氏名' }), field('氏名', 'person', me.person, { one: 1, hint: '屋号と並べて載せるとき' }))}${contact(me)}
    <h2>請求書に載せる内容</h2>${form(field('登録番号', 'regNo', me.regNo, { ph: 'T1234567890123' }), field('振込先', 'bank', me.bank, { area: 3, ph: '〇〇銀行 〇〇支店\n普通 1234567\nカブシキガイシャ〇〇' }), field('1円未満の端数', 'round', me.round, { opts: [['floor', '切り捨て'], ['round', '四捨五入'], ['ceil', '切り上げ']] }))}<p class="sub foot" id="reg"></p>
    <h2>食品の消費税</h2><div id="rule"></div>
    <h2>バックアップ</h2><div class="card"><p>書類のデータは、この端末の中だけにあります。機種変更や故障に備えて、ときどき保存してください。</p><p class="sub">前回の保存：${S.db.lastBackup ? jpDate(S.db.lastBackup) : 'まだありません'}</p><button class="btn main" data-a="bk">バックアップを保存する</button><label class="btn">バックアップから戻す<input type="file" id="rs" accept=".json,application/json" hidden></label></div>`;
  const rule = () => { const r = S.taxRule(), own = !!S.db.taxRule, n = S.db.docs.filter(d => d.status === 'draft' && S.taxIssues(d).length).length;
    $('#rule').innerHTML = `${form(field('期間中の税率', 'rate', r.rate, { opts: [...Array(9).keys()].map(x => [x, x + '%']) }), field('始まる日', 'from', r.from, { type: 'date' }), field('終わる日', 'to', r.to, { type: 'date' })).replaceAll('data-k=', 'data-r=')}<p class="sub foot" id="rulemsg">${jpSpan(r)}に納品する食品は${r.rate}%、その前後は${S.FOOD_BASE}%で計算します。${own ? '期間を手で変えています。' : '制度が変わったときは、アプリの更新でも直ります。'}作った書類の税率は変わりません。</p>${own ? `<button class="btn" id="rule0">元に戻す（${jpSpan(S.FOOD_TAX)}、${S.FOOD_TAX.rate}%）</button>` : ''}${n ? `<div class="note warn"><b>作成中の書類${n}件で、税率がこの期間と合いません</b><a class="btn" href="#/">書類を確かめる</a></div>` : ''}`; };
  rule();
  $('#rule').onclick = e => { if (e.target.id === 'rule0') { S.setTaxRule(null); save(); rule(); toast('元に戻しました'); } };
  $('#rule').onchange = () => { const v = k => $(`[data-r=${k}]`).value, r = { from: v('from'), to: v('to'), rate: +v('rate') };
    if (!r.from || !r.to || r.from > r.to) { $('#rulemsg').textContent = '始まる日と終わる日を確かめてください。正しい期間になるまで、前の設定のまま計算します。'; return; }
    S.setTaxRule(r); save(); const at = document.activeElement?.dataset?.r; if (at && at !== 'rate') document.activeElement.onblur = rule; else rule(); };
  const reg = () => { const v = me.regNo.trim(); $('#reg').textContent = v && !/^T\d{13}$/.test(v.normalize('NFKC')) ? '登録番号は「T」と数字13桁です。ご確認ください。' : '登録番号は、インボイスの登録をしている場合だけ入れてください。'; }; reg();
  bind(main, () => me, k => { if (k === 'regNo') { me.regNo = me.regNo.normalize('NFKC').trim(); reg(); } save(); });
  main.onclick = async e => { if (!e.target.closest('[data-a=bk]')) return;
    const f = new File([JSON.stringify({ ...S.db, lastBackup: S.ymd() })], `請求書アプリ_バックアップ_${S.ymd()}.json`, { type: 'application/json' }); let can = false; try { can = isIOS && navigator.canShare?.({ files: [f] }); } catch { }
    if (can) { try { await navigator.share({ files: [f] }); } catch (x) { if (x.name !== 'AbortError') toast('保存できませんでした'); return; } }
    else { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
    S.db.lastBackup = S.ymd(); save(); toast('バックアップを保存しました'); settings(); };
  $('#rs').onchange = async e => { const f = e.target.files[0]; if (!f) return; e.target.value = '';
    try { const x = S.normalize(JSON.parse(await f.text())); ask(`いまのデータを、バックアップ（書類${x.docs.length}件）に置き換えますか？`, '置き換える', () => { toast(S.replaceAll(x) ? '戻しました' : '保存できませんでした'); settings(); }); }
    catch { toast('このファイルは読み込めませんでした'); } };
}

// ---- 画面の切り替え ----
const TABS = [['#/', '書類', 'doc'], ['#/customers', '得意先', 'people'], ['#/products', '商品', 'box'], ['#/settings', '設定', 'gear']];
function route() {
  const h = location.hash || '#/', [, p, id] = h.split('/'); dlg.onclose = null; if (dlg.open) dlg.close(); main.className = ''; document.body.classList.remove('editing'); main.oninput = main.onclick = main.onchange = null; $('#print').replaceChildren();
  const cur = ['customers', 'products', 'settings'].includes(p) ? '#/' + p : '#/';
  $('#tabs').innerHTML = TABS.map(([u, t, i]) => `<a href="${u}"${u === cur ? ' aria-current="page"' : ''}>${ic(i)}${t}</a>`).join('');
  p === 'edit' ? edit(id) : p === 'view' ? view(id) : p === 'customers' || p === 'products' ? book(p) : p === 'settings' ? settings() : home();
  scrollTo(0, 0);
}
$('#top').onclick = e => { const b = e.target.closest('[data-back]'); if (b) go(b.dataset.back); };
addEventListener('hashchange', route);
addEventListener('storage', () => { S.reload(); if (!location.hash.startsWith('#/edit')) route(); });
navigator.storage?.persist?.().catch(() => { });
route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
