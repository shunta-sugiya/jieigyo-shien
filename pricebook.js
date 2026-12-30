// 得意先ごとの単価の画面
import * as S from './store.js';
import * as P from './prices.js';
const { jpDate } = S, md = s => jpDate(s).replace(/^\d+年/, '');
const yenOf = v => '¥' + (S.num(v) || 0).toLocaleString('ja-JP');

export function pricebook({ $, main, esc, nb, ic, field, form, bind, modal, ask, toast, save, head, route, go, CANCEL, undoBar, indexBar, wireIndex, pickAll }) {
  const url = (k, id) => `#/prices/${k}/${encodeURIComponent(id)}`;
  function prices(k, id) { return k ? list(k, id) : index('c'); }

  // 入口。得意先からでも商品からでも開ける
  function index(k) {
    head('得意先ごとの単価', '#/more'); const cust = k === 'c', kind = cust ? 'customers' : 'products', items = S.byRecent(kind);
    main.innerHTML = `<div class="seg" role="group" aria-label="開き方">${[['c', '得意先から'], ['p', '商品から']].map(([v, t]) => `<button data-k2="${v}" aria-pressed="${v === k}">${t}</button>`).join('')}</div>${items.length ? `${indexBar('xq', kind)}<ul class="list" id="xl"></ul>` : `<p class="sub">先に${cust ? '得意先' : '商品'}を登録してください。</p><a class="btn main" href="#/${kind}">${cust ? '得意先' : '商品'}を開く</a>`}`;
    if (items.length) wireIndex('xq', '#xl', kind, items, o => { const n = P.ownCount(k, o.id); return `<li><a class="row go" href="${url(k, o.id)}"><span class="g"><b>${esc(o.name)}</b><span class="sub">${n ? `${n}件の単価を登録済み` : 'すべて標準単価'}</span></span>${ic('next')}</a></li>`; });
    main.onclick = e => { const b = e.target.closest('[data-k2]'); if (b) index(b.dataset.k2); };
  }

  // 1つの得意先の全商品、または1つの商品の全得意先
  function list(k, id) {
    const cust = k === 'c', me = S.db[cust ? 'customers' : 'products'].find(x => x.id === id); if (!me) return go('#/prices');
    const kind = cust ? 'products' : 'customers', items = cust ? S.byRecent(kind) : S.db.customers; head(me.name, '#/prices');
    const pair = o => cust ? [me, o] : [o, me];
    main.innerHTML = `<p class="sub">${cust ? 'この得意先の単価です。' : `得意先ごとの単価です。標準単価は${nb(yenOf(me.price))}です。`}押すと変えられます。</p>${cust && S.db.customers.length > 1 && items.length ? '<button class="btn" data-copy>ほかの得意先から写す</button>' : ''}
      ${items.length ? `${indexBar('xq', kind)}<ul class="list" id="xl"></ul>` : `<p class="sub">先に${cust ? '商品' : '得意先'}を登録してください。</p>`}`;
    if (items.length) wireIndex('xq', '#xl', kind, items, o => { const [c, p] = pair(o), w = P.priceAt(c.id, p), next = P.coming(c.id, p.id)[0];
      return `<li><button class="row doc plain" data-id="${o.id}"><span class="g"><b>${esc(o.name)}</b>${next ? `<span class="sub">${nb(md(next.from) + 'から')} ${nb(yenOf(next.price))}</span>` : ''}</span><span class="e"><span class="amt">${yenOf(w.price)}<small>／${esc(p.unit)}</small></span>${w.own ? '' : '<span class="tag">標準単価</span>'}</span></button></li>`; });
    main.onclick = e => {
      if (e.target.closest('[data-copy]')) return copyFrom(me);
      const b = e.target.closest('#xl [data-id]'); if (!b) return; const shown = [...document.querySelectorAll('#xl [data-id]')].map(x => x.dataset.id);
      const open = i => { const o = items.find(x => x.id === shown[i]); priceForm(...pair(o), () => { const y = scrollY, q = $('#xq').value; list(k, id); if (q) { $('#xq').value = q; $('#xq').dispatchEvent(new Event('input')); } scrollTo(0, y); }, i + 1 < shown.length ? () => open(i + 1) : null, cust ? '次の商品' : '次の得意先'); };
      open(shown.indexOf(b.dataset.id)); };
  }

  // 1件の単価。next があれば、続けて次を開ける
  function priceForm(c, p, done, next, nextWord) {
    const w = P.priceAt(c.id, p), plan = P.coming(c.id, p.id), o = { price: w.price, when: 'now', from: S.addDays(S.ymd(), 1) }, start = String(w.price);
    const put = () => { const n = S.num(o.price); if (Number.isNaN(n) || n < 0) { toast('単価を数字で入れてください'); return false; }
      if (o.when === 'date') { if (!o.from) { toast('いつからかを入れてください'); return false; } P.setPrice(c.id, p.id, o.price, o.from); }
      else if (o.price !== start || !w.own) P.setPrice(c.id, p.id, o.price); save(); return true; };
    const draw = () => {
      modal(`<h2>${esc(p.name)}</h2><p class="sub">${esc(c.name)}の単価　${nb(`標準単価 ${yenOf(p.price)}`)}</p>
        ${form(field('単価（税抜）', 'price', o.price, { mode: 'decimal', ph: '0', calc: 1 }), field('いつから', 'when', o.when, { opts: [['now', 'いますぐ'], ['date', '日付を決める']] }), o.when === 'date' ? field('始まる日', 'from', o.from, { type: 'date' }) : '')}
        ${plan.map(x => `<div class="card"><p>${nb(md(x.from) + 'から')} ${nb(yenOf(x.price))}になる予定です。</p><button class="btn" data-x="cut" data-id="${x.id}">この予定を取り消す</button></div>`).join('')}
        ${CANCEL}<button class="btn main" data-x="ok">保存する</button>${next ? `<button class="btn" data-x="next">保存して${nextWord}へ</button>` : ''}${w.own ? '<button class="btn danger" data-x="std">標準単価に戻す</button>' : ''}`, {
        cancel: () => { done(); }, ok: () => { if (!put()) return false; done(); toast('単価を保存しました'); }, next: () => { if (put()) { done(); next(); } return false; },
        cut: b => { P.dropPrice(b.dataset.id); save(); done(); toast('予定を取り消しました'); },
        std: () => { const back = P.snapshot(); P.clearPrice(c.id, p.id); save(); done(); undoBar('標準単価に戻しました', () => { back(); return S.save(); }); } }, '');
      bind($('#dlg'), () => o, k => { if (k === 'when') draw(); });
      $('#dlg').leave = () => { if (String(o.price) === start && o.when === 'now') { done(); return; } modal('<h2>単価を保存しますか？</h2><button class="btn main" data-x="y">保存する</button><button class="btn danger" data-x="n">破棄する</button>', { y: () => { if (!put()) { draw(); return false; } done(); }, n: () => { done(); } }, '入力に戻る'); $('#dlg').leave = () => { draw(); return false; }; return false; };
    };
    draw();
  }

  function copyFrom(me) {
    pickAll('customers', src => {
      if (src.id === me.id) { toast('同じ得意先です。ほかの得意先を選んでください'); return; }
      const n = P.ownCount('c', src.id), mine = P.ownCount('c', me.id); if (!n) { toast(`${src.name}には、登録した単価がありません`); return; }
      const run = all => { const back = P.snapshot(), k = P.copyPrices(src.id, me.id, all); save(); $('#dlg').close(); route(); undoBar(`${k}件の単価を写しました`, () => { back(); return S.save(); }); return false; };
      modal(`<h2>単価を写しますか？</h2><p>${esc(src.name)}の単価${n}件を、${esc(me.name)}に写します。</p><button class="btn main" data-x="add">${mine ? '登録のない商品だけ写す' : '写す'}</button>${mine ? '<button class="btn danger" data-x="all">登録済みの単価も置き換える</button>' : ''}`, { add: () => run(false), all: () => run(true) }, 'やめる');
    }, () => $('#dlg').close());
  }

  // ---- 重複した商品を1件にまとめる ----
  const dupNote = () => { const ds = P.dups(); return ds.length ? `<div class="note warn"><b>同じ名前の商品が二重に登録されています</b><p>${ds.map(v => `${esc(v[0].name)}（${v.length}件）`).join('、')}</p><button class="btn" id="dup">1件にまとめる</button></div>` : ''; };
  // keep を残して gone を入れる
  function askMerge(keep, gone, done, back) {
    const n = P.buyers(gone).size, line = p => `<li class="row"><b>${esc(p.name)}</b><span class="sub">${nb(`標準単価 ${yenOf(p.price)}／${p.unit}`)}</span></li>`;
    modal(`<h2>1件にまとめますか？</h2><p>残す商品</p><ul class="list">${line(keep)}</ul><p>なくす商品</p><ul class="list">${line(gone)}</ul>${keep.unit !== gone.unit ? '<p class="note warn"><b>単位が違います。</b>同じ商品か確かめてください。</p>' : ''}<p>${n ? `「なくす商品」を買った得意先${n}件の単価は、その得意先の単価として残します。` : ''}作った書類の品名と金額は変わりません。</p><button class="btn main" data-x="y">1件にまとめる</button><button class="btn" data-x="flip">残す商品を入れ替える</button>`, {
      y: () => { const undo = P.merge(keep, gone); save(); $('#dlg').close(); done(); undoBar('1件にまとめました', () => { undo(); return S.save(); }); return false; }, flip: () => { askMerge(gone, keep, done, back); return false; } }, 'やめる');
    if (back) $('#dlg').leave = () => { back(); return false; };
  }
  const mergeDup = done => { const v = P.dups()[0]; if (v) askMerge(v[0], v[1], done); };
  function mergeWith(p, done, back) { pickAll('products', o => { if (o.id === p.id) return toast('同じ商品です。ほかの商品を選んでください'); askMerge(p, o, done, back); }, back); }

  // ---- 書類の入力画面から ----
  // 得意先を選び直したとき、入力済みの行の単価をどうするか聞く
  function askCustomer(d, after) {
    const xs = P.differs(d); if (!xs.length) return;
    modal(`<h2>単価をどうしますか？</h2><p>${esc(d.customer.name)}の単価と違う商品があります。</p><ul class="list">${xs.map(({ l, w }) => `<li class="row"><b>${esc(l.name)}</b><span class="sub">${nb('いま ' + yenOf(l.price))} ${nb(`${w.own ? 'この得意先' : '標準'} ${yenOf(w.price)}`)}</span></li>`).join('')}</ul><button class="btn main" data-x="put">${esc('この得意先の単価に直す')}</button><button class="btn" data-x="keep">いまの単価のまま</button>`,
      { put: () => { xs.forEach(({ l, w }) => P.putPrice(d, l, w)); after(); }, keep: () => { xs.forEach(({ l }) => P.keepPrice(d, l)); after(); } }, '');
  }
  // 手で変えた単価を覚えるか聞く。old は直す前の書類。なければ false
  function askLearn(d, old, after) {
    const xs = P.differs(d).filter(({ l }) => { const o = old?.lines.find(x => x.id === l.id); return !o || !P.eq(o.price, l.price); }); if (!xs.length) return false; const off = new Set();
    const draw = () => modal(`<h2>この単価を覚えますか？</h2><p>覚えると、次から${esc(d.customer.name)}の書類に自動で入ります。</p><ul class="list">${xs.map(({ l, w }, i) => { const y = !off.has(i); return `<li><button class="row doc pickrow" data-x="t" data-i="${i}" role="checkbox" aria-checked="${y}"><span class="chk">${y ? ic('ok') : ''}</span><span class="g"><b>${esc(l.name)}</b><span class="sub">${nb(yenOf(l.price))} ${nb(`（${w.own ? 'これまで' : '標準'} ${yenOf(w.price)}）`)}</span></span></button></li>`; }).join('')}</ul><button class="btn main" data-x="y"${off.size === xs.length ? ' disabled' : ''}>この得意先の単価にする</button><button class="btn" data-x="n">今回だけにする</button>`, {
      t: b => { const i = +b.dataset.i; off.has(i) ? off.delete(i) : off.add(i); draw(); return false; },
      y: () => { xs.forEach(({ l }, i) => off.has(i) ? P.keepPrice(d, l) : P.learn(d, l)); $('#dlg').close(); after(); return false; }, n: () => { xs.forEach(({ l }) => P.keepPrice(d, l)); $('#dlg').close(); after(); return false; } }, '入力に戻る');
    draw(); return true;
  }
  // 単価の欄の下に、どこから来た値かを出す
  function hint(d, l) { const w = P.wantOf(d, l); if (!w || !d.customer.name.trim()) return '';
    return P.eq(l.price, w.price) ? w.own ? 'この得意先の単価です。' : '標準単価です。この得意先の単価は、まだ登録がありません。' : `${w.own ? 'この得意先の単価' : '標準単価'}は${yenOf(w.price)}です。作成するときに、覚えるかどうかを選べます。`; }
  return { prices, dupNote, mergeDup, mergeWith, askCustomer, askLearn, hint, url };
}
