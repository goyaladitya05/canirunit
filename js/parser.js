// ---- Repo format detection ----

function extractGGUFQuantKey(filename) {
  // Strip shard suffix (.gguf and -00001-of-00003 part)
  const base = filename.replace(/\.gguf$/i, '').replace(/-\d+-of-\d+$/, '');
  // Quant is the last dash-separated segment (e.g. model-name-Q4_K_M → Q4_K_M)
  const lastSeg = base.split('-').pop().toUpperCase();

  const knownQuants = [
    'IQ3_XXS', 'IQ2_XXS', 'IQ4_XS', 'IQ3_XS', 'IQ2_XS',
    'Q5_K_M', 'Q5_K_S', 'Q4_K_M', 'Q4_K_S', 'Q3_K_L', 'Q3_K_M', 'Q3_K_S',
    'IQ4_NL', 'IQ3_M', 'IQ3_S', 'IQ2_M', 'IQ2_S', 'IQ1_S',
    'Q8_0', 'Q6_K', 'Q5_0', 'Q4_0', 'Q2_K',
    'BF16', 'F16', 'F32',
  ];
  // Exact match against the last segment (avoids Q4_0 matching Q4_0_4_8 etc.)
  if (knownQuants.includes(lastSeg)) return lastSeg;
  // Unknown variant (e.g. Q4_0_4_8, Q3_K_XL) — use segment as-is
  return lastSeg || null;
}

function detectRepoFormat(apiData) {
  const siblings = apiData.siblings || [];
  const tags = (apiData.tags || []).map(t => t.toLowerCase());

  if (siblings.some(s => /\.gguf$/i.test(s.rfilename || ''))) return 'gguf';
  if (siblings.some(s => /\.onnx$/i.test(s.rfilename || ''))) return 'onnx';
  if (tags.includes('awq'))      return 'awq';
  if (tags.includes('gptq'))     return 'gptq';
  if (tags.includes('openvino')) return 'openvino';
  if (tags.includes('exl2'))     return 'exl2';
  if (tags.includes('gguf'))     return 'gguf';
  return 'standard';
}

function parseGGUFFiles(apiData) {
  const siblings = apiData.siblings || [];
  // aggregate split shards by quantKey → sum sizes
  const byKey = new Map();

  siblings.forEach(s => {
    const fn = s.rfilename || '';
    if (!/\.gguf$/i.test(fn)) return;
    const lower = fn.toLowerCase();
    if (lower.includes('mmproj') || lower.includes('vocab')) return;

    const quantKey = extractGGUFQuantKey(fn);
    const key = quantKey || fn;
    const sizeBytes = s.size || 0;

    if (byKey.has(key)) {
      byKey.get(key).sizeBytes += sizeBytes;
    } else {
      byKey.set(key, { filename: fn, sizeBytes, quantKey });
    }
  });

  return [...byKey.values()].filter(f => f.sizeBytes > 0);
}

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

// Primary model type
function detectModelType(parameterCount, architecture, pipeline, tags, configData) {
  const arch = (architecture || '').toLowerCase();
  const pipe = (pipeline || '').toLowerCase();
  const tagSet = new Set((tags || []).map(t => t.toLowerCase()));

  const numExperts = configData?.num_experts || configData?.num_local_experts
    || configData?.moe_num_experts || 0;
  if (arch.includes('moe') || arch.includes('mixtral') || numExperts > 1) {
    return 'moe';
  }

  if (pipe === 'text-to-image' || pipe === 'image-to-image' ||
      arch.includes('diffusion') || arch.includes('unet')) {
    return 'diffusion';
  }

  // Audio models
  const audioPipes = ['automatic-speech-recognition', 'text-to-speech',
                      'audio-classification', 'audio-to-audio', 'voice-activity-detection'];
  const audioArchs = ['whisper', 'wav2vec', 'hubert', 'wavlm', 'musicgen',
                      'encodec', 'speecht5', 'seamless', 'bark'];
  if (audioPipes.includes(pipe) || audioArchs.some(a => arch.includes(a)) ||
      tagSet.has('audio') || tagSet.has('speech')) {
    return 'audio';
  }

  // Encoder-only (BERT-family)
  const encoderArchs = ['bert', 'roberta', 'deberta', 'albert', 'electra',
                        'distilbert', 'xlm', 'xlnet', 'camembert', 'ernie'];
  if (encoderArchs.some(a => arch.startsWith(a)) ||
      pipe === 'fill-mask' || pipe === 'token-classification') {
    return 'encoder';
  }

  // Vision-language
  const visionArch = ['vision', 'vl', 'llava', 'idefics', 'blip', 'clip',
                      'flamingo', 'cogvlm', 'internvl', 'qwen2_vl', 'paligemma',
                      'molmo', 'pixtral'];
  const visionPipe = ['image-text-to-text', 'visual-question-answering',
                      'image-classification', 'zero-shot-image-classification'];
  if (visionPipe.includes(pipe) || visionArch.some(v => arch.includes(v)) ||
      tagSet.has('vision') || tagSet.has('multimodal')) {
    return 'vlm';
  }

  // Embedding / retrieval
  if (pipe === 'feature-extraction' || pipe === 'sentence-similarity' ||
      tagSet.has('sentence-transformers') || tagSet.has('mteb')) {
    return 'embedding';
  }

  // SLM: language model under 4B
  if (parameterCount !== null && parameterCount < 4) {
    return 'slm';
  }

  if (pipe === 'text-generation' || pipe === 'text2text-generation' ||
      arch || parameterCount !== null) {
    return 'llm';
  }

  return 'unknown';
}

