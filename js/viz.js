// 2D interactive architecture visualizer — no external dependencies.
// Layout: left sidebar (all layers) + right panel (selected layer detail).

// ---- Colors ----
const C = {
  bg:       '#080c12',
  surface:  '#0d1117',
  surface2: '#161b22',
  border:   '#30363d',
  attn:     '#58a6ff',
  attnDim:  '#1a3a5c',
  kv:       '#79c0ff',
  kvDim:    '#0f2a40',
  ffn:      '#3fb950',
  ffnDim:   '#0d2d0f',
  norm:     '#8b949e',
  normDim:  '#1c2230',
  embed:    '#d29922',
  embedDim: '#2d1f00',
  lora:     '#bc8cff',
  loraDim:  '#2d1f4a',
  text:     '#e6edf3',
  textDim:  '#8b949e',
  textMid:  '#c9d1d9',
  accent:   '#58a6ff',
  residual: '#30363d',
  arrow:    '#484f58',
};

let modelInfo = null;
let loraModules = new Set();
let selectedLayer = 0;
let sidebarScrollY = 0;
let sidebarCanvas, detailCanvas;
let sidebarCtx, detailCtx;

// ---- Public API ----

export async function openViz(info, loraConfig = null) {
  modelInfo = info;
  loraModules = parseLoraModules(loraConfig);
  selectedLayer = 0;
  sidebarScrollY = 0;

  const overlay = document.getElementById('viz-overlay');
  overlay.classList.add('viz-open');
  document.getElementById('viz-title').textContent = info.modelId;
  document.getElementById('viz-subtitle').textContent = buildSubtitle(info);
  document.getElementById('viz-loading').style.display = 'none';
  document.getElementById('viz-legend-lora').style.display = loraModules.size > 0 ? 'flex' : 'none';

  setupCanvases();
  render();
}

export function closeViz() {
  const overlay = document.getElementById('viz-overlay');
  overlay?.classList.remove('viz-open');
  teardown();
}

// ---- Canvas setup ----

function setupCanvases() {
  teardown();

  sidebarCanvas = document.getElementById('viz-sidebar-canvas');
  detailCanvas  = document.getElementById('viz-detail-canvas');
  sidebarCtx = sidebarCanvas.getContext('2d');
  detailCtx  = detailCanvas.getContext('2d');

  resize();
  window.addEventListener('resize', resize);

  sidebarCanvas.addEventListener('click',     onSidebarClick);
  sidebarCanvas.addEventListener('wheel',     onSidebarWheel, { passive: true });
  sidebarCanvas.addEventListener('mousemove', onSidebarHover);
  sidebarCanvas.addEventListener('mouseleave', () => { sidebarCanvas.style.cursor = ''; });
  detailCanvas.addEventListener('click',      onDetailClick);
}

function teardown() {
  window.removeEventListener('resize', resize);
  if (sidebarCanvas) {
    sidebarCanvas.removeEventListener('click',     onSidebarClick);
    sidebarCanvas.removeEventListener('wheel',     onSidebarWheel);
    sidebarCanvas.removeEventListener('mousemove', onSidebarHover);
  }
  if (detailCanvas) {
    detailCanvas.removeEventListener('click', onDetailClick);
  }
}

function resize() {
  const overlay = document.getElementById('viz-overlay');
  if (!overlay || !sidebarCanvas) return;
  const dpr = window.devicePixelRatio || 1;

  // Sidebar: fixed 220px wide
  const sW = 220, sH = overlay.clientHeight - 56;
  sidebarCanvas.width  = sW * dpr;
  sidebarCanvas.height = sH * dpr;
  sidebarCanvas.style.width  = sW + 'px';
  sidebarCanvas.style.height = sH + 'px';
  sidebarCtx.scale(dpr, dpr);

  // Detail: remaining width
  const dW = overlay.clientWidth - sW - 1, dH = sH;
  detailCanvas.width  = dW * dpr;
  detailCanvas.height = dH * dpr;
  detailCanvas.style.width  = dW + 'px';
  detailCanvas.style.height = dH + 'px';
  detailCtx.scale(dpr, dpr);

  render();
}

// ---- Main render ----

function render() {
  if (!sidebarCtx || !detailCtx || !modelInfo) return;
  drawSidebar();
  drawDetail();
}

// ================================================================
// SIDEBAR: compact layer list
// ================================================================

const SB = { pad: 12, layerH: 28, embedH: 36 };

