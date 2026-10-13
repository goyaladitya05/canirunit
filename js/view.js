import { GPUS } from './hardware.js';

// Escapes interpolated values unless they're html`...`
const RAW = Symbol('raw');
const show = v => (v == null || v === false ? '' : Array.isArray(v) ? v.map(show).join('')
  : v[RAW] !== undefined ? v[RAW] : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`));
export const html = (strings, ...vals) => ({ [RAW]: strings.reduce((out, s, i) => out + s + (i < vals.length ? show(vals[i]) : ''), '') });
export const mount = (el, tpl) => { el.innerHTML = tpl[RAW]; };


export function gb(bytes) {
  const g = bytes / 1e9;
  if (g >= 100) return `${Math.round(g)} GB`;
  if (g >= 1) return `${g.toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

export function ctxLabel(tokens) {
  if (tokens >= 1048576 && tokens % 1048576 === 0) return `${tokens / 1048576}M`;
  return tokens >= 1024 ? `${Math.round(tokens / 1024)}K` : String(tokens);
}

function tps(v) {
  if (!v) return '';
  if (v < 1) return '<1 tok/s';
  if (v < 10) return `~${v.toFixed(1)} tok/s`;
  return `~${v >= 100 ? Math.round(v / 10) * 10 : Math.round(v)} tok/s`;
}

function params(b) {
  return b >= 1 ? `${+b.toFixed(b >= 10 ? 0 : 1)}B` : `${Math.round(b * 1000)}M`;
}


export function gpuOptions(selected) {
  const groups = [...new Set(GPUS.map(g => g.group))];
  return html`<option value="" ${!selected && 'selected'}>No GPU (CPU only)</option>${groups.map(group => html`
    <optgroup label="${group}">${GPUS.filter(g => g.group === group).map(g => html`
      <option value="${g.id}" ${g.id === selected && 'selected'}>${g.name} · ${g.vram} GB</option>`)}
    </optgroup>`)}`;
}

export function popularView(ids) {
  if (!ids.length) return html``;
  return html`<span class="popular-label">Popular</span>${ids.map(id => html`
    <button type="button" class="chip-btn" data-model="${id}">${id.split('/').pop()}</button>`)}`;
}

export function headView(m, tokenActive) {
  const [org, name] = m.id.includes('/') ? m.id.split('/') : ['', m.id];
  const native = m.rows.find(r => !r.est && !r.gguf);
  const facts = [
    m.params && `${params(m.params)} parameters${m.paramsFromName ? ' (from name)' : ''}`,
    m.active && `MoE, ${params(m.active)} active`,
    m.maxCtx && `${ctxLabel(m.maxCtx)} context`,
    m.arch,
    m.rows.some(r => r.gguf && !r.est) ? 'GGUF' : native?.label,
  ].filter(Boolean);

  let kvNote = null;
  if (!m.kv) {
    kvNote = m.configGated
      ? html`config.json is gated, so the KV cache isn't counted. <button type="button" class="link" data-action="token">Add a token</button>`
      : html`No usable config.json, so the KV cache isn't counted and context length has no effect.`;
  } else if (m.configFrom !== m.id) {
    kvNote = html`Architecture read from the base model, <a href="https://huggingface.co/${m.configFrom}" target="_blank" rel="noopener">${m.configFrom}</a>.`;
  }

  return html`
    <h2 class="model-name"><a href="https://huggingface.co/${m.id}" target="_blank" rel="noopener">${org && html`<span>${org}/</span>`}${name}</a></h2>
    <p class="model-facts">${facts.join(' · ')}</p>
    ${kvNote && html`<p class="note">${kvNote}</p>`}
    ${tokenActive && html`<p class="note">Hugging Face token active for this tab. <button type="button" class="link" data-action="clear-token">Clear</button></p>`}`;
}

const STATUS = {
  gpu: ['Runs on your GPU', 'Fits'],
  tight: ['Fits, but tight', 'Tight'],
  offload: ['Runs with CPU offload', 'Offload'],
  cpu: ['Runs on CPU', 'CPU'],
  no: ["Won't run", "Won't fit"],
};

export function verdictView(sel, auto, rig, ctx, m) {
  const { row, mem, fit } = sel;
  const hasKv = !!m.kv;
  const scale = Math.max(mem.total, fit.capacity) || 1;
  const pct = b => `${(b / scale * 100).toFixed(2)}%`;
  const capName = rig.gpu ? `${rig.count > 1 ? `${rig.count}× ` : ''}${rig.gpu.name} VRAM` : 'free RAM';

  let note = '';
  if (fit.status === 'tight') note = 'Less than 10% headroom. Lower the context or KV cache precision if it runs out of memory.';
  if (fit.status === 'offload') note = `About ${Math.round(fit.share * 100)}% of the model fits in VRAM; the rest runs from system RAM, which is much slower.`;
  if (fit.status === 'no') {
    note = row.gguf && rig.gpu && !rig.gpu.unified
      ? `Needs ${gb(mem.total)}; you have ${gb(fit.capacity)} VRAM plus ${gb(fit.ramFree)} free system RAM.`
      : rig.gpu && !row.gguf
        ? `Needs ${gb(mem.total)} of VRAM. Only GGUF quants can spill into system RAM.`
        : `Needs ${gb(mem.total)}.`;
  }
  const beyondNative = hasKv && m.maxCtx && ctx > m.maxCtx
    && `${ctxLabel(ctx)} is past the model's native ${ctxLabel(m.maxCtx)} context. It needs RoPE scaling (e.g. YaRN), and quality may drop.`;

  return html`
    <div class="verdict s-${fit.status}">
      <div class="verdict-top">
        <div>
          <p class="verdict-status">${STATUS[fit.status][0]}</p>
          <p class="verdict-line"><strong>${row.label}</strong>${row.est && ' (estimated size)'}${hasKv && ` · ${ctxLabel(ctx)} context`}${fit.tps && ` · ${tps(fit.tps)}`}</p>
        </div>
        ${auto && (sel === auto
          ? html`<span class="tag">Best fit for your rig</span>`
          : html`<button type="button" class="link" data-action="auto">Show best fit (${auto.row.label})</button>`)}
      </div>
      <div class="membar" role="img" aria-label="${gb(mem.total)} needed of ${gb(fit.capacity)} ${capName}">
        <span class="seg seg-w" style="width:${pct(mem.weights)}"></span><span class="seg seg-k" style="width:${pct(mem.kv)}"></span><span class="seg seg-o" style="width:${pct(mem.overhead)}"></span>
        ${mem.total > fit.capacity && html`<span class="over" style="left:${pct(fit.capacity)}"></span>`}
        <span class="cap" style="left:${pct(fit.capacity)}"></span>
      </div>
      <p class="legend">
        <span><i class="dot seg-w"></i>Weights ${gb(mem.weights)}</span>
        ${hasKv && html`<span><i class="dot seg-k"></i>KV cache ${gb(mem.kv)}</span>`}
        <span><i class="dot seg-o"></i>Overhead ${gb(mem.overhead)}</span>
        <span class="legend-total"><strong>${gb(mem.total)}</strong> needed · ${gb(fit.capacity)} ${capName}</span>
      </p>
      ${note && html`<p class="verdict-note">${note}</p>`}
      ${beyondNative && html`<p class="verdict-note verdict-warn">${beyondNative}</p>`}
    </div>`;
}

export function controlsView(m, ctxSteps, ctxIdx, kv) {
  if (!m.kv) return html``;
  const kvOpt = (value, label) => html`
    <label><input type="radio" name="kv" value="${value}" ${kv === value && 'checked'}><span>${label}</span></label>`;
  return html`
    <div class="control">
      <label for="ctx">Context <output id="ctx-out">${ctxLabel(ctxSteps[ctxIdx])}</output>
        ${m.maxCtx && html`<span class="muted">· native ${ctxLabel(m.maxCtx)}</span>`}</label>
      <input type="range" id="ctx" min="0" max="${ctxSteps.length - 1}" step="1" value="${ctxIdx}">
    </div>
    <div class="control">
      <span class="control-label">KV cache</span>
      <div class="segmented">${kvOpt('f16', 'F16')}${kvOpt('q8', '8-bit')}${kvOpt('q4', '4-bit')}</div>
    </div>`;
}

function statusCell(fit) {
  const label = fit.status === 'offload' ? `${Math.round(fit.share * 100)}% on GPU` : STATUS[fit.status][1];
  return html`<span class="status s-${fit.status}">${label}</span><span class="speed">${tps(fit.tps)}</span>`;
}

export function variantsView(m, results, selKey, bestKey) {
  const row = r => html`
    <tr data-key="${r.row.key}" class="${r.row.key === selKey && 'selected'}" tabindex="0">
      <td class="q">${r.row.label}${r.row.key === bestKey && html`<span class="best-mark">best</span>`}</td>
      <td class="num hide-sm">${r.row.bpw ? r.row.bpw.toFixed(1) : '–'}</td>
      <td class="num">${r.row.est && '≈'}${gb(r.row.bytes)}</td>
      <td class="num">${gb(r.mem.total)}</td>
      <td>${statusCell(r.fit)}</td>
    </tr>`;
  const real = results.filter(r => !r.row.est);
  const est = results.filter(r => r.row.est);
  const name = m.id.split('/').pop();
  const ggufSearch = `https://huggingface.co/models?search=${encodeURIComponent(`${name} GGUF`)}&sort=downloads`;
  return html`
    <table class="table variants">
      <thead><tr><th>Quant</th><th class="num hide-sm">Bits/w</th><th class="num">Size</th><th class="num">Memory</th><th>On your rig</th></tr></thead>
      <tbody>
        ${real.length > 0 && html`<tr class="group"><td colspan="5">In this repo</td></tr>`}
        ${real.map(row)}
        ${est.length > 0 && html`<tr class="group"><td colspan="5">Estimated, not in this repo${!real.some(r => r.row.gguf) && html` · <a href="${ggufSearch}" target="_blank" rel="noopener">Find GGUF conversions ↗</a>`}</td></tr>`}
        ${est.map(row)}
      </tbody>
    </table>`;
}

export function compareView(list, count, currentId) {
  let group = null;
  return html`
    <table class="table compare">
      <thead><tr><th>GPU${count > 1 && ` ×${count}`}</th><th class="num">VRAM</th><th>Best fit</th><th class="num">Speed</th></tr></thead>
      <tbody>${list.map(({ gpu, pick }) => {
        const header = gpu.group !== group ? html`<tr class="group"><td colspan="4">${gpu.group}</td></tr>` : '';
        group = gpu.group;
        return html`${header}
          <tr class="${gpu.id === currentId && 'selected'}">
            <td>${gpu.name}</td>
            <td class="num">${gpu.vram * count} GB</td>
            <td>${pick ? html`${pick.row.label}${pick.fit.status !== 'gpu' && html` <span class="status s-${pick.fit.status} muted">${STATUS[pick.fit.status][1]}</span>`}` : html`<span class="muted">Nothing fits</span>`}</td>
            <td class="num">${pick && tps(pick.fit.tps)}</td>
          </tr>`;
      })}</tbody>
    </table>`;
}
