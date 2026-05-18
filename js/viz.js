// Three.js is loaded lazily via CDN when the viz panel opens.
// All scene state lives here; main.js calls openViz(modelInfo).

// Resolved via importmap in index.html
const THREE_CDN = 'three';
const ORBIT_CDN = 'three/addons/controls/OrbitControls.js';

// ---- Color palette ----
const C = {
  attn:    0x58a6ff,   // blue  — attention projections
  ffn:     0x3fb950,   // green — feed-forward network
  norm:    0x8b949e,   // gray  — layer norms
  embed:   0xd29922,   // amber — embedding / LM head
  kv:      0x79c0ff,   // light blue — KV heads (GQA)
  expert:  0xf0883e,   // orange — MoE experts
  lora:    0xbc8cff,   // purple — LoRA adapted layers
  bg:      0x080c12,
};

// Block type dimensions: [widthRatio, heightRatio, depthRatio]
// These are relative; actual sizes are computed from modelInfo.
const BLOCK_TYPES = {
  norm:   { label: 'LayerNorm',   color: C.norm,  w: 1.0, h: 0.12, d: 1.0 },
  qproj:  { label: 'Q proj',      color: C.attn,  w: 1.0, h: 0.18, d: 0.5 },
  kproj:  { label: 'K proj',      color: C.kv,    w: 1.0, h: 0.18, d: 0.5 },
  vproj:  { label: 'V proj',      color: C.kv,    w: 1.0, h: 0.18, d: 0.5 },
  oproj:  { label: 'O proj',      color: C.attn,  w: 1.0, h: 0.18, d: 1.0 },
  ffnup:  { label: 'Gate/Up',     color: C.ffn,   w: 1.0, h: 0.22, d: 1.0 },
  ffndn:  { label: 'Down proj',   color: C.ffn,   w: 1.0, h: 0.22, d: 1.0 },
};

let scene, camera, renderer, controls;
let raycaster, mouse;
let meshes = [];       // { mesh, meta } — for hover detection
let animId = null;
let loraModules = new Set();  // which weight names are LoRA-adapted

export async function openViz(modelInfo, loraConfig = null) {
  const overlay = document.getElementById('viz-overlay');
  if (!overlay) return;

  overlay.classList.add('viz-open');
  document.getElementById('viz-title').textContent = modelInfo.modelId;
  document.getElementById('viz-subtitle').textContent = buildSubtitle(modelInfo);
  const loadingEl = document.getElementById('viz-loading');
  loadingEl.style.display = 'flex';

  loraModules = parseLoraModules(loraConfig);

  try {
    const THREE = await loadThree();
    buildScene(THREE, modelInfo);
    loadingEl.style.display = 'none';
  } catch (err) {
    loadingEl.innerHTML = `<span style="color:#f85149">Failed to load Three.js: ${err.message}</span>`;
    console.error('viz load error', err);
  }
}

export function closeViz() {
  const overlay = document.getElementById('viz-overlay');
  if (overlay) overlay.classList.remove('viz-open');
  closeDetail();
  if (animId) cancelAnimationFrame(animId);
  if (renderer) {
    renderer.dispose();
    renderer = null;
  }
  meshes = [];
}

// ---- Three.js lazy loader ----

let threeCache = null;
async function loadThree() {
  if (threeCache) return threeCache;
  const [THREE, { OrbitControls }] = await Promise.all([
    import(THREE_CDN),
    import(ORBIT_CDN),
  ]);
  threeCache = { ...THREE, OrbitControls };
  return threeCache;
}

// ---- Scene construction ----

