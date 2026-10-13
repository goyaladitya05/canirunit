# CanIRunIt

Will a Hugging Face model run on your machine? Paste a model ID or URL, pick your GPU and system RAM, and see:

- **The best quant for your rig**, and whether it runs fully on the GPU, with CPU offload, or not at all.
- **A memory breakdown**: weights, KV cache and runtime overhead against your VRAM.
- **Context length and KV cache precision** (F16, 8-bit, 4-bit), and how they change memory use.
- **A rough tokens/sec estimate**, based on memory bandwidth.
- **How other GPUs compare** for the same model and settings.

Sizes come from the real files in the repo (GGUF quants, safetensors, GPTQ/AWQ/FP8). It also estimates FP32, FP16, BF16, FP8, INT8 and INT4 sizes, plus common GGUF quants for repos that don't ship any. The KV cache handles GQA, explicit `head_dim`, sliding-window layers, MLA (DeepSeek) and hybrid models. Speed uses active parameters for MoE models. GGUF repos without a config.json borrow the base model's.

Gated or private models prompt for a Hugging Face read token. It stays in memory for the tab and is only sent to huggingface.co.

Links are shareable: the URL hash holds the model, quant, context and hardware.

## License

MIT
