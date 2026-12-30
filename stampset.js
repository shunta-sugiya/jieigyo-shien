// 「設定」の印の欄と、写真から印を取り込む画面。ui は app.js の部品
import * as S from './store.js';
import * as T from './stamp.js';
const USE = [['', '使わない'], ['on', '載せる'], ['ask', '書類ごとに選ぶ']];
export function stampSettings(el, ui) {
  const { form, field, esc, toast, save } = ui; let turnNo = 0;
  const F = (label, key, opts) => field(label, key, String(T.config()[key]), { opts }).replace('data-k=', 'data-p=');
  const draw = async () => {
    const c = T.config(), me = S.db.me.name.trim(), photo = c.kind === 'photo', no = ++turnNo, old = T.oldPhoto();
    el.innerHTML = form(F('屋号の印', 'use', USE), ...(c.use ? [F('印の作り方', 'kind', [['text', '文字から作る'], ['photo', '写真から作る']]), ...(photo ? [] : [F('書体', 'font', [['kai', '楷書'], ['min', '明朝']]), F('色', 'color', [['black', '黒'], ['red', '赤'], ['blue', '青']]), F('枠', 'frame', [['true', 'あり'], ['false', 'なし']]), F('高さ', 'tall', [['a', '低い'], ['b', '少し高い'], ['c', '高い']])]), F('大きさ', 'size', [['s', '小さい'], ['m', 'ふつう'], ['l', '大きい']])] : []))
      + (c.use ? `<div class="card stamp"><div id="sp" aria-live="polite"><p class="sub">見本を作っています…</p></div>${photo ? `<label class="btn${c.photo ? '' : ' main'}">${c.photo ? '写真を選び直す' : '印の写真を選ぶ'}<input type="file" id="sf" accept="image/*" hidden></label><p class="sub">白い紙に押した印を、真上から明るい所で撮ってください。写真はこの端末の外に送りません。</p>` : ''}</div>${old !== null ? `<div class="note warn"><b>印の文字を確かめてください</b><p>${old ? `この印は、屋号が「${esc(old)}」のときに取り込んだものです。` : 'この印を取り込んだあとに、屋号が変わりました。'}写真の印の文字は、屋号を変えても変わりません。</p><button class="btn" data-old="new">写真を選び直す</button><button class="btn ghost" data-old="ok">このままでよい</button></div>` : ''}` : '')
      + `<p class="sub foot">${c.use === 'ask' ? '新しい書類は「載せない」から始まり、書類を作る画面で選べます。' : ''}${c.use ? '書類では、印字の屋号の代わりに印を載せます。作った書類の印は、ここを変えても元のままです。' : '使うと、書類の屋号をハンコのような形で載せられます。'}</p>`;
    if (!c.use) return; const show = h => { if (no === turnNo && el.isConnected && document.getElementById('sp')) document.getElementById('sp').innerHTML = h; };
    if (photo && !c.photo) return show('<p class="sub">まだ印がありません。取り込むまでは、屋号を文字で載せます。</p>');
    if (!photo && !me) return show('<p class="sub">上の「屋号」を入れると、見本が出ます。</p>');
    try { const a = await T.ensure(); show(`<div class="paperbit">${T.svg(a, 'z' + T.config().size)}</div>`); }
    catch (e) { console.warn(e.message); show(e instanceof T.NoGlyph ? `<p class="red">「${esc(e.message)}」は、この書体にありません。別の書体を選ぶか、写真から取り込んでください。それまでは、屋号を文字で載せます。</p>` : '<p class="red">書体を読み込めませんでした。電波のよい所で、もう一度開いてください。それまでは、屋号を文字で載せます。</p>'); }
  };
  el.onchange = async e => { const k = e.target.dataset.p;
    if (k) { const v = e.target.value; S.db.stamp = { ...T.config(), [k]: k === 'frame' ? v === 'true' : v }; save(); await draw(); el.querySelector(`[data-p=${k}]`)?.focus({ preventScroll: true }); return; }
    if (e.target.id === 'sf') { const f = e.target.files[0]; e.target.value = ''; if (!f) return; let src; try { src = await T.openPhoto(f); } catch { return toast('この写真は読み込めませんでした'); } photoSheet(src, ui, draw); } };
  el.onclick = e => { const o = e.target.closest('[data-old]')?.dataset.old; if (o === 'new') el.querySelector('#sf').click(); if (o === 'ok') { S.db.stamp.photo = { ...S.db.stamp.photo, name: S.db.me.name.trim() }; save(); draw(); } };
  draw(); return draw;
}
function photoSheet(orig, { modal, toast, save, CANCEL, dlg }, done) {
  let quarter = 0, tilt = 0, power = 5, area = null, src = orig, art = null, tm, scale = 1;
  modal(`<h2>印を取り込む</h2><p>印のまわりを指で囲むと、その中だけを使います。</p><canvas id="pc" aria-label="印の写真"></canvas><div class="two"><button class="btn" data-x="turn">90度回す</button><button class="btn" data-x="all">全体を使う</button></div>
    <label class="sl"><span>傾き</span><input type="range" id="pt" min="-10" max="10" step="0.5" value="0"></label><label class="sl"><span>濃さ</span><input type="range" id="pp" min="1" max="9" step="1" value="5"></label>
    <p class="sub">できあがり</p><div class="paperbit" id="po"></div>${CANCEL}<button class="btn main" data-x="ok">この印を使う</button>`, {
    turn: () => { quarter = (quarter + 90) % 360; area = null; redo(); return false; }, all: () => { area = null; paint(); make(); return false; }, cancel: () => { },
    ok: () => { if (!art) { toast('印が見つかりません。印のまわりを指で囲んでください'); return false; } S.db.stamp = { ...T.config(), kind: 'photo', photo: art }; save(); done(); } }, '');
  const pc = document.getElementById('pc'), po = document.getElementById('po'), g = pc.getContext('2d');
  const paint = r => { const a = r || area; g.drawImage(src, 0, 0, pc.width, pc.height); if (!a) return; const [x, y, w, h] = [a.x, a.y, a.w, a.h].map(v => v * scale); g.fillStyle = '#0007'; g.beginPath(); g.rect(0, 0, pc.width, pc.height); g.rect(x, y, w, h); g.fill('evenodd'); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(x, y, w, h); };
  const make = () => { art = T.cut(src, area, power, S.db.me.name.trim()); po.innerHTML = art ? T.svg(art, 'z' + T.config().size) : '<p class="sub">印が見つかりません。印のまわりを指で囲むか、濃さを上げてください。</p>'; };
  const redo = () => { src = quarter || tilt ? T.turn(orig, quarter + tilt) : orig; scale = Math.min(1, 700 / src.width, 560 / src.height); pc.width = Math.round(src.width * scale); pc.height = Math.round(src.height * scale); paint(); make(); };
  const soon = () => { clearTimeout(tm); tm = setTimeout(() => pc.isConnected && redo(), 120); };
  document.getElementById('pt').oninput = e => { e.stopPropagation(); tilt = +e.target.value; area = null; soon(); }; document.getElementById('pp').oninput = e => { e.stopPropagation(); power = +e.target.value; soon(); };
  // 指でなぞって範囲を選ぶ。シートを閉じる動きとは分ける
  let from = null; const at = e => { const b = pc.getBoundingClientRect(); return { x: Math.max(0, Math.min(src.width, (e.clientX - b.left) / b.width * src.width)), y: Math.max(0, Math.min(src.height, (e.clientY - b.top) / b.height * src.height)) }; };
  const rect = p => ({ x: Math.min(from.x, p.x), y: Math.min(from.y, p.y), w: Math.abs(p.x - from.x), h: Math.abs(p.y - from.y) });
  for (const t of ['touchstart', 'touchmove']) dlg.querySelectorAll('#pc,.sl').forEach(x => x.addEventListener(t, e => e.stopPropagation(), { passive: true }));
  pc.onpointerdown = e => { from = at(e); pc.setPointerCapture(e.pointerId); }; pc.onpointermove = e => { if (from) paint(rect(at(e))); };
  pc.onpointerup = e => { if (!from) return; const r = rect(at(e)); from = null; if (r.w > 20 && r.h > 12) area = r; paint(); make(); }; pc.onpointercancel = () => { from = null; paint(); };
  redo();
}
