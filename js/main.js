import { fetchModel, searchModels, popularModels, setToken, hasToken } from './api.js';
import { parseModel } from './model.js';
import { memory, fit, best } from './estimate.js';
import { GPUS, RAM, DEFAULT_RIG } from './hardware.js';
import {
  html, mount, ctxLabel, gpuOptions, popularView, headView, verdictView, controlsView, variantsView, compareView,
} from './view.js';

const $ = id => document.getElementById(id);

const state = { model: null, ctxSteps: [], ctxIdx: 0, kv: 'f16', pick: null, rig: loadRig() };
let loadSeq = 0;
let pendingId = null;


function loadRig() {
  try {
    return { ...DEFAULT_RIG, ...JSON.parse(localStorage.getItem('rig')) };
  } catch {
    return { ...DEFAULT_RIG };
  }
}

function saveRig() {
  try { localStorage.setItem('rig', JSON.stringify(state.rig)); } catch {}
}

function rig(gpuId = state.rig.gpu) {
  return {
    gpu: GPUS.find(g => g.id === gpuId) || null,
    count: state.rig.count,
    ram: RAM.find(r => r.id === state.rig.ram) || RAM[4],
  };
}

function syncRigInputs() {
  mount($('gpu'), gpuOptions(state.rig.gpu));
  $('count').value = String(state.rig.count);
  $('count').disabled = !state.rig.gpu;
  $('ram').value = state.rig.ram;
}


const ctx = () => state.ctxSteps[state.ctxIdx];

function evaluate(r) {
  return state.model.rows.map(row => {
    const mem = memory(state.model, row, ctx(), state.kv);
    return { row, mem, fit: fit(state.model, row, mem, r) };
  });
}

function update() {
  const m = state.model;
  if (!m) return;
  if (!m.rows.length) {
    mount($('verdict'), html`<p class="note">Couldn't find weight files or a parameter count in this repo.</p>`);
    return;
  }
  const r = rig();
  const results = evaluate(r);
  const auto = best(results);
  const sel = results.find(x => x.row.key === state.pick) || auto || results[results.length - 1];

  mount($('verdict'), verdictView(sel, auto, r, ctx(), m));
  mount($('variants'), variantsView(m, results, sel.row.key, auto?.row.key));
  if ($('compare').open) renderCompare();
  writeHash();
}

function renderCompare() {
  const list = GPUS.map(gpu => ({ gpu, pick: best(evaluate(rig(gpu.id))) }));
  mount($('compare-body'), compareView(list, state.rig.count, state.rig.gpu));
}

// Up to 1M even past the native max (RoPE scaling), with the native max as its own stop
function contextSteps(max) {
  const steps = [];
  for (let t = 1024; t <= 1048576; t *= 2) steps.push(t);
  if (max && max < 1048576 && !steps.includes(max)) steps.push(max);
  return steps.sort((a, b) => a - b);
}

function nearestStep(steps, target) {
  let idx = 0;
  steps.forEach((s, i) => { if (s <= target) idx = i; });
  return idx;
}


const ERRORS = {
  notfound: 'Model not found. Check the ID, or paste the Hugging Face URL.',
  ratelimit: 'Hugging Face is rate limiting requests. Wait a moment, or add a token.',
  network: 'Network error. Check your connection and try again.',
  server: 'Hugging Face returned an error. Try again in a moment.',
};

function showMessage(text) {
  $('message').textContent = text || '';
  $('message').hidden = !text;
}

async function load(id, opts = {}) {
  const seq = ++loadSeq;
  showMessage('');
  $('check').disabled = true;
  $('check').textContent = 'Checking…';
  try {
    const data = await fetchModel(id);
    if (seq !== loadSeq) return;
    const m = parseModel(id, data.info, data.config, data.configFrom);
    m.configGated = data.configGated;
    state.model = m;
    state.pick = opts.q || null;
    state.kv = opts.kv in { f16: 1, q8: 1, q4: 1 } ? opts.kv : state.kv;
    state.ctxSteps = contextSteps(m.maxCtx);
    state.ctxIdx = nearestStep(state.ctxSteps, opts.ctx || Math.min(8192, m.maxCtx || 8192));

    mount($('head'), headView(m, hasToken()));
    mount($('controls'), controlsView(m, state.ctxSteps, state.ctxIdx, state.kv));
    document.body.classList.add('has-result');
    $('result').hidden = false;
    update();
  } catch (e) {
    if (seq !== loadSeq) return;
    state.model = null;
    $('result').hidden = true;
    document.body.classList.remove('has-result');
    if (e.type === 'gated' || e.type === 'badtoken') askToken(id, e.type === 'badtoken');
    else showMessage(ERRORS[e.type] || 'Something went wrong.');
  } finally {
    if (seq === loadSeq) {
      $('check').disabled = false;
      $('check').textContent = 'Check';
    }
  }
}