function sidebarTotalHeight() {
  const n = modelInfo.numLayers || 32;
  return SB.embedH + n * SB.layerH + SB.embedH + SB.pad * 2;
}

function layerY(i) {
  return SB.pad + SB.embedH + SB.layerH * 0.5 + i * SB.layerH - sidebarScrollY;
}

function drawSidebar() {
  const ctx = sidebarCtx;
  const W = sidebarCanvas.clientWidth;
  const H = sidebarCanvas.clientHeight;
  const n = modelInfo.numLayers || 32;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = C.surface;
  ctx.fillRect(0, 0, W, H);

  // Residual stream line
  const rx = 22;
  ctx.strokeStyle = C.residual;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rx, SB.pad);
  ctx.lineTo(rx, H - SB.pad);
  ctx.stroke();

  // Embedding
  const ey = SB.pad - sidebarScrollY;
  drawSidebarBlock(ctx, ey, SB.embedH - 4, C.embed, C.embedDim, 'Embedding', 'vocab → ' + (modelInfo.hiddenSize || '?'), false, false);

  // Layers
  for (let i = 0; i < n; i++) {
    const y = SB.pad + SB.embedH + i * SB.layerH - sidebarScrollY;
    const isSelected = i === selectedLayer;
    const isLoraLayer = loraModules.size > 0;
    drawSidebarLayer(ctx, y, i, isSelected, isLoraLayer, W);
  }

  // LM Head
  const ly = SB.pad + SB.embedH + n * SB.layerH - sidebarScrollY;
  drawSidebarBlock(ctx, ly, SB.embedH - 4, C.embed, C.embedDim, 'LM Head', (modelInfo.hiddenSize || '?') + ' → vocab', false, false);

  // Clip overflow with gradient fade at top/bottom
  const fadeH = 20;
  const topGrad = ctx.createLinearGradient(0, 0, 0, fadeH);
  topGrad.addColorStop(0, C.surface);
  topGrad.addColorStop(1, 'transparent');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, fadeH);

  const botGrad = ctx.createLinearGradient(0, H - fadeH, 0, H);
  botGrad.addColorStop(0, 'transparent');
  botGrad.addColorStop(1, C.surface);
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, H - fadeH, W, fadeH);

  // Layer count label
  ctx.fillStyle = C.textDim;
  ctx.font = '10px ' + monoFont();
  ctx.textAlign = 'right';
  ctx.fillText(n + ' layers', W - SB.pad, H - 6);
}

function drawSidebarBlock(ctx, y, h, color, dimColor, label, sublabel, selected, lora) {
  const W = sidebarCanvas.clientWidth;
  const x = 32, bw = W - x - SB.pad;

  ctx.fillStyle = selected ? color : dimColor;
  roundRect(ctx, x, y + 2, bw, h - 4, 4);
  ctx.fill();

  if (selected) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y + 2, bw, h - 4, 4);
    ctx.stroke();
  }

  if (lora) {
    ctx.strokeStyle = C.lora;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 2]);
    roundRect(ctx, x + 1, y + 3, bw - 2, h - 6, 3);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = selected ? C.bg : C.textMid;
  ctx.font = `${selected ? 600 : 500} 11px ` + sansFont();
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 8, y + h * 0.5 - (sublabel ? 4 : 0));

  if (sublabel) {
    ctx.fillStyle = selected ? C.bg + 'cc' : C.textDim;
    ctx.font = '9px ' + monoFont();
    ctx.fillText(sublabel, x + 8, y + h * 0.5 + 8);
  }
}

