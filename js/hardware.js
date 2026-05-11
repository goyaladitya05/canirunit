export const HARDWARE = [
  // Consumer GPUs — RTX 50 series
  { id: 'rtx5090',    name: 'RTX 5090',     vramGb: 32,   category: 'consumer', bandwidthGBs: 1790 },
  { id: 'rtx5080',    name: 'RTX 5080',     vramGb: 16,   category: 'consumer', bandwidthGBs: 960  },

  // Consumer GPUs — RTX 40 series
  { id: 'rtx4090',    name: 'RTX 4090',     vramGb: 23.5, category: 'consumer', bandwidthGBs: 1008 },
  { id: 'rtx4080',    name: 'RTX 4080',     vramGb: 15.5, category: 'consumer', bandwidthGBs: 717  },
  { id: 'rtx4070',    name: 'RTX 4070',     vramGb: 11.5, category: 'consumer', bandwidthGBs: 504  },

  // Consumer GPUs — RTX 30 series
  { id: 'rtx3090',    name: 'RTX 3090',     vramGb: 23.5, category: 'consumer', bandwidthGBs: 936  },
  { id: 'rtx3080',    name: 'RTX 3080',     vramGb: 9.5,  category: 'consumer', bandwidthGBs: 760  },

  // Consumer GPUs — AMD
  { id: 'rx7900xtx',  name: 'RX 7900 XTX',  vramGb: 24,   category: 'consumer', bandwidthGBs: 960  },

  // Prosumer
  { id: 'rtx4000ada', name: 'RTX 4000 Ada', vramGb: 19.5, category: 'prosumer', bandwidthGBs: 576  },
  { id: 'a4000',      name: 'A4000',        vramGb: 15.5, category: 'prosumer', bandwidthGBs: 448  },

  // Cloud / Pro
  { id: 'b200',       name: 'B200',         vramGb: 192,  category: 'cloud',    bandwidthGBs: 8000 },
  { id: 'h200',       name: 'H200 SXM',     vramGb: 141,  category: 'cloud',    bandwidthGBs: 4800 },
  { id: 'h100',       name: 'H100 SXM',     vramGb: 79,   category: 'cloud',    bandwidthGBs: 3350 },
  { id: 'a100_80',    name: 'A100 80GB',    vramGb: 79,   category: 'cloud',    bandwidthGBs: 2039 },
  { id: 'a100_40',    name: 'A100 40GB',    vramGb: 39,   category: 'cloud',    bandwidthGBs: 1555 },
  { id: 'l4',         name: 'L4',           vramGb: 22.5, category: 'cloud',    bandwidthGBs: 300  },
  { id: 'a10g',       name: 'A10G',         vramGb: 21.5, category: 'cloud',    bandwidthGBs: 600  },
  { id: 't4',         name: 'T4',           vramGb: 14.5, category: 'cloud',    bandwidthGBs: 300  },

  // Apple Silicon (unified memory) -- uses APPLE_PRESETS dropdown
  { id: 'apple',      name: 'Apple Silicon', vramGb: null, category: 'apple', userInput: true, defaultGb: 16 },

  // CPU / RAM
  { id: 'cpu',        name: 'CPU (RAM only)', vramGb: null, category: 'cpu',  userInput: true, defaultGb: 32,
    note: 'Inference via CPU is very slow but possible with enough RAM.' },
];

