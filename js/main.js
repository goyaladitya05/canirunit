import { fetchModelData, setToken, clearToken, hasToken } from './api.js';
import { parseModelInfo } from './parser.js';
import { calcAllQuantRows, calcKVCacheBytes, calcVRAMBytes, calcStorageBytes, getQuant, formatBytes } from './calculator.js';
import { HARDWARE, scoreCompatibility, compatClass, compatLabel, effectiveVram } from './hardware.js';
import {
  renderModelSummary, renderQuantTable, renderHardwareGrid, renderContextSlider,
  renderError, showTokenPrompt, renderTokenBar, showLoading, hideLoading,
  updateQuantTableSelection, sliderToContext,
} from './ui.js';
import { decodeHash, updateHash, clearHash } from './share.js';

// ---- State ----

const state = {
  modelId: null,
  modelInfo: null,
  activeQuantKey: 'Q4_K_M',
  contextLength: 4096,
  userVramOverrides: {},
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

  // Default context to model's max, capped at 4096 for initial view
  state.contextLength = Math.min(modelInfo.contextLength, 4096);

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

function getActiveRow() {
  const rows = calcAllQuantRows(state.modelInfo, state.contextLength);
  return rows.find(r => r.key === state.activeQuantKey) || rows[0];
}

function renderResults() {
  const rows = calcAllQuantRows(state.modelInfo, state.contextLength);
  const activeRow = rows.find(r => r.key === state.activeQuantKey) || rows[0];
  if (activeRow) state.activeQuantKey = activeRow.key;

  renderModelSummary(step2Content, state.modelInfo);
  renderQuantTable(step3Content, state.modelInfo, rows, state.activeQuantKey);
  renderHardwareGrid(step4Content, state.modelInfo, activeRow, state.userVramOverrides, state.contextLength);
  renderContextSlider(step5Content, state.modelInfo, activeRow, state.contextLength);

  attachQuantTableListeners();
  attachHardwareListeners();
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

      const rows = calcAllQuantRows(state.modelInfo, state.contextLength);
      const activeRow = rows.find(r => r.key === key);
      renderHardwareGrid(step4Content, state.modelInfo, activeRow, state.userVramOverrides, state.contextLength);
      renderContextSlider(step5Content, state.modelInfo, activeRow, state.contextLength);
      attachHardwareListeners();
      attachSliderListener();
    });
  });
}

function attachHardwareListeners() {
  document.querySelectorAll('.hw-card__input').forEach(input => {
    input.addEventListener('change', () => {
      const hwId = input.dataset.hw;
      const val = parseFloat(input.value);
      if (!isNaN(val) && val > 0) {
        state.userVramOverrides[hwId] = val;
        const activeRow = getActiveRow();
        renderHardwareGrid(step4Content, state.modelInfo, activeRow, state.userVramOverrides, state.contextLength);
        attachHardwareListeners();
      }
    });
  });
}

function attachSliderListener() {
  const slider = document.getElementById('ctx-slider');
  if (!slider) return;

  slider.addEventListener('input', () => {
    const ctx = sliderToContext(parseInt(slider.value, 10));
    state.contextLength = ctx;

    // Update display
    const display = document.getElementById('ctx-display');
    if (display) display.textContent = formatContextLabel(ctx) + ' tokens';

    // Recalculate KV cache for active quant
    const modelInfo = state.modelInfo;
    const activeQuantObj = getQuant(state.activeQuantKey);
    if (!activeQuantObj) return;

    const { calcKVCacheBytes: kvFn, calcVRAMBytes: vramFn, calcStorageBytes: storageFn } = getCalcFns();
    const storageBytes = storageFn(modelInfo.parameterCount, activeQuantObj.bpw);
    const vramBytes = vramFn(storageBytes);
    const kvBytes = modelInfo.hasConfig ? kvFn(modelInfo, ctx) : 0;
    const totalVram = vramBytes + kvBytes;

    const kvEl = document.getElementById('kv-size');
    const totalEl = document.getElementById('total-vram');
    if (kvEl) kvEl.textContent = (kvBytes / 1e9).toFixed(3) + ' GB';
    if (totalEl) totalEl.textContent = (totalVram / 1e9).toFixed(2) + ' GB';

    // Update quant table KV/total columns live
    updateQuantTableKV(modelInfo, ctx);

    // Update hardware grid
    const rows = calcAllQuantRows(modelInfo, ctx);
    const activeRow = rows.find(r => r.key === state.activeQuantKey);
    if (activeRow) {
      renderHardwareGrid(step4Content, modelInfo, activeRow, state.userVramOverrides, ctx);
      attachHardwareListeners();
    }
  });
}

function getCalcFns() {
  return { calcKVCacheBytes, calcVRAMBytes, calcStorageBytes };
}

function updateQuantTableKV(modelInfo, contextLength) {
  const rows = calcAllQuantRows(modelInfo, contextLength);
  document.querySelectorAll('.quant-row').forEach(tr => {
    const key = tr.dataset.quant;
    const row = rows.find(r => r.key === key);
    if (!row) return;
    const cells = tr.querySelectorAll('td');
    // columns: label, bpw, storage, vram, kv, total (if hasConfig)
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
}

// ---- Form submit ----

modelForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = modelInput.value.trim();

  if (!raw) return;

  // Validate model ID: namespace/name or single-word (e.g. gpt2)
  if (!/^[\w.\-]+\/[\w.\-]+$/.test(raw) && !/^[\w.\-]+$/.test(raw)) {
    inputError.textContent = 'Invalid model ID format. Example: mistralai/Mistral-7B-v0.1';
    inputError.style.display = 'block';
    return;
  }

  inputError.style.display = 'none';
  await loadModel(raw);
});

// ---- Shareable URL on load ----

const hashData = decodeHash();
if (hashData?.modelId) {
  modelInput.value = hashData.modelId;
  if (hashData.quantKey) {
    state.activeQuantKey = hashData.quantKey;
  }
  loadModel(hashData.modelId);
}