function drawSidebarLayer(ctx, y, i, selected, lora, W) {
  const h = SB.layerH;
  const x = 32, bw = W - x - SB.pad;

  // Background
  ctx.fillStyle = selected ? C.surface2 : 'transparent';
  ctx.fillRect(x, y, bw, h);

  if (selected) {
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, h - 1);
  }

  // Mini color bars showing layer composition
  const barY = y + h * 0.5 - 4, barH = 8;
  const barX = x + 6, barW = bw - 12;
  const segments = [
    { w: 0.08, c: C.normDim },
    { w: 0.30, c: selected ? C.attn  : C.attnDim  },
    { w: 0.04, c: C.normDim },
    { w: 0.36, c: selected ? C.ffn   : C.ffnDim   },
    { w: 0.22, c: selected ? C.kv    : C.kvDim    },
  ];
  let sx = barX;
  for (const seg of segments) {
    ctx.fillStyle = lora ? (selected ? C.lora : C.loraDim) : seg.c;
    ctx.fillRect(sx, barY, barW * seg.w - 1, barH);
    sx += barW * seg.w;
  }

  // Layer number
  ctx.fillStyle = selected ? C.accent : C.textDim;
  ctx.font = `${selected ? 600 : 400} 10px ` + monoFont();
  ctx.textAlign = 'right';
  ctx.fillText(i, x - 4, y + h * 0.5 + 3.5);

  // Tick on residual line
  ctx.strokeStyle = selected ? C.accent : C.border;
  ctx.lineWidth = selected ? 2 : 1;
  ctx.beginPath();
  ctx.moveTo(14, y + h * 0.5);
  ctx.lineTo(32, y + h * 0.5);
  ctx.stroke();
}

// ================================================================
// DETAIL: selected layer internals
// ================================================================

function drawDetail() {
  const ctx = detailCtx;
  const W = detailCanvas.clientWidth;
  const H = detailCanvas.clientHeight;
  const info = modelInfo;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  if (!info.numLayers) {
    drawCenteredText(ctx, W, H, 'No architecture data available (no config.json)');
    return;
  }

  const n   = info.numLayers  || 32;
  const nh  = info.numHeads   || 32;
  const nkv = info.numKVHeads || nh;
  const d   = info.hiddenSize  || 4096;
  const ffnDim = Math.round(d * 8 / 3 / 128) * 128; // SwiGLU typical

  // Header
  ctx.fillStyle = C.textDim;
  ctx.font = '11px ' + monoFont();
  ctx.textAlign = 'left';
  ctx.fillText(`Layer ${selectedLayer} of ${n - 1}`, 24, 28);
  ctx.fillStyle = C.textMid;
  ctx.font = '600 13px ' + sansFont();
  ctx.fillText('Transformer Block', 24, 46);

  // Prev / Next buttons
  drawNavBtn(ctx, W - 100, 22, '← Prev', selectedLayer > 0);
  drawNavBtn(ctx, W - 48,  22, 'Next →', selectedLayer < n - 1);

  // Main flow diagram
  const cx   = W * 0.5;
  const startY = 70;
  const blockW = Math.min(W * 0.72, 560);
  const blockX = cx - blockW * 0.5;
  const gap = 10;

  // Residual stream lines (left + right of the diagram)
  const rlx = blockX - 24;
  const rrx = blockX + blockW + 24;

  const blocks = buildDetailBlocks(d, nh, nkv, ffnDim);

  // Calculate total height needed
  let totalH = startY + 10;
  for (const b of blocks) totalH += b.h + gap;
  totalH += 40;

  // Draw residual stream
  ctx.strokeStyle = C.residual;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(rlx, startY);
  ctx.lineTo(rlx, totalH - 20);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(rrx, startY);
  ctx.lineTo(rrx, totalH - 20);
  ctx.stroke();
  ctx.setLineDash([]);

  // Residual stream label
  ctx.save();
  ctx.translate(rlx - 10, (startY + totalH) * 0.5);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = C.textDim;
  ctx.font = '9px ' + monoFont();
  ctx.textAlign = 'center';
  ctx.fillText('Residual stream', 0, 0);
  ctx.restore();

  // Draw blocks
  let y = startY + 10;
  for (const b of blocks) {
    drawDetailBlock(ctx, blockX, y, blockW, b, rlx, rrx);
    y += b.h + gap;
  }

  // Input / Output labels
  ctx.fillStyle = C.textDim;
  ctx.font = '10px ' + monoFont();
  ctx.textAlign = 'center';
  ctx.fillText('↑  input  (d = ' + d + ')', cx, startY + 4);
  ctx.fillText('↓  output  (d = ' + d + ')', cx, y + 16);

  // GQA callout if applicable
  if (nkv < nh) {
    const gqaX = blockX + blockW + 36;
    const gqaY = startY + 80;
    ctx.fillStyle = C.kv;
    ctx.font = '600 10px ' + monoFont();
    ctx.textAlign = 'left';
    ctx.fillText('GQA', gqaX, gqaY);
    ctx.fillStyle = C.textDim;
    ctx.font = '10px ' + monoFont();
    ctx.fillText(`${nh} Q heads`, gqaX, gqaY + 14);
    ctx.fillText(`${nkv} KV heads`, gqaX, gqaY + 26);
    ctx.fillText(`ratio 1:${nh / nkv}`, gqaX, gqaY + 38);
  }

  // LoRA badge
  if (loraModules.size > 0) {
    ctx.fillStyle = C.loraDim;
    roundRect(ctx, blockX + blockW - 90, startY - 2, 90, 18, 4);
    ctx.fill();
    ctx.fillStyle = C.lora;
    ctx.font = '600 10px ' + monoFont();
    ctx.textAlign = 'center';
    ctx.fillText('LoRA adapted', blockX + blockW - 45, startY + 10);
  }
}

