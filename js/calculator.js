export const QUANTIZATIONS = [
  // Standard formats
  { key: 'fp32',      label: 'FP32',       bpw: 32,   family: 'standard' },
  { key: 'fp16',      label: 'FP16',       bpw: 16,   family: 'standard' },
  { key: 'bf16',      label: 'BF16',       bpw: 16,   family: 'standard' },
  { key: 'int8',      label: 'INT8',       bpw: 8,    family: 'standard' },
  { key: 'int4',      label: 'INT4',       bpw: 4,    family: 'standard' },

  // GGUF formats (ordered highest quality → lowest)
  { key: 'Q8_0',      label: 'Q8_0',       bpw: 8.5,  family: 'gguf' },
  { key: 'Q6_K',      label: 'Q6_K',       bpw: 6.59, family: 'gguf' },
  { key: 'Q5_K_M',    label: 'Q5_K_M',     bpw: 5.69, family: 'gguf' },
  { key: 'Q5_K_S',    label: 'Q5_K_S',     bpw: 5.54, family: 'gguf' },
  { key: 'Q5_0',      label: 'Q5_0',       bpw: 5.54, family: 'gguf' },
  { key: 'Q4_K_M',    label: 'Q4_K_M',     bpw: 4.85, family: 'gguf' },
  { key: 'Q4_K_S',    label: 'Q4_K_S',     bpw: 4.58, family: 'gguf' },
  { key: 'Q4_0',      label: 'Q4_0',       bpw: 4.55, family: 'gguf' },
  { key: 'IQ4_NL',    label: 'IQ4_NL',     bpw: 4.5,  family: 'gguf' },
  { key: 'IQ4_XS',    label: 'IQ4_XS',     bpw: 4.25, family: 'gguf' },
  { key: 'Q3_K_L',    label: 'Q3_K_L',     bpw: 4.27, family: 'gguf' },
  { key: 'Q3_K_M',    label: 'Q3_K_M',     bpw: 3.91, family: 'gguf' },
  { key: 'IQ3_M',     label: 'IQ3_M',      bpw: 3.7,  family: 'gguf' },
  { key: 'IQ3_S',     label: 'IQ3_S',      bpw: 3.5,  family: 'gguf' },
  { key: 'Q3_K_S',    label: 'Q3_K_S',     bpw: 3.5,  family: 'gguf' },
  { key: 'Q2_K',      label: 'Q2_K',       bpw: 3.35, family: 'gguf' },
  { key: 'IQ3_XS',    label: 'IQ3_XS',     bpw: 3.3,  family: 'gguf' },
  { key: 'IQ3_XXS',   label: 'IQ3_XXS',    bpw: 3.06, family: 'gguf' },
  { key: 'IQ2_M',     label: 'IQ2_M',      bpw: 2.7,  family: 'gguf' },
  { key: 'IQ2_S',     label: 'IQ2_S',      bpw: 2.5,  family: 'gguf' },
  { key: 'IQ2_XS',    label: 'IQ2_XS',     bpw: 2.31, family: 'gguf' },
  { key: 'IQ2_XXS',   label: 'IQ2_XXS',    bpw: 2.06, family: 'gguf' },
  { key: 'IQ1_S',     label: 'IQ1_S',      bpw: 1.56, family: 'gguf' },
];

export function getQuant(key) {
  return QUANTIZATIONS.find(q => q.key === key);
}

export function calcStorageBytes(paramCountBillions, bpw) {
  return paramCountBillions * 1e9 * bpw / 8;
}

// Model VRAM = storage + 20% overhead
export function calcVRAMBytes(storageBytes) {
  return storageBytes * 1.2;
}

// KV cache bytes for transformer LLMs (fp16 by default)
export function calcKVCacheBytes(modelInfo, contextLength, bytesPerElement = 2) {
  const { numLayers, numKVHeads, numHeads, hiddenSize } = modelInfo;
  if (!numLayers || !numHeads || !hiddenSize) return 0;
  const kvHeads = numKVHeads || numHeads;
  const headDim = hiddenSize / numHeads;
  return 2 * numLayers * kvHeads * headDim * contextLength * bytesPerElement;
}

export function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const gb = bytes / 1e9;
  if (gb >= 1) return gb.toFixed(2) + ' GB';
  const mb = bytes / 1e6;
  if (mb >= 1) return mb.toFixed(0) + ' MB';
  return (bytes / 1e3).toFixed(0) + ' KB';
}

export function calcAllQuantRows(modelInfo, contextLength) {
  const { parameterCount, hasConfig } = modelInfo;
  if (!parameterCount) return [];

  return QUANTIZATIONS.map(q => {
    const storageBytes = calcStorageBytes(parameterCount, q.bpw);
    const vramBytes = calcVRAMBytes(storageBytes);
    const kvBytes = hasConfig ? calcKVCacheBytes(modelInfo, contextLength) : 0;
    const totalVram = vramBytes + kvBytes;
    return {
      key: q.key,
      label: q.label,
      bpw: q.bpw,
      family: q.family,
      storageBytes,
      vramBytes,
      kvBytes,
      totalVram,
    };
  });
}

// Compute rows from actual GGUF file sizes (real sizes from HF siblings)
export function calcGGUFRows(modelInfo, ggufFiles, contextLength) {
  const { parameterCount, hasConfig } = modelInfo;
  if (!ggufFiles || ggufFiles.length === 0) return [];

  return [...ggufFiles].sort((a, b) => a.sizeBytes - b.sizeBytes).map(f => {
    const storageBytes = f.sizeBytes;
    const vramBytes = storageBytes * 1.2;
    const bpw = parameterCount ? (storageBytes * 8) / (parameterCount * 1e9) : 0;
    const kvBytes = hasConfig ? calcKVCacheBytes(modelInfo, contextLength) : 0;
    const totalVram = vramBytes + kvBytes;
    return {
      key: f.quantKey || f.filename,
      label: f.quantKey || f.filename.replace(/\.gguf$/i, '').split('-').pop(),
      bpw,
      family: 'gguf',
      storageBytes,
      vramBytes,
      kvBytes,
      totalVram,
      filename: f.filename,
    };
  });
}

// Memory-bandwidth-limited token throughput estimate (batch=1, single sequence).
// Formula: TPS ≈ bandwidth × efficiency / bytes_per_token
// Accuracy: ±50% for consumer/prosumer; less accurate for very high-bandwidth cloud GPUs
// where the model may become compute-bound at larger batch sizes.
export function calcTokensPerSecond(params_B, bpw, bandwidthGBs) {
  if (!params_B || !bpw || !bandwidthGBs) return null;
  return Math.round((bandwidthGBs * 8 * 0.55) / (params_B * bpw));
}

// Returns the key of the highest-quality standard-format quant that fits in availableGb.
// Only considers fp32/fp16/bf16/int8/int4 — GGUF formats are excluded from recommendation
// because standard formats are used far more commonly (PyTorch, HuggingFace, vLLM, etc).
export function getBestQuantKey(rows, availableGb) {
  if (!rows || !availableGb) return null;
  const availBytes = availableGb * 1e9;
  // Standard rows are ordered highest→lowest quality; find() returns best that fits
  const standardFit = rows.find(r => r.family === 'standard' && r.totalVram <= availBytes);
  if (standardFit) return standardFit.key;
  // GGUF rows are sorted ascending by size; pop() gives highest quality that fits
  const ggufFit = rows.filter(r => r.family === 'gguf' && r.totalVram <= availBytes).pop();
  return ggufFit?.key ?? null;
}
