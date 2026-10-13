const HF = 'https://huggingface.co';

// Memory only, never persisted
let token = null;

export const setToken = t => { token = t || null; };
export const hasToken = () => token !== null;

async function get(url) {
  let res;
  try {
    res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw { type: 'network' };
  }
  if (res.ok) return res.json();
  if (res.status === 401 || res.status === 403) throw { type: token ? 'badtoken' : 'gated' };
  if (res.status === 404) throw { type: 'notfound' };
  if (res.status === 429) throw { type: 'ratelimit' };
  throw { type: 'server' };
}

async function getConfig(id) {
  try {
    return { config: await get(`${HF}/${id}/resolve/main/config.json`) };
  } catch (e) {
    return { gated: e.type === 'gated' || e.type === 'badtoken' };
  }
}

// Some repos ship a stub config.json with only model_type
const hasLayers = c => c && (c.num_hidden_layers || c.n_layer || c.num_layers || c.text_config);

export async function fetchModel(id) {
  const [info, own] = await Promise.all([get(`${HF}/api/models/${id}?blobs=true`), getConfig(id)]);
  if (hasLayers(own.config)) return { info, config: own.config, configFrom: id };

  // Converted repos (GGUF etc.) often lack config.json; use the base model's
  let base = info.cardData?.base_model;
  if (Array.isArray(base)) base = base[0];
  if (typeof base === 'string' && base !== id) {
    const b = await getConfig(base);
    if (hasLayers(b.config)) return { info, config: b.config, configFrom: base };
  }
  return { info, config: own.config || null, configFrom: own.config ? id : null, configGated: own.gated };
}

export async function searchModels(query) {
  try {
    const list = await get(`${HF}/api/models?search=${encodeURIComponent(query)}&limit=8&sort=downloads&direction=-1`);
    return list.map(m => m.id);
  } catch {
    return [];
  }
}

export async function popularModels() {
  try {
    const list = await get(`${HF}/api/models?pipeline_tag=text-generation&sort=downloads&direction=-1&limit=8`);
    return list.map(m => m.id);
  } catch {
    return [];
  }
}
