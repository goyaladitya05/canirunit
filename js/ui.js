import { QUANTIZATIONS, formatBytes, calcTokensPerSecond, getBestQuantKey } from './calculator.js';
import { HARDWARE, APPLE_PRESETS, CPU_PRESETS, CATEGORY_LABELS, compatClass, compatLabel, effectiveVram, scoreCompatibility } from './hardware.js';

// ---- Utilities ----

function formatNumber(n) {
  if (n === null || n === undefined) return 'Unknown';
  if (n >= 1e9) return (n / 1e9).toFixed(1) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return n.toString();
}

const CTX_MIN = 512;
const CTX_MAX = 1048576; // 1M

function formatContext(tokens) {
  if (tokens >= 1048576) return '1M';
  if (tokens >= 524288)  return '512K';
  if (tokens >= 262144)  return '256K';
  if (tokens >= 131072)  return '128K';
  if (tokens >= 65536)   return '64K';
  if (tokens >= 32768)   return '32K';
  if (tokens >= 16384)   return '16K';
  if (tokens >= 8192)    return '8K';
  if (tokens >= 4096)    return '4K';
  if (tokens >= 2048)    return '2K';
  if (tokens >= 1024)    return '1K';
  return tokens.toLocaleString();
}

function sliderToContext(value) {
  const minLog = Math.log2(CTX_MIN);
  const maxLog = Math.log2(CTX_MAX);
  const raw = Math.pow(2, minLog + (value / 100) * (maxLog - minLog));
  return Math.pow(2, Math.round(Math.log2(raw)));
}

function contextToSlider(tokens) {
  const minLog = Math.log2(CTX_MIN);
  const maxLog = Math.log2(CTX_MAX);
  return Math.max(0, Math.min(100, ((Math.log2(tokens) - minLog) / (maxLog - minLog)) * 100));
}

function formatTps(tps) {
  if (!tps || tps <= 0) return null;
  if (tps >= 1000) return (tps / 1000).toFixed(1) + 'K tok/s';
  return tps + ' tok/s';
}

// ---- Step 1: Trending chips ----

export function renderTrendingChips(container, models) {
  if (!models || models.length === 0) {
    container.innerHTML = '';
    return;
  }
  container.innerHTML = `
    <div class="trending-section">
      <span class="trending-label">Trending</span>
      <div class="trending-chips">
        ${models.map(m => `<button class="trending-chip" data-model="${m}">${m}</button>`).join('')}
      </div>
    </div>
  `;
}

// ---- Step 2: Model Summary ----

const MODEL_TYPE_META = {
  llm:       { label: 'LLM',          cls: 'badge--blue'    },
  slm:       { label: 'SLM',          cls: 'badge--green'   },
  moe:       { label: 'MoE',          cls: 'badge--orange'  },
  vlm:       { label: 'VLM',          cls: 'badge--purple'  },
  audio:     { label: 'Audio',        cls: 'badge--teal'    },
  encoder:   { label: 'Encoder-only', cls: 'badge--neutral' },
  embedding: { label: 'Embedding',    cls: 'badge--neutral' },
  diffusion: { label: 'Diffusion',    cls: 'badge--pink'    },
  unknown:   { label: null,           cls: ''               },
};

// All variants share badge--yellow — consistent "capability/fine-tuning" color
// distinct from type badges (per-type colors) and series badges (neutral gray)
const VARIANT_META = {
  reasoning: { label: 'Reasoning', cls: 'badge--yellow' },
  code:      { label: 'Code',      cls: 'badge--yellow' },
  instruct:  { label: 'Instruct',  cls: 'badge--yellow' },
};

const FORMAT_META = {
  gguf:     'GGUF',
  awq:      'AWQ',
  gptq:     'GPTQ',
  openvino: 'OpenVINO',
  onnx:     'ONNX',
  exl2:     'EXL2',
};

