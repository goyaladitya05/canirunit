const QUANT_RE = /^(I?Q\d\w*|TQ\d\w*|BF16|F16|FP16|F32|MXFP4\w*)$/i;

// [label, bits/weight, matches a shipped row's label]; skipped when the repo ships that format
const PRECISIONS = [
  ['FP32', 32, /^F(P)?32$/], ['FP16', 16, /^F(P)?16$/], ['BF16', 16, /^BF16$/],
  ['FP8', 8, /^FP8/], ['INT8', 8, /INT8|8-bit/], ['INT4', 4.5, /INT4|4-bit/],
];
// Typical llama.cpp bits/weight, estimated for repos without GGUF files
const GGUF_QUANTS = [['Q8_0', 8.5], ['Q6_K', 6.56], ['Q5_K_M', 5.69], ['Q4_K_M', 4.85], ['Q3_K_M', 3.91], ['Q2_K', 3.35]];

export function parseModel(id, info, config, configFrom) {
  const c = config ? { ...config, ...config.text_config } : null;
  const total = info.safetensors?.total || info.gguf?.total;
  const params = total ? total / 1e9 : paramsFromName(id);
  const active = activeParams(id, c, params);

  const files = (info.siblings || []).filter(f => f.size > 0);
  const rows = ggufRows(files);
  const native = nativeRow(info, files, configFrom === id ? c : null);
  if (native) rows.push(native);

  for (const r of rows) r.bpw = params ? r.bytes * 8 / (params * 1e9) : null;
  if (params) {
    const shipped = rows.map(r => r.label);
    for (const [label, bpw, re] of PRECISIONS) {
      if (!shipped.some(l => re.test(l))) rows.push(estimate(label, bpw, params, false));
    }
    if (!rows.some(r => r.gguf)) {
      for (const [label, bpw] of GGUF_QUANTS) rows.push(estimate(label, bpw, params, true));
    }
  }
  rows.sort((a, b) => b.bytes - a.bytes);

  return {
    id,
    params,
    paramsFromName: !total && params != null,
    activeShare: active && params ? active / params : 1,
    active,
    arch: c?.model_type || info.gguf?.architecture || null,
    maxCtx: info.gguf?.context_length || c?.max_position_embeddings || c?.n_positions
      || c?.max_seq_len || c?.seq_length || null,
    kv: c ? kvShape(c) : null,
    configFrom: configFrom || null,
    rows,
  };
}

function estimate(label, bpw, params, gguf) {
  return { key: label, label, bpw, bytes: params * 1e9 * bpw / 8, gguf, est: true };
}

function paramsFromName(id) {
  const m = id.split('/').pop().match(/(?:^|[-_.])(\d+(?:\.\d+)?)([bBmM])(?![a-zA-Z])/);
  if (!m) return null;
  return /m/i.test(m[2]) ? m[1] / 1000 : +m[1];
}

// MoE active params, in billions
function activeParams(id, c, params) {
  const named = id.match(/-A(\d+(?:\.\d+)?)B(?![a-z])/);  // e.g. Qwen3-30B-A3B
  if (named) return +named[1];
  if (!c || !params) return null;
  const experts = c.num_local_experts ?? c.num_experts ?? c.n_routed_experts;
  const perToken = c.num_experts_per_tok ?? c.experts_per_token;
  const inter = c.moe_intermediate_size ?? c.intermediate_size;
  const layers = c.num_hidden_layers;
  if (!(experts > 1 && perToken && inter && c.hidden_size && layers)) return null;
  const moeLayers = layers - (c.first_k_dense_replace ?? 0) + (c.num_nextn_predict_layers ?? 0);
  const perExpert = moeLayers * 3 * c.hidden_size * inter / 1e9;  // gate, up and down projections
  const a = params - perExpert * (experts - perToken);
  return a > 0 && a < params ? a : null;
}

