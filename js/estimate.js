const GB = 1e9;

// Bytes per element: f16, llama.cpp q8_0, q4_0
export const KV_BYTES = { f16: 2, q8: 1.0625, q4: 0.5625 };

const EFFICIENCY = 0.7;     // share of peak memory bandwidth runtimes reach at batch size 1
const OS_RESERVE = 4 * GB;  // system RAM left for the OS and other apps

export function memory(model, row, ctx, kvType) {
  const k = model.kv;
  const kv = k ? (k.full * ctx + k.swa * Math.min(ctx, k.window || ctx)) * KV_BYTES[kvType] : 0;
  const overhead = 0.5 * GB + 0.05 * row.bytes;  // driver context + compute buffers
  return { weights: row.bytes, kv, overhead, total: row.bytes + kv + overhead };
}

// Speed is memory-bound: bandwidth / bytes read per token
export function fit(model, row, mem, rig) {
  const ramFree = Math.max(0, rig.ram.gb * GB - OS_RESERVE);
  const perToken = row.bytes * model.activeShare + mem.kv;
  const speed = bw => bw * GB * EFFICIENCY / perToken;

  if (!rig.gpu) {
    return mem.total <= ramFree
      ? { status: 'cpu', tps: speed(rig.ram.bw), capacity: ramFree, ramFree }
      : { status: 'no', capacity: ramFree, ramFree };
  }

  const vram = rig.gpu.vram * rig.count * GB;
  // llama.cpp layer split adds memory, not speed; tensor parallel scales
  const bw = rig.gpu.bw * (rig.count > 1 && !row.gguf ? rig.count * 0.8 : 1);

  if (mem.total <= vram) {
    return { status: mem.total > 0.9 * vram ? 'tight' : 'gpu', tps: speed(bw), capacity: vram, ramFree };
  }
  if (row.gguf && !rig.gpu.unified && mem.total <= vram + ramFree) {
    const share = Math.max(0, (vram - mem.overhead) / (mem.weights + mem.kv));
    const seconds = perToken * (share / bw + (1 - share) / rig.ram.bw) / (GB * EFFICIENCY);
    return { status: 'offload', share, tps: 1 / seconds, capacity: vram, ramFree };
  }
  return { status: 'no', capacity: vram, ramFree };
}

// Past ~8 bits/weight quality gains are negligible
const quality = r => Math.min(r.row.bpw ?? 16, 8.5);

const better = (b, a) => quality(b) - quality(a) || (a.row.est ? 1 : 0) - (b.row.est ? 1 : 0) || a.row.bytes - b.row.bytes;
const pickMax = list => list.reduce((a, b) => (better(b, a) > 0 ? b : a));

// Below ~3.5 bits quality drops sharply, so offloading a 4-5 bit quant beats a 2-bit one in VRAM
export function best(results) {
  let runs = results.filter(r => r.fit.status !== 'no');
  // Recommend files the repo ships whenever one of them runs
  if (runs.some(r => !r.row.est)) runs = runs.filter(r => !r.row.est);
  const onGpu = runs.filter(r => r.fit.status === 'gpu' || r.fit.status === 'tight');
  const decent = onGpu.filter(r => quality(r) >= 3.5);
  if (decent.length) return pickMax(decent);
  const mid = runs.filter(r => quality(r) >= 3.5 && quality(r) <= 5.2);
  if (mid.length) return pickMax(mid);
  if (onGpu.length) return pickMax(onGpu);
  return runs.length ? runs.reduce((a, b) => (b.row.bytes < a.row.bytes ? b : a)) : null;
}