export function renderModelSummary(container, modelInfo) {
  const { modelId, parameterCount, contextLength,
          downloads, likes, hasConfig, modelType, seriesName, variants, repoFormat } = modelInfo;

  const hfUrl = `https://huggingface.co/${modelId}`;
  const typeMeta = MODEL_TYPE_META[modelType] || MODEL_TYPE_META.unknown;

  const typeBadge = typeMeta.label
    ? `<span class="badge ${typeMeta.cls}">${typeMeta.label}</span>` : '';
  const seriesBadge = seriesName
    ? `<span class="badge badge--neutral">${seriesName}</span>` : '';
  const variantBadges = (variants || [])
    .map(v => VARIANT_META[v] ? `<span class="badge ${VARIANT_META[v].cls}">${VARIANT_META[v].label}</span>` : '')
    .join('');
  const noConfigBadge = !hasConfig
    ? '<span class="badge badge--neutral">No config.json</span>' : '';
  const formatLabel = FORMAT_META[repoFormat];
  const formatBadge = formatLabel
    ? `<span class="badge badge--format">${formatLabel}</span>` : '';

  // For standard repos, offer a shortcut to find GGUF conversions on HF
  const modelName = modelId.includes('/') ? modelId.split('/')[1] : modelId;
  const ggufSearchUrl = `https://huggingface.co/models?search=${encodeURIComponent(modelName + ' GGUF')}&sort=downloads`;
  const findGGUFBtn = (repoFormat === 'standard')
    ? `<a href="${ggufSearchUrl}" class="btn btn--ghost btn--sm" target="_blank" rel="noopener">Find GGUF →</a>`
    : '';

  container.innerHTML = `
    <div class="model-card step--entering">
      <div class="model-card__header">
        <div class="model-card__identity">
          <div class="model-card__name">
            <a href="${hfUrl}" target="_blank" rel="noopener">${modelId}</a>
          </div>
          <div class="model-card__tags">
            ${typeBadge}${seriesBadge}${variantBadges}${formatBadge}${noConfigBadge}
          </div>
        </div>
        <div class="model-card__actions">
          ${findGGUFBtn}
          ${modelInfo.hasConfig ? `<button class="btn btn--ghost btn--sm" id="view-arch-btn">View Architecture</button>` : ''}
          <a href="${hfUrl}" class="btn btn--ghost btn--sm" target="_blank" rel="noopener">View on HuggingFace &rarr;</a>
        </div>
      </div>
      <div class="model-card__stats">
        <div class="model-card__stat">
          <div class="model-card__stat-value">${parameterCount ? parameterCount.toFixed(2) + 'B' : 'Unknown'}</div>
          <div class="model-card__stat-label">Parameters</div>
        </div>
        <div class="model-card__stat">
          <div class="model-card__stat-value">${hasConfig ? formatContext(contextLength) : 'N/A'}</div>
          <div class="model-card__stat-label">Max context</div>
        </div>
        <div class="model-card__stat">
          <div class="model-card__stat-value">${formatNumber(downloads)}</div>
          <div class="model-card__stat-label">Downloads</div>
        </div>
        <div class="model-card__stat">
          <div class="model-card__stat-value">${formatNumber(likes)}</div>
          <div class="model-card__stat-label">Likes</div>
        </div>
      </div>
    </div>
  `;
}

// ---- Step 3: Quant Table ----