// Apple Silicon presets with chip bandwidth (GB/s).
// group field used for <optgroup> headings.
export const APPLE_PRESETS = [
  { label: 'M4 16GB',        ram: 16,  bandwidth: 120, group: 'M4' },
  { label: 'M4 32GB',        ram: 32,  bandwidth: 120, group: 'M4' },
  { label: 'M4 Pro 24GB',    ram: 24,  bandwidth: 273, group: 'M4' },
  { label: 'M4 Pro 48GB',    ram: 48,  bandwidth: 273, group: 'M4' },
  { label: 'M4 Pro 96GB',    ram: 96,  bandwidth: 273, group: 'M4' },
  { label: 'M4 Max 36GB',    ram: 36,  bandwidth: 546, group: 'M4' },
  { label: 'M4 Max 48GB',    ram: 48,  bandwidth: 546, group: 'M4' },
  { label: 'M4 Max 64GB',    ram: 64,  bandwidth: 546, group: 'M4' },
  { label: 'M4 Max 128GB',   ram: 128, bandwidth: 546, group: 'M4' },
  { label: 'M3 8GB',         ram: 8,   bandwidth: 100, group: 'M3' },
  { label: 'M3 16GB',        ram: 16,  bandwidth: 100, group: 'M3' },
  { label: 'M3 24GB',        ram: 24,  bandwidth: 100, group: 'M3' },
  { label: 'M3 Pro 18GB',    ram: 18,  bandwidth: 153, group: 'M3' },
  { label: 'M3 Pro 36GB',    ram: 36,  bandwidth: 153, group: 'M3' },
  { label: 'M3 Max 36GB',    ram: 36,  bandwidth: 300, group: 'M3' },
  { label: 'M3 Max 48GB',    ram: 48,  bandwidth: 300, group: 'M3' },
  { label: 'M3 Max 64GB',    ram: 64,  bandwidth: 300, group: 'M3' },
  { label: 'M3 Max 96GB',    ram: 96,  bandwidth: 300, group: 'M3' },
  { label: 'M3 Max 128GB',   ram: 128, bandwidth: 300, group: 'M3' },
  { label: 'M2 8GB',         ram: 8,   bandwidth: 100, group: 'M2' },
  { label: 'M2 16GB',        ram: 16,  bandwidth: 100, group: 'M2' },
  { label: 'M2 24GB',        ram: 24,  bandwidth: 100, group: 'M2' },
  { label: 'M2 Pro 16GB',    ram: 16,  bandwidth: 200, group: 'M2' },
  { label: 'M2 Pro 32GB',    ram: 32,  bandwidth: 200, group: 'M2' },
  { label: 'M2 Max 32GB',    ram: 32,  bandwidth: 400, group: 'M2' },
  { label: 'M2 Max 64GB',    ram: 64,  bandwidth: 400, group: 'M2' },
  { label: 'M2 Max 96GB',    ram: 96,  bandwidth: 400, group: 'M2' },
  { label: 'M2 Ultra 64GB',  ram: 64,  bandwidth: 800, group: 'M2' },
  { label: 'M2 Ultra 128GB', ram: 128, bandwidth: 800, group: 'M2' },
  { label: 'M2 Ultra 192GB', ram: 192, bandwidth: 800, group: 'M2' },
  { label: 'M1 8GB',         ram: 8,   bandwidth: 68,  group: 'M1' },
  { label: 'M1 16GB',        ram: 16,  bandwidth: 68,  group: 'M1' },
  { label: 'M1 Pro 16GB',    ram: 16,  bandwidth: 200, group: 'M1' },
  { label: 'M1 Pro 32GB',    ram: 32,  bandwidth: 200, group: 'M1' },
  { label: 'M1 Max 32GB',    ram: 32,  bandwidth: 400, group: 'M1' },
  { label: 'M1 Max 64GB',    ram: 64,  bandwidth: 400, group: 'M1' },
  { label: 'M1 Ultra 64GB',  ram: 64,  bandwidth: 800, group: 'M1' },
  { label: 'M1 Ultra 128GB', ram: 128, bandwidth: 800, group: 'M1' },
];

export const CPU_PRESETS = [
  // Laptop LPDDR5 (soldered, high-bandwidth for size)
  { label: '8 GB',   ram: 8,   bandwidth: 51,  group: 'Laptop (LPDDR5)'          },
  { label: '16 GB',  ram: 16,  bandwidth: 68,  group: 'Laptop (LPDDR5)'          },
  { label: '32 GB',  ram: 32,  bandwidth: 68,  group: 'Laptop (LPDDR5)'          },
  { label: '64 GB',  ram: 64,  bandwidth: 68,  group: 'Laptop (LPDDR5)'          },
  // Desktop DDR4
  { label: '8 GB',   ram: 8,   bandwidth: 26,  group: 'Desktop DDR4 (single-ch)' },
  { label: '16 GB',  ram: 16,  bandwidth: 51,  group: 'Desktop DDR4 (dual-ch)'   },
  { label: '32 GB',  ram: 32,  bandwidth: 51,  group: 'Desktop DDR4 (dual-ch)'   },
  { label: '64 GB',  ram: 64,  bandwidth: 51,  group: 'Desktop DDR4 (dual-ch)'   },
  // Desktop DDR5
  { label: '16 GB',  ram: 16,  bandwidth: 89,  group: 'Desktop DDR5 (dual-ch)'   },
  { label: '32 GB',  ram: 32,  bandwidth: 89,  group: 'Desktop DDR5 (dual-ch)'   },
  { label: '64 GB',  ram: 64,  bandwidth: 89,  group: 'Desktop DDR5 (dual-ch)'   },
  { label: '128 GB', ram: 128, bandwidth: 89,  group: 'Desktop DDR5 (dual-ch)'   },
  // Workstation / HEDT quad-channel DDR5
  { label: '128 GB', ram: 128, bandwidth: 179, group: 'Workstation DDR5 (quad-ch)'},
  { label: '256 GB', ram: 256, bandwidth: 179, group: 'Workstation DDR5 (quad-ch)'},
  { label: '512 GB', ram: 512, bandwidth: 179, group: 'Workstation DDR5 (quad-ch)'},
];

export const CATEGORY_LABELS = {
  consumer: 'Consumer',
  prosumer: 'Prosumer',
  cloud: 'Cloud / Pro',
  apple: 'Apple Silicon',
  cpu: 'CPU',
};

export function scoreCompatibility(requiredBytes, availableGb) {
  const availableBytes = availableGb * 1e9;
  return requiredBytes / availableBytes;
}

export function compatClass(ratio) {
  if (ratio < 0.70) return 'green';
  if (ratio < 0.95) return 'yellow';
  return 'red';
}

export function compatLabel(ratio) {
  if (ratio <= 1.0 && ratio < 0.70) return 'Fits comfortably';
  if (ratio <= 1.0 && ratio < 0.95) return 'Fits (tight)';
  if (ratio <= 1.0) return 'Barely fits';
  return "Won't fit";
}

export function effectiveVram(hw, userInputGb) {
  if (!hw.userInput) return hw.vramGb;
  const entered = userInputGb ?? hw.defaultGb ?? 16;
  if (hw.id === 'apple') return Math.max(1, entered - 4);
  return Math.max(1, entered);
}
