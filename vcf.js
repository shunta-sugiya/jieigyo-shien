// iPhoneの「連絡先」から書き出したファイル(vCard 2.1 / 3.0 / 4.0)を読む。使わない情報(写真、誕生日、メモなど)は捨てる
import { telHyphen, zipHyphen } from './tel.js';
export function decode(buf) {
  const b = new Uint8Array(buf), t = (c, o) => new TextDecoder(c, o).decode(b);
  if (b[0] === 0xFF && b[1] === 0xFE) return t('utf-16le'); if (b[0] === 0xFE && b[1] === 0xFF) return t('utf-16be');
  try { return t('utf-8', { fatal: true }); } catch { return t('shift_jis'); }
}
const split = (s, c) => { const out = ['']; for (let i = 0; i < s.length; i++) { if (s[i] === '\\' && i + 1 < s.length) { out[out.length - 1] += s[i] + s[++i]; } else if (s[i] === c) out.push(''); else out[out.length - 1] += s[i]; } return out; };
const clean = s => s.replace(/\\n/gi, ' ').replace(/\\(.)/g, '$1').replace(/[\s\u3000]+/g, ' ').trim();
function qp(s, charset) { const b = []; for (let i = 0; i < s.length; i++) { if (s[i] === '=' && /^[0-9a-f]{2}$/i.test(s.slice(i + 1, i + 3))) { b.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; } else b.push(...new TextEncoder().encode(s[i])); }
  try { return new TextDecoder(charset || 'utf-8').decode(new Uint8Array(b)); } catch { return s; } }