// Secondary variant descriptors -- may return multiple
function detectVariants(modelId, pipeline, tags) {
  const tagSet = new Set((tags || []).map(t => t.toLowerCase()));
  const variants = [];

  // Reasoning / thinking models
  // Match "-R1", "/R1", "QwQ", "thinking", "reasoner" as whole segments
  if (/(?:^|[-\/_.])R1(?:$|[-_.])/i.test(modelId) ||
      /\b(QwQ|thinking|reasoner)\b/i.test(modelId) ||
      tagSet.has('reasoning') || tagSet.has('thinking')) {
    variants.push('reasoning');
  }

  // Code-focused models
  if (/\b(coder|codestral|starcoder|deepseek.coder|wizard.?coder)\b/i.test(modelId) ||
      /-code(?:-|$)/i.test(modelId) ||
      tagSet.has('code') || tagSet.has('coding')) {
    variants.push('code');
  }

  // Instruction / chat tuned
  // "-instruct", "-chat", "-it" (Gemma style), "-dpo", "-sft"
  if (/-instruct(?:-|$)/i.test(modelId) ||
      /-chat(?:-|$)/i.test(modelId) ||
      /-it(?:-|$)/i.test(modelId) ||
      /[-_](dpo|sft|rlhf)(?:-|$)/i.test(modelId) ||
      pipeline === 'conversational') {
    variants.push('instruct');
  }

  return variants;
}

function detectSeriesName(modelId) {
  const patterns = [
    [/Qwen(\d+(?:\.\d+)?)/i,                m => `Qwen${m[1]}`],
    [/QwQ/i,                                  ()  => 'QwQ'],
    [/Llama[ -](\d+(?:\.\d+)?)/i,            m => `Llama ${m[1]}`],
    [/DeepSeek[ -]?([RrVvCc]\d*(?:\.\d+)?(?:-\w+)?)/i,
                                              m => `DeepSeek-${m[1].toUpperCase()}`],
    [/DeepSeek/i,                             ()  => 'DeepSeek'],
    [/Mixtral/i,                              ()  => 'Mixtral'],
    [/Mistral[ -]?(Large|Small|Nemo)/i,       m => `Mistral ${m[1]}`],
    [/Mistral/i,                              ()  => 'Mistral'],
    [/Gemma[ -](\d+(?:\.\d+)?)/i,            m => `Gemma ${m[1]}`],
    [/Phi[ -]?(\d+(?:\.\d+)?)/i,             m => `Phi-${m[1]}`],
    [/Falcon[ -]?(\d+)/i,                     m => `Falcon ${m[1]}`],
    [/Falcon/i,                               ()  => 'Falcon'],
    [/Command[ -]?R/i,                        ()  => 'Command-R'],
    [/StarCoder ?(\d+)?/i,                    m => m[1] ? `StarCoder${m[1]}` : 'StarCoder'],
    [/CodeLlama/i,                            ()  => 'CodeLlama'],
    [/\bYi[ -](\d+(?:\.\d+)?)/i,             m => `Yi ${m[1]}`],
    [/\bYi\b/i,                               ()  => 'Yi'],
    [/InternLM ?(\d+(?:\.\d+)?)/i,           m => `InternLM ${m[1]}`],
    [/InternLM/i,                             ()  => 'InternLM'],
    [/Baichuan ?(\d+)/i,                      m => `Baichuan${m[1]}`],
    [/OLMo ?(\d+(?:\.\d+)?)/i,               m => `OLMo ${m[1]}`],
    [/Jamba/i,                                ()  => 'Jamba'],
    [/Codestral/i,                            ()  => 'Codestral'],
    [/bloom/i,                                ()  => 'BLOOM'],
    [/\bOPT\b/i,                              ()  => 'OPT'],
    [/Pythia/i,                               ()  => 'Pythia'],
    [/GPT[ -]?NeoX/i,                         ()  => 'GPT-NeoX'],
    [/GPT[ -]?J/i,                            ()  => 'GPT-J'],
    [/GPT[ -]?2/i,                            ()  => 'GPT-2'],
    [/Whisper/i,                              ()  => 'Whisper'],
    [/FLUX/i,                                 ()  => 'FLUX'],
    [/Stable[ -]?Diffusion/i,                ()  => 'Stable Diffusion'],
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

    if (!hiddenSize && configData.text_config) {
      const tc = configData.text_config;
      hiddenSize = tc.hidden_size || null;
      numLayers  = numLayers  || tc.num_hidden_layers || null;
      numHeads   = numHeads   || tc.num_attention_heads || null;
      numKVHeads = tc.num_key_value_heads || numHeads;
    }
  }

  if (contextLength > 2097152) contextLength = 1048576;

  const pipeline = apiData.pipeline_tag || null;
  const tags = apiData.tags || [];

  const repoFormat = detectRepoFormat(apiData);
  const ggufFiles = repoFormat === 'gguf' ? parseGGUFFiles(apiData) : [];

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
    variants: detectVariants(modelId, pipeline, tags),
    seriesName: detectSeriesName(modelId),
    repoFormat,
    ggufFiles,
  };
}
