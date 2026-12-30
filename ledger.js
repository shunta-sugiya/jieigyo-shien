// 伝票から請求書を作る画面、お金の画面、入金の記録。共通の部品は app.js から受け取る
import * as S from './store.js';
import * as L from './slips.js';
import * as P from './prices.js';
import { week } from './holiday.js';
import { telHyphen } from './tel.js';
const { yen, jpDate } = S, md = s => jpDate(s).replace(/^\d+年/, '');
const OTHER = 'other', HOW = ['振込', '現金', 'そのほか'];

export function ledger({ $, main, esc, nb, ic, field, form, fold, bind, modal, ask, toast, save, go, swap, head, hero, route, CANCEL, badge }) {
  const row = (href, b, sub, amt, tag = '') => `<li><a class="row doc plain" href="${href}"><span class="g"><b>${esc(b)}</b><span class="sub">${sub}</span></span><span class="e"><span class="amt">${yen(amt)}</span>${tag}</span></a></li>`;
  const split = b => [b.wait && `入金待ち ${yen(b.wait)}`, b.next && `これから請求 ${yen(b.next)}`].filter(Boolean).map(nb).join('<br>');
  const acct = key => '#/acct/' + encodeURIComponent(key);

  // ---- 請求書の作り方を選ぶ ----
  function chooseInvoice(manual) {
    const n = L.unbilled().length;
    modal(`<h2>請求書を作る</h2><ul class="list"><li><button class="row go" data-x="slip">${ic('truck')}<span class="g"><b>伝票から作る</b><span class="sub">${n ? `まだ請求していない伝票が${n}枚あります` : '請求していない伝票は、いまありません'}</span></span>${ic('next')}</button></li><li><button class="row go" data-x="hand">${ic('edit')}<span class="g"><b>手で入力して作る</b><span class="sub">商品を1つずつ入れます</span></span>${ic('next')}</button></li></ul>`,
      { slip: () => { if (!n) { toast('掛売りの伝票を書くと、ここから作れます'); return false; } go('#/bill'); }, hand: () => { manual(); } });
  }

  // ---- 伝票から請求書を作る ----
  let sel = null;
  const till = (from, to) => `${nb(md(from) + '〜')}${nb(md(to))}`, closeName = c => (L.CLOSE.find(([v]) => v === (c || 'end')) || L.CLOSE[0])[1];
  // 書きかけの伝票は請求に入らない。忘れて請求漏れにならないように知らせる
  const draftNote = (ds, when) => ds.length ? `<div class="note"><p>${when}下書きの伝票が${ds.length}枚あります。請求には入っていません。</p><button class="btn" data-a="drafts">下書きを見る</button></div>` : '';
  const openDrafts = ds => ds.length === 1 ? go('#/edit/' + ds[0].id) : modal(`<h2>下書きの伝票</h2><ul class="list">${ds.map(d => `<li><button class="row go" data-x="d" data-id="${d.id}"><span class="g"><b>${esc(d.customer.name)}</b><span class="sub">${nb(md(d.date))} ${nb(d.no)}</span></span>${ic('next')}</button></li>`).join('')}</ul>`, { d: b => { go('#/edit/' + b.dataset.id); } });
  // 得意先を選ぶ。締め日が過ぎた得意先を上に出す
  function bills() {
    const all = L.unbilled(), ds = L.drafts(); head('伝票から作る', '#/docs');
    const xs = [...new Set(all.map(L.keyOf))].map(key => { const c = S.db.customers.find(c => c.id === key), mine = all.filter(s => L.keyOf(s) === key); return { key, name: c?.name || mine[0].customer.name, close: c?.close, last: L.lastClose(key), sum: L.sumOf(mine), late: L.isLate(mine, c?.close || 'end') }; }).sort((a, b) => b.late - a.late || b.sum - a.sum);
    main.innerHTML = `${xs.length ? `<h2>得意先を選ぶ</h2><ul class="list">${xs.map(x => row('#/bill/' + encodeURIComponent(x.key), x.name, `${x.close && x.close !== 'end' ? nb('締め日 ' + closeName(x.close)) + '<br>' : ''}${nb(x.last ? `前回 ${md(x.last)}まで` : '前回の締めなし')}`, x.sum, x.late ? '<span class="tag late">締め日すぎ</span>' : '')).join('')}</ul><p class="sub foot">金額は、まだ請求していない分です（税込）。</p>` : '<p class="sub">まだ請求していない掛売りの伝票はありません。</p><a class="btn main" href="#/">伝票を見る</a>'}${draftNote(ds, '')}`;
    main.onclick = e => { if (e.target.closest('[data-a=drafts]')) openDrafts(ds); };
  }
  function bill(key) {
    const mine = L.unbilled(key); if (!key || !mine.length) return bills();
    const cust = S.db.customers.find(c => c.id === key), close = cust?.close || 'end', last = L.lastClose(key); head('伝票から作る', '#/bill');
    const pick = end => ({ end, from: L.startOf(end, mine, close, last) });
    if (sel?.key !== key || sel.close !== close || sel.last !== last) sel = { key, close, last, ...pick(L.firstEnd(mine, close, last)), off: new Set() };
    document.body.classList.add('editing');
    const draw = () => {
      const bad = sel.from > sel.end, past = mine.filter(s => s.date < sel.from), list = bad ? [] : mine.filter(s => s.date <= sel.end && (s.date >= sel.from || sel.early)), on = list.filter(s => !sel.off.has(s.id)), later = mine.filter(s => s.date > sel.end).length;
      const from = sel.early && past[0]?.date < sel.from ? past[0].date : sel.from, ds = L.drafts(key).filter(d => d.date >= from && d.date <= sel.end), t = S.totals({ lines: on.flatMap(s => s.lines) }, S.db.me.round);
      main.innerHTML = `<h2>${esc(cust?.name || mine[0].customer.name)}</h2>${last ? `<p class="sub">前回は${nb(md(last) + 'まで')}請求しました。</p>` : ''}${form(field('どこまで請求', 'end', sel.free ? OTHER : sel.end, { opts: [...L.closeEnds(mine, close).map(e => [e, `${md(e)}まで`]), [OTHER, '期間を自分で選ぶ']] }), ...(sel.free ? [field('いつから', 'from', sel.from, { type: 'date' }), field('いつまで', 'to', sel.end, { type: 'date' })] : []))}
        ${bad ? '<p class="foot red" role="alert">「いつから」が「いつまで」より後の日になっています。日付を直してください。</p>' : `<p class="foot term">請求する期間<br><b>${till(from, sel.end)}</b></p>`}
        ${!bad && past.length ? `<div class="note${sel.early ? '' : ' warn'}">${sel.early ? `<p>この期間より前の伝票${past.length}枚も、いっしょに請求します。</p>` : `<b>まだ請求していない前の伝票があります</b><p>この期間より前の伝票が${past.length}枚残っています。</p>`}<button class="btn" data-a="early">${sel.early ? '前の伝票を外す' : 'いっしょに請求する'}</button></div>` : ''}
        ${bad ? '' : draftNote(ds, 'この期間に')}
        <h2>請求する伝票　${on.length}枚</h2>${list.length ? `<ul class="list">${list.map(s => { const y = !sel.off.has(s.id); return `<li><button class="row doc pickrow" data-id="${s.id}" role="checkbox" aria-checked="${y}"><span class="chk">${y ? ic('ok') : ''}</span><span class="g"><b>${md(s.date)}</b><span class="sub">${esc(s.no)}</span></span><span class="amt">${yen(S.totals(s, S.db.me.round).sub)}</span></button></li>`; }).join('')}</ul>` : '<p class="sub">この期間の伝票はありません。</p>'}
        ${later ? `<p class="sub">このあとの日付の伝票が${later}枚あります。次の請求に回ります。</p>` : ''}
        ${on.length ? `<div class="card"><p class="sum"><span>小計（税抜）</span><span>${yen(t.sub)}</span></p>${t.rates.map(r => `<p class="sum"><span>消費税（${r.rate}%）</span><span>${yen(r.tax)}</span></p>`).join('')}</div>` : ''}
        <div id="bar" class="glass"><div class="tot"><span class="sub">合計（税込）</span><strong>${yen(t.total)}</strong></div><button class="btn main" data-a="make"${on.length ? '' : ' disabled'}>請求書を作る</button></div>`;
      main.onclick = e => { const b = e.target.closest('button'); if (!b) return; const again = () => { const y = scrollY; draw(); scrollTo(0, y); };
        if (b.dataset.id) { sel.off.has(b.dataset.id) ? sel.off.delete(b.dataset.id) : sel.off.add(b.dataset.id); again(); }
        if (b.dataset.a === 'early') { sel.early = !sel.early; again(); }
        if (b.dataset.a === 'drafts') openDrafts(ds);
        if (b.dataset.a === 'make') { const today = S.ymd(), n = L.invoiceFrom(on, sel.end < today ? sel.end : on.at(-1).date > today ? on.at(-1).date : today, { from, to: sel.end }); sel = null;
          if (n.status === 'draft') { S.startEdit(n, true, true); save(); return swap('#/edit/' + n.id); } save(); swap('#/view/' + n.id); toast('請求書を作りました'); } };
    };
    draw();
    main.onchange = e => { const k = e.target.dataset.k, v = e.target.value;
      if (k === 'end') { sel.free = v === OTHER; sel.early = false; if (!sel.free) Object.assign(sel, pick(v)); draw(); }
      if (k === 'from' && v) { sel.from = v; draw(); }
      if (k === 'to' && v) { sel.end = v; draw(); } };
  }

  // ---- お金 ----
  function money() {
    head('お金'); const bs = L.balances(), ms = L.sales(), sum = bs.reduce((a, b) => a + b.total, 0), year = S.ymd().slice(0, 4);
    const late = L.waiting().filter(d => L.overdue(d)).sort((a, b) => a.due.localeCompare(b.due));
    main.innerHTML = `${hero('まだ受け取っていないお金', sum)}
      ${late.length ? `<div class="note warn late"><b>支払期限を過ぎています　${nb(late.length + '件')}</b><ul class="list">${late.map(d => row('#/view/' + d.id, d.customer.name, nb(`期限 ${md(d.due)}${week(d.due)}`), L.restOf(d))).join('')}</ul></div>` : ''}
      <h2>得意先ごと</h2>${bs.length ? `<ul class="list">${bs.map(b => row(acct(b.key), b.name, split(b), b.total)).join('')}</ul>` : '<p class="sub">受け取っていないお金はありません。</p>'}
      <h2>月ごとの売上（税抜）</h2>${ms.length ? `<ul class="list">${ms.map(m => { const [y, n] = m.month.split('-'); return `<li><div class="row doc plain"><span class="g"><b>${y === year ? '' : y + '年'}${+n}月</b><span class="sub">${[m.credit && `掛売り・請求書 ${yen(m.credit)}`, m.cash && `その場で集金 ${yen(m.cash)}`].filter(Boolean).map(nb).join('<br>')}</span></span><span class="e"><span class="amt">${yen(m.credit + m.cash)}</span></span></div></li>`; }).join('')}</ul><p class="sub foot">納品した月で数えています。</p>` : '<p class="sub">伝票や請求書を作ると、ここに出ます。</p>'}`;
  }

  // ---- 得意先ごとのお金 ----
  function account(key) {
    const c = S.db.customers.find(x => x.id === key), docs = S.db.docs.filter(d => L.keyOf(d) === key); if (!c && !docs.length) return swap('#/money');
    const b = L.balances().find(x => x.key === key), wait = L.waiting().filter(d => L.keyOf(d) === key).sort((a, b) => a.date.localeCompare(b.date)), slips = L.unbilled(key), closed = L.closings(key), made = docs.filter(d => d.kind === 'invoice' && d.status === 'made');
    const pays = docs.flatMap(d => (d.payments || []).map(p => ({ d, p }))).sort((a, b) => b.p.date.localeCompare(a.p.date)).slice(0, 20);
    head('お金', '#/money');
    main.innerHTML = `<h2>${esc(c?.name || docs[0].customer.name)}</h2>${hero('まだ受け取っていないお金', b?.total || 0)}
      ${wait.length ? `<button class="btn main" data-a="pay">入金を記録する</button><h2>入金待ちの請求書</h2><ul class="list">${wait.map(d => row('#/view/' + d.id, d.no, `${nb(md(d.date))}・${nb('期限 ' + md(d.due) + week(d.due))}`, L.restOf(d), L.overdue(d) ? '<span class="tag late">期限切れ</span>' : L.paidOf(d) ? '<span class="tag sent">一部入金</span>' : '')).join('')}</ul>` : ''}
      ${made.length ? `<h2>まだ送っていない請求書</h2><ul class="list">${made.map(d => row('#/view/' + d.id, d.no, nb(md(d.date)), L.totalOf(d))).join('')}</ul>` : ''}
      ${slips.length ? `<h2>まだ請求していない伝票</h2><ul class="list">${slips.map(d => row('#/view/' + d.id, md(d.date), esc(d.no), L.totalOf(d))).join('')}</ul><a class="btn" href="#/bill/${encodeURIComponent(key)}">伝票から請求書を作る</a>` : ''}
      ${pays.length ? `<h2>受け取ったお金</h2><ul class="list">${pays.map(({ d, p }) => row('#/view/' + d.id, md(p.date), `${esc(p.how)}・${nb('請求書 ' + d.no)}`, p.amount)).join('')}</ul>` : ''}
      ${closed.length ? `<h2>これまでの締め</h2><ul class="list">${closed.slice(0, 24).map(({ d, span }) => row('#/view/' + d.id, md(span.to) + '締め', `${till(span.from, span.to)}<br>${nb('請求書 ' + d.no)}`, L.totalOf(d), badge(d))).join('')}</ul>` : ''}
      ${c ? `<h2>この得意先の決まりごと</h2>${form(field('支払期日', 'term', c.term || S.TERM, { opts: S.TERMS }), field('売り方', 'pay', c.pay || '', { opts: [['', '前回と同じ'], ['credit', '掛売り'], ['cash', 'その場で集金']] }))}<p class="sub foot">次に作る伝票と請求書から、この決まりになります。</p>${fold('締め日', form(field('締め日', 'close', c.close || 'end', { opts: L.CLOSE })))}<a class="btn" href="#/customers/${encodeURIComponent(c.id)}">この店の単価</a>` : ''}`;
    if (c) bind(main, () => c, () => save());
    main.onclick = e => { if (e.target.closest('[data-a=pay]')) payForm(wait, route); };
  }

  // ---- 入金の記録 ----
  function payForm(invs, done, p = null) {
    const rest = invs.reduce((a, d) => a + L.restOf(d), 0); p ||= { date: S.ymd(), amount: String(rest), how: HOW[0] };
    modal(`<h2>入金を記録する</h2><div class="card">${invs.map(d => `<p class="sum"><span>請求書 ${nb(d.no)}</span><span>${yen(L.restOf(d))}</span></p>`).join('')}${invs.length > 1 ? `<p class="sum b"><span>合計</span><span>${yen(rest)}</span></p>` : ''}</div>
      ${form(field('入金日', 'date', p.date, { type: 'date' }), field('金額', 'amount', p.amount, { mode: 'numeric', ph: '0', calc: 1 }), field('受け取り方', 'how', p.how, { opts: HOW.map(h => [h, h]) }))}${invs.length > 1 ? '<p class="sub foot">古い請求書から順に入金済みにします。</p>' : ''}${CANCEL}<button class="btn main" data-x="ok">記録する</button>`, {
      cancel: () => { }, ok: () => { const n = S.num(p.amount);
        if (!p.date) { toast('入金日を入れてください'); return false; }
        if (!Number.isInteger(n) || n <= 0) { toast('金額を数字で入れてください'); return false; }
        if (n > rest) { toast(`残りの${yen(rest)}より多い金額です`); return false; }
        L.pay(invs, { date: p.date, amount: n, how: p.how }); save();
        const short = invs.filter(d => L.restOf(d) > 0); if (invs.length > 1 || !short.length) { done(); toast('入金を記録しました'); return; }
        modal(`<h2>残りの${yen(L.restOf(short[0]))}はどうしますか？</h2><p>振込手数料が引かれていたときなどは、これで終わりにできます。</p><button class="btn main" data-x="wait">あとで受け取る</button><button class="btn" data-x="end">これで入金済みにする</button>`,
          { wait: () => { done(); }, end: () => { short[0].closed = true; short[0].status = 'done'; save(); done(); } }, ''); dlgLeave(done); return false; } }, '');
    bind($('#dlg'), () => p);
  }
  const dlgLeave = fn => { $('#dlg').leave = () => { fn(); }; };

  // ---- できあがりの画面の「いまの状態」 ----
  // 請求書: 受け取った分と残りを出す
  const toDraft = '<button class="btn ghost" data-s="draft">「下書き」に戻す</button>';
  function invoiceBox(d) {
    if (L.cashInv(d)) return `<div class="st"><span>いまの状態</span>${badge(d)}</div><p class="sub">代金は受け取り済みです。</p>${stamp(d)}`;
    const ps = d.payments || [], t = L.totalOf(d), gap = t - L.paidOf(d), slips = new Set(d.lines.map(l => l.slip).filter(Boolean)).size;
    return `<div class="st"><span>いまの状態</span>${badge(d)}</div>${slips ? `<p class="sub">伝票${slips}枚から作りました</p>` : ''}
      ${ps.length ? `<div class="pays">${ps.map(p => `<button class="payrow" data-pay="${p.id}"><span>${nb(md(p.date))} ${esc(p.how)}</span><span>${yen(p.amount)}</span></button>`).join('')}<p class="sum b"><span>${d.status === 'done' ? (gap > 0 ? '差し引き' : '残り') : '残り'}</span><span>${yen(Math.max(0, gap))}</span></p></div>` : ''}
      ${d.status === 'made' ? '<button class="btn" data-s="sent">送付済みにする</button>' : ''}${d.status !== 'done' ? `<button class="btn${d.status === 'sent' ? '' : ' ghost'}" data-pay="new">入金を記録する</button>` : ''}
      ${d.status === 'made' && !ps.length ? toDraft : ''}${d.status === 'sent' && !ps.length ? '<button class="btn ghost" data-s="made">「作成済み」に戻す</button>' : ''}${d.status === 'done' && (!ps.length || gap > 0) ? '<button class="btn ghost" data-s="sent">「送付済み」に戻す</button>' : ''}`;
  }
  const stamp = d => S.totals(d, S.db.me.round).sub >= 50000 ? '<p class="sub">紙で渡すときは、税抜5万円以上なので収入印紙が必要です。</p>' : '';
  function slipBox(d) {
    const inv = S.billedBy(d), cash = L.isCash(d);
    return `<div class="st"><span>いまの状態</span>${badge(d)}</div>${inv ? `<a class="btn" href="#/${inv.status === 'draft' ? 'edit' : 'view'}/${inv.id}">請求書 ${esc(inv.no)} を見る</a>` : cash
      ? `${stamp(d)}<button class="btn ghost" data-setpay="credit">「掛売り」に変える</button>`
      : `<a class="btn" href="#/bill/${encodeURIComponent(L.keyOf(d))}">請求書を作る</a><button class="btn ghost" data-setpay="cash">「その場で集金」に変える</button>`}${toDraft}`;
  }
  // 状態の欄の中のボタン。扱ったら true
  function boxClick(b, d, redraw) {
    if (b.dataset.setpay) { d.pay = b.dataset.setpay; d.updated = Date.now(); save(); redraw(); toast(d.pay === 'cash' ? '「その場で集金」にしました' : '「掛売り」にしました'); return true; }
    if (b.dataset.pay === 'new') { payForm([d], redraw); return true; }
    if (b.dataset.pay) { const p = d.payments.find(x => x.id === b.dataset.pay); ask(`${md(p.date)}の入金 ${yen(p.amount)} を取り消しますか？`, '取り消す', () => { L.unpay(d, p.id); save(); redraw(); }); return true; }
    return false;
  }

  // 請求書に入っている伝票を、直したり消したりしようとしたとき
  const locked = d => { const inv = S.billedBy(d); if (!inv) return false;
    modal(`<h2>請求書に入っている伝票です</h2><p>請求書 ${nb(inv.no)} に入っています。直すには、先に請求書の商品の一覧から、この伝票を外してください。</p><button class="btn main" data-x="go">請求書を開く</button>`, { go: () => { go(`#/${inv.status === 'draft' ? 'edit' : 'view'}/${inv.id}`); } }); return true; };
  // 請求書の入力画面で、伝票から入った行を押したとき
  function slipLine(d, l, after) {
    const ls = d.lines.filter(x => x.slip === l.slip);
    modal(`<h2>伝票 ${nb(l.ref)}</h2><ul class="list">${ls.map(x => `<li class="row"><b>${esc(x.name)}</b><span class="sub">${esc(x.qty)}${esc(x.unit)} × ${(S.num(x.price) || 0).toLocaleString('ja-JP')}円　税${x.tax}%</span></li>`).join('')}</ul><p>この伝票の中身は、ここでは直せません。直すときは、いったん外してから伝票を直してください。</p><button class="btn danger" data-x="off">この伝票を請求書から外す</button>`,
      { off: () => { d.lines = d.lines.filter(x => x.slip !== l.slip); after(); } });
  }
  // 手入力の請求書で、同じ得意先に未請求の伝票があれば知らせる(入れ忘れと二重の請求を防ぐ)
  const slipNote = d => { const t = L.twins(d); if (t.length) return `<div class="note warn"><b>同じ内容の伝票があります</b><p>${t.map(s => `伝票 ${nb(s.no)}`).join('、')}と同じ商品が入っています。このままだと、売上が二重に数えられます。</p><button class="btn" data-a="twins">伝票から入れた形にする</button></div>`;
    if (L.cashInv(d)) return ''; const n = d.customer.name.trim() ? L.unbilled(L.keyOf(d)).length : 0; return n ? `<div class="note"><p>この得意先には、まだ請求していない伝票が${n}枚あります。</p><button class="btn" data-a="slips">伝票を入れる</button></div>` : ''; };

  // 伝票で得意先を選んだら、前回と同じ商品を入れられるようにする
  const lastNote = d => { const s = P.lastSlip(d); if (!s) return ''; const ls = S.filled(s).filter(l => !l.discount); return `<div class="note"><p><b>前回 ${nb(md(s.date))}</b><br>${ls.slice(0, 3).map(l => nb(`${l.name} ${l.qty}${l.unit}`)).join('、')}${ls.length > 3 ? ` ほか${ls.length - 3}件` : ''}</p><button class="btn" data-a="again">前回と同じ商品を入れる</button></div>`; };

  function more() {
    head('その他'); const li = (h, i, t) => `<li><a class="row go" href="${h}">${ic(i)}<b class="g">${t}</b>${ic('next')}</a></li>`;
    main.innerHTML = `<ul class="list">${li('#/customers', 'people', '得意先')}${li('#/products', 'box', '商品')}${li('#/settings', 'gear', '設定・バックアップ')}</ul>`;
  }
  return { chooseInvoice, bill, money, account, invoiceBox, slipBox, boxClick, locked, slipLine, slipNote, lastNote, more };
}