// 空白や括弧を除き、国番号の +81 を 0 に直す。もとの区切りがハイフンだけなら残す
function phone(s) { s = clean(s).normalize('NFKC').replace(/^tel:/i, '').replace(/[‐‑–—−ー]/g, '-').replace(/^\+81[\s-]*(?:\(0\))?0?/, '0').split(/[;,]/)[0]; return /^[\d-]+$/.test(s) && s.includes('-') ? s : telHyphen(s.replace(/[^\d+#*]/g, '')); }
export function parseCards(text) {
  // 折り返された行をつなぐ
  const lines = []; let q = false; for (const l of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) { if (q) lines[lines.length - 1] += l; else if (/^[ \t]/.test(l) && lines.length) lines[lines.length - 1] += l.slice(1); else lines.push(l);
    const cur = lines.at(-1); q = /^[^:]*QUOTED-PRINTABLE/i.test(cur) && cur.endsWith('='); if (q) lines[lines.length - 1] = cur.slice(0, -1); }
  const cards = []; let c = null;
  for (const l of lines) {
    if (/^BEGIN:VCARD/i.test(l)) { c = { tel: [], fax: [], email: [], adr: [], n: '', fn: '', org: '' }; continue; }
    if (!c) continue; if (/^END:VCARD/i.test(l)) { cards.push(c); c = null; continue; }
    const m = /^(?:[\w-]+\.)?([\w-]+)((?:;(?:"[^"]*"|[^:"])*)?):(.*)$/s.exec(l); if (!m) continue;
    const key = m[1].toUpperCase(), par = m[2].toUpperCase(); if (!['N', 'FN', 'ORG', 'TEL', 'EMAIL', 'ADR', 'X-PHONETIC-LAST-NAME', 'X-PHONETIC-FIRST-NAME', 'X-PHONETIC-ORG'].includes(key)) continue;
    const v = /QUOTED-PRINTABLE/.test(par) ? qp(m[3], /CHARSET=([\w-]+)/.exec(par)?.[1]) : m[3], work = /WORK|MAIN/.test(par) ? 0 : 1;
    if (key === 'N') { const p = split(v, ';').map(clean); c.n = [p[0], p[1]].filter(Boolean).join(' '); }
    else if (key.startsWith('X-PHONETIC')) c[{ 'X-PHONETIC-LAST-NAME': 'kl', 'X-PHONETIC-FIRST-NAME': 'kf', 'X-PHONETIC-ORG': 'ko' }[key]] = clean(v);
    else if (key === 'FN') c.fn = clean(v);
    else if (key === 'ORG') c.org = split(v, ';').map(clean).filter(Boolean).join(' ');
    else if (key === 'TEL') { const p = phone(v); if (p) c[/FAX/.test(par) ? 'fax' : 'tel'].push([work, p]); }
    else if (key === 'EMAIL') { const p = clean(v); if (p) c.email.push([work, p]); }
    else { const p = split(v, ';').map(clean), country = /^(日本|japan|jp)?$/i.test(p[6] || ''); c.adr.push([work, { zip: zipHyphen(p[5] || ''), address: [p[4], p[3], p[2] && p[1] ? `${p[2]} ${p[1]}` : p[2] || p[1]].filter(Boolean).join(country ? '' : ' ') }]); }
  }
  const best = a => a.map((x, i) => [x[0], i, x[1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1])[0]?.[2];
  return cards.map(c => { const person = c.n || (c.fn !== c.org ? c.fn : ''), a = best(c.adr) || {}, personKana = [c.kl, c.kf].filter(Boolean).join(' '), orgKana = c.ko || '';
    return { org: c.org, person, personKana, orgKana, kana: c.org ? orgKana : personKana, name: c.org || person, honor: c.org ? '御中' : '様', zip: a.zip || '', address: a.address || '', tel: best(c.tel) || '', fax: best(c.fax) || '', email: best(c.email) || '' }; });
}
const plain = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/株式会社|有限会社|合同会社|\((株|有|同)\)|[\s・,.-]/g, '');
const num = s => String(s ?? '').normalize('NFKC').replace(/\D/g, '');
// 登録済みの同じ相手を探す。名前(株式会社などの違いは無視)、電話、FAX、メールのどれかが同じなら同じ相手とみなす
export const same = (list, c) => list.find(o => plain(o.name) === plain(c.name) && plain(c.name)) || list.find(o => (num(c.tel) && num(o.tel) === num(c.tel)) || (num(c.fax) && num(o.fax) === num(c.fax)) || (c.email && o.email.trim().toLowerCase() === c.email.toLowerCase()));
const sameName = (list, c) => list.find(o => plain(o.name) && plain(o.name) === plain(c.name));
// 取り込むときの相手。sep(別の相手として登録する)なら、名前が同じときだけ同じ相手とみなす
export const target = (list, c) => c.sep ? sameName(list, c) : same(list, c);
// 名前は違うのに電話番号などが同じ相手を、登録済みと、同じファイルの前の連絡先から探す。{ o, file: ファイルの中の相手か, why: 同じ項目(名前が同じなら空) }
export function twin(list, cards) {
  const names = new Map(), keys = new Map(), of = c => [['電話番号', num(c.tel) && 't' + num(c.tel)], ['FAX番号', num(c.fax) && 'f' + num(c.fax)], ['メール', c.email && 'm' + c.email.trim().toLowerCase()]].filter(x => x[1]);
  return cards.map(c => {
    const n = plain(c.name), reg = same(list, c); let r = null;
    if (reg) r = n && plain(reg.name) === n ? null : { o: reg, file: false, why: of(c).find(([, k]) => of(reg).some(x => x[1] === k))?.[0] || '電話番号' };
    else if (names.has(n)) r = { o: names.get(n), file: true, why: '' };
    else { const h = of(c).find(([, k]) => keys.has(k)); if (h) r = { o: keys.get(h[1]), file: true, why: h[0] }; }
    if (n && !names.has(n)) names.set(n, c); for (const [, k] of of(c)) if (!keys.has(k)) keys.set(k, c);
    return r;
  });
}
// 空いている項目だけを返す。郵便番号と住所は、別の場所どうしが混ざらないように組で見る
export function gaps(o, c) {
  const g = {}; for (const k of ['tel', 'fax', 'email']) if (!o[k].trim() && c[k]) g[k] = c[k];
  if (!(o.kana || '').trim() && c.kana && plain(o.name) === plain(c.name)) g.kana = c.kana;
  const za = o.zip.trim(), ad = o.address.trim();
  if (!za && c.zip && (!ad || plain(ad) === plain(c.address))) g.zip = c.zip;
  if (!ad && c.address && (!za || num(za) === num(c.zip))) g.address = c.address;
  return g;
}