function buildDetailBlocks(d, nh, nkv, ffnDim) {
  const kvRatio = nkv / nh;
  const headDim = Math.round(d / nh);

  return [
    {
      label: 'Attention LayerNorm',
      sublabel: `d = ${d}`,
      color: C.norm, dimColor: C.normDim,
      h: 36, type: 'norm',
    },
    {
      label: 'Multi-Head Attention',
      h: 100, type: 'attention',
      color: C.attn, dimColor: C.attnDim,
      nh, nkv, d, headDim, kvRatio,
      sublabel: `${nh} heads · head_dim = ${headDim}`,
    },
    {
      label: 'Output Projection',
      sublabel: `${d} → ${d}  ·  ${fmt(d * d)} params`,
      color: C.attn, dimColor: C.attnDim,
      h: 40, type: 'proj',
      lora: loraModules.has('o_proj'),
    },
    {
      label: 'FFN LayerNorm',
      sublabel: `d = ${d}`,
      color: C.norm, dimColor: C.normDim,
      h: 36, type: 'norm',
    },
    {
      label: 'Gate + Up Projection (SwiGLU)',
      sublabel: `${d} → ${ffnDim}  ·  ${fmt(d * ffnDim * 2)} params`,
      color: C.ffn, dimColor: C.ffnDim,
      h: 40, type: 'proj',
      lora: loraModules.has('gate_proj') || loraModules.has('up_proj'),
    },
    {
      label: 'Down Projection',
      sublabel: `${ffnDim} → ${d}  ·  ${fmt(d * ffnDim)} params`,
      color: C.ffn, dimColor: C.ffnDim,
      h: 40, type: 'proj',
      lora: loraModules.has('down_proj'),
    },
  ];
}

function drawDetailBlock(ctx, x, y, w, block, rlx, rrx) {
  if (block.type === 'attention') {
    drawAttentionBlock(ctx, x, y, w, block, rlx, rrx);
    return;
  }

  const isLora = block.lora;
  const isNorm = block.type === 'norm';

  // Main box
  ctx.fillStyle = block.dimColor;
  roundRect(ctx, x, y, w, block.h, 6);
  ctx.fill();

  ctx.strokeStyle = isLora ? C.lora : block.color;
  ctx.lineWidth = isLora ? 1.5 : 1;
  if (isLora) ctx.setLineDash([4, 3]);
  roundRect(ctx, x, y, w, block.h, 6);
  ctx.stroke();
  ctx.setLineDash([]);

  // Left color accent bar
  ctx.fillStyle = block.color;
  ctx.fillRect(x, y + 6, 3, block.h - 12);

  // Label
  ctx.fillStyle = block.color;
  ctx.font = '600 12px ' + sansFont();
  ctx.textAlign = 'left';
  ctx.fillText(block.label, x + 14, y + (block.sublabel ? block.h * 0.4 : block.h * 0.55));

  if (block.sublabel) {
    ctx.fillStyle = C.textDim;
    ctx.font = '11px ' + monoFont();
    ctx.fillText(block.sublabel, x + 14, y + block.h * 0.7);
  }

  if (isLora) {
    ctx.fillStyle = C.lora;
    ctx.font = '600 9px ' + monoFont();
    ctx.textAlign = 'right';
    ctx.fillText('LoRA', x + w - 10, y + block.h * 0.55);
  }

  // Residual add symbol at add points (after attn and ffn)
  if (!isNorm) {
    drawResidualAdd(ctx, rlx, y + block.h * 0.5);
    drawResidualAdd(ctx, rrx, y + block.h * 0.5);
    // Horizontal connector lines
    ctx.strokeStyle = C.arrow;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rlx, y + block.h * 0.5);
    ctx.lineTo(x, y + block.h * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + w, y + block.h * 0.5);
    ctx.lineTo(rrx, y + block.h * 0.5);
    ctx.stroke();
  }

  // Downward arrow
  drawArrow(ctx, x + w * 0.5, y + block.h, x + w * 0.5, y + block.h + 9);
}

