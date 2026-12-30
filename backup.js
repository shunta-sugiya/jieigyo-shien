// バックアップの保存と、しばらく保存していないときのお知らせ
import * as S from './store.js';
export const LATER = 3; // 「あとで」を押したら、この日数は出さない
const DAYS = 14, DAY = 864e5;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// 保存したあとに変わったかを見るための印。入力の途中かどうかや、バックアップの記録そのものは数えない
function mark() { const { lastBackup, backupMark, backupLater, editing, ...x } = S.db; let a = 5381, b = 52711; for (const c of JSON.stringify(x)) { const n = c.codePointAt(0); a = a * 33 ^ n; b = b * 31 ^ n; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
// 知らせるなら { days: 前回からの日数 }。一度も保存していなければ、最初の書類からの日数
export function due(now = Date.now()) {
  const { lastBackup: last, docs } = S.db; if (!docs.length || now < (S.db.backupLater || 0)) return null;
  const from = last ? new Date(last + 'T00:00').getTime() : Math.min(...docs.map(d => d.updated)), days = Math.floor((now - from) / DAY);
  if (days < DAYS) return null;
  return !last || (S.db.backupMark ? S.db.backupMark !== mark() : docs.some(d => d.updated > from)) ? { days, first: !last } : null;
}
export function later() { S.db.backupLater = Date.now() + LATER * DAY; return S.save(); }
// iPhoneの共有画面(なければダウンロード)に渡す。途中でやめたら false。やめたときは保存済みにしない
export async function backup() {
  const day = S.ymd(), m = mark(), f = new File([JSON.stringify({ ...S.db, lastBackup: day, backupMark: m, backupLater: 0 })], `請求書アプリ_バックアップ_${day}.json`, { type: 'application/json' });
  let can = false; try { can = isIOS && navigator.canShare?.({ files: [f] }); } catch { }
  if (can) { try { await navigator.share({ files: [f] }); } catch (x) { if (x.name === 'AbortError') return false; throw x; } }
  else { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
  Object.assign(S.db, { lastBackup: day, backupMark: m, backupLater: 0 }); S.save(); return true;
}
export const guide = isIOS ? `<p>次の画面で、iPhoneの外に残る保存先を選んでください。iPhoneの中だけに置くと、故障や紛失のときに一緒になくなります。</p>
  <b>iCloud Driveに保存する</b><ol class="steps"><li>「“ファイル”に保存」を選ぶ</li><li>保存先を「iCloud Drive」にして「保存」を押す</li></ol><b>メールで送る</b><ol class="steps"><li>「メール」を選ぶ</li><li>自分や家族に送る</li></ol>`
  : '<p>ファイルを保存します。この端末の故障や紛失に備えて、USBメモリーやメールなど、別の場所にも写してください。</p>';
