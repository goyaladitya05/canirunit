export const HARDWARE = [
  // Consumer GPUs
  { id: 'rtx4090',      name: 'RTX 4090',       vramGb: 23.5, category: 'consumer',  userInput: false },
  { id: 'rtx3090',      name: 'RTX 3090',       vramGb: 23.5, category: 'consumer',  userInput: false },
  { id: 'rtx4080',      name: 'RTX 4080',       vramGb: 15.5, category: 'consumer',  userInput: false },
  { id: 'rtx4070',      name: 'RTX 4070',       vramGb: 11.5, category: 'consumer',  userInput: false },
  { id: 'rtx3080',      name: 'RTX 3080',       vramGb: 9.5,  category: 'consumer',  userInput: false },

  // Prosumer
  { id: 'rtx4000ada',   name: 'RTX 4000 Ada',   vramGb: 19.5, category: 'prosumer',  userInput: false },
  { id: 'a4000',        name: 'A4000',           vramGb: 15.5, category: 'prosumer',  userInput: false },

  // Cloud / Pro
  { id: 'h100',         name: 'H100 SXM',        vramGb: 79,   category: 'cloud',     userInput: false },
  { id: 'a100_80',      name: 'A100 80GB',       vramGb: 79,   category: 'cloud',     userInput: false },
  { id: 'a100_40',      name: 'A100 40GB',       vramGb: 39,   category: 'cloud',     userInput: false },
  { id: 'l4',           name: 'L4',              vramGb: 22.5, category: 'cloud',     userInput: false },
  { id: 'a10g',         name: 'A10G',            vramGb: 21.5, category: 'cloud',     userInput: false },
  { id: 't4',           name: 'T4',              vramGb: 14.5, category: 'cloud',     userInput: false },

  // Apple Silicon (unified memory)
  { id: 'apple',        name: 'Apple Silicon',   vramGb: null, category: 'apple',     userInput: true,  defaultGb: 16,
    note: 'Usable = RAM - 4GB for OS. Enter your total unified memory.' },

  // CPU / RAM
  { id: 'cpu',          name: 'CPU (RAM only)',  vramGb: null, category: 'cpu',       userInput: true,  defaultGb: 32,
    note: 'Inference via CPU is very slow but possible with enough RAM.' },
];

export const CATEGORY_LABELS = {
  consumer: 'Consumer',
  prosumer: 'Prosumer',
  cloud: 'Cloud / Pro',
  apple: 'Apple Silicon',
  cpu: 'CPU',
};

// Returns a ratio of required/available (can exceed 1)
export function scoreCompatibility(requiredBytes, availableGb) {
  const availableBytes = availableGb * 1e9;
  return requiredBytes / availableBytes;
}

// < 0.70 = green, 0.70-0.95 = yellow, >= 0.95 = red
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

// Effective VRAM for user-input hardware
export function effectiveVram(hw, userInputGb) {
  if (!hw.userInput) return hw.vramGb;
  const entered = userInputGb ?? hw.defaultGb ?? 16;
  // Apple: subtract 4GB for OS; CPU: use full value
  if (hw.id === 'apple') return Math.max(1, entered - 4);
  return Math.max(1, entered);
}
