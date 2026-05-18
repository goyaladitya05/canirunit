import { fetchModelData, fetchTrendingModels, setToken, clearToken, hasToken } from './api.js';
import { parseModelInfo } from './parser.js';
import { calcAllQuantRows, calcGGUFRows, calcKVCacheBytes, calcVRAMBytes, calcStorageBytes, getQuant, formatBytes } from './calculator.js';
import { HARDWARE, APPLE_PRESETS, CPU_PRESETS, scoreCompatibility, compatClass, compatLabel, effectiveVram } from './hardware.js';
import {
  renderModelSummary, renderQuantTable, renderHardwareGrid, renderContextSlider,
  renderError, showTokenPrompt, renderTokenBar, showLoading, hideLoading,
  updateQuantTableSelection, renderTrendingChips, sliderToContext,
} from './ui.js';
import { decodeHash, updateHash, clearHash } from './share.js';
import { openViz, closeViz } from './viz.js';

// ---- State ----

const state = {
  modelId: null,
  modelInfo: null,
  activeQuantKey: 'fp16',
  contextLength: 4096,
  userVramOverrides: {},
  userBandwidth: {},      // { hwId: bandwidthGBs } -- set for Apple presets
  gpuMultiplier: 1,       // 1 / 2 / 4 tensor-parallel GPU count
  applePresetIdx: 0,      // index into APPLE_PRESETS
  cpuPresetIdx: 9,        // index into CPU_PRESETS (default: 32 GB DDR5 dual-ch)
  hasToken: false,
};

// ---- DOM refs ----

const step1 = document.getElementById('step-1');
const step2 = document.getElementById('step-2');
const step3 = document.getElementById('step-3');
const step4 = document.getElementById('step-4');
const step5 = document.getElementById('step-5');

const modelForm = document.getElementById('model-form');
const modelInput = document.getElementById('model-input');
const inputError = document.getElementById('input-error');
const step1Error = document.getElementById('step1-error');
const step2Content = document.getElementById('step2-content');
const step3Content = document.getElementById('step3-content');
const step4Content = document.getElementById('step4-content');
const step5Content = document.getElementById('step5-content');
const trendingWrap = document.getElementById('trending-wrap');

// ---- Step visibility ----

