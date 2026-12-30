// 得意先と商品の画面。どちらから開いても、同じ並び・同じ言葉で単価を直せる
import * as S from './store.js';
import * as P from './prices.js';
const yenOf = v => '¥' + (S.num(v) || 0).toLocaleString('ja-JP');

export function pricebook({ $, main, esc, nb, ic, field, form, bind, modal, ask, toast, save, head, go, bookForm, CANCEL, undoBar, indexBar, wireIndex, pickAll }) {
  // 1つの得意先、または1つの商品。kind は 'customers' か 'products'
  function item(kind, id) {
    const cust = kind === 'customers', word = cust ? '得意先' : '商品', me = S.db[kind].find(x => x.id === id); if (!me) return go('#/' + kind);
    const other = cust ? 'products' : 'customers', items = S.byRecent(other), pair = o => cust ? [me, o] : [o, me];
    head(word, '#/' + kind);
    main.innerHTML = `<h2>${esc(me.name)}</h2>${cust ? '' : `<p>いつもの単価 ${nb(`${yenOf(me.price)}／${me.unit}`)}</p>`}<button class="btn" data-fix>${word}を直す</button>${cust ? `<a class="btn" href="#/acct/${encodeURIComponent(me.id)}">お金と締め</a>` : ''}
      <h2>${cust ? 'この店の単価' : '店ごとの単価'}</h2>${items.length ? `<p class="sub">変えたい${cust ? '商品' : '得意先'}を押してください。</p><div style="display:${items.length > 8 ? 'contents' : 'none'}">${indexBar('xq', other)}</div><ul class="list" id="xl"></ul>` : `<p class="sub">${cust ? '商品' : '得意先'}を登録すると、ここで単価を変えられます。</p>`}`;
    if (items.length) wireIndex('xq', '#xl', other, items, o => { const [c, p] = pair(o), w = P.priceAt(c.id, p);
      return `<li><button class="row doc plain" data-id="${o.id}"><span class="g"><b>${esc(o.name)}</b></span><span class="e"><span class="amt">${yenOf(w.price)}<small>／${esc(p.unit)}</small></span><span class="tag${w.own ? ' own' : ''}">${w.own ? 'この店の単価' : 'いつもの単価'}</span></span></button></li>`; });
    const again = () => { const y = scrollY, q = $('#xq')?.value; item(kind, id); if (q) { $('#xq').value = q; $('#xq').dispatchEvent(new Event('input')); } scrollTo(0, y); };
    main.onclick = e => { if (e.target.closest('[data-fix]')) return bookForm(kind, me, o => { $('#dlg').close(); if (o) again(); }, () => $('#dlg').close(), back => leaveTo('#/' + kind, () => undoBar(`${word}を消しました`, back)));
      const b = e.target.closest('#xl [data-id]'); if (b) priceForm(...pair(items.find(o => o.id === b.dataset.id)), again); };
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