function buildScene(THREE, modelInfo) {
  const canvas = document.getElementById('viz-canvas');
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;

  // Renderer
  if (renderer) renderer.dispose();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setSize(W, H, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(C.bg);

  // Scene + fog
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(C.bg, 0.035);

  // Camera
  camera = new THREE.PerspectiveCamera(55, W / H, 0.1, 500);
  const camDist = 14 + Math.sqrt(modelInfo.numLayers || 32) * 0.8;
  camera.position.set(camDist * 0.6, camDist * 0.4, camDist);
  camera.lookAt(0, 0, 0);

  // Orbit controls
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 3;
  controls.maxDistance = 80;

  // Lighting
  scene.add(new THREE.AmbientLight(0xffffff, 0.4));
  const dir = new THREE.DirectionalLight(0xffffff, 1.2);
  dir.position.set(10, 20, 15);
  scene.add(dir);
  const fill = new THREE.DirectionalLight(0x8888ff, 0.3);
  fill.position.set(-10, -5, -10);
  scene.add(fill);

  // Build model geometry
  meshes = [];
  buildModel(THREE, modelInfo);

  // Raycaster for hover/click
  raycaster = new THREE.Raycaster();
  mouse = new THREE.Vector2();
  canvas.addEventListener('mousemove', e => onMouseMove(e, canvas, THREE));
  canvas.addEventListener('click',     e => onMouseClick(e, canvas, THREE));

  // Resize
  window.addEventListener('resize', () => onResize(THREE));

  // Render loop
  if (animId) cancelAnimationFrame(animId);
  function loop() {
    animId = requestAnimationFrame(loop);
    controls.update();
    renderer.render(scene, camera);
  }
  loop();
}

function buildModel(THREE, info) {
  const nLayers   = info.numLayers   || 32;
  const nHeads    = info.numHeads    || 32;
  const nKVHeads  = info.numKVHeads  || nHeads;
  const hidden    = info.hiddenSize  || 4096;
  const isMoE     = info.modelType === 'moe';

  // Scale: largest dim = 1.0 unit, others proportional
  const hScale = Math.min(hidden / 4096, 2.5);   // width of "wide" blocks
  const kvRatio = nKVHeads / nHeads;              // GQA compression

  // Geometry pool (reuse across layers)
  const geos = buildGeometries(THREE, hScale, kvRatio);

  // Layer spacing
  const layerH    = 2.0;    // vertical step per layer
  const totalH    = nLayers * layerH;
  const startY    = totalH / 2;

  // Embedding block at top
  addBlock(THREE, geos.embed, C.embed, 0, startY + layerH * 0.8, 0,
    { type: 'embedding', label: 'Token Embedding', dims: `vocab × ${hidden}`,
      params: formatM(info.vocabSize * hidden) });

  for (let i = 0; i < nLayers; i++) {
    const y = startY - i * layerH - layerH * 0.5;
    buildLayer(THREE, geos, y, i, nLayers, nHeads, nKVHeads, hidden, isMoE);
  }

  // LM Head at bottom
  addBlock(THREE, geos.embed, C.embed, 0, -startY - layerH * 0.8, 0,
    { type: 'lmhead', label: 'LM Head', dims: `${hidden} × vocab`,
      params: formatM(info.vocabSize * hidden) });

  // Vertical axis line
  const axisGeo = new THREE.CylinderGeometry(0.02, 0.02, totalH + layerH * 2, 8);
  const axisMat = new THREE.MeshBasicMaterial({ color: 0x30363d });
  scene.add(Object.assign(new THREE.Mesh(axisGeo, axisMat), { position: new THREE.Vector3(0, 0, 0) }));
}

function buildLayer(THREE, geos, y, idx, nLayers, nHeads, nKVHeads, hidden, isMoE) {
  const xStep = 0.0;   // all stacked vertically within the layer
  const zQ   =  0.4;
  const zKV  = -0.4;
  const subH  = 0.28;  // vertical offset between sub-blocks

  // Attention norm
  addLayerBlock(THREE, geos.norm, C.norm, 0, y + subH * 3, 0, idx,
    { label: 'Attn LayerNorm', dims: `${hidden}` });

  // Q projection (full heads)
  addLayerBlock(THREE, geos.qproj, C.attn, 0, y + subH * 1.5, zQ, idx,
    { label: 'Q proj', dims: `${hidden} → ${hidden}`,
      params: formatM(hidden * hidden), isLora: loraModules.has('q_proj') });

  // K + V projections (scaled by GQA ratio)
  addLayerBlock(THREE, geos.kproj, C.kv, 0, y + subH * 1.5, zKV, idx,
    { label: 'K proj', dims: `${hidden} → ${Math.round(hidden * nKVHeads / nHeads)}`,
      params: formatM(hidden * hidden * nKVHeads / nHeads),
      isLora: loraModules.has('k_proj') });

  addLayerBlock(THREE, geos.vproj, C.kv, 0, y, zKV, idx,
    { label: 'V proj', dims: `${hidden} → ${Math.round(hidden * nKVHeads / nHeads)}`,
      params: formatM(hidden * hidden * nKVHeads / nHeads),
      isLora: loraModules.has('v_proj') });

  // Output projection
  addLayerBlock(THREE, geos.oproj, C.attn, 0, y, zQ, idx,
    { label: 'O proj', dims: `${hidden} → ${hidden}`,
      params: formatM(hidden * hidden), isLora: loraModules.has('o_proj') });

  // FFN norm
  addLayerBlock(THREE, geos.norm, C.norm, 0, y - subH * 1.5, 0, idx,
    { label: 'FFN LayerNorm', dims: `${hidden}` });

  // FFN blocks — MoE gets multiple expert paths
  const nExperts = isMoE ? 8 : 1;
  const expertW  = isMoE ? 0.55 : 1.0;
  const ffnInter = hidden * 4;   // typical, real value not always in config
  for (let e = 0; e < Math.min(nExperts, 8); e++) {
    const xOff = isMoE ? (e - (nExperts - 1) / 2) * 0.3 : 0;
    const geoUp = isMoE ? scaledGeo(THREE, geos.ffnup, expertW) : geos.ffnup;
    const geoDn = isMoE ? scaledGeo(THREE, geos.ffndn, expertW) : geos.ffndn;

    addLayerBlock(THREE, geoUp, C.ffn, xOff, y - subH * 2.8, 0, idx,
      { label: isMoE ? `Expert ${e} Gate/Up` : 'Gate/Up proj',
        dims: `${hidden} → ${ffnInter}`,
        params: formatM(hidden * ffnInter * 2),
        isLora: loraModules.has('gate_proj') || loraModules.has('up_proj') });

    addLayerBlock(THREE, geoDn, C.ffn, xOff, y - subH * 4, 0, idx,
      { label: isMoE ? `Expert ${e} Down` : 'Down proj',
        dims: `${ffnInter} → ${hidden}`,
        params: formatM(hidden * ffnInter),
        isLora: loraModules.has('down_proj') });
  }
}

// ---- Geometry helpers ----

function buildGeometries(THREE, hScale, kvRatio) {
  const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const hw = Math.min(2.2 * hScale, 2.8);   // head width
  const kw = hw * kvRatio;                   // KV width (smaller if GQA)

  return {
    embed:  bx(hw * 1.1, 0.18, hw * 1.1),
    norm:   bx(hw,       0.06, hw),
    qproj:  bx(hw,       0.14, hw * 0.5),
    kproj:  bx(kw,       0.10, hw * 0.5),
    vproj:  bx(kw,       0.10, hw * 0.5),
    oproj:  bx(hw,       0.14, hw),
    ffnup:  bx(hw,       0.18, hw),
    ffndn:  bx(hw,       0.18, hw),
  };
}

function scaledGeo(THREE, geo, sx) {
  const b = geo.boundingBox || geo.computeBoundingBox() || geo.boundingBox;
  const s = geo.parameters;
  return new THREE.BoxGeometry(s.width * sx, s.height, s.depth * sx);
}

function addBlock(THREE, geo, color, x, y, z, meta) {
  const mat = new THREE.MeshPhongMaterial({
    color,
    transparent: true,
    opacity: 0.82,
    shininess: 60,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  meshes.push({ mesh, meta });
  return mesh;
}

function addLayerBlock(THREE, geo, color, x, y, z, layerIdx, meta) {
  const isLora = meta.isLora;
  const finalColor = isLora ? C.lora : color;
  const m = addBlock(THREE, geo, finalColor, x, y, z, { ...meta, layerIdx });

  // LoRA ring outline
  if (isLora) {
    const edgeGeo = new THREE.EdgesGeometry(geo);
    const edgeMat = new THREE.LineBasicMaterial({ color: C.lora, linewidth: 1 });
    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    m.add(edges);
  }
  return m;
}

// ---- Mouse interaction ----

const tooltip = () => document.getElementById('viz-tooltip');

function onMouseMove(e, canvas, THREE) {
  const rect = canvas.getBoundingClientRect();
  mouse.x =  ((e.clientX - rect.left)  / rect.width)  * 2 - 1;
  mouse.y = -((e.clientY - rect.top)   / rect.height) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);

  const hits = raycaster.intersectObjects(meshes.map(m => m.mesh));
  const tip = tooltip();

  if (hits.length > 0) {
    const hit = meshes.find(m => m.mesh === hits[0].object);
    if (hit) {
      showTooltip(tip, e, hit.meta);
      canvas.style.cursor = 'pointer';
    }
  } else {
    tip.classList.remove('visible');
    canvas.style.cursor = '';
  }
}

function onMouseClick(e, canvas, THREE) {
  const rect = canvas.getBoundingClientRect();
  mouse.x =  ((e.clientX - rect.left)  / rect.width)  * 2 - 1;
  mouse.y = -((e.clientY - rect.top)   / rect.height) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);

  const hits = raycaster.intersectObjects(meshes.map(m => m.mesh));
  if (hits.length > 0) {
    const hit = meshes.find(m => m.mesh === hits[0].object);
    if (hit) openDetail(hit.meta);
  } else {
    closeDetail();
  }
}

function showTooltip(tip, e, meta) {
  tip.innerHTML = `
    <div class="viz-tooltip__title">${meta.label}</div>
    ${meta.layerIdx !== undefined ? `<div class="viz-tooltip__row">Layer <span>${meta.layerIdx}</span></div>` : ''}
    ${meta.dims     ? `<div class="viz-tooltip__row">Shape <span>${meta.dims}</span></div>` : ''}
    ${meta.params   ? `<div class="viz-tooltip__row">Params <span>${meta.params}</span></div>` : ''}
    ${meta.isLora   ? `<div class="viz-tooltip__row" style="color:#bc8cff">LoRA adapted</div>` : ''}
  `;
  tip.style.left = (e.clientX + 14) + 'px';
  tip.style.top  = (e.clientY - 10) + 'px';
  tip.classList.add('visible');
}

function openDetail(meta) {
  const panel = document.getElementById('viz-detail');
  const content = document.getElementById('viz-detail-content');
  content.innerHTML = `
    <div class="viz-detail__title">${meta.label}${meta.layerIdx !== undefined ? ` · Layer ${meta.layerIdx}` : ''}</div>
    <div class="viz-detail__section">
      <div class="viz-detail__section-label">Shape</div>
      <div class="viz-detail__row"><span>Dimensions</span><span>${meta.dims || '—'}</span></div>
      ${meta.params ? `<div class="viz-detail__row"><span>Parameters</span><span>${meta.params}</span></div>` : ''}
    </div>
    ${meta.isLora ? `
    <div class="viz-detail__section">
      <div class="viz-detail__section-label">LoRA</div>
      <div class="viz-detail__row" style="color:#bc8cff"><span>Adapted</span><span>Yes</span></div>
    </div>` : ''}
  `;
  panel.classList.add('open');
}

function closeDetail() {
  document.getElementById('viz-detail')?.classList.remove('open');
}

// ---- Resize ----

function onResize(THREE) {
  const canvas = document.getElementById('viz-canvas');
  if (!canvas || !renderer) return;
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  renderer.setSize(W, H, false);
}

// ---- LoRA config parser ----

function parseLoraModules(cfg) {
  if (!cfg) return new Set();
  const targets = cfg.target_modules || [];
  return new Set(targets.map(t => t.replace(/.*\./, '')));
}

// ---- UI helpers ----

function buildSubtitle(info) {
  const parts = [];
  if (info.numLayers)  parts.push(`${info.numLayers} layers`);
  if (info.numHeads)   parts.push(`${info.numHeads} heads`);
  if (info.numKVHeads && info.numKVHeads !== info.numHeads)
    parts.push(`${info.numKVHeads} KV heads`);
  if (info.hiddenSize) parts.push(`d=${info.hiddenSize}`);
  return parts.join(' · ');
}

function formatM(n) {
  if (!n) return null;
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'K';
  return String(n);
}