function showStep(n) {
  [step1, step2, step3, step4, step5].forEach((el, i) => {
    el.classList.toggle('step--active', i + 1 === n);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showResultSteps() {
  step1.classList.remove('step--active');
  [step2, step3, step4, step5].forEach(el => el.classList.add('step--active'));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---- Helpers ----

function getActiveRow() {
  const rows = calcAllQuantRows(state.modelInfo, state.contextLength);
  return rows.find(r => r.key === state.activeQuantKey) || rows[0];
}

function getAllRows() {
  const info = state.modelInfo;
  if (info.repoFormat === 'gguf') {
    return calcGGUFRows(info, info.ggufFiles, state.contextLength);
  }
  return calcAllQuantRows(info, state.contextLength);
}

function reRenderHardwareGrid() {
  const activeRow = getActiveRow();
  const allRows = getAllRows();
  renderHardwareGrid(
    step4Content, state.modelInfo, activeRow, state.userVramOverrides,
    state.contextLength, state.gpuMultiplier, state.userBandwidth, allRows, state.applePresetIdx, state.cpuPresetIdx
  );
  attachHardwareListeners();
  attachMultiGPUListeners();
}

// ---- Core fetch + render flow ----

async function loadModel(modelId) {
  state.modelId = modelId;
  showLoading('Fetching model data...');
  step1Error.style.display = 'none';

  let result;
  try {
    result = await fetchModelData(modelId);
  } catch (err) {
    hideLoading();

    if (err.type === 'GATED') {
      showTokenPrompt(
        `This model is gated or private. Enter your HuggingFace access token to continue.<br><br>
         Your token is used only for this request and is never stored.
         <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noopener">Get your token &rarr;</a>`,
        async (token) => {
          setToken(token);
          state.hasToken = true;
          await loadModel(modelId);
        },
        null
      );
      return;
    }

    if (err.type === 'INVALID_TOKEN') {
      showTokenPrompt(
        `Your token was rejected by HuggingFace. It may be expired or lack read access.<br><br>
         <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noopener">Manage your tokens &rarr;</a>`,
        async (token) => {
          setToken(token);
          await loadModel(modelId);
        },
        null
      );
      return;
    }

    step1Error.style.display = 'block';
    renderError(step1Error, err);
    return;
  }

  hideLoading();

  const modelInfo = parseModelInfo(modelId, result.apiData, result.configData);
  state.modelInfo = modelInfo;
  state.contextLength = Math.min(modelInfo.contextLength, 4096);

  // Pick a sensible default quant key based on repo format
  if (modelInfo.repoFormat === 'gguf' && modelInfo.ggufFiles.length > 0) {
    const preferred = modelInfo.ggufFiles.find(f => f.quantKey === 'Q4_K_M')
      || modelInfo.ggufFiles.find(f => f.quantKey === 'Q5_K_M')
      || modelInfo.ggufFiles[0];
    state.activeQuantKey = preferred.quantKey || preferred.filename;
  } else {
    state.activeQuantKey = 'fp16';
  }

  renderResults();
  showResultSteps();

  if (state.hasToken) {
    renderTokenBar(document.querySelector('.step-nav') || step2Content, () => {
      clearToken();
      state.hasToken = false;
      state.modelId = null;
      state.modelInfo = null;
      showStep(1);
      clearHash();
    });
  }
}

function renderResults() {
  const allRows = getAllRows();
  const activeRow = allRows.find(r => r.key === state.activeQuantKey) || allRows[0];
  if (activeRow) state.activeQuantKey = activeRow.key;

  renderModelSummary(step2Content, state.modelInfo);
  renderContextSlider(step3Content, state.modelInfo, activeRow, state.contextLength);
  renderHardwareGrid(
    step4Content, state.modelInfo, activeRow, state.userVramOverrides,
    state.contextLength, state.gpuMultiplier, state.userBandwidth, allRows, state.applePresetIdx, state.cpuPresetIdx
  );
  renderQuantTable(step5Content, state.modelInfo, allRows, state.activeQuantKey);

  attachQuantTableListeners();
  attachHardwareListeners();
  attachMultiGPUListeners();
  attachSliderListener();
  attachStep2Nav();

  updateHash(state.modelId, state.activeQuantKey);
}

// ---- Event listeners ----

function attachQuantTableListeners() {
  document.querySelectorAll('.quant-row').forEach(row => {
    row.addEventListener('click', () => {
      const key = row.dataset.quant;
      if (key === state.activeQuantKey) return;
      state.activeQuantKey = key;
      updateQuantTableSelection(key);
      updateHash(state.modelId, key);
      reRenderHardwareGrid();
      const activeRow = getActiveRow();
      renderContextSlider(step3Content, state.modelInfo, activeRow, state.contextLength);
      attachSliderListener();
    });
  });
}


function attachHardwareListeners() {
  // CPU number input
  document.querySelectorAll('.hw-card__input').forEach(input => {
    input.addEventListener('change', () => {
      const hwId = input.dataset.hw;
      const val = parseFloat(input.value);
      if (!isNaN(val) && val > 0) {
        state.userVramOverrides[hwId] = val;
        reRenderHardwareGrid();
      }
    });
  });

  // Apple Silicon preset dropdown
  const appleSelect = document.getElementById('hw-select-apple');
  if (appleSelect) {
    appleSelect.addEventListener('change', () => {
      const idx = parseInt(appleSelect.value, 10);
      if (isNaN(idx)) return;
      state.applePresetIdx = idx;
      const preset = APPLE_PRESETS[idx];
      state.userVramOverrides['apple'] = preset.ram;
      state.userBandwidth['apple'] = preset.bandwidth;
      reRenderHardwareGrid();
    });
  }

  // CPU RAM preset dropdown
  const cpuSelect = document.getElementById('hw-select-cpu');
  if (cpuSelect) {
    cpuSelect.addEventListener('change', () => {
      const idx = parseInt(cpuSelect.value, 10);
      if (isNaN(idx)) return;
      state.cpuPresetIdx = idx;
      state.userVramOverrides['cpu'] = CPU_PRESETS[idx].ram;
      reRenderHardwareGrid();
    });
  }
}

function attachMultiGPUListeners() {
  document.querySelectorAll('.gpu-mult-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mult = parseInt(btn.dataset.mult, 10);
      if (mult === state.gpuMultiplier) return;
      state.gpuMultiplier = mult;
      reRenderHardwareGrid();
    });
  });
}

function attachSliderListener() {
  const slider = document.getElementById('ctx-slider');
  if (!slider) return;

  slider.addEventListener('input', () => {
    const ctx = sliderToContext(parseInt(slider.value, 10));
    state.contextLength = ctx;

    const display = document.getElementById('ctx-display');
    if (display) display.textContent = formatContextLabel(ctx) + ' tokens';

    const modelInfo = state.modelInfo;
    const activeQuantObj = getQuant(state.activeQuantKey);
    if (!activeQuantObj) return;

    const storageBytes = calcStorageBytes(modelInfo.parameterCount, activeQuantObj.bpw);
    const vramBytes = calcVRAMBytes(storageBytes);
    const kvBytes = modelInfo.hasConfig ? calcKVCacheBytes(modelInfo, ctx) : 0;
    const totalVram = vramBytes + kvBytes;

    const kvEl = document.getElementById('kv-size');
    const totalEl = document.getElementById('total-vram');
    if (kvEl) kvEl.textContent = (kvBytes / 1e9).toFixed(3) + ' GB';
    if (totalEl) totalEl.textContent = (totalVram / 1e9).toFixed(2) + ' GB';

    updateQuantTableKV(modelInfo, ctx);
    reRenderHardwareGrid();
  });
}

function updateQuantTableKV(modelInfo, contextLength) {
  const rows = calcAllQuantRows(modelInfo, contextLength);
  document.querySelectorAll('.quant-row').forEach(tr => {
    const key = tr.dataset.quant;
    const row = rows.find(r => r.key === key);
    if (!row) return;
    const cells = tr.querySelectorAll('td');
    if (modelInfo.hasConfig && cells.length >= 6) {
      cells[4].textContent = row.kvBytes > 0 ? formatBytes(row.kvBytes) : '-';
      cells[5].textContent = formatBytes(row.totalVram);
    }
  });
}

function formatContextLabel(tokens) {
  if (tokens >= 1048576) return '1M';
  if (tokens >= 524288) return '512K';
  if (tokens >= 262144) return '256K';
  if (tokens >= 131072) return '128K';
  if (tokens >= 65536) return '64K';
  if (tokens >= 32768) return '32K';
  if (tokens >= 16384) return '16K';
  if (tokens >= 8192) return '8K';
  if (tokens >= 4096) return '4K';
  if (tokens >= 2048) return '2K';
  if (tokens >= 1024) return '1K';
  return tokens.toString();
}

function attachStep2Nav() {
  const backBtn = document.getElementById('back-to-1');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      state.modelId = null;
      state.modelInfo = null;
      showStep(1);
      clearHash();
      modelInput.value = '';
      step1Error.style.display = 'none';
    });
  }

  const archBtn = document.getElementById('view-arch-btn');
  if (archBtn) {
    archBtn.addEventListener('click', () => openViz(state.modelInfo));
  }
}

document.getElementById('viz-close').addEventListener('click', closeViz);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeViz(); });

// ---- Form submit ----

modelForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = modelInput.value.trim();
  if (!raw) return;

  if (!/^[\w.\-]+\/[\w.\-]+$/.test(raw) && !/^[\w.\-]+$/.test(raw)) {
    inputError.textContent = 'Invalid model ID format. Example: mistralai/Mistral-7B-v0.1';
    inputError.style.display = 'block';
    return;
  }

  inputError.style.display = 'none';
  await loadModel(raw);
});

// ---- Trending chip clicks ----

trendingWrap.addEventListener('click', (e) => {
  const chip = e.target.closest('.trending-chip');
  if (!chip) return;
  const modelId = chip.dataset.model;
  modelInput.value = modelId;
  inputError.style.display = 'none';
  loadModel(modelId);
});

// ---- Shareable URL on load ----

const hashData = decodeHash();
if (hashData?.modelId) {
  modelInput.value = hashData.modelId;
  if (hashData.quantKey) state.activeQuantKey = hashData.quantKey;
  loadModel(hashData.modelId);
}

// ---- Fetch trending (non-blocking) ----

fetchTrendingModels().then(models => {
  renderTrendingChips(trendingWrap, models);
});