// Accepts org/name or a huggingface.co / hf.co URL
function toModelId(input) {
  const path = input.trim().replace(/^https?:\/\//, '').replace(/^(www\.)?(huggingface\.co|hf\.co)\//, '');
  const id = path.split(/[?#]/)[0].split('/').filter(Boolean).slice(0, 2).join('/');
  return /^[\w.-]+(\/[\w.-]+)?$/.test(id) ? id : null;
}

function submit(raw) {
  const id = toModelId(raw);
  if (!id) return showMessage('Enter a model ID like Qwen/Qwen3-8B, or a Hugging Face model URL.');
  $('q').value = id;
  load(id);
}


function askToken(id, rejected) {
  pendingId = id;
  $('token-why').textContent = rejected
    ? 'That token was rejected. It may be expired or lack access to this model.'
    : `Hugging Face won't show ${id} without a token. It's gated, private, or doesn't exist.`;
  $('token-input').value = '';
  $('token-dialog').showModal();
}

$('token-dialog').addEventListener('close', () => {
  const token = $('token-input').value.trim();
  if ($('token-dialog').returnValue === 'ok' && token && pendingId) {
    setToken(token);
    load(pendingId);
  }
});


function writeHash() {
  const p = new URLSearchParams({
    model: state.model.id, ctx: ctx(), kv: state.kv,
    gpu: state.rig.gpu || 'none', n: state.rig.count, ram: state.rig.ram,
  });
  if (state.pick) p.set('q', state.pick);
  history.replaceState(null, '', `#${p.toString().replace(/%2F/g, '/')}`);
}

function readHash() {
  const h = location.hash.slice(1);
  if (!h) return null;
  if (!h.includes('model=')) {
    const [model, q] = h.split('?q=');  // old format: #org/name?q=KEY
    return { model, q };
  }
  return Object.fromEntries(new URLSearchParams(h));
}

function loadFromHash() {
  const h = readHash();
  const id = h?.model && toModelId(h.model);
  if (!id) return;
  // Shared rig isn't saved until the user changes it
  if (h.gpu) {
    state.rig = {
      gpu: GPUS.some(g => g.id === h.gpu) ? h.gpu : '',
      count: [1, 2, 4, 8].includes(+h.n) ? +h.n : 1,
      ram: RAM.some(r => r.id === h.ram) ? h.ram : state.rig.ram,
    };
    syncRigInputs();
  }
  $('q').value = id;
  load(id, { q: h.q, ctx: +h.ctx, kv: h.kv });
}


$('search').addEventListener('submit', e => {
  e.preventDefault();
  submit($('q').value);
});

let searchTimer, searchSeq = 0;
$('q').addEventListener('input', () => {
  clearTimeout(searchTimer);
  const text = $('q').value.trim();
  if (text.length < 3 || text.includes('huggingface.co')) return;
  searchTimer = setTimeout(async () => {
    const seq = ++searchSeq;
    const ids = await searchModels(text);
    if (seq !== searchSeq) return;
    $('suggest').replaceChildren(...ids.map(id => new Option(id)));
  }, 250);
});

$('popular').addEventListener('click', e => {
  const btn = e.target.closest('[data-model]');
  if (btn) submit(btn.dataset.model);
});

$('rig').addEventListener('change', () => {
  state.rig = { gpu: $('gpu').value, count: +$('count').value, ram: $('ram').value };
  $('count').disabled = !state.rig.gpu;
  saveRig();
  update();
});

$('result').addEventListener('input', e => {
  if (e.target.id === 'ctx') {
    state.ctxIdx = +e.target.value;
    $('ctx-out').textContent = ctxLabel(ctx());
    update();
  } else if (e.target.name === 'kv') {
    state.kv = e.target.value;
    update();
  }
});

$('result').addEventListener('click', e => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'auto') {
    state.pick = null;
    update();
  } else if (action === 'token') {
    askToken(state.model.id, false);
  } else if (action === 'clear-token') {
    setToken(null);
    load(state.model.id);
  } else {
    const tr = e.target.closest('tr[data-key]');
    if (tr && !e.target.closest('a')) {
      state.pick = tr.dataset.key;
      update();
    }
  }
});

$('result').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('tr[data-key]')) e.target.click();
});

$('compare').addEventListener('toggle', () => {
  if ($('compare').open) renderCompare();
});

window.addEventListener('hashchange', loadFromHash);


mount($('ram'), html`${RAM.map(r => html`<option value="${r.id}">${r.label}</option>`)}`);
syncRigInputs();
loadFromHash();
popularModels().then(ids => mount($('popular'), popularView(ids)));
