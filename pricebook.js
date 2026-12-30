// 得意先と商品の画面。どちらから開いても、同じ並び・同じ言葉で単価を直せる
import * as S from './store.js';
import * as P from './prices.js';
const yenOf = v => '¥' + (S.num(v) || 0).toLocaleString('ja-JP');

export function pricebook({ $, main, esc, nb, ic, field, form, bind, modal, ask, toast, save, head, go, swap, bookForm, CANCEL, undoBar, indexBar, wireIndex, pickAll }) {
  // 1つの得意先、または1つの商品。kind は 'customers' か 'products'
  function item(kind, id, sub) {
    const cust = kind === 'customers', word = cust ? '得意先' : '商品', me = S.db[kind].find(x => x.id === id); if (!me) return go('#/' + kind);
    const other = cust ? 'products' : 'customers', items = S.byRecent(other), pair = o => cust ? [me, o] : [o, me];
    if (!cust && sub && items.length) return group(me, sub);
    head(word, '#/' + kind);
    main.innerHTML = `<h2>${esc(me.name)}</h2>${cust ? '' : `<p>いつもの単価 ${nb(`${yenOf(me.price)}／${me.unit}`)}</p>`}<button class="btn" data-fix>${word}を直す</button>${cust ? `<a class="btn" href="#/acct/${encodeURIComponent(me.id)}">お金と締め</a>` : ''}
      <h2>${cust ? 'この店の単価' : '店ごとの単価'}</h2>${!cust && items.length ? groupList(me, items) : items.length ? `<p class="sub">変えたい商品を押してください。</p><div style="display:${items.length > 8 ? 'contents' : 'none'}">${indexBar('xq', other)}</div><ul class="list" id="xl"></ul>` : `<p class="sub">${cust ? '商品' : '得意先'}を登録すると、ここで単価を変えられます。</p>`}`;
    if (cust && items.length) wireIndex('xq', '#xl', other, items, o => { const [c, p] = pair(o), w = P.priceAt(c.id, p);
      return `<li><button class="row doc plain" data-id="${o.id}"><span class="g"><b>${esc(o.name)}</b></span><span class="e"><span class="amt">${yenOf(w.price)}<small>／${esc(p.unit)}</small></span><span class="tag${w.own ? ' own' : ''}">${w.own ? 'この店の単価' : 'いつもの単価'}</span></span></button></li>`; });
    const again = () => { const y = scrollY, q = $('#xq')?.value; item(kind, id); if (q) { $('#xq').value = q; $('#xq').dispatchEvent(new Event('input')); } scrollTo(0, y); };
    main.onclick = e => { if (e.target.closest('[data-fix]')) return bookForm(kind, me, o => { $('#dlg').close(); if (o) again(); }, () => $('#dlg').close(), back => leaveTo('#/' + kind, () => undoBar(`${word}を消しました`, back)));
      const b = e.target.closest('#xl [data-id]'); if (b) priceForm(...pair(items.find(o => o.id === b.dataset.id)), again); };
  }

  // 商品の画面。同じ単価の店をまとめて見せる
  const price = (v, p) => `${yenOf(v)}<small>／${esc(p.unit)}</small>`, gUrl = (p, k) => `#/products/${encodeURIComponent(p.id)}/${k}`;
  const groupList = (p, cs) => `<p class="sub">同じ単価の店をまとめています。押すと店の名前が出ます。</p><ul class="list">${P.groups(p, cs).map(g => `<li><a class="row go" href="${gUrl(p, S.num(g.price) || 0)}"><span class="g"><b class="amt gp">${price(g.price, p)}</b><span class="sub">${g.usual ? nb('いつもの単価') + ' ' : ''}${nb(g.cs.length + '店')}</span></span>${ic('next')}</a></li>`).join('')}</ul>${cs.length > 1 ? `<a class="btn" href="${gUrl(p, 'all')}">すべての店を見る</a>` : ''}`;
  // 同じ単価の店の一覧。key は単価か、すべての店なら 'all'
  function group(p, key) {
    const all = key === 'all', gs = P.groups(p, S.byRecent('customers')), g = all ? null : gs.find(g => (S.num(g.price) || 0) === +key), up = '#/products/' + encodeURIComponent(p.id);
    if (!all && !g) return swap(up);
    const cs = all ? S.byRecent('customers') : g.cs; head('商品', up);
    main.innerHTML = `<h2>${esc(p.name)}</h2>${all ? '<p>すべての店の単価</p>' : `<p><b class="amt gp">${price(g.price, p)}</b><br>${g.usual ? nb('いつもの単価') + ' ' : ''}${nb(cs.length + '店')}</p>${cs.length > 1 ? '<button class="btn main" data-many>まとめて変える</button>' : ''}`}
      <p class="sub">1店だけ変えるときは、その店を押してください。</p><div style="display:${cs.length > 8 ? 'contents' : 'none'}">${indexBar('xq', 'customers')}</div><ul class="list" id="xl"></ul>`;
    wireIndex('xq', '#xl', 'customers', cs, c => { const w = all && P.priceAt(c.id, p); return `<li><button class="row doc plain" data-id="${c.id}"><span class="g"><b>${esc(c.name)}</b></span>${all ? `<span class="e"><span class="amt">${price(w.price, p)}</span>${P.eq(w.price, p.price) ? '<span class="tag">いつもの単価</span>' : ''}</span>` : ''}</button></li>`; });
    const again = () => { const y = scrollY, q = $('#xq').value; group(p, key); if (q && $('#xq')) { $('#xq').value = q; $('#xq').dispatchEvent(new Event('input')); } scrollTo(0, y); };
    main.onclick = e => { if (e.target.closest('[data-many]')) return many(p, g, gs.filter(x => x !== g), up);
      const b = e.target.closest('#xl [data-id]'); if (b) priceForm(cs.find(c => c.id === b.dataset.id), p, again); };
  }
  // まとめて変える。1. 新しい単価 2. 変わる店と前後の単価を確かめる
  function many(p, g, others, up) {
    const o = { price: '' }, off = new Set(), D = () => $('#dlg');
    const one = () => {
      modal(`<h2>いくらに変えますか？</h2><p>${esc(p.name)}　${nb('いま ' + yenOf(g.price))}</p>${form(field('新しい単価（税抜）', 'price', o.price, { mode: 'decimal', ph: '0', calc: 1 }))}${others.length ? `<p>ほかの店と同じ単価にする</p>${others.slice(0, 6).map(x => `<button class="btn" data-x="to" data-v="${esc(x.price)}">${yenOf(x.price)}${x.usual ? '（いつもの単価）' : ''}</button>`).join('')}` : ''}${CANCEL}<button class="btn main" data-x="ok">次へ</button>`, {
        cancel: () => { }, to: b => { o.price = b.dataset.v; two(); return false; },
        ok: () => { const n = S.num(o.price); if (!String(o.price).trim() || Number.isNaN(n) || n < 0) { toast('単価を数字で入れてください'); return false; } if (P.eq(o.price, g.price)) { toast('いまと同じ単価です'); return false; } two(); return false; } }, '');
      bind(D(), () => o);
    };
    const two = () => {
      const n = g.cs.length - off.size, y = D().scrollTop;
      modal(`<h2>${n}店の単価を変えますか？</h2><p>${esc(p.name)}<br><b>${nb(yenOf(g.price))} → ${nb(yenOf(o.price))}</b></p><p class="sub">変えない店は、押して外してください。</p>${g.cs.length > 2 ? `<button class="btn" data-x="all">${off.size ? 'すべて選ぶ' : 'すべて外す'}</button>` : ''}<ul class="list">${g.cs.map(c => `<li><button class="row pickrow one" data-x="t" data-id="${c.id}" role="checkbox" aria-checked="${!off.has(c.id)}"><span class="chk">${off.has(c.id) ? '' : ic('ok')}</span><span class="g"><b>${esc(c.name)}</b></span></button></li>`).join('')}</ul><p class="sub">作った伝票と請求書の金額は変わりません。</p><button class="btn cancel" data-x="back">戻る</button><button class="btn main" data-x="y"${n ? '' : ' disabled'}>変える</button>`, {
        t: b => { const i = b.dataset.id; off.has(i) ? off.delete(i) : off.add(i); two(); return false; }, all: () => { if (off.size) off.clear(); else g.cs.forEach(c => off.add(c.id)); two(); return false; }, back: () => { one(); return false; },
        y: () => { const back = P.snapshot(); P.setPrices(g.cs.filter(c => !off.has(c.id)), p, o.price); save(); D().close(); leaveTo(up, () => undoBar(`${n}店の単価を変えました`, () => { back(); return S.save(); })); return false; } }, '');
      D().scrollTop = y; D().leave = () => { one(); return false; };
    };
    one();
  }

  // 画面を移ってから知らせを出す(移るときに前の知らせは消える)
  const leaveTo = (hash, fn) => { if (location.hash === hash) return fn(); addEventListener('hashchange', fn, { once: true }); go(hash); };

  // 1つの得意先に売る、1つの商品の単価。決めることは金額だけ
  function priceForm(c, p, done) {
    const w = P.priceAt(c.id, p), o = { price: w.price }, start = String(w.price);
    const put = () => { const n = S.num(o.price); if (Number.isNaN(n) || n < 0) { toast('単価を数字で入れてください'); return false; }
      if (!P.eq(o.price, w.price)) P.eq(o.price, p.price) ? P.clearPrice(c.id, p.id) : P.setPrice(c.id, p.id, o.price); save(); return true; };
    const draw = () => {
      modal(`<h2>${esc(p.name)}</h2><p>${esc(c.name)}に売る単価</p>${form(field('単価（税抜）', 'price', o.price, { mode: 'decimal', ph: '0', calc: 1 }))}<p class="sub foot">いつもの単価は${nb(yenOf(p.price))}です。</p>
        ${CANCEL}<button class="btn main" data-x="ok">保存する</button>${w.own ? '<button class="btn" data-x="std">いつもの単価に戻す</button>' : ''}`, {
        cancel: () => { }, ok: () => { if (!put()) return false; done(); toast('単価を保存しました'); },
        std: () => { const back = P.snapshot(); P.clearPrice(c.id, p.id); save(); done(); undoBar('いつもの単価に戻しました', () => { back(); return S.save(); }); } }, '');
      bind($('#dlg'), () => o);
      $('#dlg').leave = () => { if (String(o.price) === start) return; modal('<h2>単価を保存しますか？</h2><button class="btn main" data-x="y">保存する</button><button class="btn danger" data-x="n">破棄する</button>', { y: () => { if (!put()) { draw(); return false; } done(); }, n: () => { } }, '入力に戻る'); $('#dlg').leave = () => { draw(); return false; }; return false; };
    };
    draw();
  }

  // ---- 重複した商品を1件にまとめる ----
  const dupNote = () => { const ds = P.dups(); return ds.length ? `<div class="note warn"><b>同じ名前の商品が二重に登録されています</b><p>${ds.map(v => `${esc(v[0].name)}（${v.length}件）`).join('、')}</p><button class="btn" id="dup">1件にまとめる</button></div>` : ''; };
  // keep を残して gone を入れる
  function askMerge(keep, gone, done, back) {
    const n = P.buyers(gone).size, line = p => `<li class="row"><b>${esc(p.name)}</b><span class="sub">${nb(`いつもの単価 ${yenOf(p.price)}／${p.unit}`)}</span></li>`;
    modal(`<h2>1件にまとめますか？</h2><p>残す商品</p><ul class="list">${line(keep)}</ul><p>なくす商品</p><ul class="list">${line(gone)}</ul>${keep.unit !== gone.unit ? '<p class="note warn"><b>単位が違います。</b>同じ商品か確かめてください。</p>' : ''}<p>${n ? `「なくす商品」を買った得意先${n}件の単価は、その店の単価として残します。` : ''}作った伝票や請求書の品名と金額は変わりません。</p><button class="btn main" data-x="y">1件にまとめる</button><button class="btn" data-x="flip">残す商品を入れ替える</button>`, {
      y: () => { const undo = P.merge(keep, gone); save(); $('#dlg').close(); done(); leaveTo('#/products', () => undoBar('1件にまとめました', () => { undo(); return S.save(); })); return false; }, flip: () => { askMerge(gone, keep, done, back); return false; } }, 'やめる');
    if (back) $('#dlg').leave = () => { back(); return false; };
  }
  const mergeDup = done => { const v = P.dups()[0]; if (v) askMerge(v[0], v[1], done); };
  function mergeWith(p, done, back) { pickAll('products', o => { if (o.id === p.id) return toast('同じ商品です。ほかの商品を選んでください'); askMerge(p, o, done, back); }, back); }

  // ---- 書類の入力画面から ----
  // 得意先を選び直したとき、入力済みの行の単価をどうするか聞く
  function askCustomer(d, after) {
    const xs = P.differs(d); if (!xs.length) return;
    modal(`<h2>単価をどうしますか？</h2><p>${esc(d.customer.name)}の単価と違う商品があります。</p><ul class="list">${xs.map(({ l, w }) => `<li class="row"><b>${esc(l.name)}</b><span class="sub">${nb('いま ' + yenOf(l.price))} ${nb(`${w.own ? 'この店' : 'いつも'} ${yenOf(w.price)}`)}</span></li>`).join('')}</ul><button class="btn main" data-x="put">${xs.length === 1 ? yenOf(xs[0].w.price) + 'に直す' : 'この店の単価に直す'}</button><button class="btn" data-x="keep">${xs.length === 1 ? yenOf(xs[0].l.price) + 'のまま' : 'いまの単価のまま'}</button>`,
      { put: () => { xs.forEach(({ l, w }) => P.putPrice(d, l, w)); after(); }, keep: () => { xs.forEach(({ l }) => P.keepPrice(d, l)); after(); } }, '');
  }
  // 手で変えた単価を覚えるか聞く。old は直す前の書類。なければ false
  function askLearn(d, old, after) {
    const xs = P.differs(d).filter(({ l }) => { const o = old?.lines.find(x => x.id === l.id); return !o || !P.eq(o.price, l.price); }); if (!xs.length) return false; const off = new Set();
    const draw = () => modal(`<h2>次からもこの単価にしますか？</h2><p>${esc(d.customer.name)}に売る単価です。</p><ul class="list">${xs.map(({ l, w }, i) => { const y = !off.has(i); if (xs.length === 1) return `<li class="row"><b>${esc(l.name)}</b><span class="sub">${nb(yenOf(l.price))} ${nb(`（${w.own ? 'これまで' : 'いつも'} ${yenOf(w.price)}）`)}</span></li>`; return `<li><button class="row doc pickrow" data-x="t" data-i="${i}" role="checkbox" aria-checked="${y}"><span class="chk">${y ? ic('ok') : ''}</span><span class="g"><b>${esc(l.name)}</b><span class="sub">${nb(yenOf(l.price))} ${nb(`（${w.own ? 'これまで' : 'いつも'} ${yenOf(w.price)}）`)}</span></span></button></li>`; }).join('')}</ul><button class="btn main" data-x="y"${off.size === xs.length ? ' disabled' : ''}>次からもこの単価</button><button class="btn" data-x="n">今回だけ</button>`, {
      t: b => { const i = +b.dataset.i; off.has(i) ? off.delete(i) : off.add(i); draw(); return false; },
      y: () => { xs.forEach(({ l }, i) => off.has(i) ? P.keepPrice(d, l) : P.learn(d, l)); $('#dlg').close(); after(); return false; }, n: () => { xs.forEach(({ l }) => P.keepPrice(d, l)); $('#dlg').close(); after(); return false; } }, '入力に戻る');
    draw(); return true;
  }
  // 単価の欄の下に、どこから来た値かを出す
  function hint(d, l) { const w = P.wantOf(d, l); if (!w || !d.customer.name.trim()) return '';
    return P.eq(l.price, w.price) ? w.own ? 'この店の単価です。' : 'いつもの単価です。' : `${w.own ? 'この店の単価' : 'いつもの単価'}は${yenOf(w.price)}です。`; }
  return { item, dupNote, mergeDup, mergeWith, askCustomer, askLearn, hint };
}
