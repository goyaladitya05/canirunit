function extractParamCount(apiData, modelId) {
  if (apiData.safetensors?.total) {
    return apiData.safetensors.total / 1e9;
  }
  if (apiData.model_info?.parameters) {
    return apiData.model_info.parameters / 1e9;
  }
  const nameStr = modelId + ' ' + (apiData.modelId || '');
  const match = nameStr.match(/(\d+\.?\d*)\s*[Bb]/);
  if (match) return parseFloat(match[1]);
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

// Returns: 'moe' | 'vlm' | 'slm' | 'llm' | 'embedding' | 'diffusion' | 'unknown'
function detectModelType(parameterCount, architecture, pipeline, tags, configData) {
  const arch = (architecture || '').toLowerCase();
  const pipe = (pipeline || '').toLowerCase();
  const tagSet = new Set((tags || []).map(t => t.toLowerCase()));

  // MoE: architecture name or explicit expert count in config
  const numExperts = configData?.num_experts || configData?.num_local_experts
    || configData?.moe_num_experts || 0;
  if (arch.includes('moe') || arch.includes('mixtral') || numExperts > 1) {
    return 'moe';
  }

  // Diffusion models
  if (pipe === 'text-to-image' || pipe === 'image-to-image' ||
      arch.includes('diffusion') || arch.includes('unet')) {
    return 'diffusion';
  }

  // Vision-language models
  const visionArch = ['vision', 'vl', 'llava', 'idefics', 'blip', 'clip',
                      'flamingo', 'cogvlm', 'internvl', 'qwen2_vl', 'paligemma'];
  const visionPipe = ['image-text-to-text', 'visual-question-answering',
                      'image-classification', 'zero-shot-image-classification'];
  if (visionPipe.includes(pipe) || visionArch.some(v => arch.includes(v)) ||
      tagSet.has('vision') || tagSet.has('multimodal')) {
    return 'vlm';
  }

  // Embedding / retrieval models
  if (pipe === 'feature-extraction' || pipe === 'sentence-similarity' ||
      tagSet.has('sentence-transformers') || tagSet.has('mteb')) {
    return 'embedding';
  }

  // SLM: language model under 4B parameters
  if (parameterCount !== null && parameterCount < 4) {
    return 'slm';
  }

  // Default: language model
  if (pipe === 'text-generation' || pipe === 'text2text-generation' ||
      arch || parameterCount !== null) {
    return 'llm';
  }

  return 'unknown';
}

// Returns a recognisable series name, e.g. "Qwen3", "Llama 3.3", "DeepSeek-V3"
function detectSeriesName(modelId) {
  // Search across the full model ID string (org + name)
  const str = modelId.replace(/[-_]/g, ' ');

  const patterns = [
    // Qwen: Qwen2, Qwen2.5, Qwen3, QwQ, Qwen3.6
    [/Qwen(\d+(?:\.\d+)?)/i,            m => `Qwen${m[1]}`],
    [/QwQ/i,                             ()  => 'QwQ'],

    // Llama: Llama-3, Llama-3.1, Llama-3.3
    [/Llama[ -](\d+(?:\.\d+)?)/i,        m => `Llama ${m[1]}`],

    // DeepSeek: R1, V2, V2.5, V3, Coder
    [/DeepSeek[ -]?([RrVvCc]\d*(?:\.\d+)?(?:-\w+)?)/i,
                                         m => `DeepSeek-${m[1].toUpperCase()}`],
    [/DeepSeek/i,                        ()  => 'DeepSeek'],

    // Mixtral must come before Mistral
    [/Mixtral/i,                         ()  => 'Mixtral'],

    // Mistral: only named variants get suffix; bare Mistral-7B just shows "Mistral"
    [/Mistral[ -]?(Large|Small|Nemo)/i,  m => `Mistral ${m[1]}`],
    [/Mistral/i,                         ()  => 'Mistral'],

    // Gemma: gemma-2, gemma-3
    [/Gemma[ -](\d+(?:\.\d+)?)/i,        m => `Gemma ${m[1]}`],

    // Phi: phi-2, phi-3, phi-3.5, phi-4
    [/Phi[ -]?(\d+(?:\.\d+)?)/i,         m => `Phi-${m[1]}`],

    // Falcon
    [/Falcon[ -]?(\d+)/i,                m => `Falcon ${m[1]}`],
    [/Falcon/i,                           ()  => 'Falcon'],

    // Command-R
    [/Command[ -]?R/i,                   ()  => 'Command-R'],

    // StarCoder
    [/StarCoder ?(\d+)?/i,               m => m[1] ? `StarCoder${m[1]}` : 'StarCoder'],

    // CodeLlama
    [/CodeLlama/i,                        ()  => 'CodeLlama'],

    // Yi: Yi-34B, Yi-1.5-34B
    [/\bYi[ -]?(\d+(?:\.\d+)?)/i,        m => `Yi ${m[1]}`],
    [/\bYi\b/i,                           ()  => 'Yi'],

    // Bloom
    [/bloom/i,                            ()  => 'BLOOM'],

    // OPT
    [/\bOPT\b/i,                          ()  => 'OPT'],

    // Pythia
    [/Pythia/i,                           ()  => 'Pythia'],

    // GPT-2, GPT-NeoX, GPT-J
    [/GPT[ -]?NeoX/i,                    ()  => 'GPT-NeoX'],
    [/GPT[ -]?J/i,                       ()  => 'GPT-J'],
    [/GPT[ -]?2/i,                       ()  => 'GPT-2'],

    // Internlm
    [/InternLM ?(\d+(?:\.\d+)?)/i,       m => `InternLM ${m[1]}`],
    [/InternLM/i,                         ()  => 'InternLM'],

    // Baichuan
    [/Baichuan ?(\d+)/i,                 m => `Baichuan${m[1]}`],
    [/Baichuan/i,                         ()  => 'Baichuan'],

    // FLUX (diffusion)
    [/FLUX/i,                             ()  => 'FLUX'],

    // Stable Diffusion
    [/Stable[ -]?Diffusion/i,            ()  => 'Stable Diffusion'],
  ];

  for (const [re, fmt] of patterns) {
    const match = modelId.match(re);
    if (match) return fmt(match);
  }

  return null;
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

    hiddenSize = configData.hidden_size || configData.d_model
      || configData.n_embd || configData.embed_dim || null;

    numLayers = configData.num_hidden_layers || configData.n_layer
      || configData.num_layers || configData.n_layers || null;

    numHeads = configData.num_attention_heads || configData.n_head
      || configData.num_heads || null;

    numKVHeads = configData.num_key_value_heads || numHeads;
    vocabSize = configData.vocab_size || null;
    contextLength = extractContextLength(configData);

    // Some MoE / vision configs nest attention fields under text_config
    if (!hiddenSize && configData.text_config) {
      const tc = configData.text_config;
      hiddenSize = tc.hidden_size || null;
      numLayers  = numLayers  || tc.num_hidden_layers || null;
      numHeads   = numHeads   || tc.num_attention_heads || null;
      numKVHeads = tc.num_key_value_heads || numHeads;
    }
  }

  if (contextLength > 2097152) contextLength = 131072;

  const pipeline = apiData.pipeline_tag || null;
  const tags = apiData.tags || [];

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
    tags,
    downloads: apiData.downloads || 0,
    likes: apiData.likes || 0,
    pipeline,
    lastModified: apiData.lastModified || null,
    modelType: detectModelType(parameterCount, architecture, pipeline, tags, configData),
    seriesName: detectSeriesName(modelId),
  };
}
