# CanIRunIt

Check if your hardware can run any HuggingFace model before you download it.

Paste a model ID and instantly see storage size, VRAM requirements across all quantization formats, and hardware compatibility.

**Live:** [canirunit.vercel.app](https://canirunit.vercel.app) <!-- update once deployed -->

## Features

- Storage estimates across all major formats (FP32, FP16, BF16, INT8, INT4, and 23 GGUF variants)
- VRAM requirements with 20% inference overhead
- KV cache calculation with adjustable context length (512 to 128K)
- Hardware compatibility for 15+ GPU configurations
- Gated/private model support via HuggingFace token (never stored or persisted)
- Shareable links that encode model ID and quantization in the URL hash

## Local development

No build step required.

```bash
python -m http.server 8080
# open http://localhost:8080
```

Or with Node:

```bash
npx serve .
```

ES modules require a proper HTTP server -- opening `index.html` directly via `file://` will not work.

## Deployment

Works on GitHub Pages, Vercel, Netlify, or any static host. No environment variables or server-side code needed.

**GitHub Pages:** push to `main`, enable Pages from the repo settings, select the root as source.

**Vercel:** import the repo, framework preset = "Other", no build command, output directory = `.`

## Contributing

**Add hardware:** edit `js/hardware.js` -- each entry needs `id`, `name`, `vramGb`, `category`.

**Update quantizations:** edit the `QUANTIZATIONS` array in `js/calculator.js`.

**Fix a calculation:** the math lives in `js/calculator.js`. The KV cache formula is:
```
2 x num_layers x num_kv_heads x head_dim x context_length x bytes_per_element
```

## Notes

- KV cache uses fp16 precision for the estimate
- Apple Silicon effective VRAM = total RAM - 4 GB (OS reservation)
- VRAM estimates are for inference only; training requires significantly more
- Parameter counts come from `safetensors.total` in the HuggingFace API when available, which is more accurate than parsing the model name
- GQA models (Llama 3, Mistral, Gemma) use `num_key_value_heads` for the KV cache calculation

## License

MIT