export function renderQuantTable(container, modelInfo, rows, activeQuantKey) {
  const { parameterCount, hasConfig, repoFormat } = modelInfo;
  const isGGUF = repoFormat === 'gguf';

  if (!parameterCount && !isGGUF) {
    container.innerHTML = `
      <div class="alert alert--warning">
        Could not determine parameter count for this model. Storage estimates are unavailable.
      </div>`;
    return;
  }

  if (isGGUF && rows.length === 0) {
    container.innerHTML = `
      <div class="alert alert--warning">
        This is a GGUF repo but no .gguf files were found with size information.
      </div>`;
    return;
  }

  const kvNote = hasConfig
    ? ''
    : '<span class="note">KV cache unavailable (no config.json)</span>';

  const displayRows = isGGUF ? rows : rows.filter(r => r.family === 'standard');
  const tableRows = renderQuantRows(displayRows, activeQuantKey, hasConfig, isGGUF);

  const sizeHeader = isGGUF ? 'File size' : 'Model size';
  const sectionNote = isGGUF
    ? '<span class="note">Actual file sizes from HuggingFace</span>'
    : kvNote;

  container.innerHTML = `
    <div class="section step--entering">
      <div class="section-header">
        <span class="section-title">Quantization formats</span>
        ${sectionNote}
      </div>
      <p class="quant-hint">Click a row to select it and see hardware compatibility below.</p>
      <div class="quant-table-wrap">
        <table class="quant-table">
          <thead>
            <tr>
              <th>Format</th>
              <th>Bits/weight</th>
              <th>${sizeHeader}</th>
              <th>VRAM (+20%)</th>
              ${hasConfig ? '<th>KV cache</th><th>Total VRAM</th>' : ''}
            </tr>
          </thead>
          <tbody id="quant-tbody">
            ${tableRows}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderQuantRows(rows, activeQuantKey, hasConfig, isGGUF = false) {
  return rows.map(row => {
    const selected = row.key === activeQuantKey ? ' selected' : '';
    const bpwDisplay = row.bpw > 0 ? row.bpw.toFixed(2) : '—';
    return `
      <tr class="quant-row${selected}" data-quant="${row.key}">
        <td>${row.label}</td>
        <td>${bpwDisplay}</td>
        <td>${formatBytes(row.storageBytes)}</td>
        <td>${formatBytes(row.vramBytes)}</td>
        ${hasConfig ? `<td>${row.kvBytes > 0 ? formatBytes(row.kvBytes) : '-'}</td><td>${formatBytes(row.totalVram)}</td>` : ''}
      </tr>`;
  }).join('');
}

export function updateQuantTableSelection(activeQuantKey) {
  document.querySelectorAll('.quant-row').forEach(row => {
    row.classList.toggle('selected', row.dataset.quant === activeQuantKey);
  });
}

// ---- Step 4: Hardware Grid ----

export function renderHardwareGrid(
  container, modelInfo, activeRow, userVramOverrides, contextLength,
  gpuMultiplier = 1, userBandwidth = {}, allRows = [], applePresetIdx = 0, cpuPresetIdx = 2
) {
  if (!activeRow) {
    container.innerHTML = '';
    return;
  }

  const groups = {};
  HARDWARE.forEach(hw => {
    if (!groups[hw.category]) groups[hw.category] = [];
    groups[hw.category].push(hw);
  });

  const multBtns = [1, 2, 4, 8].map(m => `
    <button class="gpu-mult-btn${gpuMultiplier === m ? ' active' : ''}" data-mult="${m}">×${m}</button>
  `).join('');

  let html = `
    <div class="section step--entering">
      <div class="section-header">
        <span class="section-title">Hardware compatibility</span>
        <div class="hw-section-controls">
          <span class="note">Using ${activeRow.label}</span>
          <div class="gpu-mult-wrap" title="Tensor-parallel GPU count">
            <span class="gpu-mult-label">GPUs</span>
            <div class="gpu-mult-btns">${multBtns}</div>
          </div>
        </div>
      </div>
  `;

  for (const [cat, items] of Object.entries(groups)) {
    html += `
      <div class="hw-group">
        <div class="hw-group-title">${CATEGORY_LABELS[cat]}</div>
        <div class="hw-grid">
          ${items.map(hw => renderHwCard(
            hw, activeRow, userVramOverrides, gpuMultiplier, userBandwidth,
            allRows, modelInfo.parameterCount, applePresetIdx, cpuPresetIdx
          )).join('')}
        </div>
      </div>`;
  }

  html += '</div>';
  container.innerHTML = html;
}

function buildCpuSelect(cpuPresetIdx) {
  const groups = [...new Set(CPU_PRESETS.map(p => p.group))];
  let html = `<select class="hw-card__select" id="hw-select-cpu" data-hw="cpu">`;
  for (const g of groups) {
    html += `<optgroup label="${g}">`;
    CPU_PRESETS.forEach((p, i) => {
      if (p.group !== g) return;
      html += `<option value="${i}"${i === cpuPresetIdx ? ' selected' : ''}>${p.label}</option>`;
    });
    html += `</optgroup>`;
  }
  html += `</select>`;
  return html;
}

function buildAppleSelect(applePresetIdx) {
  const groups = [...new Set(APPLE_PRESETS.map(p => p.group))];
  let html = `<select class="hw-card__select" id="hw-select-apple" data-hw="apple">`;
  for (const g of groups) {
    html += `<optgroup label="${g} family">`;
    APPLE_PRESETS.forEach((p, i) => {
      if (p.group !== g) return;
      html += `<option value="${i}"${i === applePresetIdx ? ' selected' : ''}>${p.label}</option>`;
    });
    html += `</optgroup>`;
  }
  html += `</select>`;
  return html;
}

function renderHwCard(hw, activeRow, userVramOverrides, gpuMult, userBandwidth, allRows, paramCount, applePresetIdx, cpuPresetIdx) {
  // Resolve VRAM and bandwidth for this card
  let availGb, bandwidthGBs;

  if (hw.id === 'apple') {
    const preset = APPLE_PRESETS[applePresetIdx] || APPLE_PRESETS[0];
    availGb = Math.max(1, preset.ram - 4);
    bandwidthGBs = userBandwidth['apple'] ?? preset.bandwidth;
  } else if (hw.id === 'cpu') {
    const preset = CPU_PRESETS[cpuPresetIdx] || CPU_PRESETS[9];
    availGb = preset.ram;
    bandwidthGBs = preset.bandwidth;
  } else {
    availGb = hw.vramGb * gpuMult;
    bandwidthGBs = hw.bandwidthGBs * gpuMult;
  }

  const ratio = scoreCompatibility(activeRow.totalVram, availGb);
  const cls = compatClass(ratio);
  const label = compatLabel(ratio);
  const pct = Math.min(ratio * 100, 100).toFixed(0);
  const usedGb = (activeRow.totalVram / 1e9).toFixed(1);
  const kvGb = (activeRow.kvBytes / 1e9).toFixed(2);

  // TPS estimate
  const tps = calcTokensPerSecond(paramCount, activeRow.bpw, bandwidthGBs);
  const tpsHtml = tps
    ? `<span class="hw-card__tps" title="Estimated single-sequence throughput (±50%)">~${formatTps(tps)}</span>`
    : '';

  // Best-fit quant for this hardware
  const bestKey = getBestQuantKey(allRows, availGb);
  const bestLabel = bestKey || 'None';
  const isCurrent = bestKey === activeRow.key;
  const bestHtml = `
    <div class="hw-card__best">
      Best fit: <span class="hw-card__best-quant${isCurrent ? ' hw-card__best-quant--match' : ''}">${bestLabel}</span>
    </div>`;

  // Dropdown inputs for Apple and CPU; no input for fixed GPUs
  let inputRow = '';
  if (hw.id === 'apple') {
    inputRow = `<div class="hw-card__input-row">${buildAppleSelect(applePresetIdx)}</div>`;
  } else if (hw.id === 'cpu') {
    inputRow = `<div class="hw-card__input-row">${buildCpuSelect(cpuPresetIdx)}</div>`;
  }

  const vramLabel = (hw.id === 'apple' || hw.id === 'cpu')
    ? `${availGb} GB usable`
    : gpuMult > 1
        ? `${availGb} GB VRAM (×${gpuMult})`
        : `${availGb} GB VRAM`;

  return `
    <div class="hw-card hw-card--${cls}">
      <div class="hw-card__header">
        <div>
          <div class="hw-card__name">${hw.name}</div>
          <div class="hw-card__vram-label">${vramLabel}</div>
        </div>
        <div class="hw-card__status hw-card__status--${cls}">${label}</div>
      </div>
      ${inputRow}
      <div class="hw-card__bar-wrap">
        <div class="hw-card__bar hw-card__bar--${cls}" style="width:${pct}%"></div>
      </div>
      <div class="hw-card__detail">
        ${usedGb} GB needed &bull; ${pct}% used
        ${activeRow.kvBytes > 0 ? `&bull; ${kvGb} GB KV` : ''}
      </div>
      <div class="hw-card__footer">
        ${bestHtml}
        ${tpsHtml}
      </div>
    </div>`;
}

// ---- Step 5: Context Slider ----

export function renderContextSlider(container, modelInfo, activeRow, contextLength) {
  if (!modelInfo.hasConfig || !activeRow) {
    container.innerHTML = '';
    return;
  }

  const sliderVal = contextToSlider(Math.min(contextLength, Math.min(modelInfo.contextLength, CTX_MAX))).toFixed(0);
  const kvGb = (activeRow.kvBytes / 1e9).toFixed(3);
  const totalGb = (activeRow.totalVram / 1e9).toFixed(2);

  container.innerHTML = `
    <div class="section step--entering">
      <div class="section-header">
        <span class="section-title">Context length</span>
      </div>
      <div class="slider-section">
        <div class="slider-header">
          <span class="slider-label">Context window</span>
          <span class="slider-value" id="ctx-display">${formatContext(contextLength)} tokens</span>
        </div>
        <input
          type="range"
          class="slider-input"
          id="ctx-slider"
          min="0"
          max="100"
          value="${sliderVal}"
          step="1"
        >
        <div class="slider-ticks">
          <span style="left:0%">512</span>
          <span style="left:36.4%">8K</span>
          <span style="left:63.6%">64K</span>
          <span style="left:81.8%">256K</span>
          <span style="left:100%">1M</span>
        </div>
        <div class="kv-stats">
          <div class="kv-stat">
            <span class="kv-stat__label">KV cache</span>
            <span class="kv-stat__value" id="kv-size">${kvGb} GB</span>
            <span class="kv-stat__sub">fp16 precision</span>
          </div>
          <div class="kv-stat">
            <span class="kv-stat__label">Total VRAM</span>
            <span class="kv-stat__value" id="total-vram">${totalGb} GB</span>
            <span class="kv-stat__sub">model + KV cache</span>
          </div>
          <div class="kv-stat">
            <span class="kv-stat__label">Architecture</span>
            <span class="kv-stat__value" style="font-size:13px;font-family:var(--font-sans)">${modelInfo.architecture || 'Unknown'}</span>
            <span class="kv-stat__sub">${modelInfo.numLayers || '?'} layers &bull; ${modelInfo.numKVHeads || modelInfo.numHeads || '?'} KV heads</span>
          </div>
          <div class="kv-stat">
            <span class="kv-stat__label">Max model context</span>
            <span class="kv-stat__value" style="font-size:13px">${formatContext(modelInfo.contextLength)}</span>
            <span class="kv-stat__sub">from config.json</span>
          </div>
        </div>
      </div>
    </div>
  `;

  return { sliderToContext };
}

export { sliderToContext };

// ---- Error rendering ----

export function renderError(container, err) {
  const messages = {
    NOT_FOUND:    `Model not found. Check the model ID and try again, or <a href="https://huggingface.co/models" target="_blank" rel="noopener">search on HuggingFace</a>.`,
    RATE_LIMITED: `HuggingFace is rate limiting requests. Wait a moment and try again, or add a HF token to increase limits.`,
    NETWORK_ERROR:`Network error. Check your connection and try again.`,
    SERVER_ERROR: `HuggingFace returned an error. Try again in a moment.`,
    INVALID_TOKEN:`Token rejected. Check that your token has read access, or <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noopener">manage your tokens</a>.`,
  };

  const msg = messages[err.type] || `An unexpected error occurred (${err.type || 'unknown'}).`;
  container.innerHTML = `<div class="alert alert--error">${msg}</div>`;
}

