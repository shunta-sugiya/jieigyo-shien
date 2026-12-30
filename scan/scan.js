// 伝票の読み取りのお試し。読むだけで、伝票の登録はしない
const $ = s => document.querySelector(s), main = $('#main'), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const KEY = 'jieigyo-shien-scan', p2 = n => String(n).padStart(2, '0'), today = (d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`)(new Date());
const app = (() => { try { const d = JSON.parse(localStorage.getItem('jieigyo-shien-v1')); return d?.customers?.length && d.products?.length ? d : null; } catch { return null; } })();
let mine = { c: '', p: '' }; try { mine = { ...mine, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* 初めて */ }
const list = s => [...new Set(s.split('\n').map(x => x.trim()).filter(Boolean))].map(name => ({ id: name, name }));
let worker, photo;

function home(msg = '') {
  main.innerHTML = `${msg ? `<div class="note warn">${esc(msg)}</div>` : ''}<p>紙の伝票を写真に撮ると、得意先、日付、商品、数量、単価を読み取ります。</p>
  <p class="sub">写真はこのiPhoneの中だけで読み、どこにも送りません。これはお試しなので、伝票は登録されません。</p>
  ${app ? `<p>アプリに登録した得意先${app.customers.length}件と商品${app.products.length}件に照らして読みます。</p>` : `<h2>伝票に出てくる名前</h2><div class="card"><label class="lbl" for="nc">得意先（1行に1件）</label><textarea id="nc" class="names" placeholder="喫茶みほん&#10;見本ベーカリー">${esc(mine.c)}</textarea>
  <label class="lbl" for="np">商品（1行に1件）</label><textarea id="np" class="names" placeholder="ブレンド&#10;モカ">${esc(mine.p)}</textarea></div><p class="sub">伝票に書くとおりの名前で入れてください。試す伝票にない名前も混ぜると、実際に近くなります。</p>`}
  <button class="btn main" id="go">写真を撮る・選ぶ</button><p class="sub">初めて読むときだけ、読み取りの部品（約46MB）を取り込みます。Wi-Fiのある所をおすすめします。</p>`;
  $('#go').onclick = () => { if (!app) { mine = { c: $('#nc').value, p: $('#np').value }; try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch { /* 残せなくても試せる */ } if (!list(mine.c).length || !list(mine.p).length) return home('得意先と商品の名前を、1件以上入れてください。'); } $('#pick').click(); };
}
$('#pick').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  main.innerHTML = '<p id="say" role="status">写真を開いています</p><div class="bar"><i></i></div>';
  try {
    const u = URL.createObjectURL(f), img = new Image(); img.src = u; await img.decode(); const s = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    photo = document.createElement('canvas'); photo.width = Math.round(img.naturalWidth * s); photo.height = Math.round(img.naturalHeight * s);
    const x = photo.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, photo.width, photo.height); URL.revokeObjectURL(u);
    const d = x.getImageData(0, 0, photo.width, photo.height);
    worker ||= new Worker('worker.js', { type: 'module' });
    worker.onerror = () => { worker = null; home('読み取りを始められませんでした。iPhoneのソフトウェアが古い場合は、新しくしてからお試しください。'); };
    worker.onmessage = ({ data: m }) => { const bar = v => { $('.bar i').style.width = Math.round(v * 100) + '%'; };
      if ('load' in m) { $('#say').textContent = '読み取りの部品を用意しています'; bar(m.load); } else if ('step' in m) { $('#say').textContent = '読み取っています'; bar(m.step); }
      else if (m.fail) home('読み取れませんでした。' + m.fail); else show(m.done); };
    worker.postMessage({ im: { data: d.data, w: d.width, h: d.height }, today, ...(app ? { customers: app.customers.map(c => ({ id: c.id, name: c.name })), products: app.products.map(p => ({ id: p.id, name: p.name, price: p.price })), prices: app.prices || [] } : { customers: list(mine.c), products: list(mine.p), prices: [] }) }, [d.data.buffer]);
  } catch { home('この写真は開けませんでした。別の写真でお試しください。'); }
};
// 写真のその部分だけを切り出す
function crop(bs) {
  const c = document.createElement('canvas'); c.className = 'crop'; bs = bs.filter(Boolean); if (!bs.length) return null;
  const ys = bs.flatMap(b => [b.x0, b.x1].flatMap(x => [b.y0 + b.k * (x - b.mx), b.y1 + b.k * (x - b.mx)])), m = 10, x = Math.max(0, Math.min(...bs.map(b => b.x0)) - m), y = Math.max(0, Math.min(...ys) - m), w = Math.min(photo.width, Math.max(...bs.map(b => b.x1)) + m) - x, h = Math.min(photo.height, Math.max(...ys) + m) - y;
  c.width = w; c.height = h; c.getContext('2d').drawImage(photo, x, y, w, h, 0, 0, w, h); return c;
}
const yen = n => '¥' + n.toLocaleString('ja-JP'), jp = s => { const [y, m, d] = s.split('-').map(Number); return `${y}年${m}月${d}日`; };
function show(v) {
  if (!v.boxes.length) return home('文字が見つかりませんでした。明るい所で、伝票を大きく写してください。');
  const tag = ok => ok ? '' : '<span class="tag sent">確かめる</span>', cells = [
    ['得意先', v.custSure, v.customer ? esc(v.customer.name) : '読めませんでした', '', [v.custBox]],
    ['納品日', v.dateSure, v.date ? jp(v.date) : '読めませんでした', '', [v.dateBox]]];
  const lines = v.lines.map((l, i) => [`商品${i + 1}`, l.sure.name && l.sure.qty && l.sure.price, l.prod ? esc(l.prod.name) : '登録にない商品', `${l.qty ?? '？'} × ${l.price ? yen(l.price) : '？'}${l.qty && l.price ? ` ＝ ${yen(l.qty * l.price)}` : ''}`, [l.b], [l.box.q, l.box.p, l.box.a]]);
  main.innerHTML = '<h2>読み取った内容</h2><div class="form" id="a"></div><h2>商品</h2><div class="form" id="b"></div><div id="c"></div>';
  const put = (to, rows) => { for (const [cap, ok, big, small, bs, ns] of rows) { const d = document.createElement('div'); d.className = 'cell'; d.innerHTML = `<div class="cap"><span>${cap}</span>${tag(ok)}</div><strong>${big}</strong>${small ? `<span class="qp">${small}</span>` : ''}`; const c = crop(bs), n = ns && crop(ns); if (c) d.children[0].after(c); if (n) d.lastChild.before(n); to.append(d); } };
  put($('#a'), cells); if (lines.length) put($('#b'), lines); else $('#b').innerHTML = '<div class="cell">商品の行が見つかりませんでした。</div>';
  $('#c').innerHTML = `<div class="sum t"><span>合計</span><span>${yen(v.sum)}</span></div><p class="${v.totalOk ? 'sub' : 'warn'}">${v.totalOk ? '写真の合計と一致しました。' : '写真の合計とは照らし合わせられませんでした。'}</p>
  <button class="btn main" id="next">別の伝票を読む</button><details><summary>写真と、読んだ文字のまま</summary><div id="ph"></div><p class="sub">${v.boxes.map(b => esc(b.text)).filter(Boolean).join('　')}</p></details><p class="sub">読み取り ${v.sec.toFixed(1)}秒</p>`;
  photo.id = 'photo'; $('#ph').append(photo); $('#next').onclick = () => home(); scrollTo(0, 0);
}
home();
