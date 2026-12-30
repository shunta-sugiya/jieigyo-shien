// 重い計算を画面と分けて動かす。型は一度だけ取り込み、端末に残す
import * as ort from './vendor/ort.wasm.min.mjs';
import { readSlip, setChars } from './reader.js';
const CACHE = 'scan-1', at = p => new URL(p, import.meta.url).href;
async function get(p, tell) {
  const c = await caches.open(CACHE).catch(() => null); let r = await c?.match(at(p));
  if (!r) { const f = await fetch(at(p)); if (!f.ok) throw new Error('読み取りの部品を取り込めませんでした'); const parts = []; let n = 0; const rd = f.body.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; tell(n); }
    r = new Response(new Blob(parts), { headers: { 'content-type': f.headers.get('content-type') || '' } }); await c?.put(at(p), r.clone()).catch(() => {}); } else tell(+Infinity);
  return new Uint8Array(await r.arrayBuffer());
}
let ready;
async function start() {
  const F = [['model/PP-OCRv6_det_small.onnx', 9.9e6], ['model/PP-OCRv6_rec_small.onnx', 21.2e6], ['vendor/ort-wasm-simd-threaded.wasm', 14.8e6], ['model/chars.json', 1e5]], got = F.map(() => 0), all = F.reduce((a, f) => a + f[1], 0);
  const [det, rec, wasm, chars] = await Promise.all(F.map(([p, z], i) => get(p, n => { got[i] = Math.min(n, z); postMessage({ load: got.reduce((a, b) => a + b) / all }); })));
  setChars(JSON.parse(new TextDecoder().decode(chars)));
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm.buffer; ort.env.wasm.wasmPaths = at('vendor/');
  const o = { executionProviders: ['wasm'] }, d = await ort.InferenceSession.create(det, o), r = await ort.InferenceSession.create(rec, o);
  const run = async (s, a, h, w) => Object.values(await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', a, [1, 3, h, w]) }))[0];
  return { det: async (a, h, w) => (await run(d, a, h, w)).data, rec: (a, h, w) => run(r, a, h, w) };
}
const box = b => b && { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, k: b.k, mx: b.mx, text: b.r?.text };
onmessage = async ({ data: { im, customers, products, prices, today } }) => {
  try {
    ready ||= start(); const m = await ready.catch(e => { ready = null; throw e; }), t0 = performance.now();
    const v = await readSlip(im, m, { customers, products, today, priceOf: (c, p) => { const r = prices.find(x => x.c === c?.id && x.p === p.id); return Number(String(r ? r.price : p.price ?? '').replace(/,/g, '') || NaN); } }, p => postMessage({ step: p }));
    postMessage({ done: { ...v, sec: (performance.now() - t0) / 1000, custBox: box(v.custBox), dateBox: box(v.dateBox), boxes: v.boxes.map(box), lines: v.lines.map(l => ({ ...l, b: box(l.b), box: { q: box(l.box.q), p: box(l.box.p), a: box(l.box.a) } })) } });
  } catch (e) { postMessage({ fail: e.message || String(e) }); }
};