// KV elements per token: full-attention vs sliding-window layers
function kvShape(c) {
  const layers = c.num_hidden_layers ?? c.n_layer ?? c.num_layers;
  const heads = c.num_attention_heads ?? c.n_head;
  const hidden = c.hidden_size ?? c.n_embd ?? c.d_model;
  if (!layers || !heads || !hidden) return null;

  // MLA (DeepSeek, Kimi) caches one compressed latent per layer
  if (c.kv_lora_rank) return { full: layers * (c.kv_lora_rank + (c.qk_rope_head_dim ?? 64)), swa: 0, window: 0 };

  const kvHeads = c.num_key_value_heads ?? c.num_kv_heads ?? (c.multi_query ? 1 : heads);
  const perLayer = 2 * kvHeads * (c.head_dim ?? hidden / heads);

  // Linear-attention/SSM layers keep a small fixed state; skip them
  let full = layers, swa = 0;
  const types = c.layer_types ?? c.layers_block_type;
  if (Array.isArray(types)) {
    swa = types.filter(t => t === 'sliding_attention').length;
    full = types.filter(t => t === 'full_attention' || t === 'attention').length;
  } else if (c.full_attention_interval) {
    full = Math.floor(layers / c.full_attention_interval);
  } else if (c.attn_layer_period) {
    full = Math.floor(layers / c.attn_layer_period);
  } else if (c.sliding_window && c.sliding_window_pattern) {
    full = Math.floor(layers / c.sliding_window_pattern);
    swa = layers - full;
  } else if (c.model_type === 'gemma2') {
    full = Math.ceil(layers / 2);
    swa = layers - full;
  } else if (/^(mamba|rwkv)/.test(c.model_type || '')) {
    full = 0;
  }
  return { full: full * perLayer, swa: swa * perLayer, window: c.sliding_window || 0 };
}

function ggufRows(files) {
  const groups = new Map();
  for (const f of files) {
    const name = f.rfilename.split('/').pop();
    if (!/\.gguf$/i.test(name) || /mmproj|imatrix/i.test(name)) continue;
    const label = ggufQuant(name);
    const row = groups.get(label) || { key: label, label, bytes: 0, gguf: true };
    row.bytes += f.size;  // sharded files add up
    groups.set(label, row);
  }
  return [...groups.values()];
}

function ggufQuant(name) {
  const base = name.replace(/\.gguf$/i, '').replace(/-\d+-of-\d+$/, '');
  const parts = base.split(/[-.]/).reverse();
  return (parts.find(p => QUANT_RE.test(p)) || base).toUpperCase();
}

function nativeRow(info, files, c) {
  const root = files.filter(f => !f.rfilename.includes('/'));
  let weights = root.filter(f => f.rfilename.endsWith('.safetensors'));
  // Mistral repos ship the same weights twice
  if (weights.some(f => !f.rfilename.startsWith('consolidated'))) {
    weights = weights.filter(f => !f.rfilename.startsWith('consolidated'));
  }
  if (!weights.length) weights = root.filter(f => /^pytorch_model.*\.bin$/.test(f.rfilename));
  if (!weights.length) return null;
  const label = nativeLabel(info, c);
  return { key: label, label, bytes: weights.reduce((s, f) => s + f.size, 0), gguf: false };
}

const METHODS = { gptq: 'GPTQ', awq: 'AWQ', fp8: 'FP8', bitsandbytes: 'bnb', mxfp4: 'MXFP4', 'compressed-tensors': 'Compressed' };
const DTYPES = { bfloat16: 'BF16', float16: 'FP16', float32: 'FP32', BF16: 'BF16', F16: 'FP16', F32: 'FP32' };

function nativeLabel(info, c) {
  const q = c?.quantization_config;
  if (q?.quant_method) {
    const bits = q.bits ?? q.w_bit ?? (q.load_in_4bit ? 4 : q.load_in_8bit ? 8 : null);
    const method = METHODS[q.quant_method] || q.quant_method.toUpperCase();
    return bits ? `${method} ${bits}-bit` : method;
  }
  if ((info.tags || []).includes('mlx')) {
    const bits = c?.quantization?.bits;
    return bits ? `MLX ${bits}-bit` : 'MLX';
  }
  const dtype = c?.torch_dtype ?? c?.dtype;
  if (DTYPES[dtype]) return DTYPES[dtype];
  const counts = Object.entries(info.safetensors?.parameters || {}).sort((a, b) => b[1] - a[1]);
  return DTYPES[counts[0]?.[0]] || counts[0]?.[0] || 'Original';
}