function drawAttentionBlock(ctx, x, y, w, block, rlx, rrx) {
  const { nh, nkv, d, headDim, kvRatio } = block;
  const h = block.h;

  // Container
  ctx.fillStyle = block.dimColor;
  roundRect(ctx, x, y, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = block.color;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 6);
  ctx.stroke();

  // Left bar
  ctx.fillStyle = block.color;
  ctx.fillRect(x, y + 6, 3, h - 12);

  // Section label
  ctx.fillStyle = block.color;
  ctx.font = '600 12px ' + sansFont();
  ctx.textAlign = 'left';
  ctx.fillText('Multi-Head Attention', x + 14, y + 18);
  ctx.fillStyle = C.textDim;
  ctx.font = '10px ' + monoFont();
  ctx.fillText(block.sublabel, x + 14, y + 31);

  // Q / K / V projection bars
  const barY = y + 44, barH = 22, barGap = 4;
  const totalW = w - 28;
  // Q takes full width proportional to nh, KV takes kvRatio * full
  const qW = totalW * 0.45;
  const kvW = totalW * 0.45 * kvRatio;
  const barX = x + 14;

  // Q
  ctx.fillStyle = C.attn;
  roundRect(ctx, barX, barY, qW, barH, 3);
  ctx.fill();
  ctx.fillStyle = C.bg;
  ctx.font = '600 10px ' + monoFont();
  ctx.textAlign = 'center';
  ctx.fillText('Q proj', barX + qW * 0.5, barY + barH * 0.6);

  // K
  const kx = barX + qW + barGap * 2;
  ctx.fillStyle = C.kvDim;
  roundRect(ctx, kx, barY, kvW, barH, 3);
  ctx.fill();
  ctx.strokeStyle = C.kv;
  ctx.lineWidth = 1;
  roundRect(ctx, kx, barY, kvW, barH, 3);
  ctx.stroke();
  ctx.fillStyle = C.kv;
  ctx.font = '600 10px ' + monoFont();
  ctx.textAlign = 'center';
  ctx.fillText('K', kx + kvW * 0.5, barY + barH * 0.6);

  // V
  const vx = kx + kvW + barGap;
  ctx.fillStyle = C.kvDim;
  roundRect(ctx, vx, barY, kvW, barH, 3);
  ctx.fill();
  ctx.strokeStyle = C.kv;
  ctx.lineWidth = 1;
  roundRect(ctx, vx, barY, kvW, barH, 3);
  ctx.stroke();
  ctx.fillStyle = C.kv;
  ctx.font = '600 10px ' + monoFont();
  ctx.textAlign = 'center';
  ctx.fillText('V', vx + kvW * 0.5, barY + barH * 0.6);

  // Dim labels
  ctx.fillStyle = C.textDim;
  ctx.font = '9px ' + monoFont();
  ctx.textAlign = 'center';
  const qDim = d;
  const kvDim2 = Math.round(d * nkv / nh);
  ctx.fillText(`${d}→${qDim}`, barX + qW * 0.5, barY + barH + 11);
  ctx.fillText(`${d}→${kvDim2}`, kx + kvW * 0.5, barY + barH + 11);
  ctx.fillText(`${d}→${kvDim2}`, vx + kvW * 0.5, barY + barH + 11);

  // LoRA markers on Q/K/V
  if (loraModules.has('q_proj')) loraTag(ctx, barX + qW - 2, barY + 2);
  if (loraModules.has('k_proj')) loraTag(ctx, kx + kvW - 2, barY + 2);
  if (loraModules.has('v_proj')) loraTag(ctx, vx + kvW - 2, barY + 2);

  // Residual connections
  drawResidualAdd(ctx, rlx, y + h * 0.5);
  drawResidualAdd(ctx, rrx, y + h * 0.5);
  ctx.strokeStyle = C.arrow;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(rlx, y + h * 0.5); ctx.lineTo(x, y + h * 0.5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w, y + h * 0.5); ctx.lineTo(rrx, y + h * 0.5); ctx.stroke();

  drawArrow(ctx, x + w * 0.5, y + h, x + w * 0.5, y + h + 9);
}

// ---- Drawing primitives ----