// ---- Token overlay ----

export function showTokenPrompt(message, onSubmit, onCancel) {
  const overlay = document.getElementById('token-overlay');
  const desc = document.getElementById('token-dialog-desc');
  const tokenInput = document.getElementById('token-input');
  const submitBtn = document.getElementById('token-submit-btn');
  const cancelBtn = document.getElementById('token-cancel-btn');
  const errorEl = document.getElementById('token-error');

  if (message) desc.innerHTML = message;
  tokenInput.value = '';
  errorEl.style.display = 'none';
  overlay.classList.remove('hidden');
  setTimeout(() => tokenInput.focus(), 50);

  function handleSubmit() {
    const val = tokenInput.value.trim();
    if (!val) {
      errorEl.textContent = 'Please enter a token.';
      errorEl.style.display = 'block';
      return;
    }
    cleanup();
    onSubmit(val);
  }

  function handleCancel() {
    cleanup();
    onCancel?.();
  }

  function cleanup() {
    overlay.classList.add('hidden');
    submitBtn.removeEventListener('click', handleSubmit);
    cancelBtn.removeEventListener('click', handleCancel);
    tokenInput.removeEventListener('keydown', handleKeydown);
  }

  function handleKeydown(e) {
    if (e.key === 'Enter') handleSubmit();
    if (e.key === 'Escape') handleCancel();
  }

  submitBtn.addEventListener('click', handleSubmit);
  cancelBtn.addEventListener('click', handleCancel);
  tokenInput.addEventListener('keydown', handleKeydown);
}

export function hideTokenPrompt() {
  document.getElementById('token-overlay').classList.add('hidden');
}

// ---- Token status bar ----

export function renderTokenBar(container, onClear) {
  container.innerHTML = `
    <div class="token-bar">
      <span>HuggingFace token active</span>
      <button class="btn btn--ghost btn--sm" id="clear-token-btn">Clear token</button>
    </div>`;
  document.getElementById('clear-token-btn').addEventListener('click', onClear);
}

// ---- Loading state ----

export function showLoading(text) {
  document.getElementById('step1-loading').style.display = 'block';
  document.getElementById('loading-text').textContent = text || 'Fetching model data...';
  document.getElementById('step1-error').style.display = 'none';
  document.getElementById('submit-btn').disabled = true;
}

export function hideLoading() {
  document.getElementById('step1-loading').style.display = 'none';
  document.getElementById('submit-btn').disabled = false;
}
