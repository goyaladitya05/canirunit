let _token = null;

export function setToken(token) {
  _token = token;
}

export function clearToken() {
  _token = null;
}

export function hasToken() {
  return _token !== null;
}

function buildHeaders() {
  if (_token) {
    return { Authorization: `Bearer ${_token}` };
  }
  return {};
}

function classifyError(status, hadToken) {
  if (status === 401 || status === 403) {
    return hadToken ? { type: 'INVALID_TOKEN' } : { type: 'GATED' };
  }
  if (status === 404) return { type: 'NOT_FOUND' };
  if (status === 429) return { type: 'RATE_LIMITED' };
  return { type: 'SERVER_ERROR', status };
}

export async function fetchModelData(modelId) {
  const hadToken = _token !== null;
  const headers = buildHeaders();

  let modelsRes, configRes;

  try {
    [modelsRes, configRes] = await Promise.all([
      fetch(`https://huggingface.co/api/models/${modelId}?blobs=true`, { headers }),
      fetch(`https://huggingface.co/${modelId}/resolve/main/config.json`, { headers }),
    ]);
  } catch {
    throw { type: 'NETWORK_ERROR' };
  }

  if (!modelsRes.ok) {
    throw classifyError(modelsRes.status, hadToken);
  }

  const apiData = await modelsRes.json();

  let configData = null;
  if (configRes.ok) {
    try {
      configData = await configRes.json();
    } catch {
      // unparseable config -- treat as missing
    }
  } else if (configRes.status === 401 || configRes.status === 403) {
    throw classifyError(configRes.status, hadToken);
  }

  return { apiData, configData };
}

export async function fetchTrendingModels() {
  try {
    const res = await fetch(
      'https://huggingface.co/api/models?sort=downloads&direction=-1&limit=8&pipeline_tag=text-generation&full=false'
    );
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map(m => m.id || m.modelId).filter(Boolean);
  } catch {
    return [];
  }
}
