function extractParamCount(apiData, modelId) {
  // 1. safetensors.total (element count, not bytes)
  if (apiData.safetensors?.total) {
    return apiData.safetensors.total / 1e9;
  }

  // 2. model_info.parameters if present
  if (apiData.model_info?.parameters) {
    return apiData.model_info.parameters / 1e9;
  }

  // 3. Parse from model ID / name (e.g. "7B", "70b", "13B", "0.5b")
  const nameStr = modelId + ' ' + (apiData.modelId || '');
  const match = nameStr.match(/(\d+\.?\d*)\s*[Bb]/);
  if (match) {
    return parseFloat(match[1]);
  }

  return null;
}

function extractContextLength(config) {
  return (
    config.max_position_embeddings ||
    config.n_positions ||
    config.max_seq_len ||
    config.model_max_length ||
    4096
  );
}

export function parseModelInfo(modelId, apiData, configData) {
  const hasConfig = configData !== null;

  const parameterCount = extractParamCount(apiData, modelId);

  let architecture = null;
  let hiddenSize = null;
  let numLayers = null;
  let numHeads = null;
  let numKVHeads = null;
  let vocabSize = null;
  let contextLength = 4096;

  if (hasConfig) {
    architecture = configData.model_type || configData.architectures?.[0] || null;
    hiddenSize = configData.hidden_size || configData.d_model || configData.n_embd || null;
    numLayers = configData.num_hidden_layers || configData.n_layer || configData.num_layers || null;
    numHeads = configData.num_attention_heads || configData.n_head || null;
    numKVHeads = configData.num_key_value_heads || numHeads;
    vocabSize = configData.vocab_size || null;
    contextLength = extractContextLength(configData);
  }

  // Cap absurdly large context lengths (some models report 2M+)
  if (contextLength > 2097152) contextLength = 131072;

  return {
    modelId,
    parameterCount,
    architecture,
    hiddenSize,
    numLayers,
    numHeads,
    numKVHeads,
    vocabSize,
    contextLength,
    hasConfig,
    tags: apiData.tags || [],
    downloads: apiData.downloads || 0,
    likes: apiData.likes || 0,
    pipeline: apiData.pipeline_tag || null,
    lastModified: apiData.lastModified || null,
  };
}