function drawResidualAdd(ctx, x, y) {
  ctx.fillStyle = C.surface;
  ctx.strokeStyle = C.residual;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = C.textDim;
  ctx.font = '9px ' + sansFont();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('+', x, y);
  ctx.textBaseline = 'alphabetic';
}

function drawArrow(ctx, x1, y1, x2, y2) {
  ctx.strokeStyle = C.arrow;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  // Arrowhead
  ctx.fillStyle = C.arrow;
  ctx.beginPath();
  ctx.moveTo(x2, y2 + 5);
  ctx.lineTo(x2 - 3.5, y2);
  ctx.lineTo(x2 + 3.5, y2);
  ctx.closePath();
  ctx.fill();
}

function drawNavBtn(ctx, x, y, label, enabled) {
  ctx.fillStyle = enabled ? C.surface2 : 'transparent';
  roundRect(ctx, x, y - 12, 46, 20, 4);
  ctx.fill();
  ctx.strokeStyle = enabled ? C.border : 'transparent';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y - 12, 46, 20, 4);
  ctx.stroke();
  ctx.fillStyle = enabled ? C.textMid : C.textDim;
  ctx.font = '11px ' + monoFont();
  ctx.textAlign = 'center';
  ctx.fillText(label, x + 23, y + 2);
}

function drawCenteredText(ctx, W, H, text) {
  ctx.fillStyle = C.textDim;
  ctx.font = '13px ' + sansFont();
  ctx.textAlign = 'center';
  ctx.fillText(text, W * 0.5, H * 0.5);
}

function loraTag(ctx, x, y) {
  ctx.fillStyle = C.lora;
  ctx.font = '600 8px ' + monoFont();
  ctx.textAlign = 'right';
  ctx.fillText('L', x, y + 9);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

// ---- Events ----

function onSidebarClick(e) {
  const rect = sidebarCanvas.getBoundingClientRect();
  const y = e.clientY - rect.top;
  const n = modelInfo?.numLayers || 32;

  for (let i = 0; i < n; i++) {
    const ly = layerY(i);
    if (y >= ly && y < ly + SB.layerH) {
      selectedLayer = i;
      render();
      return;
    }
  }
}

function onSidebarHover(e) {
  const rect = sidebarCanvas.getBoundingClientRect();
  const y = e.clientY - rect.top;
  const n = modelInfo?.numLayers || 32;
  let hit = false;
  for (let i = 0; i < n; i++) {
    const ly = layerY(i);
    if (y >= ly && y < ly + SB.layerH) { hit = true; break; }
  }
  sidebarCanvas.style.cursor = hit ? 'pointer' : '';
}

function onSidebarWheel(e) {
  const maxScroll = Math.max(0, sidebarTotalHeight() - sidebarCanvas.clientHeight);
  sidebarScrollY = Math.max(0, Math.min(maxScroll, sidebarScrollY + e.deltaY * 0.5));
  render();
}

function onDetailClick(e) {
  const rect = detailCanvas.getBoundingClientRect();
  const W = detailCanvas.clientWidth;
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const n = (modelInfo?.numLayers || 32) - 1;

  // Prev button: W-100 to W-54, y 10-30
  if (x >= W - 100 && x <= W - 54 && y >= 10 && y <= 34) {
    if (selectedLayer > 0) { selectedLayer--; render(); }
  }
  // Next button: W-48 to W-2
  if (x >= W - 48 && x <= W - 2 && y >= 10 && y <= 34) {
    if (selectedLayer < n) { selectedLayer++; render(); }
  }
}

// ---- Utilities ----

function buildSubtitle(info) {
  const parts = [];
  if (info.numLayers)  parts.push(`${info.numLayers} layers`);
  if (info.numHeads)   parts.push(`${info.numHeads} heads`);
  if (info.numKVHeads && info.numKVHeads !== info.numHeads)
    parts.push(`${info.numKVHeads} KV (GQA)`);
  if (info.hiddenSize) parts.push(`d = ${info.hiddenSize}`);
  return parts.join(' · ');
}

function parseLoraModules(cfg) {
  if (!cfg) return new Set();
  return new Set((cfg.target_modules || []).map(t => t.replace(/.*\./, '')));
}

function fmt(n) {
  if (!n) return '';
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  return (n / 1e3).toFixed(0) + 'K';
}

function sansFont() { return '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; }
function monoFont() { return 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'; }
