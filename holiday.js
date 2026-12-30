// 銀行の休み(土日、祝日、12月31日〜1月3日)。支払期限の曜日の表示と、期限切れのお知らせに使う
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const at = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
// 国民の祝日。2022年以降の決まり。春分と秋分は、国立天文台の値と合う近似の式で求める(2099年まで)
const memo = new Map();
function holidays(y) {
  if (memo.has(y)) return memo.get(y);
  const nth = (m, n) => 1 + (8 - new Date(y, m - 1, 1).getDay()) % 7 + (n - 1) * 7, leap = Math.floor((y - 1980) / 4);
  const base = [[1, 1], [1, nth(1, 2)], [2, 11], [2, 23], [3, Math.floor(20.8431 + .242194 * (y - 1980) - leap)], [4, 29], [5, 3], [5, 4], [5, 5], [7, nth(7, 3)], [8, 11], [9, nth(9, 3)], [9, Math.floor(23.2488 + .242194 * (y - 1980) - leap)], [10, nth(10, 2)], [11, 3], [11, 23]];
  const own = new Set(base.map(([m, d]) => ymd(new Date(y, m - 1, d)))), all = new Set(own), next = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return ymd(d); };
  // 日曜の祝日は次の祝日でない日が休み。前後を祝日にはさまれた日も休み
  for (const s of own) { if (at(s).getDay() === 0) { let t = next(s, 1); while (own.has(t)) t = next(t, 1); all.add(t); } if (own.has(next(s, 2)) && !own.has(next(s, 1))) all.add(next(s, 1)); }
  memo.set(y, all); return all;
}
export const isHoliday = s => holidays(+s.slice(0, 4)).has(s);
export const bankOff = s => [0, 6].includes(at(s).getDay()) || isHoliday(s) || s.slice(5) === '12-31' || ['01-01', '01-02', '01-03'].includes(s.slice(5));
// その日が休みなら、次に銀行が開く日
export const bankDay = s => { while (bankOff(s)) { const d = at(s); d.setDate(d.getDate() + 1); s = ymd(d); } return s; };
export const week = s => s ? `（${'日月火水木金土'[at(s).getDay()]}${isHoliday(s) ? '・祝' : ''}）` : '';
